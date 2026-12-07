import { encodeWav } from "./browserModelCache";
import {
  CHATTERBOX_CUSTOM_VOICE_URL,
  CHATTERBOX_MAX_VOICE_SECONDS,
  CHATTERBOX_SAMPLE_RATE,
  CHATTERBOX_VOICE_CACHE,
  CHATTERBOX_VOICE_CHANNEL,
} from "./chatterbox";

function announceVoiceChange() {
  const channel = new BroadcastChannel(CHATTERBOX_VOICE_CHANNEL);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel is scoped to the origin
  channel.postMessage("changed");
  channel.close();
}

/** Recordings shorter than this give Chatterbox too little to copy the voice from. */
const MIN_VOICE_SECONDS = 3;

export interface ChatterboxCustomVoice {
  readonly name: string;
  readonly seconds: number;
}

/**
 * Saves a recording as the user's own Chatterbox voice. Any format the browser can decode
 * works; it is stored as 24 kHz mono WAV, trimmed to the length the model uses.
 */
export async function saveChatterboxVoice(file: File): Promise<ChatterboxCustomVoice> {
  const context = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error(`${file.name} is not an audio file this app can read.`);
  } finally {
    void context.close().catch(() => undefined);
  }
  if (decoded.duration < MIN_VOICE_SECONDS) {
    throw new Error(`Use a recording of at least ${MIN_VOICE_SECONDS} seconds of clear speech.`);
  }
  const seconds = Math.min(decoded.duration, CHATTERBOX_MAX_VOICE_SECONDS);
  const offline = new OfflineAudioContext(
    1,
    Math.ceil(seconds * CHATTERBOX_SAMPLE_RATE),
    CHATTERBOX_SAMPLE_RATE,
  );
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  const samples = rendered.getChannelData(0);
  // Bring quiet recordings up to a normal level; the encoder copes badly with near-silence.
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  if (peak > 0 && peak < 0.5) for (let i = 0; i < samples.length; i++) samples[i]! /= peak / 0.9;
  const voice = { name: file.name, seconds: Math.round(seconds * 10) / 10 };
  await (
    await caches.open(CHATTERBOX_VOICE_CACHE)
  ).put(
    CHATTERBOX_CUSTOM_VOICE_URL,
    new Response(encodeWav(samples, CHATTERBOX_SAMPLE_RATE), {
      headers: {
        "content-type": "audio/wav",
        "x-voice-name": encodeURIComponent(voice.name),
        "x-voice-seconds": String(voice.seconds),
      },
    }),
  );
  announceVoiceChange();
  return voice;
}

export async function readChatterboxVoice(): Promise<ChatterboxCustomVoice | null> {
  if (typeof caches === "undefined") return null;
  const stored = await (
    await caches.open(CHATTERBOX_VOICE_CACHE)
  ).match(CHATTERBOX_CUSTOM_VOICE_URL);
  if (!stored) return null;
  return {
    name: decodeURIComponent(stored.headers.get("x-voice-name") ?? "Recording"),
    seconds: Number(stored.headers.get("x-voice-seconds") ?? 0),
  };
}

export async function deleteChatterboxVoice(): Promise<void> {
  await (await caches.open(CHATTERBOX_VOICE_CACHE)).delete(CHATTERBOX_CUSTOM_VOICE_URL);
  announceVoiceChange();
}
