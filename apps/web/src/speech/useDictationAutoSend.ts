import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { useEffect, useState } from "react";

import { useStableCallback } from "../hooks/useStableCallback";
import { createDictationSilence } from "./dictationSilence";

export function useDictationAutoSend(input: {
  readonly enabled: boolean;
  readonly silenceSeconds: number;
  readonly phase: VoiceInputState["phase"];
  readonly startedAt: number | null;
  readonly level: number;
  readonly recognizedSpeech: boolean;
  readonly onSilence: () => void;
}): number | null {
  const { silenceSeconds, startedAt } = input;
  const recording = input.enabled && input.phase === "recording" && startedAt !== null;
  const readLevel = useStableCallback(() => input.level);
  const hasRecognizedSpeech = useStableCallback(() => input.recognizedSpeech);
  const onSilence = useStableCallback(input.onSilence);
  const [progress, setProgress] = useState<{ startedAt: number; remaining: number } | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- samples the live microphone meter for the lifetime of this recording
  useEffect(() => {
    if (!recording) return;
    const silence = createDictationSilence(silenceSeconds);
    let previous: number | null = null;
    const timer = window.setInterval(() => {
      const now = performance.now();
      silence.observe(readLevel(), now);
      if (hasRecognizedSpeech()) silence.confirmSpeech(now);
      const next = silence.evaluate(now);
      const remaining = next.kind === "counting" ? next.remainingSeconds : null;
      if (remaining !== previous) {
        previous = remaining;
        setProgress(remaining === null ? null : { startedAt, remaining });
      }
      if (next.kind === "due") {
        window.clearInterval(timer);
        onSilence();
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [recording, startedAt, silenceSeconds, readLevel, hasRecognizedSpeech, onSilence]);

  return recording && progress?.startedAt === startedAt ? progress.remaining : null;
}
