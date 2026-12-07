import { startNewChat } from "../shortcuts/chatRouteCommands";
import {
  IDLE_VOICE_WIDGET_STATE,
  VOICE_WIDGET_CHANNEL,
  type VoiceWidgetCommand,
  type VoiceWidgetMessage,
  type VoiceWidgetState,
} from "./protocol";

/** What a chat composer in the main window lets the floating widget do. */
export interface VoiceWidgetController {
  /** The composer's current thread; changes when the composer moves to another thread. */
  readonly getKey: () => string;
  readonly getState: () => VoiceWidgetState;
  readonly start: () => void;
  readonly end: () => void;
  readonly toggleMicrophone: () => void;
  readonly toggleSpeaker: () => void;
  readonly sendText: (text: string) => void;
  /** The loudness of the voice the orb follows, from 0 to 1. */
  readonly readLevel: () => number;
}

// The most recently mounted composer controls Voice Chat; earlier ones take over when it leaves.
const controllers: VoiceWidgetController[] = [];
let channel: BroadcastChannel | null = null;
let pendingText: { text: string; previousKey: string | null; expiresAt: number } | null = null;
let lastPublished = "";

const current = () => controllers.at(-1) ?? null;

function post(message: VoiceWidgetMessage) {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel is scoped to the origin
  channel?.postMessage(message);
}

function deliverPendingText(evenOnSameThread = false) {
  const controller = current();
  if (!pendingText || !controller) return;
  if (Date.now() > pendingText.expiresAt) {
    pendingText = null;
    return;
  }
  if (!evenOnSameThread && controller.getKey() === pendingText.previousKey) return;
  const { text } = pendingText;
  pendingText = null;
  // Let the new thread's composer settle before it sends.
  window.setTimeout(() => current()?.sendText(text), 50);
}

/** Sends the current Voice Chat state to the widget; cheap to call on every change. */
export function publishVoiceWidgetState(force = false) {
  deliverPendingText();
  const state = current()?.getState() ?? IDLE_VOICE_WIDGET_STATE;
  const serialized = JSON.stringify(state);
  if (!force && serialized === lastPublished) return;
  lastPublished = serialized;
  post({ kind: "state", state });
}

export function registerVoiceWidgetController(controller: VoiceWidgetController): () => void {
  controllers.push(controller);
  publishVoiceWidgetState();
  return () => {
    const index = controllers.lastIndexOf(controller);
    if (index >= 0) controllers.splice(index, 1);
    publishVoiceWidgetState();
  };
}

const desktopVoiceWidget = (
  request: Parameters<NonNullable<NonNullable<Window["desktopBridge"]>["voiceWidget"]>>[0],
) => window.desktopBridge?.voiceWidget?.(request) ?? Promise.resolve(false);

export function toggleVoiceWidget(open?: boolean): Promise<boolean> {
  return desktopVoiceWidget({ action: open === undefined ? "toggle" : open ? "open" : "close" });
}

export function readVoiceWidgetOpen(): Promise<boolean> {
  return desktopVoiceWidget({ action: "status" });
}

function handleCommand(command: VoiceWidgetCommand) {
  const controller = current();
  switch (command.type) {
    case "request-state":
      publishVoiceWidgetState(true);
      return;
    case "start":
      if (controller) controller.start();
      else void desktopVoiceWidget({ action: "show-main" });
      return;
    case "end":
      controller?.end();
      return;
    case "toggle-microphone":
      controller?.toggleMicrophone();
      return;
    case "toggle-speaker":
      controller?.toggleSpeaker();
      return;
    case "new-chat": {
      const text = command.text.trim();
      if (!text) return;
      pendingText = {
        text,
        previousKey: controller?.getKey() ?? null,
        expiresAt: Date.now() + 15_000,
      };
      void startNewChat().then((started) => {
        if (started) {
          deliverPendingText();
          // An empty new chat that was already open is reused, so the thread never changes.
          window.setTimeout(() => deliverPendingText(true), 1_000);
          return;
        }
        pendingText = null;
        // No project to start in: let the user pick one in the app.
        void desktopVoiceWidget({ action: "show-main" });
      });
      return;
    }
    case "resize":
      void desktopVoiceWidget({ action: "resize", width: command.width, height: command.height });
      return;
    case "drag":
      void desktopVoiceWidget({ action: "drag", phase: command.phase });
      return;
    case "pointer":
      void desktopVoiceWidget({ action: "pointer", inside: command.inside });
      return;
    case "show-main":
      void desktopVoiceWidget({ action: "show-main" });
      return;
    case "close":
      void desktopVoiceWidget({ action: "close" });
      return;
  }
}

// While someone is talking, the widget's orb gets the level about 30 times a second.
const LEVEL_INTERVAL_MS = 33;
let lastLevel = 0;
function pumpLevel() {
  const controller = current();
  const state = controller?.getState();
  const following =
    state?.active && (state.activity === "speaking" || state.activity === "listening");
  const level = following ? Math.round(controller!.readLevel() * 100) / 100 : 0;
  if (level === lastLevel) return;
  lastLevel = level;
  post({ kind: "level", level });
}

/** Main window only: answers the floating widget. */
export function startVoiceWidgetHost() {
  if (channel || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel(VOICE_WIDGET_CHANNEL);
  // Only the desktop app has a widget to animate.
  if (window.desktopBridge?.voiceWidget) window.setInterval(pumpLevel, LEVEL_INTERVAL_MS);
  channel.onmessage = ({ data }: MessageEvent<VoiceWidgetMessage>) => {
    if (data?.kind === "command") handleCommand(data.command);
  };
}
