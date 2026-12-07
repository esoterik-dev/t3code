import type { InteractiveVoiceOutput } from "@t3tools/contracts";

import { cacheFiles, isUrlCached } from "./browserModelCache";
import {
  CHATTERBOX_DEFAULT_VOICE,
  CHATTERBOX_FILES,
  CHATTERBOX_SIZE,
  CHATTERBOX_VOICE_CACHE,
  TRANSFORMERS_CACHE,
} from "./chatterbox";
import {
  KOKORO_MODELS,
  deleteKokoroModel,
  downloadKokoroModel,
  isKokoroOutput,
  listKokoroDownloads,
} from "./kokoroModels";
import {
  SUPERTONIC_CACHE,
  SUPERTONIC_FILES,
  SUPERTONIC_SIZE,
  SUPERTONIC_VOICES,
  supertonicUrl,
  supertonicVoicePath,
} from "./supertonic";

/** Voice outputs that run a model in the browser and must be downloaded first. */
export type BrowserVoiceModel = Extract<
  InteractiveVoiceOutput,
  "kokoro" | "kokoro-fp32" | "supertonic" | "chatterbox"
>;

export const BROWSER_VOICE_MODELS = [
  "supertonic",
  "kokoro",
  "kokoro-fp32",
  "chatterbox",
] as const satisfies readonly BrowserVoiceModel[];

export const isBrowserVoiceModel = (output: InteractiveVoiceOutput): output is BrowserVoiceModel =>
  (BROWSER_VOICE_MODELS as readonly InteractiveVoiceOutput[]).includes(output);

export interface BrowserVoiceModelInfo {
  readonly name: string;
  readonly size: number;
  /** Languages it speaks, shown on its card. */
  readonly languages: string;
  /** What sets it apart, shown on its card. */
  readonly note: string;
}

export const BROWSER_VOICE_MODEL_INFO: Record<BrowserVoiceModel, BrowserVoiceModelInfo> = {
  supertonic: {
    name: "Supertonic 3",
    size: SUPERTONIC_SIZE,
    languages: "31 languages",
    note: "Fastest; natural voices",
  },
  kokoro: {
    name: KOKORO_MODELS.kokoro.name,
    size: KOKORO_MODELS.kokoro.size,
    languages: "English",
    note: "Smallest download",
  },
  "kokoro-fp32": {
    name: KOKORO_MODELS["kokoro-fp32"].name,
    size: KOKORO_MODELS["kokoro-fp32"].size,
    languages: "English",
    note: "Full-precision Kokoro",
  },
  chatterbox: {
    name: "Chatterbox Turbo",
    size: CHATTERBOX_SIZE,
    languages: "English",
    note: "Speaks in a voice you record; slowest",
  },
};

const supertonicFiles = () => [
  ...SUPERTONIC_FILES.map((file) => ({ url: supertonicUrl(file.path), size: file.size })),
  ...SUPERTONIC_VOICES.map((voice) => ({
    url: supertonicUrl(supertonicVoicePath(voice.id)),
    size: 292_000,
  })),
];

async function allCached(cacheName: string, urls: readonly string[]) {
  for (const url of urls) if (!(await isUrlCached(cacheName, url))) return false;
  return true;
}

export async function listBrowserVoiceDownloads(): Promise<ReadonlySet<BrowserVoiceModel>> {
  const found = new Set<BrowserVoiceModel>(await listKokoroDownloads());
  if (typeof caches === "undefined") return found;
  if (
    await allCached(
      SUPERTONIC_CACHE,
      supertonicFiles().map((file) => file.url),
    )
  ) {
    found.add("supertonic");
  }
  if (
    (await allCached(
      TRANSFORMERS_CACHE,
      CHATTERBOX_FILES.map((file) => file.url),
    )) &&
    (await isUrlCached(CHATTERBOX_VOICE_CACHE, CHATTERBOX_DEFAULT_VOICE.url))
  ) {
    found.add("chatterbox");
  }
  return found;
}

/** Downloads a model and everything it needs to speak offline, reporting 0–100 progress. */
export async function downloadBrowserVoiceModel(
  model: BrowserVoiceModel,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
  options: { readonly kokoroVoice?: string } = {},
): Promise<void> {
  if (isKokoroOutput(model)) {
    await downloadKokoroModel(model, onProgress, signal, options.kokoroVoice);
    return;
  }
  if (model === "supertonic") {
    await cacheFiles(SUPERTONIC_CACHE, supertonicFiles(), signal, onProgress);
  } else {
    await cacheFiles(CHATTERBOX_VOICE_CACHE, [CHATTERBOX_DEFAULT_VOICE], signal, () => undefined);
    await cacheFiles(TRANSFORMERS_CACHE, CHATTERBOX_FILES, signal, onProgress);
  }
  onProgress(100);
}

export async function deleteBrowserVoiceModel(model: BrowserVoiceModel): Promise<void> {
  if (isKokoroOutput(model)) return deleteKokoroModel(model);
  if (model === "supertonic") {
    await caches.delete(SUPERTONIC_CACHE);
    return;
  }
  const cache = await caches.open(TRANSFORMERS_CACHE);
  await Promise.all(CHATTERBOX_FILES.map((file) => cache.delete(file.url)));
  // The user's own recording stays, so downloading the model again keeps their voice.
  await (await caches.open(CHATTERBOX_VOICE_CACHE)).delete(CHATTERBOX_DEFAULT_VOICE.url);
}
