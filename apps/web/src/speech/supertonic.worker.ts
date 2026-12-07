import * as ort from "onnxruntime-web/webgpu";
import moduleUrl from "ort-asyncify-module?url";
import wasmUrl from "ort-asyncify-wasm?url";

import { encodeWav, fetchCached } from "./browserModelCache";
import {
  SUPERTONIC_CACHE,
  SUPERTONIC_SESSIONS,
  supertonicLanguage,
  supertonicUrl,
  supertonicVoice,
  supertonicVoicePath,
} from "./supertonic";
import { serveVoiceRequests, shouldRetryOnCpu } from "./voiceWorkerProtocol";

ort.env.wasm.wasmPaths = {
  mjs: new URL(moduleUrl, self.location.href).href,
  wasm: new URL(wasmUrl, self.location.href).href,
};

const STEPS = 8;
/** Longer text is spoken in pieces, which keeps the model's timing accurate. */
const MAX_CHUNK = 300;
const PAUSE_SECONDS = 0.25;

interface Config {
  readonly ae: { readonly sample_rate: number; readonly base_chunk_size: number };
  readonly ttl: { readonly latent_dim: number; readonly chunk_compress_factor: number };
}
interface StyleJson {
  readonly data: unknown;
  readonly dims: readonly number[];
}
type Session = ort.InferenceSession;
interface Model {
  readonly device: "webgpu" | "wasm";
  readonly config: Config;
  readonly indexer: readonly number[];
  readonly sessions: Record<(typeof SUPERTONIC_SESSIONS)[number], Session>;
}

let model: Promise<Model> | null = null;
let useCpu = false;
const styles = new Map<string, Promise<{ ttl: ort.Tensor; dp: ort.Tensor }>>();

const readJson = async <T>(path: string) =>
  (await (await fetchCached(SUPERTONIC_CACHE, supertonicUrl(path))).json()) as T;

async function loadModel(device: "webgpu" | "wasm"): Promise<Model> {
  const [config, indexer] = await Promise.all([
    readJson<Config>("onnx/tts.json"),
    readJson<number[]>("onnx/unicode_indexer.json"),
  ]);
  // One at a time: ONNX Runtime starts its backend with the first session and can stall when
  // several sessions start it at once.
  const sessions = {} as Record<(typeof SUPERTONIC_SESSIONS)[number], Session>;
  for (const name of SUPERTONIC_SESSIONS) {
    const response = await fetchCached(SUPERTONIC_CACHE, supertonicUrl(`onnx/${name}.onnx`));
    sessions[name] = await ort.InferenceSession.create(
      new Uint8Array(await response.arrayBuffer()),
      { executionProviders: [device], graphOptimizationLevel: "all" },
    );
  }
  return { device, config, indexer, sessions };
}

function style(voice: string) {
  let loaded = styles.get(voice);
  if (!loaded) {
    loaded = readJson<{ style_ttl: StyleJson; style_dp: StyleJson }>(
      supertonicVoicePath(voice),
    ).then((json) => {
      const tensor = (value: StyleJson) =>
        new ort.Tensor(
          "float32",
          Float32Array.from((value.data as number[]).flat(Infinity as 1) as number[]),
          [...value.dims],
        );
      return { ttl: tensor(json.style_ttl), dp: tensor(json.style_dp) };
    });
    loaded.catch(() => styles.delete(voice));
    styles.set(voice, loaded);
  }
  return loaded;
}

