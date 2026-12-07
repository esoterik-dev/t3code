import { useEffect, useEffectEvent, useRef } from "react";

import { observeResize } from "../lib/observeResize";
import { cn } from "../lib/utils";

export type VoiceOrbActivity =
  | "speaking"
  | "listening"
  | "sending"
  | "thinking"
  | "muted"
  | "ready";

interface Motion {
  /** How fast the clouds drift. */
  readonly drift: number;
  /** How much the outline ripples at rest. */
  readonly ripple: number;
  /** How strongly the audio level swells the orb and its outline. */
  readonly reactivity: number;
  /** A slow breath, for states with no audio to follow. */
  readonly breath: number;
}

const MOTION: Record<VoiceOrbActivity, Motion> = {
  ready: { drift: 0.35, ripple: 0.012, reactivity: 0, breath: 0.015 },
  listening: { drift: 0.55, ripple: 0.018, reactivity: 0.9, breath: 0.012 },
  speaking: { drift: 0.8, ripple: 0.02, reactivity: 1.1, breath: 0 },
  sending: { drift: 1.6, ripple: 0.016, reactivity: 0, breath: 0.03 },
  thinking: { drift: 1.25, ripple: 0.014, reactivity: 0, breath: 0.025 },
  muted: { drift: 0.15, ripple: 0.006, reactivity: 0, breath: 0 },
};

// Light clouds drift over a deep blue sphere, in the colours of the app's voice orb.
const SKY = { top: "#cfe2ff", middle: "#5b8dff", bottom: "#1d47d6" };
const MUTED_SKY = { top: "#e8eaee", middle: "#a7adb8", bottom: "#6b7280" };
const CLOUDS = [
  { radius: 0.62, orbit: [0.32, 0.22], speed: [0.21, 0.17], phase: 0, alpha: 0.85 },
  { radius: 0.48, orbit: [0.28, 0.34], speed: [-0.16, 0.23], phase: 2.1, alpha: 0.6 },
  { radius: 0.4, orbit: [0.36, 0.2], speed: [0.27, -0.14], phase: 4.2, alpha: 0.5 },
  { radius: 0.3, orbit: [0.2, 0.3], speed: [-0.31, -0.26], phase: 1.3, alpha: 0.55 },
] as const;

/**
 * Voice Chat's orb: a sphere of drifting cloud that swells and ripples with the voice it is
 * following, the user's while listening and the reply's while speaking. It draws to a canvas
 * on animation frames, so a changing level never re-renders React.
 */
