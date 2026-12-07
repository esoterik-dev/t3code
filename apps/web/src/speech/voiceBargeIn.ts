import { chooseRecordingMicrophone } from "./browserMicrophones";

const FRAME_MS = 40;
const WARMUP_MS = 300;
// Speech must stay above the threshold this long; short clicks and echo peaks are ignored.
const SUSTAIN_MS = 240;
// Raw RMS. The dictation meter shows RMS × 4, where 0.035 already counts as sound.
const MIN_LEVEL = 0.012;
const BASELINE_FACTOR = 2.5;

export interface VoiceBargeInStats {
  baseline: number;
  threshold: number;
  peak: number;
  framesAbove: number;
  triggered: boolean;
  contextState: string;
}

/**
 * Listens to the microphone while a reply is read aloud and calls `onSpeech` once the user starts
 * talking over it. Echo cancellation removes most of the reply from the signal, and the level must
 * also rise well above what the microphone heard while only the reply was playing.
 */
export function monitorVoiceBargeIn(onSpeech: () => void, signal: AbortSignal): void {
  void (async () => {
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let timer: number | undefined;
    const release = () => {
      window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close().catch(() => undefined);
    };
    signal.addEventListener("abort", release, { once: true });
    try {
      // Device listing can stall on a cold audio stack; the default microphone is close enough.
      const microphoneId = await Promise.race([
        chooseRecordingMicrophone().catch(() => ""),
        new Promise<string>((resolve) => window.setTimeout(() => resolve(""), 500)),
      ]);
      const audio: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(microphoneId ? { deviceId: { ideal: microphoneId } } : {}),
      };
      stream = await navigator.mediaDevices.getUserMedia({ audio });
      if (signal.aborted) return release();
      context = new AudioContext();
      await context.resume().catch(() => undefined);
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const startedAt = performance.now();
      const stats: VoiceBargeInStats = {
        baseline: 0,
        threshold: MIN_LEVEL,
        peak: 0,
        framesAbove: 0,
        triggered: false,
        contextState: context.state,
      };
      // Inspected from the console while tuning: `__voiceBargeIn`.
      (globalThis as { __voiceBargeIn?: VoiceBargeInStats }).__voiceBargeIn = stats;
      let warmupFrames = 0;
      let loudSince: number | null = null;
      let quietFrames = 0;
      timer = window.setInterval(() => {
        if (signal.aborted || !context) return;
        stats.contextState = context.state;
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        const level = Math.sqrt(sum / samples.length);
        stats.peak = Math.max(stats.peak, level);
        const now = performance.now();
        if (now - startedAt < WARMUP_MS) {
          stats.baseline = (stats.baseline * warmupFrames + level) / (warmupFrames + 1);
          warmupFrames += 1;
          return;
        }
        const threshold = Math.max(MIN_LEVEL, stats.baseline * BASELINE_FACTOR);
        stats.threshold = threshold;
        if (level >= threshold) {
          stats.framesAbove += 1;
          loudSince ??= now;
          quietFrames = 0;
          if (now - loudSince >= SUSTAIN_MS) {
            stats.triggered = true;
            release();
            onSpeech();
          }
          return;
        }
        // Allow short dips between syllables before the run resets.
        quietFrames += 1;
        if (quietFrames > 2) loudSince = null;
        stats.baseline = stats.baseline * 0.97 + level * 0.03;
      }, FRAME_MS);
    } catch {
      release();
    }
  })();
}
