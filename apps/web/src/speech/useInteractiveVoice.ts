import type { InteractiveVoiceAcceleration, InteractiveVoiceOutput } from "@t3tools/contracts";
import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "../hooks/useStableCallback";
import { createVoicePlayer } from "./interactiveVoicePlayback";

export function useInteractiveVoice(input: {
  enabled: boolean;
  microphoneMuted: boolean;
  speakerMuted: boolean;
  canListen: boolean;
  phase: VoiceInputState["phase"];
  secondsRemaining: number | null;
  output: InteractiveVoiceOutput;
  acceleration: InteractiveVoiceAcceleration;
  start: () => Promise<unknown>;
  cancel: () => void;
  onPlaybackError: () => void;
}) {
  const { enabled, microphoneMuted, canListen, phase, secondsRemaining } = input;
  const start = useStableCallback(input.start);
  const cancel = useStableCallback(input.cancel);
  const [speaking, setSpeaking] = useState(false);
  const player = useRef<ReturnType<typeof createVoicePlayer> | null>(null);
  const queue = useRef<string[]>([]);
  const current = useRef<AbortController | null>(null);

  const stopPlayback = useStableCallback(() => {
    queue.current = [];
    current.current?.abort();
    current.current = null;
    setSpeaking(false);
  });
  const begin = useStableCallback(() => {
    stopPlayback();
    player.current?.close();
    player.current = createVoicePlayer(input.output, input.acceleration);
  });
  const close = useStableCallback(() => {
    stopPlayback();
    player.current?.close();
    player.current = null;
  });

  const playQueued = useStableCallback(async () => {
    const activePlayer = player.current;
    if (!activePlayer || !enabled || input.speakerMuted || current.current || !queue.current.length)
      return;
    if (phase === "transcribing" || phase === "post-processing" || secondsRemaining !== null)
      return;
    const controller = new AbortController();
    current.current = controller;
    if (phase === "recording" || phase === "preparing") cancel();
    setSpeaking(true);
    try {
      while (!controller.signal.aborted && queue.current.length) {
        await activePlayer.play(queue.current.shift()!, controller.signal);
      }
    } catch {
      if (!controller.signal.aborted) {
        queue.current = [];
        input.onPlaybackError();
      }
    } finally {
      if (current.current === controller) {
        current.current = null;
        setSpeaking(false);
      }
    }
  });
  const enqueue = useStableCallback((text: string) => {
    if (!enabled || input.speakerMuted) return;
    queue.current.push(text);
    void playQueued();
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- close the player and its inference worker when the thread loses its voice session
  useEffect(() => {
    if (enabled) return close;
  }, [enabled, close]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drain replies held while an utterance was finishing transcription
  useEffect(() => {
    if (phase === "idle" || (phase === "recording" && secondsRemaining === null)) void playQueued();
  }, [phase, secondsRemaining, playQueued]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reopen the microphone after the agent and audio player finish their turn
  useEffect(() => {
    if (!enabled || microphoneMuted || !canListen || speaking || phase !== "idle") return;
    const timer = window.setTimeout(() => {
      if (!current.current && !queue.current.length) void start();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [enabled, microphoneMuted, canListen, speaking, phase, start]);

  return { begin, speaking, stopPlayback, enqueue };
}
