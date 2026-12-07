import { assert, describe, it } from "@effect/vitest";

import { buildVoiceReplySummaryPrompt } from "./postProcessing.ts";

describe("buildVoiceReplySummaryPrompt", () => {
  it("passes the request and a normal reply through whole", () => {
    const prompt = buildVoiceReplySummaryPrompt("Fix the build", "I fixed the build.");
    assert.include(prompt, "<user_request>\nFix the build\n</user_request>");
    assert.include(prompt, "<assistant_reply>\nI fixed the build.\n</assistant_reply>");
  });

  it("keeps the start and end of a very long reply so the prompt stays bounded", () => {
    const reply = `START${"x".repeat(200_000)}END`;
    const prompt = buildVoiceReplySummaryPrompt("Refactor", reply);
    assert.include(prompt, "START");
    assert.include(prompt, "END");
    assert.include(prompt, "\n[...]\n");
    assert.isBelow(prompt.length, 70_000);
  });
});
