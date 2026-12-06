import type { PreparedVoiceTranscription } from "@t3tools/client-runtime/voice-input";
import type { SpeechStreamText } from "@t3tools/contracts";

/** Batch-only recognizers preview short phrases. The original recording supplies the final draft. */
export function createBatchVoicePreview(
  transcribe: PreparedVoiceTranscription["transcribe"],
  signal: AbortSignal,
  recording: () => boolean,
  onText: (text: SpeechStreamText) => void,
) {
  let pending: Promise<void> | null = null;
  let parts: Float32Array<ArrayBuffer>[] = [];
  let samples = 0;
  let transcript = "";
  let failed = false;
  return {
    feed(chunk: Float32Array<ArrayBuffer>) {
      if (failed || !recording()) return;
      // The capture worklet supplies mono 16 kHz PCM. Leave idle room tone out of preview requests.
      if (!samples && !chunk.some((sample) => Math.abs(sample) > 0.01)) return;
      parts.push(chunk);
      samples += chunk.length;
      if (samples < 24_000 || pending) return;
      const uri = URL.createObjectURL(new Blob(parts, { type: "application/octet-stream" }));
      parts = [];
      samples = 0;
      pending = transcribe(uri, { signal })
        .then((text) => {
          if (!recording() || !text.trim()) return;
          transcript = transcript ? transcript + " " + text.trim() : text.trim();
          onText({ committed: "", tentative: transcript });
        })
        .catch(() => {
          failed = true;
        })
        .finally(() => {
          URL.revokeObjectURL(uri);
          pending = null;
        });
    },
    // Some local engines accept only one operation at a time.
    settle: () => pending,
  };
}
