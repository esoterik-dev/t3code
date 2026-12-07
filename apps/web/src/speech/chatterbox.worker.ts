import {
  AutoProcessor,
  ChatterboxModel,
  InterruptableStoppingCriteria,
  Tensor,
  env,
  type Processor,
} from "@huggingface/transformers";
import moduleUrl from "ort-asyncify-module?url";
import wasmUrl from "ort-asyncify-wasm?url";

import {
  decodeWav,
  encodeWav,
  fetchCached,
  resampleLinear,
  timeStretch,
} from "./browserModelCache";
import {
  CHATTERBOX_CUSTOM_VOICE_URL,
  CHATTERBOX_DEFAULT_VOICE,
  CHATTERBOX_DTYPE,
  CHATTERBOX_MAX_VOICE_SECONDS,
  CHATTERBOX_MODEL_ID,
  CHATTERBOX_SAMPLE_RATE,
  CHATTERBOX_VOICE_CACHE,
  CHATTERBOX_VOICE_CHANNEL,
} from "./chatterbox";
import { serveVoiceRequests, shouldRetryOnCpu, voiceSetupError } from "./voiceWorkerProtocol";

// Transformers.js points ONNX Runtime at a CDN by default; serve the runtime from the app so
// Voice Chat works offline once the model is downloaded.
env.allowLocalModels = false;
// The WASM cache copies the runtime's loader into a blob: URL and imports that, which fails in
// the desktop app: Chromium refuses to import a blob made under its custom t3code:// scheme.
// The loader ships with the app, so importing it from its own URL loses nothing offline.
env.useWasmCache = false;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = {
    mjs: new URL(moduleUrl, self.location.href).href,
    wasm: new URL(wasmUrl, self.location.href).href,
  };
}

type Device = "webgpu" | "wasm";
type Speaker = Awaited<ReturnType<ChatterboxModel["encode_speech"]>>;

let loaded: Promise<{ device: Device; processor: Processor; model: ChatterboxModel }> | null = null;
let useCpu = false;
const speakers = new Map<string, Promise<Speaker>>();
let stopping: InterruptableStoppingCriteria | null = null;
new BroadcastChannel(CHATTERBOX_VOICE_CHANNEL).onmessage = () => speakers.delete("custom");

async function load(device: Device) {
  const [processor, model] = await Promise.all([
    AutoProcessor.from_pretrained(CHATTERBOX_MODEL_ID),
    ChatterboxModel.from_pretrained(CHATTERBOX_MODEL_ID, { dtype: CHATTERBOX_DTYPE, device }),
  ]);
  return { device, processor, model: model as ChatterboxModel };
}

async function voiceSamples(voice: string): Promise<Float32Array> {
  let response: Response | undefined;
  if (voice === "custom") {
    response = await (await caches.open(CHATTERBOX_VOICE_CACHE)).match(CHATTERBOX_CUSTOM_VOICE_URL);
    if (!response) throw voiceSetupError("Add your voice recording in Settings → Voice first.");
  } else {
    response = await fetchCached(CHATTERBOX_VOICE_CACHE, CHATTERBOX_DEFAULT_VOICE.url);
  }
  const { samples, sampleRate } = decodeWav(await response.arrayBuffer());
  const resampled = resampleLinear(samples, sampleRate, CHATTERBOX_SAMPLE_RATE);
  return resampled.slice(0, CHATTERBOX_MAX_VOICE_SECONDS * CHATTERBOX_SAMPLE_RATE);
}

/** The speech encoder runs once per voice, not once per sentence. */
function speaker(model: ChatterboxModel, voice: string) {
  let encoded = speakers.get(voice);
  if (!encoded) {
    encoded = voiceSamples(voice).then((samples) =>
      model.encode_speech(new Tensor("float32", samples, [1, samples.length])),
    );
    encoded.catch(() => speakers.delete(voice));
    speakers.set(voice, encoded);
  }
  return encoded;
}

/**
 * Chatterbox speaks about 25 speech tokens a second and stops on its own at the end of the
 * text, so the limit only guards against a runaway generation.
 */
const maxNewTokens = (text: string) =>
  Math.round(Math.min(1_000, Math.max(120, (text.length / 13) * 25 * 1.6 + 40)));

async function speak(
  request: { text: string; acceleration: string; voice: string; speed: number },
  checkpoint: () => void,
): Promise<Blob> {
  const device: Device = !useCpu && request.acceleration === "gpu" ? "webgpu" : "wasm";
  if (loaded && (await loaded).device !== device) {
    await (await loaded).model.dispose();
    loaded = null;
    speakers.clear();
  }
  loaded ??= load(device);
  loaded.catch(() => {
    loaded = null;
  });
  const { processor, model } = await loaded;
  const voice = await speaker(model, request.voice === "custom" ? "custom" : "default");
  checkpoint();
  const text = request.text.replace(/\s+/g, " ").trim();
  const inputs = (await processor(text)) as { input_ids: Tensor; attention_mask: Tensor };
  stopping = new InterruptableStoppingCriteria();
  try {
    const waveform = (await model.generate({
      input_ids: inputs.input_ids,
      attention_mask: inputs.attention_mask,
      ...voice,
      max_new_tokens: maxNewTokens(text),
      stopping_criteria: stopping,
    } as Parameters<ChatterboxModel["generate"]>[0])) as Tensor;
    checkpoint();
    // Chatterbox has no speed control of its own, so the speech is stretched afterwards.
    const samples = timeStretch(
      waveform.data as Float32Array,
      request.speed,
      CHATTERBOX_SAMPLE_RATE,
    );
    return encodeWav(samples, CHATTERBOX_SAMPLE_RATE);
  } finally {
    stopping = null;
  }
}

serveVoiceRequests(
  async (request, checkpoint) => {
    try {
      return await speak(request, checkpoint);
    } catch (error) {
      if (useCpu || request.acceleration === "cpu" || !shouldRetryOnCpu(error)) {
        throw error;
      }
      // WebGPU is missing or failed on this machine: use the CPU for the rest of the session.
      useCpu = true;
      return speak(request, checkpoint);
    }
  },
  () => stopping?.interrupt(),
);
