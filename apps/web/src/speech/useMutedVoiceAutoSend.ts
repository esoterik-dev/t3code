import { useEffect, useState } from "react";

import { useStableCallback } from "../hooks/useStableCallback";

/**
 * Sends a Voice Chat draft that was kept when the microphone was muted. A muted microphone
 * hears only silence, so the usual pause countdown starts at once. Editing the draft by hand
 * cancels it, so a message the user is still typing is never sent for them.
 */
export function useMutedVoiceAutoSend(input: {
  readonly enabled: boolean;
  readonly silenceSeconds: number;
  readonly draft: string;
  readonly onDue: () => void;
  readonly onEdited: () => void;
}): number | null {
  const { enabled, silenceSeconds } = input;
  const readDraft = useStableCallback(() => input.draft);
  const onDue = useStableCallback(input.onDue);
  const onEdited = useStableCallback(input.onEdited);
  const [remaining, setRemaining] = useState<number | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- runs the countdown for as long as the muted draft is waiting
  useEffect(() => {
    if (!enabled) return;
    const draft = readDraft();
    const startedAt = performance.now();
    let previous: number | null = null;
    const timer = window.setInterval(() => {
      if (readDraft() !== draft) {
        window.clearInterval(timer);
        onEdited();
        return;
      }
      const left = silenceSeconds * 1_000 - (performance.now() - startedAt);
      if (left <= 0) {
        window.clearInterval(timer);
        onDue();
        return;
      }
      const next = Math.ceil(left / 1_000);
      if (next !== previous) {
        previous = next;
        setRemaining(next);
      }
    }, 50);
    return () => {
      window.clearInterval(timer);
      setRemaining(null);
    };
  }, [enabled, silenceSeconds, readDraft, onDue, onEdited]);

  return enabled ? remaining : null;
}