/** Splits text at sentence, then clause, then word boundaries into pieces of at most MAX_CHUNK. */
function chunks(text: string): string[] {
  const pieces: string[] = [];
  let rest = text.trim();
  while (rest.length > MAX_CHUNK) {
    const window = rest.slice(0, MAX_CHUNK);
    const cut = Math.max(
      ...[/[.!?…。！？]\s/g, /[,;:，；]\s/g, /\s/g].map((pattern) => {
        let last = -1;
        for (const match of window.matchAll(pattern)) last = match.index + 1;
        return last > MAX_CHUNK / 3 ? last : -1;
      }),
    );
    const at = cut > 0 ? cut : MAX_CHUNK;
    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

function preprocess(text: string, language: string) {
  let clean = text
    .normalize("NFKD")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
  if (!/[.!?;:,'")\]}…。！？]$/u.test(clean)) clean += ".";
  return `<${language}>${clean}</${language}>`;
}

async function speakChunk(
  current: Model,
  text: string,
  language: string,
  voice: { ttl: ort.Tensor; dp: ort.Tensor },
  speed: number,
  checkpoint: () => void,
): Promise<Float32Array> {
  const { config, indexer, sessions } = current;
  const ids = BigInt64Array.from([...preprocess(text, language)], (character) => {
    const code = character.codePointAt(0) ?? 0;
    return BigInt(code < indexer.length ? (indexer[code] ?? -1) : -1);
  });
  const textIds = new ort.Tensor("int64", ids, [1, ids.length]);
  const textMask = new ort.Tensor("float32", new Float32Array(ids.length).fill(1), [
    1,
    1,
    ids.length,
  ]);
  const { duration } = await sessions.duration_predictor.run({
    text_ids: textIds,
    style_dp: voice.dp,
    text_mask: textMask,
  });
  const { text_emb: textEmbedding } = await sessions.text_encoder.run({
    text_ids: textIds,
    style_ttl: voice.ttl,
    text_mask: textMask,
  });
  checkpoint();
  const sampleRate = config.ae.sample_rate;
  const chunk = config.ae.base_chunk_size * config.ttl.chunk_compress_factor;
  const channels = config.ttl.latent_dim * config.ttl.chunk_compress_factor;
  const seconds = Number((duration!.data as Float32Array)[0]) / speed;
  const length = Math.max(1, Math.floor(seconds * sampleRate));
  const frames = Math.ceil(length / chunk);
  let latent: Float32Array<ArrayBufferLike> = new Float32Array(channels * frames);
  for (let i = 0; i < latent.length; i++) {
    const radius = Math.sqrt(-2 * Math.log(Math.max(0.0001, Math.random())));
    latent[i] = radius * Math.cos(2 * Math.PI * Math.random());
  }
  const latentMask = new ort.Tensor("float32", new Float32Array(frames).fill(1), [1, 1, frames]);
  const totalSteps = new ort.Tensor("float32", Float32Array.of(STEPS), [1]);
  for (let step = 0; step < STEPS; step++) {
    const { denoised_latent: denoised } = await sessions.vector_estimator.run({
      noisy_latent: new ort.Tensor("float32", latent, [1, channels, frames]),
      text_emb: textEmbedding!,
      style_ttl: voice.ttl,
      latent_mask: latentMask,
      text_mask: textMask,
      current_step: new ort.Tensor("float32", Float32Array.of(step), [1]),
      total_step: totalSteps,
    });
    latent = (await denoised!.getData()) as Float32Array;
    checkpoint();
  }
  const { wav_tts: wave } = await sessions.vocoder.run({
    latent: new ort.Tensor("float32", latent, [1, channels, frames]),
  });
  return ((await wave!.getData()) as Float32Array).slice(0, length);
}

async function speak(
  request: { text: string; acceleration: string; speed: number; voice: string; language: string },
  checkpoint: () => void,
): Promise<Blob> {
  const device = !useCpu && request.acceleration === "gpu" ? "webgpu" : "wasm";
  if (model) {
    const loaded = await model;
    if (loaded.device !== device) {
      await Promise.all(Object.values(loaded.sessions).map((session) => session.release()));
      model = null;
    }
  }
  model ??= loadModel(device);
  model.catch(() => {
    model = null;
  });
  const current = await model;
  const voice = await style(supertonicVoice(request.voice).id);
  const language = supertonicLanguage(request.language).id;
  const sampleRate = current.config.ae.sample_rate;
  const parts: Float32Array[] = [];
  for (const [index, text] of chunks(request.text).entries()) {
    if (index > 0) parts.push(new Float32Array(Math.floor(PAUSE_SECONDS * sampleRate)));
    parts.push(await speakChunk(current, text, language, voice, request.speed, checkpoint));
  }
  const samples = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    samples.set(part, offset);
    offset += part.length;
  }
  return encodeWav(samples, sampleRate);
}

serveVoiceRequests(async (request, checkpoint) => {
  try {
    return await speak(request, checkpoint);
  } catch (error) {
    if (useCpu || request.acceleration === "cpu" || !shouldRetryOnCpu(error)) {
      throw error;
    }
    // WebGPU is missing or failed on this machine: fall back to the CPU for the rest of the session.
    useCpu = true;
    return speak(request, checkpoint);
  }
});
