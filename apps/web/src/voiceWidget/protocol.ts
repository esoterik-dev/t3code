/** BroadcastChannel between the main window and the floating Voice Chat widget (same origin). */
export const VOICE_WIDGET_CHANNEL = "t3-voice-widget";

export type VoiceWidgetActivity =
  | "speaking"
  | "listening"
  | "sending"
  | "thinking"
  | "muted"
  | "ready";

export interface VoiceWidgetState {
  /** A chat composer in the main window can run Voice Chat right now. */
  readonly available: boolean;
  readonly active: boolean;
  readonly activity: VoiceWidgetActivity;
  readonly microphoneMuted: boolean;
  readonly speakerMuted: boolean;
  readonly status: string;
}

export const IDLE_VOICE_WIDGET_STATE: VoiceWidgetState = {
  available: false,
  active: false,
  activity: "ready",
  microphoneMuted: false,
  speakerMuted: false,
  status: "",
};

export type VoiceWidgetCommand =
  | { readonly type: "request-state" }
  | { readonly type: "start" }
  | { readonly type: "end" }
  | { readonly type: "toggle-microphone" }
  | { readonly type: "toggle-speaker" }
  | { readonly type: "new-chat"; readonly text: string }
  | { readonly type: "resize"; readonly width: number; readonly height: number }
  | { readonly type: "drag"; readonly phase: "start" | "move" | "end" }
  | { readonly type: "pointer"; readonly inside: boolean }
  | { readonly type: "show-main" }
  | { readonly type: "close" };

export type VoiceWidgetMessage =
  | { readonly kind: "state"; readonly state: VoiceWidgetState }
  /** The loudness of the voice the orb follows, from 0 to 1, sent many times a second. */
  | { readonly kind: "level"; readonly level: number }
  | { readonly kind: "command"; readonly command: VoiceWidgetCommand };
