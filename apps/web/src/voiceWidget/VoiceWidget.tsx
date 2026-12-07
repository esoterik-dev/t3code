import {
  ArrowUpIcon,
  AudioLinesIcon,
  MicOffIcon,
  MinusIcon,
  SquarePenIcon,
  Volume2Icon,
  VolumeXIcon,
  XIcon,
} from "lucide-react";
import { useGT } from "gt-react";
import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useStableCallback } from "../hooks/useStableCallback";
import { cn } from "../lib/utils";
import { VoiceOrb } from "../speech/VoiceOrb";
import {
  IDLE_VOICE_WIDGET_STATE,
  VOICE_WIDGET_CHANNEL,
  type VoiceWidgetCommand,
  type VoiceWidgetMessage,
  type VoiceWidgetState,
} from "./protocol";

// The pill floats over other apps, so it keeps one dark look whatever the app theme is.
// The widget drags itself (see `startDrag`) rather than using a window drag region, because a
// drag region always shows the arrow cursor and the frame around the pill shows a hand.

// The frame's padding on each side, matching `p-3`.
const FRAME_PADDING = 12;
// How long the frame takes to change width between layouts, matching `duration-200`.
const RESIZE_MS = 200;

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const pill =
  "flex h-11 items-center rounded-full border border-white/10 bg-voice-widget text-white/75 shadow-lg";

function IconButton(props: {
  label: string;
  onClick: () => void;
  className?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      // oxlint-disable-next-line t3code/no-native-title-tooltip -- the window is only as large as the pill, so a Tooltip popup would be clipped; the system tooltip draws outside it
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className={cn(
        "flex size-9 shrink-0 cursor-default items-center justify-center rounded-full transition-colors outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:ring-inset disabled:opacity-40 [&_svg]:size-[18px]",
        props.className,
      )}
    >
      {props.children}
    </button>
  );
}

function Divider() {
  return <span aria-hidden className="mx-0.5 h-5 w-px bg-white/15" />;
}

function Orb(props: {
  state: VoiceWidgetState;
  size: "sm" | "lg";
  label: string;
  showEnd: boolean;
  readLevel: () => number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      // oxlint-disable-next-line t3code/no-native-title-tooltip -- the window is only as large as the pill, so a Tooltip popup would be clipped; the system tooltip draws outside it
      title={props.state.status || props.label}
      onClick={props.onClick}
      className={cn(
        "group relative shrink-0 cursor-default rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:ring-inset",
        props.size === "sm" ? "size-8" : "size-11",
      )}
    >
      {/* The canvas leaves room for the orb to swell, so it overhangs the button a little. */}
      <VoiceOrb
        activity={props.state.activity}
        readLevel={props.readLevel}
        className={cn(
          "pointer-events-none absolute -inset-[12.5%] size-[125%] motion-safe:transition-[filter] motion-safe:duration-200",
          props.showEnd && "group-hover:brightness-75",
        )}
      />
      {props.showEnd ? (
        <XIcon
          aria-hidden
          className="absolute inset-0 m-auto size-4 text-white opacity-0 transition-opacity group-hover:opacity-100"
        />
      ) : null}
    </button>
  );
}

