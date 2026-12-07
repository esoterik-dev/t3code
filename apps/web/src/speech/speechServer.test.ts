import { afterEach, expect, it, vi } from "vite-plus/test";

import { requestServerSpeech, speechServerEndpoint } from "./speechServer";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("finds the speech endpoint from a server, API base or full endpoint address", () => {
  expect(speechServerEndpoint("http://localhost:8880")).toBe(
    "http://localhost:8880/v1/audio/speech",
  );
  expect(speechServerEndpoint(" http://localhost:8880/v1/ ")).toBe(
    "http://localhost:8880/v1/audio/speech",
  );
  expect(speechServerEndpoint("https://tts.example.com/v1/audio/speech")).toBe(
    "https://tts.example.com/v1/audio/speech",
  );
});

it("explains a missing or invalid address", () => {
  expect(() => speechServerEndpoint("  ")).toThrow("Settings → Voice");
  expect(() => speechServerEndpoint("localhost 8880")).toThrow("not a valid address");
});

it("asks the server for WAV with the chosen model, voice, speed and key", async () => {
  const fetch = vi.fn(async () => new Response(new ArrayBuffer(4)));
  vi.stubGlobal("fetch", fetch);
  const audio = await requestServerSpeech(
    { url: "http://localhost:8880", model: "kokoro", voice: " af_heart ", apiKey: "secret" },
    "Hello.",
    1.25,
    new AbortController().signal,
  );
  expect(audio.byteLength).toBe(4);
  expect(fetch).toHaveBeenCalledWith(
    "http://localhost:8880/v1/audio/speech",
    expect.objectContaining({
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer secret" },
    }),
  );
  const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
  expect(JSON.parse(init.body as string)).toEqual({
    input: "Hello.",
    response_format: "wav",
    speed: 1.25,
    model: "kokoro",
    voice: "af_heart",
  });
});

it("leaves out the model, voice and key when they are blank", async () => {
  const fetch = vi.fn(async () => new Response(new ArrayBuffer(0)));
  vi.stubGlobal("fetch", fetch);
  await requestServerSpeech(
    { url: "http://localhost:8880/v1", model: "", voice: "", apiKey: "" },
    "Hi.",
    1,
    new AbortController().signal,
  );
  const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
  expect(init.headers).toEqual({ "content-type": "application/json" });
  expect(JSON.parse(init.body as string)).toEqual({
    input: "Hi.",
    response_format: "wav",
    speed: 1,
  });
});

it("reports the server's error", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("model not found", { status: 404 })),
  );
  await expect(
    requestServerSpeech(
      { url: "http://localhost:8880", model: "x", voice: "", apiKey: "" },
      "Hi.",
      1,
      new AbortController().signal,
    ),
  ).rejects.toThrow("model not found");
});
