/**
 * Downloads files into the browser's Cache Storage under their own URLs, which is where
 * Transformers.js, kokoro-js and the Supertonic worker look for them. A model downloaded from
 * Settings therefore loads offline exactly as if Voice Chat had fetched it itself.
 */

export async function isUrlCached(cacheName: string, url: string): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  return (await (await caches.open(cacheName)).match(url)) !== undefined;
}

export async function cacheUrl(
  cache: Cache,
  url: string,
  signal: AbortSignal,
  onBytes?: (loaded: number) => void,
): Promise<void> {
  if (await cache.match(url)) return;
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) {
    throw new Error(`Could not download ${url.split("/").pop()} (HTTP ${response.status}).`);
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let loaded = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onBytes?.(loaded);
  }
  signal.throwIfAborted();
  const body = new Blob(chunks);
  await cache.put(
    url,
    new Response(body, {
      headers: {
        "content-type": response.headers.get("content-type") ?? "application/octet-stream",
        "content-length": String(body.size),
      },
    }),
  );
}

/**
 * Downloads a set of files, reporting progress from 0 to 99 by bytes; the caller reports 100.
 * Files already cached count as done.
 */
export async function cacheFiles(
  cacheName: string,
  files: readonly { readonly url: string; readonly size: number }[],
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<void> {
  const cache = await caches.open(cacheName);
  const total = files.reduce((sum, file) => sum + file.size, 0) || 1;
  let done = 0;
  for (const file of files) {
    await cacheUrl(cache, file.url, signal, (loaded) =>
      onProgress(Math.min(99, Math.floor(((done + Math.min(loaded, file.size)) / total) * 100))),
    );
    done += file.size;
    onProgress(Math.min(99, Math.floor((done / total) * 100)));
  }
}

/** Reads a file from the cache, downloading and caching it first when it is missing. */
export async function fetchCached(cacheName: string, url: string): Promise<Response> {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(url);
  if (cached) return cached;
  await cacheUrl(cache, url, new AbortController().signal);
  const stored = await cache.match(url);
  if (!stored) throw new Error(`Could not cache ${url.split("/").pop()}.`);
  return stored;
}

/** Encodes mono samples as 16-bit PCM WAV, the format every voice worker hands back. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/** Decodes a PCM (8/16/24/32-bit integer or 32-bit float) WAV file to mono samples. */
export function decodeWav(data: ArrayBuffer): { samples: Float32Array; sampleRate: number } {
  const view = new DataView(data);
  const tag = (offset: number) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
  if (view.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") {
    throw new Error("The voice sample is not a WAV file.");
  }
  let offset = 12;
  let format: { float: boolean; channels: number; sampleRate: number; bits: number } | null = null;
  while (offset + 8 <= view.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt ") {
      const audioFormat = view.getUint16(offset + 8, true);
      format = {
        // 0xFFFE is WAVE_FORMAT_EXTENSIBLE; its 32-bit samples are floats in practice.
        float:
          audioFormat === 3 || (audioFormat === 0xfffe && view.getUint16(offset + 22, true) === 32),
        channels: view.getUint16(offset + 10, true),
        sampleRate: view.getUint32(offset + 12, true),
        bits: view.getUint16(offset + 22, true),
      };
    } else if (id === "data" && format) {
      const bytes = format.bits / 8;
      const end = Math.min(view.byteLength, offset + 8 + size);
      const frames = Math.floor((end - offset - 8) / bytes / format.channels);
      const samples = new Float32Array(frames);
      for (let frame = 0; frame < frames; frame++) {
        let sum = 0;
        for (let channel = 0; channel < format.channels; channel++) {
          const at = offset + 8 + (frame * format.channels + channel) * bytes;
          sum += format.float
            ? view.getFloat32(at, true)
            : bytes === 1
              ? (view.getUint8(at) - 128) / 128
              : bytes === 2
                ? view.getInt16(at, true) / 32768
                : bytes === 3
                  ? (view.getUint8(at) |
                      (view.getUint8(at + 1) << 8) |
                      (view.getInt8(at + 2) << 16)) /
                    8388608
                  : view.getInt32(at, true) / 2147483648;
        }
        samples[frame] = sum / format.channels;
      }
      return { samples, sampleRate: format.sampleRate };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error("The voice sample has no audio data.");
}

/** Linear resampling; good enough for a voice reference, which the model re-encodes anyway. */
export function resampleLinear(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return samples;
  const length = Math.max(1, Math.round((samples.length * to) / from));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const x = (i * from) / to;
    const i0 = Math.min(Math.floor(x), samples.length - 1);
    const i1 = Math.min(i0 + 1, samples.length - 1);
    out[i] = (samples[i0] ?? 0) + ((samples[i1] ?? 0) - (samples[i0] ?? 0)) * (x - i0);
  }
  return out;
}

/**
 * Changes the speed of speech without changing its pitch, by WSOLA: overlapping 30 ms frames
 * are taken from the input at the new rate, each shifted up to 10 ms to line up with the last
 * one so the waveform joins cleanly. `rate` above 1 is faster.
 */
export function timeStretch(samples: Float32Array, rate: number, sampleRate: number): Float32Array {
  if (Math.abs(rate - 1) < 0.01 || samples.length === 0) return samples;
  const frame = Math.round(sampleRate * 0.03);
  const hop = frame >> 1;
  const tolerance = Math.round(sampleRate * 0.01);
  const window = new Float32Array(frame);
  for (let i = 0; i < frame; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame);
  const outputLength = Math.ceil(samples.length / rate);
  const output = new Float32Array(outputLength + frame);
  const weight = new Float32Array(outputLength + frame);
  const at = (index: number) => (index >= 0 && index < samples.length ? samples[index]! : 0);
  // Where the previously copied frame started in the input.
  let previous = 0;
  for (let out = 0; out < outputLength; out += hop) {
    const nominal = Math.round(out * rate);
    let start = nominal;
    if (out > 0) {
      // The frame that would naturally follow the last one; find the nearby input frame most
      // like it. Every other sample is enough to find the best match.
      const natural = previous + hop;
      let best = -Infinity;
      for (let offset = -tolerance; offset <= tolerance; offset++) {
        const candidate = nominal + offset;
        let score = 0;
        for (let i = 0; i < frame; i += 2) score += at(candidate + i) * at(natural + i);
        if (score > best) {
          best = score;
          start = candidate;
        }
      }
    }
    for (let i = 0; i < frame; i++) {
      output[out + i]! += at(start + i) * window[i]!;
      weight[out + i]! += window[i]!;
    }
    previous = start;
  }
  for (let i = 0; i < outputLength; i++) {
    if (weight[i]! > 1e-3) output[i]! /= weight[i]!;
  }
  return output.subarray(0, outputLength);
}
