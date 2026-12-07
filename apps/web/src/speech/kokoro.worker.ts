import { KokoroTTS, env } from "kokoro-js";
import moduleUrl from "kokoro-ort-module?url";
import wasmUrl from "kokoro-ort-wasm?url";
import type { InteractiveVoiceAcceleration, InteractiveVoiceOutput } from "@t3tools/contracts";

export interface KokoroRequest {
  text: string;
  output: Extract<InteractiveVoiceOutput, "kokoro" | "kokoro-fp32">;
  acceleration: InteractiveVoiceAcceleration;
  speed: number;
  voice: string;
}
export type KokoroResult = { audio: Blob } | { error: string };

env.wasmPaths = {
  mjs: new URL(moduleUrl, self.location.href).href,
  wasm: new URL(wasmUrl, self.location.href).href,
};

let model: KokoroTTS | undefined;
let useCpu = false;

async function generate(request: KokoroRequest) {
  const device = !useCpu && request.acceleration === "gpu" ? "webgpu" : "wasm";
  model ??= await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
    device,
    // Kokoro's quantized weights produce garbled speech on WebGPU, so GPU always loads FP32.
    dtype: device === "wasm" && request.output === "kokoro" ? "q8" : "fp32",
  });
  return (
    await model.generate(request.text, {
      speed: request.speed,
      voice: request.voice as NonNullable<
        NonNullable<Parameters<KokoroTTS["generate"]>[1]>["voice"]
      >,
    })
  ).toBlob();
}

self.onmessage = async ({ data }: MessageEvent<KokoroRequest>) => {
  let result: KokoroResult;
  try {
    const audio = await generate(data).catch((error: unknown) => {
      if (useCpu || data.acceleration === "cpu") throw error;
      useCpu = true;
      model = undefined;
      return generate(data);
    });
    result = { audio };
  } catch (error) {
    result = { error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(result, { transfer: [] });
};