export function VoiceOrb(props: {
  readonly activity: VoiceOrbActivity;
  /** Returns the current audio level from 0 to 1, read on every frame. */
  readonly readLevel?: () => number;
  readonly className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  // Frames read the latest props without restarting the animation loop.
  const readActivity = useEffectEvent(() => props.activity);
  const readLevel = useEffectEvent(() => props.readLevel?.() ?? 0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives a canvas animation loop, not React state
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let frame = 0;
    let time = Math.random() * 100;
    let last = performance.now();
    let level = 0;
    // Each state's motion eases into the next instead of snapping.
    const current = { ...MOTION[readActivity()] };
    let muted = readActivity() === "muted" ? 1 : 0;

    const resize = () => {
      const rect = element.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      width = Math.max(1, Math.round(rect.width * scale));
      element.width = width;
      element.height = width;
    };
    const stopObserving = observeResize([element], resize);
    resize();

    const draw = (now: number) => {
      const elapsed = Math.min(0.1, (now - last) / 1000);
      last = now;
      const activity = readActivity();
      const target = MOTION[activity];
      const ease = 1 - Math.exp(-elapsed * 4);
      for (const key of Object.keys(current) as (keyof Motion)[]) {
        (current as Record<keyof Motion, number>)[key] += (target[key] - current[key]) * ease;
      }
      muted += ((activity === "muted" ? 1 : 0) - muted) * ease;
      const still = reducedMotion.matches;
      time += elapsed * current.drift * (still ? 0 : 1);
      // Rise quickly and fall slowly, like a VU meter, so speech reads as a swell, not jitter.
      const heard = Math.min(1, Math.max(0, readLevel()) * 2.2);
      level += (heard - level) * (1 - Math.exp(-elapsed * (heard > level ? 18 : 6)));

      const size = width;
      const center = size / 2;
      const swell = still ? 0 : level * current.reactivity;
      const breath = still ? 0 : Math.sin((now / 1000) * 1.6) * current.breath;
      const radius = size * 0.4 * (1 + swell * 0.12 + breath);
      context.clearRect(0, 0, size, size);

      // The outline: a circle rippled by a few slow waves that grow with the voice.
      const ripple = still ? 0 : current.ripple + swell * 0.03;
      context.beginPath();
      const steps = 96;
      for (let step = 0; step <= steps; step++) {
        const angle = (step / steps) * Math.PI * 2;
        const wave =
          Math.sin(angle * 3 + time * 1.7) * 0.5 +
          Math.sin(angle * 5 - time * 2.3 + 1.3) * 0.3 +
          Math.sin(angle * 2 + time * 1.1 + 2.6) * 0.2;
        const r = radius * (1 + wave * ripple);
        const x = center + Math.cos(angle) * r;
        const y = center + Math.sin(angle) * r;
        if (step === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.save();
      context.clip();

      const sky = context.createLinearGradient(0, center - radius, 0, center + radius);
      const colors = muted > 0.5 ? MUTED_SKY : SKY;
      sky.addColorStop(0, colors.top);
      sky.addColorStop(0.45, colors.middle);
      sky.addColorStop(1, colors.bottom);
      context.fillStyle = sky;
      context.fillRect(0, 0, size, size);

      // Clouds drift on slow, looping paths and brighten as the voice gets louder.
      context.globalCompositeOperation = "screen";
      for (const cloud of CLOUDS) {
        const x =
          center + Math.sin(time * cloud.speed[0] * 3 + cloud.phase) * cloud.orbit[0] * radius;
        const y =
          center +
          radius * 0.25 +
          Math.cos(time * cloud.speed[1] * 3 + cloud.phase) * cloud.orbit[1] * radius;
        const r = cloud.radius * radius * (1 + swell * 0.25);
        const glow = context.createRadialGradient(x, y, 0, x, y, r);
        const alpha = Math.min(1, cloud.alpha * (0.75 + swell * 0.5)) * (1 - muted * 0.4);
        glow.addColorStop(0, `rgba(255,255,255,${alpha})`);
        glow.addColorStop(0.55, `rgba(235,244,255,${alpha * 0.45})`);
        glow.addColorStop(1, "rgba(235,244,255,0)");
        context.fillStyle = glow;
        context.fillRect(0, 0, size, size);
      }

      // Shade toward the rim and light the top-left, so the disc reads as a sphere.
      context.globalCompositeOperation = "source-over";
      const rim = context.createRadialGradient(
        center,
        center,
        radius * 0.55,
        center,
        center,
        radius * 1.05,
      );
      rim.addColorStop(0, "rgba(10,30,90,0)");
      rim.addColorStop(1, `rgba(10,30,90,${0.28 - muted * 0.12})`);
      context.fillStyle = rim;
      context.fillRect(0, 0, size, size);
      const shine = context.createRadialGradient(
        center - radius * 0.35,
        center - radius * 0.45,
        0,
        center - radius * 0.35,
        center - radius * 0.45,
        radius * 0.7,
      );
      shine.addColorStop(0, "rgba(255,255,255,0.35)");
      shine.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = shine;
      context.fillRect(0, 0, size, size);
      context.restore();

      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(frame);
      stopObserving();
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      data-voice-orb={props.activity}
      className={cn("block aspect-square", props.className)}
    />
  );
}
