/** Supertonic 3 by Supertone: a fast multilingual text-to-speech model run with ONNX Runtime. */

export const SUPERTONIC_CACHE = "supertonic-3";
const SUPERTONIC_REPO_URL = "https://huggingface.co/Supertone/supertonic-3/resolve/main/";

export const SUPERTONIC_SESSIONS = [
  "duration_predictor",
  "text_encoder",
  "vector_estimator",
  "vocoder",
] as const;

/** Every file the model needs except voices, with sizes for download progress. */
export const SUPERTONIC_FILES = [
  { path: "onnx/tts.json", size: 8_253 },
  { path: "onnx/unicode_indexer.json", size: 277_676 },
  { path: "onnx/duration_predictor.onnx", size: 3_700_147 },
  { path: "onnx/text_encoder.onnx", size: 36_416_150 },
  { path: "onnx/vector_estimator.onnx", size: 256_534_781 },
  { path: "onnx/vocoder.onnx", size: 101_424_195 },
] as const;
const SUPERTONIC_VOICE_SIZE = 292_000;
export const SUPERTONIC_SIZE =
  SUPERTONIC_FILES.reduce((sum, file) => sum + file.size, 0) + SUPERTONIC_VOICE_SIZE;

export const supertonicUrl = (path: string) => `${SUPERTONIC_REPO_URL}${path}`;
export const supertonicVoicePath = (voice: string) => `voice_styles/${voice}.json`;

export const SUPERTONIC_VOICES = [
  { id: "F1", name: "Female 1" },
  { id: "F2", name: "Female 2" },
  { id: "F3", name: "Female 3" },
  { id: "F4", name: "Female 4" },
  { id: "F5", name: "Female 5" },
  { id: "M1", name: "Male 1" },
  { id: "M2", name: "Male 2" },
  { id: "M3", name: "Male 3" },
  { id: "M4", name: "Male 4" },
  { id: "M5", name: "Male 5" },
] as const;
export const supertonicVoice = (id: string) =>
  SUPERTONIC_VOICES.find((voice) => voice.id === id) ?? SUPERTONIC_VOICES[0];

/** The languages Supertonic 3 was trained on, by the tag it expects around the text. */
export const SUPERTONIC_LANGUAGES = [
  { id: "en", name: "English" },
  { id: "ar", name: "Arabic" },
  { id: "bg", name: "Bulgarian" },
  { id: "hr", name: "Croatian" },
  { id: "cs", name: "Czech" },
  { id: "da", name: "Danish" },
  { id: "nl", name: "Dutch" },
  { id: "et", name: "Estonian" },
  { id: "fi", name: "Finnish" },
  { id: "fr", name: "French" },
  { id: "de", name: "German" },
  { id: "el", name: "Greek" },
  { id: "hi", name: "Hindi" },
  { id: "hu", name: "Hungarian" },
  { id: "id", name: "Indonesian" },
  { id: "it", name: "Italian" },
  { id: "ja", name: "Japanese" },
  { id: "ko", name: "Korean" },
  { id: "lv", name: "Latvian" },
  { id: "lt", name: "Lithuanian" },
  { id: "pl", name: "Polish" },
  { id: "pt", name: "Portuguese" },
  { id: "ro", name: "Romanian" },
  { id: "ru", name: "Russian" },
  { id: "sk", name: "Slovak" },
  { id: "sl", name: "Slovenian" },
  { id: "es", name: "Spanish" },
  { id: "sv", name: "Swedish" },
  { id: "tr", name: "Turkish" },
  { id: "uk", name: "Ukrainian" },
  { id: "vi", name: "Vietnamese" },
] as const;
export const supertonicLanguage = (id: string) =>
  SUPERTONIC_LANGUAGES.find((language) => language.id === id) ?? SUPERTONIC_LANGUAGES[0];
