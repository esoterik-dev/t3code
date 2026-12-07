/**
 * Chatterbox Turbo by Resemble AI, 4-bit quantized, run with Transformers.js 4. It speaks in the
 * voice of a short reference recording: a bundled default voice or one the user adds.
 */

export const CHATTERBOX_MODEL_ID = "ResembleAI/chatterbox-turbo-ONNX";
export const CHATTERBOX_DTYPE = "q4";
export const CHATTERBOX_SAMPLE_RATE = 24_000;

// Transformers.js 4 keeps its downloads in this cache under each file's Hub URL, so files
// downloaded from Settings are the ones Voice Chat loads.
export const TRANSFORMERS_CACHE = "transformers-cache";
const REPO_URL = `https://huggingface.co/${CHATTERBOX_MODEL_ID}/resolve/main/`;

export const CHATTERBOX_FILES = [
  { path: "config.json", size: 1_188 },
  { path: "generation_config.json", size: 55 },
  { path: "preprocessor_config.json", size: 130 },
  { path: "tokenizer.json", size: 3_562_272 },
  { path: "tokenizer_config.json", size: 414 },
  { path: "onnx/embed_tokens_q4.onnx", size: 2_844 },
  { path: "onnx/embed_tokens_q4.onnx_data", size: 37_286_384 },
  { path: "onnx/speech_encoder_q4.onnx", size: 1_200_346 },
  { path: "onnx/speech_encoder_q4.onnx_data", size: 229_560_112 },
  { path: "onnx/language_model_q4.onnx", size: 274_572 },
  { path: "onnx/language_model_q4.onnx_data", size: 204_456_572 },
  { path: "onnx/conditional_decoder_q4.onnx", size: 2_179_022 },
  { path: "onnx/conditional_decoder_q4.onnx_data", size: 246_397_384 },
].map((file) => ({ ...file, url: `${REPO_URL}${file.path}` }));

/** The reference recording Resemble AI publishes with the model, 24 kHz mono WAV. */
export const CHATTERBOX_DEFAULT_VOICE = {
  url: "https://huggingface.co/onnx-community/chatterbox-ONNX/resolve/main/default_voice.wav",
  size: 714_320,
};

/** Cache entry holding the user's own voice, as 24 kHz mono WAV. */
export const CHATTERBOX_VOICE_CACHE = "chatterbox-voices";
export const CHATTERBOX_CUSTOM_VOICE_URL = "https://t3code.local/chatterbox/custom-voice.wav";
/** Told when the user's voice changes, so running workers encode the new one. */
export const CHATTERBOX_VOICE_CHANNEL = "t3code:chatterbox-voice";

export const CHATTERBOX_SIZE =
  CHATTERBOX_FILES.reduce((sum, file) => sum + file.size, 0) + CHATTERBOX_DEFAULT_VOICE.size;

/** Recordings longer than this add nothing to the voice but slow down encoding. */
export const CHATTERBOX_MAX_VOICE_SECONDS = 20;
