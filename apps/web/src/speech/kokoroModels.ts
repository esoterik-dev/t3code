import type { InteractiveVoiceOutput } from "@t3tools/contracts";

import { cacheUrl } from "./browserModelCache";

export type KokoroOutput = Extract<InteractiveVoiceOutput, "kokoro" | "kokoro-fp32">;
export const isKokoroOutput = (output: InteractiveVoiceOutput): output is KokoroOutput =>
  output === "kokoro" || output === "kokoro-fp32";

const KOKORO_OUTPUTS = ["kokoro", "kokoro-fp32"] as const satisfies readonly KokoroOutput[];

export const KOKORO_MODELS: Record<KokoroOutput, { name: string; file: string; size: number }> = {
  kokoro: { name: "Kokoro 82M INT8", file: "onnx/model_quantized.onnx", size: 92_361_116 },
  "kokoro-fp32": { name: "Kokoro 82M FP32", file: "onnx/model.onnx", size: 325_532_232 },
};

// These cache names and keys are where Transformers.js and kokoro-js look for files, so
// models downloaded here load offline exactly as if Voice Chat had fetched them itself.
const REPO_URL = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/";
const MODEL_CACHE = "transformers-cache";
const VOICE_CACHE = "kokoro-voices";
const SHARED_FILES = ["config.json", "tokenizer.json", "tokenizer_config.json"];
const voiceFile = (voice: string) => `voices/${voice}.bin`;

/** The voices kokoro-js 1.2 ships, all English. Grades are Kokoro's own quality ratings. */
export const KOKORO_VOICES = [
  { id: "af_heart", name: "Heart", accent: "American", gender: "Female", grade: "A" },
  { id: "af_bella", name: "Bella", accent: "American", gender: "Female", grade: "A-" },
  { id: "af_nicole", name: "Nicole", accent: "American", gender: "Female", grade: "B-" },
  { id: "af_aoede", name: "Aoede", accent: "American", gender: "Female", grade: "C+" },
  { id: "af_kore", name: "Kore", accent: "American", gender: "Female", grade: "C+" },
  { id: "af_sarah", name: "Sarah", accent: "American", gender: "Female", grade: "C+" },
  { id: "af_alloy", name: "Alloy", accent: "American", gender: "Female", grade: "C" },
  { id: "af_nova", name: "Nova", accent: "American", gender: "Female", grade: "C" },
  { id: "af_sky", name: "Sky", accent: "American", gender: "Female", grade: "C-" },
  { id: "af_jessica", name: "Jessica", accent: "American", gender: "Female", grade: "D" },
  { id: "af_river", name: "River", accent: "American", gender: "Female", grade: "D" },
  { id: "am_fenrir", name: "Fenrir", accent: "American", gender: "Male", grade: "C+" },
  { id: "am_michael", name: "Michael", accent: "American", gender: "Male", grade: "C+" },
  { id: "am_puck", name: "Puck", accent: "American", gender: "Male", grade: "C+" },
  { id: "am_echo", name: "Echo", accent: "American", gender: "Male", grade: "D" },
  { id: "am_eric", name: "Eric", accent: "American", gender: "Male", grade: "D" },
  { id: "am_liam", name: "Liam", accent: "American", gender: "Male", grade: "D" },
  { id: "am_onyx", name: "Onyx", accent: "American", gender: "Male", grade: "D" },
  { id: "am_santa", name: "Santa", accent: "American", gender: "Male", grade: "D-" },
  { id: "am_adam", name: "Adam", accent: "American", gender: "Male", grade: "F+" },
  { id: "bf_emma", name: "Emma", accent: "British", gender: "Female", grade: "B-" },
  { id: "bf_isabella", name: "Isabella", accent: "British", gender: "Female", grade: "C" },
  { id: "bf_alice", name: "Alice", accent: "British", gender: "Female", grade: "D" },
  { id: "bf_lily", name: "Lily", accent: "British", gender: "Female", grade: "D" },
  { id: "bm_george", name: "George", accent: "British", gender: "Male", grade: "C" },
  { id: "bm_fable", name: "Fable", accent: "British", gender: "Male", grade: "C" },
  { id: "bm_lewis", name: "Lewis", accent: "British", gender: "Male", grade: "D+" },
  { id: "bm_daniel", name: "Daniel", accent: "British", gender: "Male", grade: "D" },
] as const;
export type KokoroVoice = (typeof KOKORO_VOICES)[number];
export const kokoroVoice = (id: string): KokoroVoice =>
  KOKORO_VOICES.find((voice) => voice.id === id) ?? KOKORO_VOICES[0];

const fileUrl = (file: string) => `${REPO_URL}${file}`;

export async function listKokoroDownloads(): Promise<ReadonlySet<KokoroOutput>> {
  const found = new Set<KokoroOutput>();
  if (typeof caches === "undefined") return found;
  const cache = await caches.open(MODEL_CACHE);
  for (const output of KOKORO_OUTPUTS) {
    if (await cache.match(fileUrl(KOKORO_MODELS[output].file))) found.add(output);
  }
  return found;
}

const cacheFile = (
  cache: Cache,
  file: string,
  signal: AbortSignal,
  onBytes?: (loaded: number) => void,
) => cacheUrl(cache, fileUrl(file), signal, onBytes);

/** Downloads a Kokoro model and the files it needs to speak, reporting 0–100 progress. */
export async function downloadKokoroModel(
  output: KokoroOutput,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
  voice = "af_heart",
) {
  const modelCache = await caches.open(MODEL_CACHE);
  for (const file of SHARED_FILES) await cacheFile(modelCache, file, signal);
  await cacheFile(await caches.open(VOICE_CACHE), voiceFile(kokoroVoice(voice).id), signal);
  const { file, size } = KOKORO_MODELS[output];
  await cacheFile(modelCache, file, signal, (loaded) =>
    onProgress(Math.min(99, Math.floor((loaded / size) * 100))),
  );
  onProgress(100);
}

/** Deletes a Kokoro model; the shared files go too once no Kokoro model is left. */
export async function deleteKokoroModel(output: KokoroOutput) {
  const modelCache = await caches.open(MODEL_CACHE);
  await modelCache.delete(fileUrl(KOKORO_MODELS[output].file));
  if ((await listKokoroDownloads()).size > 0) return;
  await Promise.all(SHARED_FILES.map((file) => modelCache.delete(fileUrl(file))));
  await caches.delete(VOICE_CACHE);
}
