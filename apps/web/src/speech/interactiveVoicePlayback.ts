import type {
  ClientSettings,
  InteractiveVoiceAcceleration,
  InteractiveVoiceOutput,
} from "@t3tools/contracts";
import { msg } from "gt-react";

import type { KokoroRequest, KokoroResult } from "./kokoro.worker";
import { m } from "../i18n/messages";
import { requestServerSpeech, type SpeechServerConfig } from "./speechServer";
import type { VoiceWorkerRequest, VoiceWorkerResult } from "./voiceWorkerProtocol";

/** Everything a player needs to speak a reply, read fresh for every sentence. */
export interface VoiceOutputSettings {
  readonly output: InteractiveVoiceOutput;
  readonly acceleration: InteractiveVoiceAcceleration;
  readonly speed: number;
  readonly kokoroVoice: string;
  readonly supertonicVoice: string;
  readonly supertonicLanguage: string;
  readonly chatterboxVoice: string;
  readonly server: SpeechServerConfig;
}

export const voiceOutputSettings = (settings: ClientSettings): VoiceOutputSettings => ({
  output: settings.interactiveVoiceOutput,
  acceleration: settings.interactiveVoiceAcceleration,
  speed: settings.interactiveVoiceSpeed,
  kokoroVoice: settings.interactiveVoiceKokoroVoice,
  supertonicVoice: settings.interactiveVoiceSupertonicVoice,
  supertonicLanguage: settings.interactiveVoiceSupertonicLanguage,
  chatterboxVoice: settings.interactiveVoiceChatterboxVoice,
  server: {
    url: settings.interactiveVoiceServerUrl,
    model: settings.interactiveVoiceServerModel,
    voice: settings.interactiveVoiceServerVoice,
    apiKey: settings.interactiveVoiceServerApiKey,
  },
});

type WorkerEngine = "supertonic" | "chatterbox";
const createEngineWorker = (engine: WorkerEngine) =>
  engine === "supertonic"
    ? new Worker(new URL("./supertonic.worker.ts", import.meta.url), { type: "module" })
    : new Worker(new URL("./chatterbox.worker.ts", import.meta.url), { type: "module" });

/**
 * Speaks text with the configured voice output. Create it in a user gesture (such as the
 * Start button) so the browser lets later replies play. Workers stay loaded between sentences.
 */
