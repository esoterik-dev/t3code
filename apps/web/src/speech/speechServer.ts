/**
 * A speech server the user runs themselves, spoken to through the OpenAI-compatible
 * `POST /v1/audio/speech` endpoint that most local text-to-speech servers offer.
 */
export interface SpeechServerConfig {
  readonly url: string;
  readonly model: string;
  readonly voice: string;
  readonly apiKey: string;
}

/** Accepts a base URL, a `/v1` URL or the full endpoint, and returns the endpoint. */
export function speechServerEndpoint(url: string): string {
  const base = url.trim().replace(/\/+$/, "");
  if (!base) throw new Error("Enter the speech server's address in Settings → Voice.");
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new Error(
      `"${url.trim()}" is not a valid address. Use one like http://localhost:8000/v1.`,
    );
  }
  if (/\/audio\/speech$/.test(parsed.pathname)) return parsed.href;
  if (/\/v\d+$/.test(parsed.pathname)) return `${base}/audio/speech`;
  return `${base}/v1/audio/speech`;
}

/** Asks the server to speak `text` and returns the encoded audio it sends back. */
export async function requestServerSpeech(
  server: SpeechServerConfig,
  text: string,
  speed: number,
  signal: AbortSignal,
): Promise<ArrayBuffer> {
  const endpoint = speechServerEndpoint(server.url);
  const body: Record<string, unknown> = { input: text, response_format: "wav", speed };
  if (server.model.trim()) body.model = server.model.trim();
  if (server.voice.trim()) body.voice = server.voice.trim();
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        ...(server.apiKey.trim() ? { authorization: `Bearer ${server.apiKey.trim()}` } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    signal.throwIfAborted();
    throw new Error(
      `Could not reach the speech server at ${endpoint}. Check that it is running and that it allows requests from this app (CORS).`,
      { cause: error },
    );
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim();
    throw new Error(
      `The speech server answered HTTP ${response.status}${detail ? `: ${detail.slice(0, 200)}` : "."}`,
    );
  }
  return response.arrayBuffer();
}
