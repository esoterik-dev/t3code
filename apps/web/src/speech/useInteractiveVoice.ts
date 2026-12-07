import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "../hooks/useStableCallback";
import {
  createVoicePlayer,
  type VoiceOutputSettings,
  type VoicePlayer,
} from "./interactiveVoicePlayback";
import { monitorVoiceBargeIn } from "./voiceBargeIn";

const ACKNOWLEDGEMENTS = [
  "Got it.",
  "On it.",
  "Okay, working on it.",
  "Sure, one moment.",
  "Alright, let me look.",
  "Okay.",
];

export function useInteractiveVoice(input: {
  enabled: boolean;
  microphoneMuted: boolean;
  speakerMuted: boolean;
  canListen: boolean;
  /** Listening is allowed apart from the agent's turn still running. Used after an interruption. */
  canListenWhileRunning: boolean;
  /** A spoken reply is being prepared, such as a summary of the finished turn. */
  replyPending: boolean;
  /** The user has started talking into the open recording. */
  userSpeaking: boolean;
  /** The user's speech cancelled a reply that was being prepared, synthesized or read. */
  onInterrupt: () => void;
  /** Stop the reply and start listening when the user talks over it. */
  bargeIn: boolean;
  phase: VoiceInputState["phase"];
  secondsRemaining: number | null;
  /** Read for every sentence, so a voice changed in Settings applies to the next one. */
  voiceSettings: VoiceOutputSettings;
  start: () => Promise<unknown>;
  cancel: () => void;
  onPlaybackError: (error: unknown) => void;
}) {
  const { enabled, microphoneMuted, phase, secondsRemaining } = input;
  // After the user talks over a reply, the rest of that turn stays silent and the microphone
  // opens even if the agent is still working, so they can steer or queue a follow-up.
  const [interrupted, setInterrupted] = useState(false);
  const canListen = input.canListen || (interrupted && input.canListenWhileRunning);
  const start = useStableCallback(input.start);
  const cancel = useStableCallback(input.cancel);
  const onInterrupt = useStableCallback(input.onInterrupt);
  const readPhase = useStableCallback(() => input.phase);
  const [speaking, setSpeaking] = useState(false);
  const player = useRef<VoicePlayer | null>(null);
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
    player.current = createVoicePlayer();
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
    setSpeaking(true);
    try {
      while (!controller.signal.aborted && queue.current.length) {
        await activePlayer.play(queue.current.shift()!, controller.signal, input.voiceSettings, {
          // The microphone stays open while the reply is synthesized, so speech started before
          // the voice is heard still cancels it. It closes only once the audio actually plays.
          onStart: () => {
            const recorder = readPhase();
            if (recorder === "recording" || recorder === "preparing") cancel();
          },
        });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        queue.current = [];
        input.onPlaybackError(error);
      }
    } finally {
      if (current.current === controller) {
        current.current = null;
        setSpeaking(false);
      }
    }
  });
  const enqueue = useStableCallback((text: string) => {
    if (!enabled || input.speakerMuted || interrupted) return;
    queue.current.push(text);
    void playQueued();
  });

  // A short spoken cue confirms the message was sent before the agent's reply arrives.
  const lastAcknowledgement = useRef("");
  const acknowledge = useStableCallback(() => {
    const options = ACKNOWLEDGEMENTS.filter((phrase) => phrase !== lastAcknowledgement.current);
    const phrase = options[Math.floor(Math.random() * options.length)]!;
    lastAcknowledgement.current = phrase;
    // A new message ends any interruption, so the cue and the reply after it are read.
    setInterrupted(false);
    if (!enabled || input.speakerMuted) return;
    queue.current.push(phrase);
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

  // Talking into the open recording cancels a reply that is still being prepared or synthesized:
  // the reply is dropped and the utterance is transcribed and sent like any other.
  const interruptsReply = enabled && input.userSpeaking && (input.replyPending || speaking);
  // The user's next utterance ends the interruption, so the following reply is read.
  const endsInterruption =
    !interruptsReply && (!enabled || phase === "transcribing" || phase === "post-processing");
  if (interruptsReply && !interrupted) setInterrupted(true);
  else if (endsInterruption && interrupted) setInterrupted(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the user's speech cancels the reply pipeline
  useEffect(() => {
    if (!interruptsReply) return;
    stopPlayback();
    onInterrupt();
  }, [interruptsReply, stopPlayback, onInterrupt]);

  // While the recording is open it already hears the user, so only watch for talking over the
  // audio once the recording has closed for playback.
  const bargeIn =
    enabled &&
    input.bargeIn &&
    speaking &&
    !microphoneMuted &&
    !input.speakerMuted &&
    phase !== "recording" &&
    phase !== "preparing";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- watch the microphone while a reply plays so the user can talk over it
  useEffect(() => {
    if (!bargeIn) return;
    const controller = new AbortController();
    monitorVoiceBargeIn(() => {
      if (controller.signal.aborted) return;
      setInterrupted(true);
      stopPlayback();
    }, controller.signal);
    return () => controller.abort();
  }, [bargeIn, stopPlayback]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reopen the microphone after the agent and audio player finish their turn
  useEffect(() => {
    // The microphone also opens while a summary is prepared, so the user can talk over it.
    if (!enabled || microphoneMuted || !canListen || speaking || phase !== "idle") return;
    const timer = window.setTimeout(() => {
      if (!current.current && !queue.current.length) void start();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [enabled, microphoneMuted, canListen, speaking, phase, start]);

  /** How loud the reply is right now, for the orb; read on animation frames, not rendered. */
  const readOutputLevel = useStableCallback(() => {
    if (!current.current) return 0;
    const level = player.current?.outputLevel();
    if (level !== null && level !== undefined) return level;
    // The system voice cannot be measured, so the orb follows a speech-like rhythm instead.
    const time = performance.now() / 1000;
    return 0.18 + 0.14 * Math.abs(Math.sin(time * 7.3) * Math.sin(time * 2.9 + 1));
  });

  return { begin, speaking, stopPlayback, enqueue, acknowledge, readOutputLevel };
}
