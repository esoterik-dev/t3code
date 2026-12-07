import { useEffect, useRef } from "react";

import { publishVoiceWidgetState, registerVoiceWidgetController } from "./host";
import type { VoiceWidgetState } from "./protocol";

/** Lets the floating widget drive this composer's Voice Chat while it is the active one. */
export function useVoiceWidgetController(input: {
  readonly enabled: boolean;
  readonly threadKey: string;
  readonly state: VoiceWidgetState;
  readonly start: () => void;
  readonly end: () => void;
  readonly toggleMicrophone: () => void;
  readonly toggleSpeaker: () => void;
  readonly sendText: (text: string) => void;
  readonly readLevel: () => number;
}) {
  const latest = useRef(input);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the controller reads the latest handlers when the widget calls in
  useEffect(() => {
    latest.current = input;
  });

  const { enabled } = input;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this composer with the widget host for its lifetime
  useEffect(() => {
    if (!enabled) return;
    return registerVoiceWidgetController({
      getKey: () => latest.current.threadKey,
      getState: () => latest.current.state,
      start: () => latest.current.start(),
      end: () => latest.current.end(),
      toggleMicrophone: () => latest.current.toggleMicrophone(),
      toggleSpeaker: () => latest.current.toggleSpeaker(),
      sendText: (text) => latest.current.sendText(text),
      readLevel: () => latest.current.readLevel(),
    });
  }, [enabled]);

  const snapshot = `${input.threadKey}\n${JSON.stringify(input.state)}`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors Voice Chat state to the widget window
  useEffect(() => {
    if (enabled) publishVoiceWidgetState();
  }, [
    enabled,
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Each change to the thread or Voice Chat state is published to the widget.
    snapshot,
  ]);
}
