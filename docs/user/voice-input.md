# Voice input

Dictate into the composer, citation comments, diff/file annotations, PR comments, and desktop browser annotations. Ordinary dictation adds text to your draft for review.

## Choose where audio goes

- **Web and desktop**: Nothing is recorded or sent until you choose a destination in **Settings → Voice → Transcribe with**:
  - **On this Mac (Apple Speech)** (macOS 26+ desktop): Transcribes locally on your Mac (silence filtering and filler removal unavailable; dictionary applies only with cleanup enabled).
  - **A connected environment**: Sends audio over your authenticated connection to transcribe locally on that host and discards the audio. Never silently fails over to another host.
  - **Cloud providers (OpenAI, Grok Voice Transcribe, OpenRouter, ElevenLabs)**: Configure an API key (or [secret reference](./secrets.md)) on an environment to forward recordings to that provider. For OpenRouter you can choose **Sign in with OpenRouter** instead of pasting a key. Dictation starts on a default OpenRouter model; each user can pick another from its live STT catalog in **Settings → Voice**, and T3 Code requests zero data retention.
- **Mobile (iOS and Android)**: Transcribes on-device by default (iOS 26+ or Android 12+ with compatible Google speech services; first use may download a speech model, then works offline). To transcribe on a paired environment or cloud provider instead, configure **Settings → Voice → Transcribe on**. Keep T3 Code open while dictating on Android.

## Set up a local transcription model

In **Settings → Voice → Transcription**, filter by language, download a model, and select **Use model** (reuses matching files from Handy or the Hugging Face cache, or link an existing file via **Use existing**—Core ML/ONNX/MLX builds aren't supported).

- **Advanced**: Configure GPU/CPU (**Auto** falls back to CPU once on GPU error), idle unload timeout, and **Streaming transcription** (disable if live preview lags).
- **Unload now** in **Advanced** frees the loaded model from memory while the engine is idle. The model stays downloaded and selected and loads again when you next transcribe.

## Dictate and shortcuts

- Press the microphone button or `mod+shift+d` to start/stop (`Esc` discards; max recording length: **5 minutes**).
- Configure tap vs. hold behavior in **Settings → Voice → Dictation shortcut** (**Auto**, **Hold**, or **Toggle**), or remap the chord in [Keybindings](./keybindings.md).
- Pressing **Send** (or Save/Comment/Submit) while recording finishes transcription and submits automatically.

## Have a voice conversation

In the web or desktop composer, choose **Start voice chat** beside the microphone. The orb appears above the composer and your words appear as you speak. Pause for three seconds to send. You can adjust the pause in **Settings → Voice → Voice Chat → Silence before sending**.

With a batch-only transcription model, T3 Code sends short audio segments to the selected destination for the preview, then transcribes the complete utterance when you pause. Cloud providers may bill for both.

T3 Code reads new assistant text aloud as sentences arrive and listens again after the reply. Use the speaker and microphone buttons to mute either side, or the close button to end the conversation. Approvals and multiple-choice questions use the usual chat controls.

In the desktop app, type **/voice** in the composer, choose the picture-in-picture button in the Voice Chat controls (it shows and hides the pill), or turn on **Settings → Voice → Voice Chat → Floating window** to show a small always-on-top pill. It starts and ends Voice Chat in the thread open in the main window, mutes the microphone or speaker, and its pencil button starts a new chat from a typed message. Voice Chat keeps working while the main window is minimized. Drag the pill by its edge or background to move it: the cursor turns into a hand there. The minus button at the end of the pill, **/voice**, or the picture-in-picture button again hides it without ending Voice Chat.

**Read replies** chooses what Voice Chat says. **Verbose** reads the whole reply as the agent writes it. **Summary** waits for the turn to finish, then sends your message and the reply to the transcript cleanup model, which writes a short spoken answer; the chat still shows the full reply. If the summary fails, Voice Chat reads the full reply.

With **Interrupt when I speak** on, talking over a reply stops it and starts listening. If the agent is still working, what you say is sent as a steer or queued follow-up. Echo cancellation removes most of a voice model's or speech server's audio from the microphone, but the system voice can trigger an interruption through speakers, so use headphones or turn the setting off.

With **Acknowledge messages** on, Voice Chat says a short phrase such as "On it" as soon as your spoken message is sent. **Speaking speed** sets how fast replies are read, from 0.75× to 2×. With Kokoro, **Voice** picks one of its 28 English voices, American or British; each voice downloads the first time it speaks.

Under **Speak replies with**, choose one of:

- **System voice**: a voice installed with your operating system.
- **Voice model**: a neural voice that runs in the app, on your device. Under **Models**, download or delete each model and filter to the downloaded ones; otherwise a model downloads from Hugging Face the first time it speaks.
  - **Supertonic 3** (recommended, about 400 MB): ten voices in 31 languages, and fast even on the CPU. Pick the **Voice** and the **Language** replies are read in.
  - **Kokoro** INT8 or FP32: 28 English voices. INT8 is smaller and uses less memory; with **Advanced → Hardware** set to GPU, Kokoro always uses FP32, the only Kokoro model that speaks correctly on WebGPU.
  - **Chatterbox Turbo** (about 720 MB): speaks in a default voice or in your own. Choose **Add recording** under **Voice** and pick 5 to 20 seconds of one person speaking clearly; any audio format works. It is slow on the CPU, so set **Advanced → Hardware** to GPU. The model has no speed control of its own, so Voice Chat changes the speed afterwards without changing the pitch.
- **Speech server**: a text-to-speech server you run that offers the OpenAI speech API (`POST /v1/audio/speech`). Enter its **Address**, and optionally a **Model**, **Voice** and **API key**. The server must allow requests from the app (CORS) and return WAV audio. The API key is saved in the app's settings on this device, not in a keychain.

**Advanced → Hardware** applies to all voice models: GPU uses WebGPU and falls back to the CPU when WebGPU isn't available.

## Improve recognition and cleanup

- **Language & translation**: Pick a language or **Auto** (plus **Translate to English** where supported).
- **Personal & project dictionaries**: Add custom terms and common misspelling aliases in **Settings → Voice** (device-level) or scoped to a project/environment (up to 100 combined entries; project entries take priority).
- **Silence filtering & filler removal**: Skip silence (on by default) and strip hesitation words.
- **Transcript cleanup** (off by default): Sends the finished transcript and surrounding draft text (never audio) to your [text generation model](./text-generation.md) (or a dedicated **Cleanup model**) to fix punctuation, numbers, and spoken self-corrections (optionally using a custom **Correction cue** like "scratch that"). Press **Skip** during cleanup to insert raw text.

## Microphones and testing

- **Microphone priority**: Rank built-in, wired, Bluetooth, and CarPlay (iOS) devices in **Settings → Voice**—T3 Code uses the first connected device in the list.
- **Test**: Use **Test microphone** (local 10-second loopback, no transcription) to verify input, and **Test model** to preview raw transcription without cleanup.
- **Test voice chat**: Use **Test voice** in **Settings → Voice → Voice Chat** (on the selected voice model, in the speech server settings, or next to the system voice) to hear a sample reply exactly as Voice Chat reads assistant messages. The first test of a voice model downloads it.
- Browser recording requires **HTTPS** or `localhost`—for plain-HTTP remote servers, use the desktop app.
