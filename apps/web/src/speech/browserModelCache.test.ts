import { expect, it } from "vite-plus/test";

import { decodeWav, encodeWav, resampleLinear, timeStretch } from "./browserModelCache";

const tone = (seconds: number, sampleRate: number, hz = 220) =>
  Float32Array.from(
    { length: Math.round(seconds * sampleRate) },
    (_, i) => Math.sin((2 * Math.PI * hz * i) / sampleRate) * 0.5,
  );

it("decodes the WAV it encodes, to 16-bit precision", async () => {
  const samples = tone(0.1, 24_000);
  const decoded = decodeWav(await encodeWav(samples, 24_000).arrayBuffer());
  expect(decoded.sampleRate).toBe(24_000);
  expect(decoded.samples).toHaveLength(samples.length);
  for (let i = 0; i < samples.length; i++) {
    expect(Math.abs(decoded.samples[i]! - samples[i]!)).toBeLessThan(1 / 16_000);
  }
});

it("resamples to the length of the new rate", () => {
  expect(resampleLinear(tone(1, 44_100), 44_100, 24_000)).toHaveLength(24_000);
});

it("speeds speech up or slows it down without changing its sample rate", () => {
  const samples = tone(2, 24_000);
  for (const rate of [0.5, 1.5, 2]) {
    const stretched = timeStretch(samples, rate, 24_000);
    expect(stretched.length / samples.length).toBeCloseTo(1 / rate, 1);
  }
});

it("leaves audio at normal speed untouched", () => {
  const samples = tone(0.5, 24_000);
  expect(timeStretch(samples, 1, 24_000)).toBe(samples);
});