export function VoiceWidget() {
  const gt = useGT();
  const [state, setState] = useState<VoiceWidgetState>(IDLE_VOICE_WIDGET_STATE);
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState("");
  const channel = useRef<BroadcastChannel | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  // The frame's resting size in CSS pixels: the content plus the padding around it.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const sentSize = useRef<{ width: number; height: number } | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const drag = useRef<{ pointerId: number; frame: number | null } | null>(null);
  const [dragging, setDragging] = useState(false);
  // The orb reads the level on animation frames, so it is kept out of React state.
  const level = useRef(0);
  const readLevel = useStableCallback(() => level.current);

  const send = (command: VoiceWidgetCommand) =>
    channel.current?.postMessage({ kind: "command", command } satisfies VoiceWidgetMessage);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the chat window's Voice Chat state over a BroadcastChannel
  useEffect(() => {
    const next = new BroadcastChannel(VOICE_WIDGET_CHANNEL);
    channel.current = next;
    next.onmessage = ({ data }: MessageEvent<VoiceWidgetMessage>) => {
      if (data?.kind === "state") setState(data.state);
      else if (data?.kind === "level") level.current = data.level;
    };
    const requestState = () =>
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel is scoped to the origin
      next.postMessage({ kind: "command", command: { type: "request-state" } });
    requestState();
    window.addEventListener("focus", requestState);
    return () => {
      window.removeEventListener("focus", requestState);
      next.close();
      channel.current = null;
    };
  }, []);

  // Measures the content at its natural width. The frame animates to that width, so switching
  // layouts (such as opening Start new chat) slides instead of jumping.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures rendered content, which only the DOM knows
  useEffect(() => {
    const element = contentRef.current;
    if (!element) return;
    // oxlint-disable-next-line t3code/no-raw-resize-observer -- the frame eases to this width anyway, and observeResize's synchronous commit resizes the frame mid-observation, tripping the ResizeObserver loop error
    const observer = new ResizeObserver(() => {
      // The content itself is never transformed, so its rect is its layout size.
      const rect = element.getBoundingClientRect();
      const width = Math.ceil(rect.width) + FRAME_PADDING * 2;
      const height = Math.ceil(rect.height) + FRAME_PADDING * 2;
      setSize((current) =>
        current?.width === width && current.height === height ? current : { width, height },
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The window is exactly as large as the frame, so clicks around it reach the apps underneath.
  // It grows before the frame widens and shrinks after the frame narrows, so the animation always
  // has room. Sizes go out in CSS pixels and the desktop host scales them by the page zoom.
  const postSize = useStableCallback((next: { width: number; height: number }) => {
    sentSize.current = next;
    send({ type: "resize", ...next });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- resizes the desktop window, outside React
  useEffect(() => {
    if (!size) return;
    const previous = sentSize.current;
    if (
      !previous ||
      prefersReducedMotion() ||
      (size.width >= previous.width && size.height >= previous.height)
    ) {
      postSize(size);
      return;
    }
    postSize({
      width: Math.max(previous.width, size.width),
      height: Math.max(previous.height, size.height),
    });
    const timer = window.setTimeout(() => postSize(size), RESIZE_MS + 20);
    return () => window.clearTimeout(timer);
  }, [size, postSize]);

  // Zooming changes the viewport but not the frame's CSS size, so the window's resize event
  // re-sends the size for the host to scale by the new zoom.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for page zoom, outside React
  useEffect(() => {
    const resend = () => {
      if (sentSize.current) postSize(sentSize.current);
    };
    window.addEventListener("resize", resend);
    return () => window.removeEventListener("resize", resend);
  }, [postSize]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves DOM focus to the input the pencil just revealed
  useEffect(() => {
    if (composing) input.current?.focus();
  }, [composing]);

  // The window can be wider than the pill and ignores the mouse outside it, so clicks there reach
  // the apps underneath. Pointer moves still arrive, and say when the pill should take the mouse.
  // During a drag the captured pointer stays on the frame, so the window keeps the mouse.
  const pointerInside = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the desktop host when the pill should take the mouse
  useEffect(() => {
    const report = (inside: boolean) => {
      if (pointerInside.current === inside) return;
      pointerInside.current = inside;
      channel.current?.postMessage({
        kind: "command",
        command: { type: "pointer", inside },
      } satisfies VoiceWidgetMessage);
    };
    const move = (event: globalThis.PointerEvent) =>
      report(
        drag.current !== null ||
          (event.target instanceof Node && (root.current?.contains(event.target) ?? false)),
      );
    const leave = () => {
      if (drag.current === null) report(false);
    };
    // Start from a known state, such as after the page reloads while the pill had the mouse.
    pointerInside.current = true;
    report(false);
    document.addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      document.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  // The new layout fades in while the frame slides to its width.
  const layout = composing ? "composing" : state.active ? "active" : "idle";
  const shownLayout = useRef(layout);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- runs a Web Animations fade on the DOM
  useLayoutEffect(() => {
    if (shownLayout.current === layout) return;
    shownLayout.current = layout;
    if (prefersReducedMotion()) return;
    contentRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: RESIZE_MS,
      easing: "ease-out",
    });
  }, [layout]);

  // Anything that isn't a control drags the window: the frame around the pills and the pills'
  // own background. The desktop host reads the cursor itself, in screen coordinates, so the
  // widget only says when a drag starts, moves (at most once a frame) and ends.
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("button, input")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, frame: null };
    send({ type: "drag", phase: "start" });
    setDragging(true);
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.frame ??= window.requestAnimationFrame(() => {
      active.frame = null;
      send({ type: "drag", phase: "move" });
    });
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (active.frame !== null) window.cancelAnimationFrame(active.frame);
    send({ type: "drag", phase: "end" });
    drag.current = null;
    setDragging(false);
  };

  const submit = () => {
    const value = text.trim();
    if (!value) return;
    send({ type: "new-chat", text: value });
    setText("");
    setComposing(false);
  };

  const pencil = (
    <IconButton label={gt`Start new chat`} onClick={() => setComposing(true)}>
      <SquarePenIcon />
    </IconButton>
  );

  // Hides the window without ending Voice Chat; the composer's floating window button brings it back.
  const hide = (
    <IconButton
      label={gt`Hide floating window`}
      onClick={() => send({ type: "close" })}
      className="text-white/50"
    >
      <MinusIcon />
    </IconButton>
  );

  let content: ReactNode;
  if (composing) {
    content = (
      <>
        <div className={cn(pill, "w-72 gap-1 ps-4 pe-1.5")}>
          <input
            ref={input}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setComposing(false);
              }
            }}
            placeholder={gt`Start new chat`}
            aria-label={gt`Start new chat`}
            className="h-full min-w-0 flex-1 cursor-text bg-transparent text-sm text-white caret-white outline-none placeholder:text-white/40"
          />
          <button
            type="button"
            aria-label={gt`Send`}
            // oxlint-disable-next-line t3code/no-native-title-tooltip -- the window is only as large as the pill, so a Tooltip popup would be clipped; the system tooltip draws outside it
            title={gt`Send`}
            disabled={!text.trim()}
            onClick={submit}
            className="flex size-8 shrink-0 cursor-default items-center justify-center rounded-full bg-white text-black transition-[background-color,opacity] outline-none focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:ring-inset disabled:bg-white/35 [&_svg]:size-4"
          >
            {text.trim() ? <ArrowUpIcon /> : null}
          </button>
        </div>
        <Orb
          state={state}
          size="lg"
          label={state.active ? gt`Back to Voice Chat` : gt`Start Voice Chat`}
          showEnd={false}
          readLevel={readLevel}
          onClick={() => {
            setComposing(false);
            if (!state.active) send({ type: "start" });
          }}
        />
      </>
    );
  } else if (state.active) {
    content = (
      <>
        <div className={cn(pill, "w-11 justify-center")}>{pencil}</div>
        <div className={cn(pill, "gap-0.5 px-1")}>
          <IconButton
            label={state.microphoneMuted ? gt`Unmute microphone` : gt`Mute microphone`}
            onClick={() => send({ type: "toggle-microphone" })}
            className={cn(
              state.microphoneMuted &&
                "bg-destructive text-white hover:bg-destructive/90 hover:text-white",
            )}
          >
            <MicOffIcon />
          </IconButton>
          <Divider />
          <span className="flex size-9 items-center justify-center">
            <Orb
              state={state}
              size="sm"
              label={gt`End Voice Chat`}
              showEnd
              readLevel={readLevel}
              onClick={() => send({ type: "end" })}
            />
          </span>
          <Divider />
          <IconButton
            label={state.speakerMuted ? gt`Unmute speaker` : gt`Mute speaker`}
            onClick={() => send({ type: "toggle-speaker" })}
          >
            {state.speakerMuted ? <VolumeXIcon /> : <Volume2Icon />}
          </IconButton>
          <Divider />
          {hide}
        </div>
      </>
    );
  } else {
    content = (
      <div className={cn(pill, "gap-0.5 px-1")}>
        {pencil}
        <Divider />
        <IconButton
          label={
            state.available ? gt`Start Voice Chat` : gt`Open a chat in T3 Code to use Voice Chat`
          }
          onClick={() => send({ type: "start" })}
        >
          <AudioLinesIcon />
        </IconButton>
        <Divider />
        {hide}
      </div>
    );
  }

  return (
    <div
      ref={root}
      style={size ? { width: size.width } : undefined}
      className={cn(
        // Overflow stays centred, so a widening layout is revealed evenly on both sides.
        "flex w-max touch-none items-center justify-center overflow-hidden rounded-full p-3 font-sans ring-1 ring-transparent transition-[width,background-color,box-shadow] duration-200 ease-out select-none ring-inset hover:bg-black/35 hover:ring-white/15 motion-reduce:transition-none",
        dragging ? "cursor-grabbing bg-black/35 ring-white/15" : "cursor-grab",
      )}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
    >
      <div ref={contentRef} className="inline-flex w-max shrink-0 items-center gap-2">
        {content}
      </div>
    </div>
  );
}
