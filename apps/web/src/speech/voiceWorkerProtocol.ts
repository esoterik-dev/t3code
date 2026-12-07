import type { InteractiveVoiceAcceleration } from "@t3tools/contracts";

/**
 * Messages for the Supertonic and Chatterbox workers. A worker keeps its model loaded between
 * replies, so an abandoned request is cancelled rather than the worker being terminated.
 */
export type VoiceWorkerRequest =
  | {
      readonly type: "speak";
      readonly id: number;
      readonly text: string;
      readonly acceleration: InteractiveVoiceAcceleration;
      readonly speed: number;
      readonly voice: string;
      readonly language: string;
    }
  | { readonly type: "cancel"; readonly id: number };

export type VoiceWorkerResult =
  | { readonly id: number; readonly audio: Blob }
  | { readonly id: number; readonly error: string }
  | { readonly id: number; readonly cancelled: true };

const CANCELLED = "VoiceRequestCancelled";
const SETUP = "VoiceSetupError";

const voiceRequestCancelled = () =>
  Object.assign(new Error("Speech was cancelled"), { name: CANCELLED });

/** A problem the user fixes in Settings, which switching from GPU to CPU would not help. */
export const voiceSetupError = (message: string) =>
  Object.assign(new Error(message), { name: SETUP });

/** Whether a failure on the GPU is worth retrying on the CPU. */
export const shouldRetryOnCpu = (error: unknown) =>
  !(error instanceof Error && (error.name === CANCELLED || error.name === SETUP));

/**
 * Runs speak requests one at a time, newest work last, and lets a cancel skip a queued request
 * or stop a running one at its next checkpoint.
 */
export function serveVoiceRequests(
  speak: (
    request: Extract<VoiceWorkerRequest, { type: "speak" }>,
    checkpoint: () => void,
  ) => Promise<Blob>,
  onCancelRunning?: () => void,
) {
  const cancelled = new Set<number>();
  let running: number | null = null;
  let queue = Promise.resolve();
  self.onmessage = ({ data }: MessageEvent<VoiceWorkerRequest>) => {
    if (data.type === "cancel") {
      cancelled.add(data.id);
      if (running === data.id) onCancelRunning?.();
      return;
    }
    queue = queue.then(async () => {
      let result: VoiceWorkerResult;
      const checkpoint = () => {
        if (cancelled.has(data.id)) throw voiceRequestCancelled();
      };
      try {
        checkpoint();
        running = data.id;
        result = { id: data.id, audio: await speak(data, checkpoint) };
      } catch (error) {
        result = cancelled.has(data.id)
          ? { id: data.id, cancelled: true }
          : { id: data.id, error: error instanceof Error ? error.message : String(error) };
      } finally {
        running = null;
        cancelled.delete(data.id);
      }
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- A worker takes no target origin.
      self.postMessage(result);
    });
  };
}