export function createVoicePlayer() {
  const context = new AudioContext();
  void context.resume().catch(() => undefined);
  window.speechSynthesis?.getVoices();
  // Every reply passes through the analyser, so the orb can follow the voice it hears.
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  analyser.connect(context.destination);
  const samples = new Float32Array(analyser.fftSize);
  let systemVoiceSpeaking = false;
  let kokoro: Worker | null = null;
  const workers = new Map<WorkerEngine, Worker>();
  const pending = new Map<number, (result: VoiceWorkerResult) => void>();
  let nextId = 0;

  function engineWorker(engine: WorkerEngine) {
    let worker = workers.get(engine);
    if (!worker) {
      const created = createEngineWorker(engine);
      created.onmessage = ({ data }: MessageEvent<VoiceWorkerResult>) => {
        pending.get(data.id)?.(data);
        pending.delete(data.id);
      };
      created.onerror = (event) => {
        // A crashed worker loses its model; fail its requests and start fresh next time.
        created.terminate();
        workers.delete(engine);
        const error = event.message || m(msg("The voice model stopped unexpectedly."));
        for (const [id, settle] of pending) settle({ id, error });
        pending.clear();
      };
      workers.set(engine, created);
      worker = created;
    }
    return worker;
  }

  async function synthesizeInWorker(
    engine: WorkerEngine,
    request: Omit<Extract<VoiceWorkerRequest, { type: "speak" }>, "type" | "id">,
    signal: AbortSignal,
  ): Promise<Blob> {
    const worker = engineWorker(engine);
    const id = ++nextId;
    return new Promise<Blob>((resolve, reject) => {
      const abort = () => {
        pending.delete(id);
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker takes no target origin.
        worker.postMessage({ type: "cancel", id } satisfies VoiceWorkerRequest);
        reject(signal.reason);
      };
      signal.addEventListener("abort", abort, { once: true });
      pending.set(id, (result) => {
        signal.removeEventListener("abort", abort);
        if ("audio" in result) resolve(result.audio);
        else if ("error" in result) reject(new Error(result.error));
        else reject(signal.reason ?? new Error("Speech was cancelled"));
      });
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker takes no target origin.
      worker.postMessage({ type: "speak", id, ...request } satisfies VoiceWorkerRequest);
    });
  }

  async function synthesizeWithKokoro(
    text: string,
    settings: VoiceOutputSettings,
    signal: AbortSignal,
  ): Promise<Blob> {
    kokoro ??= new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
    const engine = kokoro;
    return new Promise<Blob>((resolve, reject) => {
      // kokoro-js cannot stop a generation, so an abandoned one ends with its worker.
      const abort = () => {
        engine.terminate();
        kokoro = null;
        reject(signal.reason);
      };
      signal.addEventListener("abort", abort, { once: true });
      engine.onmessage = ({ data }: MessageEvent<KokoroResult>) => {
        signal.removeEventListener("abort", abort);
        if ("error" in data) reject(new Error(data.error));
        else resolve(data.audio);
      };
      engine.onerror = (event) => {
        signal.removeEventListener("abort", abort);
        engine.terminate();
        kokoro = null;
        reject(new Error(event.message));
      };
      engine.postMessage(
        {
          text,
          output: settings.output === "kokoro-fp32" ? "kokoro-fp32" : "kokoro",
          acceleration: settings.acceleration,
          speed: settings.speed,
          voice: settings.kokoroVoice,
        } satisfies KokoroRequest,
        [],
      );
    });
  }

  async function synthesize(
    text: string,
    settings: VoiceOutputSettings,
    signal: AbortSignal,
  ): Promise<ArrayBuffer> {
    switch (settings.output) {
      case "server":
        return requestServerSpeech(settings.server, text, settings.speed, signal);
      case "supertonic":
      case "chatterbox": {
        const audio = await synthesizeInWorker(
          settings.output,
          {
            text,
            acceleration: settings.acceleration,
            speed: settings.speed,
            voice:
              settings.output === "supertonic"
                ? settings.supertonicVoice
                : settings.chatterboxVoice,
            language: settings.supertonicLanguage,
          },
          signal,
        );
        return audio.arrayBuffer();
      }
      default:
        return (await synthesizeWithKokoro(text, settings, signal)).arrayBuffer();
    }
  }

  return {
    /**
     * The loudness of the reply being heard, from 0 to 1, on the microphone meter's scale.
     * The system voice plays outside the page, so while it speaks this returns null.
     */
    outputLevel(): number | null {
      if (systemVoiceSpeaking) return null;
      analyser.getFloatTimeDomainData(samples);
      let energy = 0;
      for (const sample of samples) energy += sample * sample;
      return Math.min(1, Math.sqrt(energy / samples.length) * 4);
    },
    close() {
      kokoro?.terminate();
      kokoro = null;
      for (const worker of workers.values()) worker.terminate();
      workers.clear();
      pending.clear();
      void context.close().catch(() => undefined);
    },
    async play(
      text: string,
      signal: AbortSignal,
      settings: VoiceOutputSettings,
      {
        onStart,
      }: {
        /** Runs just before audio is heard, after any speech synthesis has finished. */
        onStart?: () => void;
      } = {},
    ) {
      signal.throwIfAborted();
      if (settings.output === "system") {
        systemVoiceSpeaking = true;
        try {
          return await playSystemVoice(text, signal, settings.speed, onStart);
        } finally {
          systemVoiceSpeaking = false;
        }
      }
      const encoded = await synthesize(text, settings, signal);
      signal.throwIfAborted();
      let buffer: AudioBuffer;
      try {
        buffer = await context.decodeAudioData(encoded);
      } catch {
        throw new Error(
          settings.output === "server"
            ? "The speech server sent audio this app cannot play. Use a server that returns WAV."
            : "The voice model produced audio this app cannot play.",
        );
      }
      signal.throwIfAborted();
      onStart?.();
      signal.throwIfAborted();
      if (context.state === "suspended") await context.resume().catch(() => undefined);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser);
      await new Promise<void>((resolve) => {
        const abort = () => source.stop();
        source.onended = () => {
          signal.removeEventListener("abort", abort);
          source.disconnect();
          resolve();
        };
        signal.addEventListener("abort", abort, { once: true });
        source.start();
      });
    },
  };
}

export type VoicePlayer = ReturnType<typeof createVoicePlayer>;

async function playSystemVoice(
  text: string,
  signal: AbortSignal,
  speed: number,
  onStart?: () => void,
) {
  const synthesis = window.speechSynthesis;
  if (!synthesis) throw new Error("System speech is unavailable");
  if (synthesis.getVoices().length === 0) {
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timeout);
        synthesis.removeEventListener("voiceschanged", finish);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const timeout = window.setTimeout(finish, 1_000);
      synthesis.addEventListener("voiceschanged", finish, { once: true });
      signal.addEventListener("abort", finish, { once: true });
    });
    signal.throwIfAborted();
  }
  const local = synthesis.getVoices().filter((voice) => voice.localService);
  const language = document.documentElement.lang || navigator.language;
  const voice =
    local.find((candidate) => candidate.lang === language) ??
    local.find((candidate) => candidate.lang.split("-")[0] === language.split("-")[0]) ??
    local.find((candidate) => candidate.default) ??
    local[0];
  if (!voice) throw new Error("No System speech voice is available");
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = speed;
  onStart?.();
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => {
      finish();
      synthesis.cancel();
    };
    signal.addEventListener("abort", abort, { once: true });
    utterance.onend = () => finish();
    utterance.onerror = () => finish(new Error("System speech playback failed"));
    synthesis.speak(utterance);
  });
}
