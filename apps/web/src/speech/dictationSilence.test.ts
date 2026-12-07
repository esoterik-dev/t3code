import { expect, it } from "vite-plus/test";

import { createDictationSilence } from "./dictationSilence";

/** Feeds a level every 50 ms, like the auto-send timer, from `from` up to `to`. */
function feed(
  silence: ReturnType<typeof createDictationSilence>,
  level: (at: number) => number,
  from: number,
  to: number,
) {
  for (let at = from; at <= to; at += 50) silence.observe(level(at), at);
}

const speech = (at: number) => 0.06 + (at % 100 === 0 ? 0.02 : 0);

it("stays idle until it hears speech", () => {
  const silence = createDictationSilence(3);
  feed(silence, () => 0.01, 0, 5_000);
  expect(silence.evaluate(5_000)).toEqual({ kind: "idle" });
});

it("ignores a steady hum above the threshold", () => {
  const silence = createDictationSilence(3);
  feed(silence, () => 0.05, 0, 5_000);
  expect(silence.evaluate(5_000)).toEqual({ kind: "idle" });
});

it("counts down after speech stops and sends once the pause is long enough", () => {
  const silence = createDictationSilence(3);
  feed(silence, speech, 0, 1_000);
  feed(silence, () => 0.01, 1_050, 2_000);
  expect(silence.evaluate(2_000)).toEqual({ kind: "counting", remainingSeconds: 2 });
  feed(silence, () => 0.01, 2_050, 4_000);
  expect(silence.evaluate(4_000)).toEqual({ kind: "due" });
});

it("restarts the countdown when the speaker carries on", () => {
  const silence = createDictationSilence(3);
  feed(silence, speech, 0, 1_000);
  feed(silence, () => 0.01, 1_050, 3_000);
  feed(silence, speech, 3_050, 3_500);
  expect(silence.evaluate(3_500)).toEqual({ kind: "counting", remainingSeconds: 3 });
});

it("arms from recognized words even when the meter stays quiet", () => {
  const silence = createDictationSilence(2);
  silence.confirmSpeech(1_000);
  expect(silence.evaluate(1_500)).toEqual({ kind: "counting", remainingSeconds: 2 });
  expect(silence.evaluate(3_000)).toEqual({ kind: "due" });
});
