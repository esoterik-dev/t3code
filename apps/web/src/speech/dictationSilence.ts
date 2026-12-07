const DICTATION_SOUND_LEVEL = 0.035;
export const DICTATION_ARM_LEVEL = 0.025;
const ONSET_MS = 100;
const MAX_SAMPLE_GAP_MS = 150;
const MIN_ONSET_LEVEL_CHANGE = 0.009;

export type DictationSilence =
  | { readonly kind: "idle" }
  | { readonly kind: "counting"; readonly remainingSeconds: number }
  | { readonly kind: "due" };

/**
 * Tracks one recording's pause. `observe` takes the meter's levels, `evaluate` runs on a timer,
 * and both take the time so the caller owns the clock.
 */
export function createDictationSilence(silenceSeconds: number) {
  let armed = false;
  let lastSoundAt = 0;
  let soundLevel = DICTATION_SOUND_LEVEL;
  let onset: { start: number; latest: number; low: number; high: number } | null = null;
  return {
    confirmSpeech(at: number): void {
      if (armed) return;
      armed = true;
      lastSoundAt = at;
    },
    observe(level: number, at: number): void {
      if (armed) {
        if (level >= soundLevel) lastSoundAt = at;
        return;
      }
      if (level < DICTATION_ARM_LEVEL) {
        onset = null;
        return;
      }
      if (onset === null || at - onset.latest > MAX_SAMPLE_GAP_MS) {
        onset = { start: at, latest: at, low: level, high: level };
        return;
      }
      onset.latest = at;
      onset.low = Math.min(onset.low, level);
      onset.high = Math.max(onset.high, level);
      if (at - onset.start >= ONSET_MS && onset.high - onset.low >= MIN_ONSET_LEVEL_CHANGE) {
        armed = true;
        lastSoundAt = at;
        soundLevel = Math.min(soundLevel, onset.low);
      }
    },
    evaluate(at: number): DictationSilence {
      if (!armed) return { kind: "idle" };
      const left = silenceSeconds * 1_000 - (at - lastSoundAt);
      return left <= 0
        ? { kind: "due" }
        : { kind: "counting", remainingSeconds: Math.ceil(left / 1_000) };
    },
  };
}
