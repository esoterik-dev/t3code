import {
  DEFAULT_SPEECH_POST_PROCESSING_PROMPT,
  type EnvironmentSpeechPostProcessingRequest,
  type EnvironmentVoiceReplySummaryRequest,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import { resolveSpeechPostProcessingModelSelection } from "@t3tools/shared/serverSettings";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import { buildTranscriptionPostProcessingPrompt } from "../textGeneration/TranscriptionPostProcessing.ts";
import { applySpeechAliases } from "./customWords.ts";
import { SpeechOperationError } from "./SpeechService.ts";

export class SpeechPostProcessing extends Context.Service<
  SpeechPostProcessing,
  {
    readonly process: (
      input: EnvironmentSpeechPostProcessingRequest,
    ) => Effect.Effect<{ readonly text: string }, SpeechOperationError>;
    readonly summarizeReply: (
      input: EnvironmentVoiceReplySummaryRequest,
    ) => Effect.Effect<{ readonly text: string }, SpeechOperationError>;
  }
>()("t3/speech/postProcessing/SpeechPostProcessing") {}

// The reply length is bounded so a long tool-heavy turn cannot overflow the cleanup model.
const MAX_SUMMARY_REPLY_CHARS = 60_000;

export function buildVoiceReplySummaryPrompt(request: string, reply: string): string {
  const trimmedReply =
    reply.length > MAX_SUMMARY_REPLY_CHARS
      ? `${reply.slice(0, MAX_SUMMARY_REPLY_CHARS / 2)}
[...]
${reply.slice(-MAX_SUMMARY_REPLY_CHARS / 2)}`
      : reply;
  return `You are the voice of a coding assistant. The user is talking to the assistant through a voice interface and cannot see the screen while listening. The full written reply is already shown in the chat; your text will only be read aloud by a text-to-speech engine.

Rewrite the assistant's reply below as a short spoken response to the user's request:
- Speak directly to the user in the first person, as the assistant ("I updated the config...").
- Lead with the outcome or answer. Mention only what matters to the user: what was done, the key result, any decision or question that needs their input.
- Keep it to one to four short, natural sentences. Usually under 60 words. Longer only if the user asked for an explanation.
- No Markdown, lists, code, file paths, URLs, symbols, or emoji. Say names of files or functions only when essential, in plain words.
- If the reply asks the user a question or needs approval, end with that question.
- Do not invent anything that is not in the reply.

<user_request>
${request}
</user_request>

<assistant_reply>
${trimmedReply}
</assistant_reply>

Return only a JSON object with a single "transcription" string containing the spoken response. Do not include Markdown fences or commentary.`;
}

const make = Effect.gen(function* () {
  const settingsService = yield* ServerSettings.ServerSettingsService;
  const fileSystem = yield* FileSystem.FileSystem;
  const textGeneration = yield* TextGeneration.TextGeneration;
  const providerRegistry = yield* ProviderRegistry.ProviderRegistry;
  return SpeechPostProcessing.of({
    process: Effect.fn("SpeechPostProcessing.process")(
      function* (input) {
        if (input.transcript.trim().length === 0) return { text: input.transcript };
        const settings = yield* settingsService.getSettings;
        const providers = yield* providerRegistry.getProviders;
        const { mode, customInstructions } = input.options.speechPostProcessingPrompt;
        const instructions =
          (mode === "custom" ? customInstructions.trim() : "") ||
          DEFAULT_SPEECH_POST_PROCESSING_PROMPT;
        // Providers run in a working directory; cleanup must not read a checkout.
        const cwd = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-voice-cleanup-" });
        const generated = yield* textGeneration.generateTranscriptionPostProcessing({
          cwd,
          prompt: buildTranscriptionPostProcessingPrompt(
            instructions,
            input.transcript,
            input.draft,
            input.options.speechCorrectionWord,
          ),
          modelSelection: resolveSpeechPostProcessingModelSelection(settings, providers),
        });
        const text = generated.transcription.trim();
        return {
          text:
            text.length > 0
              ? applySpeechAliases(text, input.options.speechCustomWords)
              : input.transcript,
        };
      },
      Effect.scoped,
      Effect.mapError((cause) => new SpeechOperationError({ operation: "post-processing", cause })),
    ),
    summarizeReply: Effect.fn("SpeechPostProcessing.summarizeReply")(
      function* (input) {
        if (input.reply.trim().length === 0) return { text: "" };
        const settings = yield* settingsService.getSettings;
        const providers = yield* providerRegistry.getProviders;
        const cwd = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-voice-summary-" });
        const generated = yield* textGeneration.generateTranscriptionPostProcessing({
          cwd,
          prompt: buildVoiceReplySummaryPrompt(input.request, input.reply),
          modelSelection: resolveSpeechPostProcessingModelSelection(settings, providers),
        });
        return { text: generated.transcription.trim() };
      },
      Effect.scoped,
      Effect.mapError((cause) => new SpeechOperationError({ operation: "post-processing", cause })),
    ),
  });
});

export const layer = Layer.effect(SpeechPostProcessing, make);
