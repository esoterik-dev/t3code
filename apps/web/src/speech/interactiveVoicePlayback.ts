import type { InteractiveVoiceAcceleration, InteractiveVoiceOutput } from "@t3tools/contracts";
import type { KokoroRequest, KokoroResult } from "./kokoro.worker";

export function createVoicePlayer(
  output: InteractiveVoiceOutput,
  acceleration: InteractiveVoiceAcceleration,
) {
  // Resume in the Start button gesture so later streamed replies can play in a browser.
  const context = output === "system" ? null : new AudioContext();
  if (context) void context.resume().catch(() => undefined);
  else window.speechSynthesis?.getVoices();
  let worker: Worker | null = null;
  return {
    close() {
      worker?.terminate();
      worker = null;
      if (context) void context.close().catch(() => undefined);
    },
    async play(text: string, signal: AbortSignal) {
      signal.throwIfAborted();
      if (!context || output === "system") return playSystemVoice(text, signal);
      worker ??= new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
      const engine = worker;
      const blob = await new Promise<Blob>((resolve, reject) => {
        const abort = () => {
          engine.terminate();
          worker = null;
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
          worker = null;
          reject(new Error(event.message));
        };
        engine.postMessage({ text, output, acceleration } satisfies KokoroRequest, []);
      });
      signal.throwIfAborted();
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      signal.throwIfAborted();
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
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

async function playSystemVoice(text: string, signal: AbortSignal) {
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
