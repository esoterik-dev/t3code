import { expect, it } from "vite-plus/test";

import { consumeVoiceText } from "./voiceReplyText";

function speakAll(text: string): string[] {
  const spoken: string[] = [];
  consumeVoiceText(text, 0, false, (sentence) => spoken.push(sentence));
  return spoken;
}

it("reads only complete sentences while a reply streams", () => {
  const spoken: string[] = [];
  let offset = consumeVoiceText("Hello there. How are", 0, true, (s) => spoken.push(s));
  expect(spoken).toEqual(["Hello there."]);
  offset = consumeVoiceText("Hello there. How are you?", offset, false, (s) => spoken.push(s));
  expect(spoken).toEqual(["Hello there.", "How are you?"]);
});

it("skips a Markdown table even when its cells contain punctuation", () => {
  const text = [
    "Here is the plan.",
    "| Step | Tool | Result |",
    "| --- | --- | --- |",
    "| 1. Do it. | Run | Done. |",
    "Next sentence.",
  ].join("\n");
  expect(speakAll(text)).toEqual(["Here is the plan.", "Next sentence."]);
});

it("skips fenced code blocks", () => {
  const text = "Before.\n```ts\nconst x = 1. This is code.\n```\nAfter.";
  expect(speakAll(text)).toEqual(["Before.", "After."]);
});

it("drops heading, list and quote markers but keeps the words", () => {
  expect(speakAll("## Summary\n- First item.\n1. Second item.\n> Quoted line.")).toEqual([
    "Summary",
    "First item.",
    "Second item.",
    "Quoted line.",
  ]);
});

it("reads link text and drops the URL", () => {
  expect(speakAll("Read [the docs](https://example.com/guide) first.")).toEqual([
    "Read the docs first.",
  ]);
});

it("drops emoji and markup that would be read as noise", () => {
  expect(speakAll("**Bold** and `code` 🎉 done.")).toEqual(["Bold and code done."]);
});

it("does not repeat the revision of an unfinished sentence", () => {
  const spoken: string[] = [];
  let offset = consumeVoiceText("The answer is", 0, true, (s) => spoken.push(s));
  expect(spoken).toEqual([]);
  offset = consumeVoiceText("The answer is 42. Next", offset, true, (s) => spoken.push(s));
  expect(spoken).toEqual(["The answer is 42."]);
  offset = consumeVoiceText("The answer is 42. Next one.", offset, false, (s) => spoken.push(s));
  expect(spoken).toEqual(["The answer is 42.", "Next one."]);
});
