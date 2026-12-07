import { ReadAloudSettingsSection } from "./ReadAloudSettingsSection";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { m } from "~/i18n/messages";
import {
  cancelEnvironmentSpeechModelDownload,
  downloadEnvironmentSpeechModel,
  getEnvironmentSpeechModels,
  getEnvironmentSpeechStatus,
  linkEnvironmentSpeechModels,
  removeEnvironmentSpeechModel,
  selectEnvironmentSpeechModel,
  unloadEnvironmentSpeechModel,
  updateEnvironmentSpeechAcceleration,
  updateEnvironmentSpeechModelUnloadTimeout,
} from "@t3tools/client-runtime/voice-input";
import type { PreparedConnection } from "@t3tools/client-runtime/connection";
import {
  AuthFilesystemReadScope,
  AuthSettingsWriteScope,
  CLOUD_SPEECH_LABELS,
  CloudSpeechProvider,
  DEFAULT_OPENROUTER_TRANSCRIPTION_MODEL,
  DEFAULT_SPEECH_POST_PROCESSING_PROMPT,
  type EnvironmentId,
  type EnvironmentSpeechModel,
  type EnvironmentSpeechStatus,
  type ProjectId,
  type SpeechAcceleration,
  SPEECH_AUTO_SEND_SILENCE_SECONDS,
  type SpeechAutoSendSilenceSeconds,
  INTERACTIVE_VOICE_SPEEDS,
  type InteractiveVoiceSpeed,
  type SpeechBenchmarkTier,
  type SpeechCustomWords,
  type SpeechModelUnloadTimeout,
  type VoiceShortcutMode,
} from "@t3tools/contracts";
import { createModelSelection, pickModelSelection } from "@t3tools/shared/model";
import { resolveSpeechPostProcessingModelSelection } from "@t3tools/shared/serverSettings";
import {
  cloudSpeechLanguages,
  recommendSpeechModels,
  speechModelDownloadPercent,
  type SpeechRecommendationRole,
} from "@t3tools/shared/speech";
import {
  AudioWaveformIcon,
  AudioLinesIcon,
  CheckIcon,
  DownloadIcon,
  LanguagesIcon,
  KeyRoundIcon,
  LaptopIcon,
  ListFilterIcon,
  MonitorIcon,
  MicOffIcon,
  MicIcon,
  PlusIcon,
  RefreshCwIcon,
  ServerIcon,
  SpeakerIcon,
  SquareIcon,
  StarIcon,
  Trash2Icon,
  UnplugIcon,
  Volume2Icon,
  XIcon,
  ZapIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { msg, T, useGT, useLocale, useMessages, Var, plural, part, type Msg } from "gt-react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { supportsAppleSpeechLocale, useAppleSpeechLocales } from "../../speech/appleSpeech";
import { cn } from "~/lib/utils";
import {
  listAudioInputs,
  updateMicrophoneOrder,
  type BrowserMicrophone,
} from "../../speech/browserMicrophones";
import {
  microphoneOrder,
  preferredMicrophoneId,
  rememberMicrophones,
} from "../../speech/microphoneOrder";
import { preferredSpeechLanguages } from "../../speech/preferredSpeechLanguages";
import {
  chooseAudioDestination,
  chooseTranscriptCleanup,
  useCleanupGrant,
} from "../../speech/voiceConsent";
import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import {
  createVoicePlayer,
  voiceOutputSettings,
  type VoicePlayer,
} from "../../speech/interactiveVoicePlayback";
import {
  BROWSER_VOICE_MODEL_INFO,
  BROWSER_VOICE_MODELS,
  type BrowserVoiceModel,
  deleteBrowserVoiceModel,
  downloadBrowserVoiceModel,
  isBrowserVoiceModel,
  listBrowserVoiceDownloads,
} from "../../speech/browserVoiceModels";
import {
  type ChatterboxCustomVoice,
  deleteChatterboxVoice,
  readChatterboxVoice,
  saveChatterboxVoice,
} from "../../speech/chatterboxVoice";
import { speechServerEndpoint } from "../../speech/speechServer";
import {
  SUPERTONIC_LANGUAGES,
  SUPERTONIC_VOICES,
  supertonicLanguage,
  supertonicVoice,
} from "../../speech/supertonic";
import { readVoiceWidgetOpen, toggleVoiceWidget } from "../../voiceWidget/host";
import { KOKORO_VOICES, kokoroVoice } from "../../speech/kokoroModels";
import { runEnvironmentSpeech } from "../../speech/runEnvironmentSpeech";
import { consumeVoiceText } from "../../speech/voiceReplyText";
import {
  getTextGenerationModelOptionsByInstance,
  resolveAppModelSelectionState,
} from "../../modelSelection";
import { useTextGenerationTargets } from "../../textGenerators";
import { useEnvironmentProviders, useEnvironments } from "../../state/environments";
import { useEnvironmentScope } from "../../state/session";
import { EMPTY_SERVER_PROVIDERS } from "../../state/server";
import {
  useEnvironmentSpeechInput,
  APPLE_SPEECH_LABEL,
  useVoiceTranscriptionDestination,
} from "../../speech/useEnvironmentSpeechInput";
import { ComposerSpeechRecordingPill } from "../chat/ComposerSpeechButton";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { SpeechProviderIcon as CloudSpeechLogo } from "./SpeechProviderIcon";
import { TraitsPicker } from "../chat/TraitsPicker";
import { VoiceInputSetup } from "../chat/VoiceInputSetup";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { Input } from "../ui/input";
import { Menu, MenuCheckboxItem, MenuPopup, MenuTrigger } from "../ui/menu";
import {
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { MicrophoneOrderList } from "./MicrophoneOrderList";
import { MicrophoneTest } from "./MicrophoneTest";
import { CloudVoiceConfiguration, OpenRouterDictationModel } from "./CloudVoiceConfiguration";
import { ModelBenchmarks, orderSpeechLanguages } from "./SpeechModelComparison";
import { languageLabel, SpeechLanguageSelect } from "./SpeechLanguageSelect";
import { filterSpeechModels, type SpeechModelSort } from "./speechModelBrowser";
import { AdvancedSettings } from "./AdvancedSettings";
import { ModelCatalogToolbar } from "./ModelCatalogToolbar";
import {
  SETTINGS_PICKER_TRIGGER_CLASSNAME,
  SettingsPageContainer,
  SettingsRow,
  SettingsSearchTarget,
  SettingsSection,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useOptionalSettingsScope, useSettingsScope } from "./SettingsScopeContext";
import { useScopedModelDisabledReason } from "./useScopedModelAvailability";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const OFF = "off";
const UNSET = "unset";
const DEVICE = "device";
const formatSize = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} MB`;
const SHORTCUT_MODES: Record<VoiceShortcutMode, { label: string | Msg; hint: string }> = {
  auto: {
    label: msg({ context: "dictation shortcut mode" })`Auto`,
    hint: msg("Tap to toggle, hold to talk"),
  },
  hold: {
    label: msg({ context: "dictation shortcut mode: record while the key is held" })`Hold`,
    hint: msg("Record while held"),
  },
  toggle: {
    label: msg({ context: "dictation shortcut mode: tap to start and stop" })`Toggle`,
    hint: msg("Tap to start, tap to stop"),
  },
};
const UNLOAD_LABELS: Record<SpeechModelUnloadTimeout, string | Msg> = {
  never: msg({ context: "unload the speech model" })`Never`,
  immediately: msg("Immediately"),
  min_2: msg("After 2 minutes"),
  min_5: msg("After 5 minutes"),
  min_10: msg("After 10 minutes"),
  min_15: msg("After 15 minutes"),
  hour_1: msg("After 1 hour"),
};
const normalizeTerm = (value: string) => value.replace(/\s+/g, " ").trim().normalize("NFC");
const spellingsOf = (words: SpeechCustomWords) =>
  new Set(
    words.flatMap(({ term, aliases }) =>
      [term, ...aliases].map((spelling) => spelling.toLocaleLowerCase()),
    ),
  );

type ModelCardProps = {
  readonly model: EnvironmentSpeechModel;
  readonly comparisonLanguages: readonly string[];
  readonly recommendation: SpeechRecommendationRole | undefined;
  readonly benchmarkTier: SpeechBenchmarkTier | undefined;
  readonly busy: boolean;
  readonly canCancel: boolean;
  readonly onDownload: () => void;
  readonly onSelect: () => void;
  readonly onCancel: () => void;
  readonly onDelete: () => void;
  readonly testControls?: ReactNode;
  /** Keeps the controls under the text, so a live test never squeezes the model's details. */
  readonly stacked?: boolean;
  readonly children?: ReactNode;
};

function ModelBadge(props: { icon: ReactNode; label: string; tooltip: string }) {
  return (
    <SharedTooltipTrigger render={<Badge variant="outline" />} label={props.tooltip}>
      {props.icon}
      {props.label}
    </SharedTooltipTrigger>
  );
}

function ModelCard(props: ModelCardProps) {
  const gt = useGT();
  const locale = useLocale();
  const { model } = props;
  const downloading = model.state === "downloading" || model.state === "verifying";
  const removeLabel = model.linkedFrom
    ? gt`Stop using your ${{ name: model.name }} file; the file stays on disk`
    : gt`Delete ${{ name: model.name }}`;
  const percent = speechModelDownloadPercent(model.downloaded ?? 0, model.size);
  return (
    <div className="@container/model px-3 py-3">
      <div
        className={cn(
          "flex flex-col gap-2.5",
          !props.stacked &&
            "@min-[28rem]/model:flex-row @min-[28rem]/model:items-start @min-[28rem]/model:gap-4",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium leading-5">{model.name}</span>
            {props.recommendation ? (
              <ModelBadge
                icon={<StarIcon className="mr-1 size-3" />}
                label={
                  props.recommendation === "recommended"
                    ? gt`Recommended`
                    : props.recommendation === "faster"
                      ? gt({ context: "speech model badge, quicker than Recommended" })`Faster`
                      : gt`More accurate`
                }
                tooltip={
                  props.recommendation === "recommended"
                    ? gt`Balanced accuracy and speed for your selected languages on Handy’s reference benchmarks.`
                    : props.recommendation === "faster"
                      ? gt`Quicker than Recommended on this reference tier, with useful accuracy.`
                      : gt`Higher accuracy with a longer reference processing budget for your selected languages.`
                }
              />
            ) : null}
            {model.supportsStreaming ? (
              <ModelBadge
                icon={<AudioLinesIcon className="mr-1 size-3" />}
                label={gt`Live preview`}
                tooltip={gt`Shows words in your draft as you speak, before the recording finishes.`}
              />
            ) : null}
            {model.supportsTranslation ? (
              <ModelBadge
                icon={<LanguagesIcon className="mr-1 size-3" />}
                label={gt`Translate`}
                tooltip={gt`Can write English text from speech in another language. Turn on Translate to English to use it.`}
              />
            ) : null}
          </div>
          {model.description ? (
            <p className="mt-0.5 text-xs leading-normal text-muted-foreground">
              {model.description}
            </p>
          ) : null}
          {model.linkedFrom ? (
            <p className="mt-0.5 break-all text-2xs text-muted-foreground">
              <T>
                Using your file at <Var>{model.linkedFrom}</Var>
              </T>
            </p>
          ) : null}
          <ModelBenchmarks
            model={model}
            languages={props.comparisonLanguages}
            tier={props.benchmarkTier}
            facts={[
              ...(model.languages.length > 1
                ? [
                    gt`${plural(
                      { count: model.languages.length },
                      {
                        one: part`${{ count: model.languages.length }} language`,
                        other: part`${{ count: model.languages.length }} languages`,
                      },
                    )}`,
                  ]
                : model.benchmark
                  ? []
                  : [languageLabel(model.languages[0] ?? "", locale)]),
              formatSize(model.size),
            ]}
          />
          {downloading ? (
            <div className="mt-2">
              <div
                role="progressbar"
                aria-label={gt`${{ name: model.name }} download progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="h-1 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full bg-primary transition-[width] duration-200"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="mt-1 text-2xs text-muted-foreground">
                {model.state === "verifying"
                  ? gt`Verifying download…`
                  : gt`${{ percent }}% downloaded`}
              </p>
            </div>
          ) : null}
        </div>
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">
          {props.testControls}
          {downloading ? (
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={gt`Cancel ${{ name: model.name }} download`}
              disabled={!props.canCancel}
              onClick={props.onCancel}
            >
              <XIcon className="size-3.5" />
            </Button>
          ) : model.state === "downloadable" ? (
            <Button size="sm" variant="outline" disabled={props.busy} onClick={props.onDownload}>
              <DownloadIcon />
              <T>Download</T>
            </Button>
          ) : model.active ? (
            <Button size="sm" variant="secondary" disabled>
              <CheckIcon />
              <T>Selected</T>
            </Button>
          ) : (
            <Button size="sm" variant="outline" disabled={props.busy} onClick={props.onSelect}>
              <T>Use model</T>
            </Button>
          )}
          {model.state === "installed" ? (
            <SharedTooltipTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="outline"
                  disabled={props.busy}
                  aria-label={removeLabel}
                  onClick={props.onDelete}
                />
              }
              label={removeLabel}
            >
              {model.linkedFrom ? <UnplugIcon /> : <Trash2Icon />}
            </SharedTooltipTrigger>
          ) : null}
        </div>
      </div>
      {props.children}
    </div>
  );
}

function DictionaryEditor(props: {
  readonly label: string;
  readonly words: SpeechCustomWords;
  readonly disabled?: boolean;
  readonly onChange: (words: SpeechCustomWords) => void;
}) {
  const gt = useGT();
  const { words, label, disabled = false, onChange } = props;
  const [termDraft, setTermDraft] = useState("");
  const [aliasDraft, setAliasDraft] = useState<{ term: string; value: string } | null>(null);
  const spellings = spellingsOf(words);
  const seen = new Set(spellings);
  const newTerms = termDraft
    .split(/[,\n]/)
    .map(normalizeTerm)
    .filter((term) => {
      const key = term.toLocaleLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const canAddTerm =
    !disabled &&
    newTerms.length > 0 &&
    newTerms.every((term) => term.length <= 50) &&
    words.length + newTerms.length <= 100;
  const addTerm = () => {
    if (!canAddTerm) return;
    onChange([...words, ...newTerms.map((term) => ({ term, aliases: [] }))]);
    setTermDraft("");
  };
  const addAlias = () => {
    if (!aliasDraft) return;
    const value = normalizeTerm(aliasDraft.value);
    if (!value || value.length > 50 || spellings.has(value.toLocaleLowerCase())) return;
    onChange(
      words.map((entry) =>
        entry.term === aliasDraft.term && entry.aliases.length < 8
          ? { term: entry.term, aliases: [...entry.aliases, value] }
          : entry,
      ),
    );
    setAliasDraft(null);
  };
  return (
    <>
      <div className="flex items-start gap-2">
        {/* One line while empty, so a wrapped placeholder never makes the field taller than Add. */}
        <div className="min-w-0 flex-1 [&_textarea]:placeholder-shown:whitespace-nowrap">
          <Textarea
            value={termDraft}
            rows={1}
            maxLength={5_100}
            disabled={disabled}
            placeholder={gt`Add words, separated by commas`}
            aria-label={gt`Add a word or phrase to the ${{ label }}`}
            onChange={(event) => setTermDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key !== "Enter" || event.shiftKey) return;
              event.preventDefault();
              addTerm();
            }}
          />
        </div>
        <Button type="button" variant="outline" disabled={!canAddTerm} onClick={addTerm}>
          <PlusIcon />
          <T>Add</T>
        </Button>
      </div>
      {words.length > 0 ? (
        <ul
          aria-label={`${label} entries`}
          className="mt-2.5 flex flex-col gap-1.5 @min-[32rem]/settings-row:flex-row @min-[32rem]/settings-row:flex-wrap"
        >
          {words.map(({ term, aliases }) => (
            <li
              key={term}
              className="flex items-center gap-1 rounded-md border border-border/60 bg-muted/30 py-0.5 pl-2 pr-0.5 text-xs"
            >
              <span className="font-medium">{term}</span>
              {aliases.length > 0 ? (
                <span className="text-muted-foreground">← {aliases.join(", ")}</span>
              ) : null}
              {aliasDraft?.term === term ? (
                <Input
                  autoFocus
                  value={aliasDraft.value}
                  maxLength={50}
                  aria-label={gt`Alias for ${{ term }}`}
                  placeholder={gt`Misspelling`}
                  className="ms-auto w-32"
                  onChange={(event) => setAliasDraft({ term, value: event.target.value })}
                  onBlur={() => setAliasDraft(null)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      // Unmounting the focused input lets the dialog move focus to a control whose
                      // tooltip would swallow the next Esc; the surface keeps Esc closing Settings.
                      event.currentTarget.closest<HTMLElement>("[data-app-modal]")?.focus();
                      setAliasDraft(null);
                    }
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    addAlias();
                  }}
                />
              ) : (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-muted"
                  className="ms-auto"
                  disabled={disabled || aliases.length >= 8}
                  aria-label={gt`Add an alias for ${{ term }}`}
                  onClick={() => setAliasDraft({ term, value: "" })}
                >
                  <T>Alias</T>
                </Button>
              )}
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                disabled={disabled}
                aria-label={gt`Remove ${{ term }}`}
                onClick={() => onChange(words.filter((entry) => entry.term !== term))}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** Vocabulary stored on the environment with the project, read by everyone who dictates there. */
function ProjectDictionaryRow() {
  const setting = useSearchableSetting();
  const gt = useGT();
  const scope = useOptionalSettingsScope();
  const words = useScopedSettings((settings) => settings.speechProjectCustomWords);
  const updateScopedSettings = useUpdateScopedSettings();
  if (scope === null) return null;
  const isProjectScope = scope.scope.kind === "project" || scope.scope.kind === "checkout";
  return (
    <SettingsRow
      serverScoped
      settingKeys={["speechProjectCustomWords"]}
      {...setting("speech-project-dictionary")}
      title={isProjectScope ? gt`Project dictionary` : gt`Shared dictionary`}
      description={
        isProjectScope
          ? gt`Used by everyone who dictates in ${{ label: scope.scope.label }}.`
          : gt`Used by everyone who dictates on this environment.`
      }
    >
      <div className="mt-3 pb-2">
        <DictionaryEditor
          label={isProjectScope ? gt`project dictionary` : gt`shared dictionary`}
          words={words}
          disabled={scope.connectedEnvironments.length === 0}
          onChange={(next) => updateScopedSettings({ speechProjectCustomWords: next })}
        />
      </div>
    </SettingsRow>
  );
}

/** Cleanup runs on the draft's environment, so its model is an environment setting there. */
function CleanupModelRow() {
  const setting = useSearchableSetting();
  const gt = useGT();
  const { environment, connectedEnvironments } = useSettingsScope();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const providersByEnvironment = useEnvironmentProviders();
  const providers =
    (environment?.serverConfig
      ? providersByEnvironment.get(environment.environmentId)
      : undefined) ?? EMPTY_SERVER_PROVIDERS;
  const targets = useTextGenerationTargets({
    environmentId: environment?.environmentId ?? null,
    settings,
    providers: providers.filter((provider) => provider.supportsTextGeneration !== false),
    projectId: null,
    selections: [
      settings.speechPostProcessingModelSelection,
      settings.textGenerationModelSelection,
    ],
  });
  const textGenerationProviders = targets.providers;
  const instanceEntries = targets.entries;
  const hasProvider = instanceEntries.some((entry) => entry.enabled && entry.isAvailable);
  const dedicated = settings.speechPostProcessingModelSelection !== null;
  const selection = resolveAppModelSelectionState(
    {
      ...settings,
      textGenerationModelSelection: resolveSpeechPostProcessingModelSelection(
        settings,
        textGenerationProviders,
      ),
    },
    textGenerationProviders,
  );
  const modelOptionsByInstance = getTextGenerationModelOptionsByInstance(
    settings,
    textGenerationProviders,
    selection.instanceId,
    selection.model,
  );
  const instanceEntry = instanceEntries.find((entry) => entry.instanceId === selection.instanceId);
  const modelDisabledReason = useScopedModelDisabledReason(settings, instanceEntries, true);
  const setModel = (next: ReturnType<typeof createModelSelection>) => {
    const reason = modelDisabledReason(next.instanceId, next.model);
    if (reason) {
      toastManager.add({
        type: "error",
        title: gt`Cleanup model not saved`,
        description: reason,
      });
      return;
    }
    updateSettings({ speechPostProcessingModelSelection: next });
  };
  return (
    <SettingsRow
      serverScoped
      settingKeys={["speechPostProcessingModelSelection"]}
      {...setting("speech-post-processing-model")}
      title={gt`Cleanup model`}
      description={gt`Model for transcript cleanup, such as a cheaper or faster one. When disabled, use the text generation model configured for this environment.`}
      control={
        connectedEnvironments.length === 0 ? (
          <span className="text-sm text-muted-foreground">
            <T>Connect an environment first.</T>
          </span>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-2 @min-[32rem]/settings-row:justify-end">
            {dedicated && (!hasProvider || !instanceEntry) ? (
              <span className="text-sm text-muted-foreground">
                <T>No text generation providers available.</T>
              </span>
            ) : null}
            {dedicated && hasProvider && instanceEntry ? (
              <>
                <ProviderModelPicker
                  environmentId={environment?.environmentId ?? null}
                  activeInstanceId={selection.instanceId}
                  model={selection.model}
                  lockedProvider={null}
                  instanceEntries={instanceEntries}
                  modelOptionsByInstance={modelOptionsByInstance}
                  triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
                  getModelDisabledReason={modelDisabledReason}
                  onInstanceModelChange={(instanceId, model) =>
                    setModel(pickModelSelection(selection, instanceId, model))
                  }
                />
                <TraitsPicker
                  provider={instanceEntry.driverKind}
                  models={instanceEntry.models}
                  model={selection.model}
                  modelOptions={selection.options ?? []}
                  allowPromptInjectedEffort={false}
                  triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
                  onModelOptionsChange={(options) =>
                    setModel(createModelSelection(selection.instanceId, selection.model, options))
                  }
                />
              </>
            ) : null}
            <Switch
              checked={dedicated}
              disabled={!dedicated && !hasProvider}
              onCheckedChange={(checked) =>
                updateSettings({
                  speechPostProcessingModelSelection: checked
                    ? createModelSelection(
                        settings.textGenerationModelSelection.instanceId,
                        settings.textGenerationModelSelection.model,
                        settings.textGenerationModelSelection.options,
                      )
                    : null,
                })
              }
              aria-label={gt`Use a separate cleanup model`}
            />
          </div>
        )
      }
    />
  );
}

function useVoiceModels(prepared: PreparedConnection | null) {
  const gt = useGT();
  const canManage = useEnvironmentScope(prepared?.environmentId ?? null, AuthSettingsWriteScope);
  const [models, setModels] = useState<readonly EnvironmentSpeechModel[]>([]);
  const [status, setStatus] = useState<EnvironmentSpeechStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [requestedDownload, setRequestedDownload] = useState<string | null>(null);
  const [actionConnection, setActionConnection] = useState(prepared);
  if (actionConnection !== prepared) {
    setActionConnection(prepared);
    setBusy(false);
    setRequestedDownload(null);
    setModels([]);
    setStatus(null);
    setLoadFailed(false);
  }
  const epoch = useRef(0);
  const refreshRevision = useRef(0);
  const refresh = useStableCallback(
    async (connection: PreparedConnection, mode: "foreground" | "progress") => {
      const current = epoch.current;
      const revision = ++refreshRevision.current;
      try {
        const [nextStatus, nextModels] = await Promise.all([
          runEnvironmentSpeech(getEnvironmentSpeechStatus(connection)),
          runEnvironmentSpeech(getEnvironmentSpeechModels(connection, mode === "foreground")),
        ]);
        if (current !== epoch.current || revision !== refreshRevision.current) return;
        setStatus(nextStatus);
        setModels((previous) => {
          if (mode === "foreground") return nextModels.models;
          const benchmarks = new Map(previous.map((model) => [model.id, model.benchmark]));
          return nextModels.models.map((model) => {
            const benchmark = benchmarks.get(model.id);
            return benchmark ? { ...model, benchmark } : model;
          });
        });
      } catch (error) {
        if (mode === "progress") return;
        if (current !== epoch.current || revision !== refreshRevision.current) return;
        setLoadFailed(true);
        toastManager.add({
          type: "error",
          title: gt`Could not load transcription models`,
          description:
            error instanceof Error
              ? (thrownErrorMessage(error, m) ?? error.message)
              : String(error),
        });
      }
    },
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the environment's model catalog when its connection becomes available
  useEffect(() => {
    epoch.current += 1;
    if (prepared) void refresh(prepared, "foreground");
    return () => {
      epoch.current += 1;
    };
  }, [prepared, refresh]);
  const downloading =
    requestedDownload !== null ||
    models.some((model) => model.state === "downloading" || model.state === "verifying");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls progress while a local request or the environment reports an active download
  useEffect(() => {
    if (!prepared || !downloading) return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      await refresh(prepared, "progress");
      if (!cancelled) timer = window.setTimeout(() => void poll(), 1_000);
    };
    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [downloading, prepared, refresh]);

  const run = async (label: string, work: () => Promise<unknown>, downloadId?: string) => {
    if (!prepared || !canManage) return;
    const current = epoch.current;
    if (downloadId) setRequestedDownload(downloadId);
    else setBusy(true);
    try {
      await work();
    } catch (error) {
      if (current === epoch.current)
        toastManager.add({
          type: "error",
          title: label,
          description:
            error instanceof Error
              ? (thrownErrorMessage(error, m) ?? error.message)
              : String(error),
        });
    }
    if (current === epoch.current) {
      if (downloadId) setRequestedDownload(null);
      else setBusy(false);
      await refresh(prepared, "foreground");
    }
  };
  return {
    models,
    status,
    loading: prepared !== null && status === null && !loadFailed,
    run,
    controlsDisabled: busy || downloading || !canManage,
    canCancel: canManage && !busy,
    requestedDownload,
  };
}

type VoiceModels = ReturnType<typeof useVoiceModels>;

function SpeechModelMemoryRow({
  prepared,
  catalog: { controlsDisabled, run },
}: {
  prepared: PreparedConnection;
  catalog: VoiceModels;
}) {
  const gt = useGT();
  const [loadState, setLoadState] = useState<
    Extract<EnvironmentSpeechStatus, { supported: true }>["modelLoadState"] | null
  >();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- model memory changes on the environment while Advanced is open
  useEffect(() => {
    if (controlsDisabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    const poll = async () => {
      const next = await runEnvironmentSpeech(getEnvironmentSpeechStatus(prepared), {
        signal,
      }).catch(() => null);
      if (signal.aborted) return;
      setLoadState(next?.supported ? (next.modelLoadState ?? null) : null);
      timer = window.setTimeout(() => void poll(), 1_000);
    };
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [controlsDisabled, prepared]);

  const description =
    loadState === "busy"
      ? gt`The speech engine is busy.`
      : loadState === "unloaded"
        ? gt`No speech model is loaded.`
        : loadState === null
          ? gt`Model memory status is unavailable.`
          : gt`The model reloads the next time you transcribe.`;
  return (
    <SettingsRow
      title={gt`Model memory`}
      description={<span aria-live="polite">{description}</span>}
      control={
        <Button
          variant="outline"
          size="sm"
          disabled={controlsDisabled || loadState !== "loaded"}
          onClick={() => {
            setLoadState(undefined);
            void run(gt`Could not unload the model`, () =>
              runEnvironmentSpeech(unloadEnvironmentSpeechModel(prepared)),
            );
          }}
        >
          <T>Unload now</T>
        </Button>
      }
    />
  );
}

function AdvancedSpeechSettings({
  prepared,
  catalog,
}: {
  prepared: PreparedConnection;
  catalog: VoiceModels;
}) {
  const messages = useMessages();
  const setting = useSearchableSetting();
  const gt = useGT();
  const settings = useClientSettings();
  const { run, controlsDisabled, status } = catalog;
  if (!status?.supported) return null;
  const supported = status;
  return (
    <AdvancedSettings targetIds={[setting("speech-streaming").id, setting("speech-hardware").id]}>
      <SettingsRow
        {...setting("speech-streaming")}
        title={gt`Streaming transcription`}
        description={
          supported.supportsStreaming
            ? gt`Transcribe while recording. Turn off to transcribe after stopping, which may help when live transcription falls behind.`
            : gt`This model doesn’t support native streaming.`
        }
        control={
          <Switch
            aria-label={gt`Streaming transcription`}
            disabled={!supported.supportsStreaming}
            checked={settings.speechStreaming}
            onCheckedChange={(checked) => void updateClientSettings({ speechStreaming: checked })}
          />
        }
      />
      <SettingsRow
        {...setting("speech-hardware")}
        title={gt`Hardware`}
        description={gt`Auto uses the environment’s GPU when it has one.`}
        control={
          <Select
            value={supported.acceleration}
            disabled={controlsDisabled}
            onValueChange={(value) => {
              if (value)
                void run(gt`Could not change transcription hardware`, () =>
                  runEnvironmentSpeech(
                    updateEnvironmentSpeechAcceleration(prepared, value as SpeechAcceleration),
                  ),
                );
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Transcription hardware`} className="max-w-72">
              <SelectValue>
                {supported.acceleration === "auto"
                  ? gt`Auto`
                  : supported.acceleration === "cpu"
                    ? gt`CPU`
                    : (supported.gpuDevices.find(
                        (device) => `gpu:${device.id}` === supported.acceleration,
                      )?.name ?? gt`Selected GPU`)}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              <SelectItem value="auto">
                <T>Auto</T>
              </SelectItem>
              <SelectItem value="cpu">
                <T>CPU</T>
              </SelectItem>
              {supported.gpuDevices.map((device) => (
                <SelectItem key={device.id} value={`gpu:${device.id}`}>
                  {device.name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
      <SettingsRow
        title={gt`Unload model`}
        description={gt`Release the model’s memory on the environment after it sits idle.`}
        control={
          <Select
            value={supported.modelUnloadTimeout}
            disabled={controlsDisabled}
            onValueChange={(value) => {
              if (value)
                void run(gt`Could not change when the model unloads`, () =>
                  runEnvironmentSpeech(
                    updateEnvironmentSpeechModelUnloadTimeout(
                      prepared,
                      value as SpeechModelUnloadTimeout,
                    ),
                  ),
                );
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Unload model`} className="max-w-72">
              <SelectValue>{messages(UNLOAD_LABELS[supported.modelUnloadTimeout])}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {(Object.keys(UNLOAD_LABELS) as SpeechModelUnloadTimeout[]).map((timeout) => (
                <SelectItem key={timeout} value={timeout}>
                  {messages(UNLOAD_LABELS[timeout])}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
      {supported.modelLoadState !== undefined && (
        <SpeechModelMemoryRow prepared={prepared} catalog={catalog} />
      )}
    </AdvancedSettings>
  );
}

function SpeechModelBrowser(props: {
  prepared: PreparedConnection;
  catalog: VoiceModels;
  testEnvironmentId: EnvironmentId;
  projectId: ProjectId | null;
  projectName: string | null;
}) {
  const setting = useSearchableSetting();
  const gt = useGT();
  const locale = useLocale();
  const {
    prepared,
    catalog: { status, models, run, controlsDisabled, canCancel, requestedDownload },
  } = props;
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SpeechModelSort>("recommended");
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [existingPath, setExistingPath] = useState("");
  const canReadFiles = useEnvironmentScope(prepared.environmentId, AuthFilesystemReadScope);
  const [selection, setSelection] = useState<string[] | null>(null);
  const [preferred] = useState(preferredSpeechLanguages);
  const supportedLanguages = [...new Set(models.flatMap((model) => model.languages))];
  const defaultLanguage = preferred.find((code) => supportedLanguages.includes(code));
  const selectedLanguages = selection ?? (defaultLanguage ? [defaultLanguage] : []);
  const languages = orderSpeechLanguages(supportedLanguages, preferred, locale);
  const accuracyLanguage = selectedLanguages[0] ?? "en";
  const sortLabels: Record<SpeechModelSort, string> = {
    recommended: gt`Recommended`,
    size: gt`Smallest`,
    accuracy: gt`Most accurate`,
    speed: gt`Fastest`,
  };
  const benchmarkTier = status?.supported ? status.benchmarkTier : undefined;
  const recommendations = recommendSpeechModels(models, selectedLanguages, benchmarkTier);
  const sortedModels = filterSpeechModels(
    models,
    {
      search,
      languages: selectedLanguages,
      downloadedOnly,
      sort,
      accuracyLanguage,
      benchmarkTier,
    },
    recommendations,
  );
  const activeModel = models.find((model) => model.active);
  const renderedModels =
    activeModel && !sortedModels.includes(activeModel)
      ? [activeModel, ...sortedModels]
      : sortedModels;

  if (!status) return null;
  if (!status.supported)
    return (
      <SettingsRow
        {...setting("speech-models")}
        title={gt`Models`}
        description={gt`This environment can’t transcribe audio: ${{ reason: status.reason }}.`}
      />
    );
  return (
    <SettingsRow
      {...setting("speech-models")}
      title={gt`Models`}
      description={gt`Grades and seconds per 30 s use Handy’s reference ${{ tier: status.benchmarkTier === "cpu" ? "CPU" : "GPU" }}, not your hardware. Select languages for balanced recommendations.`}
      className="@container/voice-models"
    >
      <ModelCatalogToolbar
        searchLabel={gt`Search transcription models`}
        search={search}
        onSearch={setSearch}
        languages={languages}
        selectedLanguages={selectedLanguages}
        onSelectLanguages={setSelection}
        sort={sort}
        sortLabels={sortLabels}
        sortMenuLabel={(value) =>
          value === "accuracy"
            ? gt`Most accurate in ${{ language: languageLabel(accuracyLanguage, locale) }}`
            : sortLabels[value]
        }
        onSort={setSort}
        downloadedOnly={downloadedOnly}
        onDownloadedOnly={setDownloadedOnly}
      />
      <div
        className="mt-2 mb-2 max-h-96 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/60"
        role="region"
        aria-label={gt`Transcription models`}
        tabIndex={0}
      >
        {sortedModels.length === 0 && (
          <p className="px-3 py-3 text-sm text-muted-foreground">
            <T>No models match.</T>
          </p>
        )}
        {renderedModels.map((model) => {
          const card: ModelCardProps = {
            model:
              model.id === requestedDownload && model.state === "downloadable"
                ? { ...model, state: "downloading" }
                : model,
            busy: controlsDisabled,
            canCancel,
            comparisonLanguages: selectedLanguages,
            recommendation: recommendations.get(model.id),
            benchmarkTier: status.benchmarkTier,
            onDownload: () =>
              void run(
                gt`Could not download the model`,
                () => runEnvironmentSpeech(downloadEnvironmentSpeechModel(prepared, model.id)),
                model.id,
              ),
            onSelect: () =>
              void run(gt`Could not select the model`, () =>
                runEnvironmentSpeech(selectEnvironmentSpeechModel(prepared, model.id)),
              ),
            onCancel: () =>
              void run(gt`Could not cancel the download`, () =>
                runEnvironmentSpeech(cancelEnvironmentSpeechModelDownload(prepared, model.id)),
              ),
            onDelete: () =>
              void run(gt`Could not delete the model`, () =>
                runEnvironmentSpeech(removeEnvironmentSpeechModel(prepared, model.id)),
              ),
          };
          return model.active ? (
            <TranscriptionTest
              key={model.id}
              card={card}
              hidden={!sortedModels.includes(model)}
              environmentId={props.testEnvironmentId}
              projectId={props.projectId}
              projectName={props.projectName}
            />
          ) : (
            <ModelCard key={model.id} {...card} />
          );
        })}
      </div>
      {status.supportsModelLinking && canReadFiles ? (
        <form
          className="mb-2 flex flex-col items-start gap-2 @min-[28rem]/voice-models:flex-row @min-[28rem]/voice-models:items-center"
          onSubmit={(event) => {
            event.preventDefault();
            void run(gt`Could not use a model from that path`, async () => {
              await runEnvironmentSpeech(linkEnvironmentSpeechModels(prepared, existingPath));
              setExistingPath("");
            });
          }}
        >
          <div className="w-full min-w-0 flex-1">
            <Input
              size="compact"
              aria-label={gt`Path to a model file or folder already on this environment`}
              placeholder={gt`Already downloaded elsewhere? Paste the model file or folder path`}
              value={existingPath}
              onChange={(e) => setExistingPath(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={controlsDisabled || !existingPath.trim()}
          >
            <T>Use existing</T>
          </Button>
        </form>
      ) : null}
    </SettingsRow>
  );
}

function TranscriptionTest(props: {
  readonly card: ModelCardProps;
  readonly hidden: boolean;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly projectName: string | null;
}) {
  const setting = useSearchableSetting();
  const gt = useGT();
  const [transcript, setTranscript] = useState<string | null>(null);
  const draft = transcript ?? "";
  const [showTranscript, setShowTranscript] = useState(false);
  const draftRef = useRef(draft);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the committed draft to the asynchronous transcription controller
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const speech = useEnvironmentSpeechInput({
    environmentId: props.environmentId,
    projectId: props.projectId,
    projectName: props.projectName,
    ownerKey: JSON.stringify([props.environmentId, props.projectId]),
    cleanup: false,
    readDraft: () => ({
      text: draftRef.current,
      selection: { start: draftRef.current.length, end: draftRef.current.length },
    }),
    commitDraft: (text) => setTranscript(text),
  });
  return (
    <SettingsSearchTarget {...setting("transcription-test")} hidden={props.hidden}>
      <ModelCard
        {...props.card}
        stacked={showTranscript}
        testControls={
          <div className="order-last flex min-w-0 max-w-full basis-full items-center gap-1 @min-[28rem]/model:order-none @min-[28rem]/model:basis-auto">
            <ComposerSpeechRecordingPill
              state={speech.state}
              progress={null}
              level={speech.level}
              onStart={() => void speech.start()}
              onStop={() => void speech.stop()}
              onCancel={() => speech.cancel()}
              onSkipPostProcessing={() => speech.skipPostProcessing()}
            />
            {speech.available ? (
              speech.state.phase === "idle" ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setShowTranscript(true);
                    void speech.start();
                  }}
                >
                  <MicIcon />
                  <T>Test model</T>
                </Button>
              ) : null
            ) : (
              <span className="text-xs text-muted-foreground">
                {speech.status?.supported === false
                  ? speech.status.reason
                  : gt`Waiting for the environment to connect`}
              </span>
            )}
          </div>
        }
      >
        {showTranscript ? (
          <div className="mt-3 flex items-start gap-3 rounded-lg border border-border/60 bg-muted/30 py-1 ps-3 pe-1">
            <div className="min-w-0 flex-1 py-1.5">
              {speech.preview || transcript !== null ? null : (
                <p className="text-xs text-muted-foreground">
                  <T>
                    Say a sentence. Cleanup is skipped, so you see exactly what the model heard.
                  </T>
                </p>
              )}
              {speech.preview || transcript !== null ? (
                <p
                  role="status"
                  aria-label={gt`Test transcript`}
                  className="select-text whitespace-pre-wrap break-words text-sm leading-relaxed"
                >
                  {speech.preview ? (
                    <>
                      {speech.preview.committed}
                      <span className="text-muted-foreground">{speech.preview.tentative}</span>
                    </>
                  ) : (
                    transcript || gt`No speech recognized. Try again.`
                  )}
                </p>
              ) : null}
            </div>
            <Button
              size="icon-sm"
              variant="ghost-muted"
              aria-label={gt`Close model test`}
              onClick={() => {
                speech.cancel();
                setShowTranscript(false);
              }}
            >
              <XIcon />
            </Button>
          </div>
        ) : null}
      </ModelCard>
      <VoiceInputSetup
        environmentId={speech.transcriptionEnvironmentId}
        open={speech.setup.open}
        step={speech.setup.step}
        status={speech.status}
        model={speech.setup.model}
        language={speech.setup.language}
        downloading={speech.setup.downloading}
        error={speech.setup.error}
        onOpenChange={speech.setup.setOpen}
        onRetryCatalog={speech.setup.retryCatalog}
        onDownload={() => void speech.setup.download()}
        onCancelDownload={() => void speech.setup.cancelDownload()}
        onStartRecording={() => void speech.setup.startRecording()}
      />
    </SettingsSearchTarget>
  );
}

const voiceChatTestSample =
  "Hi! This is how I’ll read replies in Voice Chat. **Formatting** and tables stay silent, and I’ll keep listening when I’m done.";

/** Downloaded voice models plus download, cancel, and delete, mirroring the transcription models. */
function useBrowserVoiceModels(refreshKey: number) {
  const gt = useGT();
  const voice = useClientSettings().interactiveVoiceKokoroVoice;
  const [downloaded, setDownloaded] = useState<ReadonlySet<BrowserVoiceModel>>(() => new Set());
  const [downloading, setDownloading] = useState<{
    output: BrowserVoiceModel;
    percent: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const download = useRef<AbortController | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the browser's model cache, an external store
  useEffect(() => {
    let cancelled = false;
    listBrowserVoiceDownloads()
      .then((found) => {
        if (!cancelled) setDownloaded(found);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- A refresh from the panel or a finished download or delete rereads the cache.
    refreshKey,
    revision,
  ]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- abandons an in-flight download when leaving the panel
  useEffect(() => () => download.current?.abort(), []);

  const start = useStableCallback((output: BrowserVoiceModel) => {
    if (download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setError(null);
    setDownloading({ output, percent: 0 });
    void downloadBrowserVoiceModel(
      output,
      (percent) => {
        if (!controller.signal.aborted) setDownloading({ output, percent });
      },
      controller.signal,
      { kokoroVoice: voice },
    )
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(thrownErrorMessage(caught, m) ?? gt`Could not download the model`);
        }
      })
      .finally(() => {
        if (download.current === controller) download.current = null;
        setDownloading(null);
        setRevision((count) => count + 1);
      });
  });

  const remove = useStableCallback((output: BrowserVoiceModel) => {
    setError(null);
    void deleteBrowserVoiceModel(output)
      .catch((caught: unknown) => {
        setError(thrownErrorMessage(caught, m) ?? gt`Could not delete the model`);
      })
      .finally(() => setRevision((count) => count + 1));
  });

  return {
    downloaded,
    downloading,
    error,
    dismissError: () => setError(null),
    download: start,
    cancel: () => download.current?.abort(),
    remove,
  };
}

/** The user's own recording for Chatterbox to speak in, kept in the browser's cache. */
function useChatterboxVoice() {
  const gt = useGT();
  const [voice, setVoice] = useState<ChatterboxCustomVoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the stored recording from the browser's cache, an external store
  useEffect(() => {
    let cancelled = false;
    readChatterboxVoice()
      .then((found) => {
        if (!cancelled) setVoice(found);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useStableCallback((file: File) => {
    setSaving(true);
    setError(null);
    void saveChatterboxVoice(file)
      .then((saved) => {
        setVoice(saved);
        void updateClientSettings({ interactiveVoiceChatterboxVoice: "custom" });
      })
      .catch((caught: unknown) => {
        setError(thrownErrorMessage(caught, m) ?? gt`Could not use that recording`);
      })
      .finally(() => setSaving(false));
  });

  const remove = useStableCallback(() => {
    setError(null);
    void deleteChatterboxVoice()
      .then(() => {
        setVoice(null);
        void updateClientSettings({ interactiveVoiceChatterboxVoice: "default" });
      })
      .catch((caught: unknown) => {
        setError(thrownErrorMessage(caught, m) ?? gt`Could not delete the recording`);
      });
  });

  return { voice, saving, error, save, remove, dismissError: () => setError(null) };
}

/** A text field that saves when it loses focus or on Enter, not on every keystroke. */
function CommitOnBlurInput(
  props: Omit<ComponentProps<typeof Input>, "value" | "onValueChange"> & {
    readonly value: string;
    readonly onCommit: (value: string) => void;
  },
) {
  const { value, onCommit, ...inputProps } = props;
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft.trim());
    setDraft(null);
  };
  return (
    <Input
      {...inputProps}
      size="sm"
      value={draft ?? value}
      onValueChange={(next) => setDraft(String(next))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

/** Speaks a canned reply through the same extraction and playback Voice Chat uses. */
function useVoiceSample() {
  const gt = useGT();
  const settings = useClientSettings();
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(0);
  const player = useRef<VoicePlayer | null>(null);
  const playback = useRef<AbortController | null>(null);

  const stop = useStableCallback(() => {
    playback.current?.abort();
    playback.current = null;
    player.current?.close();
    player.current = null;
    setPlaying(false);
  });

  const toggle = useStableCallback(() => {
    if (playing) {
      stop();
      return;
    }
    setError(null);
    let nextPlayer: VoicePlayer;
    try {
      nextPlayer = createVoicePlayer();
    } catch (caught) {
      setError(thrownErrorMessage(caught, m) ?? gt`Could not play the voice sample.`);
      return;
    }
    const controller = new AbortController();
    player.current = nextPlayer;
    playback.current = controller;
    setPlaying(true);
    const sentences: string[] = [];
    consumeVoiceText(voiceChatTestSample, 0, false, (sentence) => sentences.push(sentence));
    void (async () => {
      try {
        for (const sentence of sentences)
          await nextPlayer.play(sentence, controller.signal, voiceOutputSettings(settings));
      } catch (caught) {
        if (!controller.signal.aborted) {
          setError(thrownErrorMessage(caught, m) ?? gt`Could not play the voice sample.`);
        }
      } finally {
        setFinished((count) => count + 1);
        if (playback.current === controller) {
          playback.current = null;
          player.current = null;
          nextPlayer.close();
          setPlaying(false);
        }
      }
    })();
  });

  // A sample belongs to the voice, engine and hardware that made it.
  const sampleSource = [
    settings.interactiveVoiceOutput,
    settings.interactiveVoiceAcceleration,
    settings.interactiveVoiceKokoroVoice,
    settings.interactiveVoiceSupertonicVoice,
    settings.interactiveVoiceSupertonicLanguage,
    settings.interactiveVoiceChatterboxVoice,
    settings.interactiveVoiceServerUrl,
  ].join("|");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops audio playback, outside React
  useEffect(
    () => stop,
    [
      // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Switching to another voice, engine or hardware stops the sample in the old one.
      sampleSource,
      stop,
    ],
  );

  return { playing, error, finished, toggle, dismiss: () => setError(null) };
}

type VoiceSample = ReturnType<typeof useVoiceSample>;

function VoiceSampleButton({ sample }: { sample: VoiceSample }) {
  return (
    <Button size="sm" variant="outline" onClick={() => sample.toggle()}>
      {sample.playing ? <SquareIcon /> : <Volume2Icon />}
      {sample.playing ? <T>Stop</T> : <T>Test voice</T>}
    </Button>
  );
}

function VoiceSampleStatus({ sample, downloading }: { sample: VoiceSample; downloading: boolean }) {
  const gt = useGT();
  if (!sample.playing && !sample.error) return null;
  return (
    <div className="mt-3 flex items-start gap-3 rounded-lg border border-border/60 bg-muted/30 py-1 ps-3 pe-1">
      <div className="flex min-w-0 flex-1 items-start gap-2 py-1.5">
        {sample.playing ? <Spinner size="sm" tone="muted" className="mt-0.5 shrink-0" /> : null}
        <p
          role={sample.error ? "alert" : "status"}
          className="min-w-0 text-xs leading-relaxed text-muted-foreground"
        >
          {sample.error ??
            (downloading
              ? gt`Downloading the model, then playing a sample reply…`
              : gt`Playing a sample reply. Formatting is skipped, as in Voice Chat.`)}
        </p>
      </div>
      {sample.error ? (
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Dismiss voice test error`}
          onClick={sample.dismiss}
        >
          <XIcon />
        </Button>
      ) : null}
    </div>
  );
}

function VoiceModelCard(props: {
  readonly output: BrowserVoiceModel;
  readonly active: boolean;
  readonly downloaded: boolean;
  /** Download progress from 0 to 100 while this model downloads. */
  readonly downloadPercent: number | null;
  /** Another model is downloading, so this one waits. */
  readonly busy: boolean;
  readonly gpu: boolean;
  readonly onSelect: () => void;
  readonly onDownload: () => void;
  readonly onCancel: () => void;
  readonly onDelete: () => void;
  readonly testControls?: ReactNode;
  readonly children?: ReactNode;
}) {
  const gt = useGT();
  const model = BROWSER_VOICE_MODEL_INFO[props.output];
  const badge =
    props.output === "supertonic" ? (
      <ModelBadge
        icon={<StarIcon className="mr-1 size-3" />}
        label={gt`Recommended`}
        tooltip={gt`Natural speech in 31 languages, generated faster than it is read on most computers.`}
      />
    ) : props.output === "kokoro-fp32" ? (
      <ModelBadge
        icon={<ZapIcon className="mr-1 size-3" />}
        label={gt`GPU`}
        tooltip={gt`The only Kokoro model that speaks correctly on WebGPU.`}
      />
    ) : props.output === "chatterbox" ? (
      <ModelBadge
        icon={<MicIcon className="mr-1 size-3" />}
        label={gt`Your voice`}
        tooltip={gt`Speaks in the voice of a short recording you add.`}
      />
    ) : null;
  const description =
    props.output === "supertonic"
      ? gt`Ten voices in 31 languages. Fast on the CPU, and faster still on the GPU.`
      : props.output === "kokoro"
        ? props.gpu
          ? gt`Smaller and lighter on memory. With GPU hardware, Voice Chat loads FP32 instead.`
          : gt`Smaller and lighter on memory, for speech on the CPU.`
        : props.output === "kokoro-fp32"
          ? gt`Full precision. Kokoro uses it whenever the hardware is set to GPU.`
          : gt`Expressive speech in a default voice or one you record. Slow on the CPU, so set the hardware to GPU.`;
  return (
    <div className="@container/model px-3 py-3">
      <div className="flex flex-col gap-2.5 @min-[28rem]/model:flex-row @min-[28rem]/model:items-start @min-[28rem]/model:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium leading-5">{model.name}</span>
            {badge}
          </div>
          <p className="mt-0.5 text-xs leading-normal text-muted-foreground">{description}</p>
          <p className="mt-1 text-2xs text-muted-foreground">
            {[model.languages, formatSize(model.size)].join(" · ")}
          </p>
          {props.downloadPercent !== null ? (
            <div className="mt-2">
              <div
                role="progressbar"
                aria-label={gt`${{ name: model.name }} download progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={props.downloadPercent}
                className="h-1 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full bg-primary transition-[width] duration-200"
                  style={{ width: `${props.downloadPercent}%` }}
                />
              </div>
              <p className="mt-1 text-2xs text-muted-foreground">
                {gt`${{ percent: props.downloadPercent }}% downloaded`}
              </p>
            </div>
          ) : null}
        </div>
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">
          {props.testControls}
          {props.downloadPercent !== null ? (
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={gt`Cancel ${{ name: model.name }} download`}
              onClick={props.onCancel}
            >
              <XIcon className="size-3.5" />
            </Button>
          ) : !props.downloaded ? (
            <Button size="sm" variant="outline" disabled={props.busy} onClick={props.onDownload}>
              <DownloadIcon />
              <T>Download</T>
            </Button>
          ) : props.active ? (
            <Button size="sm" variant="secondary" disabled>
              <CheckIcon />
              <T>Selected</T>
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={props.onSelect}>
              <T>Use model</T>
            </Button>
          )}
          {props.downloaded && props.downloadPercent === null ? (
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={gt`Delete ${{ name: model.name }}`}
              onClick={props.onDelete}
            >
              <Trash2Icon />
            </Button>
          ) : null}
        </div>
      </div>
      {props.children}
    </div>
  );
}

function FloatingVoiceWindowRow() {
  const gt = useGT();
  const setting = useSearchableSetting();
  const [open, setOpen] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads whether the desktop widget window is open
  useEffect(() => {
    let cancelled = false;
    const read = () =>
      void readVoiceWidgetOpen().then((value) => {
        if (!cancelled) setOpen(value);
      });
    read();
    window.addEventListener("focus", read);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", read);
    };
  }, []);
  if (!window.desktopBridge?.voiceWidget) return null;
  return (
    <SettingsRow
      {...setting("interactive-voice-floating")}
      title={gt`Floating window`}
      description={gt`A small always-on-top pill to start, mute, and end Voice Chat, or start a new chat, while you work in other apps.`}
      control={
        <Switch
          aria-label={gt`Floating window`}
          checked={open}
          onCheckedChange={(checked) => void toggleVoiceWidget(checked).then(setOpen)}
        />
      }
    />
  );
}

function VoiceChatSettings() {
  const setting = useSearchableSetting();
  const gt = useGT();
  const settings = useClientSettings();
  const secondsFormat = new Intl.NumberFormat(useLocale(), {
    style: "unit",
    unit: "second",
    unitDisplay: "long",
  });
  const sample = useVoiceSample();
  const models = useBrowserVoiceModels(sample.finished);
  const chatterboxVoice = useChatterboxVoice();
  const voiceFileInput = useRef<HTMLInputElement>(null);
  const downloads = models.downloaded;
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const output = settings.interactiveVoiceOutput;
  const mode = output === "system" ? "system" : output === "server" ? "server" : "model";
  const browserModel = isBrowserVoiceModel(output) ? output : null;
  const gpu = settings.interactiveVoiceAcceleration === "gpu";
  // Kokoro always loads FP32 on the GPU, so that is the model a sample would download.
  const loadingModel: BrowserVoiceModel | null =
    browserModel === "kokoro" && gpu ? "kokoro-fp32" : browserModel;
  const downloadedBytes = BROWSER_VOICE_MODELS.filter((option) => downloads.has(option)).reduce(
    (total, option) => total + BROWSER_VOICE_MODEL_INFO[option].size,
    0,
  );
  // Like the transcription models, the selected model stays visible under any filter.
  const visibleModels = BROWSER_VOICE_MODELS.filter(
    (option) => !downloadedOnly || downloads.has(option) || option === output,
  );
  // Switching to a voice model picks one already downloaded, else the recommended one.
  const preferredModel =
    BROWSER_VOICE_MODELS.find((option) => downloads.has(option)) ?? "supertonic";
  let serverEndpoint: string | null = null;
  try {
    serverEndpoint = speechServerEndpoint(settings.interactiveVoiceServerUrl);
  } catch {
    serverEndpoint = null;
  }
  const modeIcon = (value: typeof mode, className: string) =>
    value === "system" ? (
      <SpeakerIcon aria-hidden className={className} />
    ) : value === "server" ? (
      <ServerIcon aria-hidden className={className} />
    ) : (
      <AudioWaveformIcon aria-hidden className={className} />
    );
  const modeLabel = (value: typeof mode) =>
    value === "system"
      ? gt`System voice`
      : value === "server"
        ? gt`Speech server`
        : gt`Voice model`;

  return (
    <>
      <SettingsRow
        {...setting("interactive-voice-delay")}
        title={gt`Silence before sending`}
        description={gt`How long to wait after you stop speaking before sending your message.`}
        control={
          <Select
            value={String(settings.speechAutoSendSilenceSeconds)}
            onValueChange={(value) => {
              if (value)
                void updateClientSettings({
                  speechAutoSendSilenceSeconds: Number(value) as SpeechAutoSendSilenceSeconds,
                });
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Silence before sending`}>
              <SelectValue>
                {secondsFormat.format(settings.speechAutoSendSilenceSeconds)}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {SPEECH_AUTO_SEND_SILENCE_SECONDS.map((seconds) => (
                <SelectItem key={seconds} value={String(seconds)}>
                  {secondsFormat.format(seconds)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
      <FloatingVoiceWindowRow />
      <SettingsRow
        {...setting("interactive-voice-verbosity")}
        title={gt`Read replies`}
        description={
          settings.interactiveVoiceVerbosity === "summary"
            ? gt`After each turn, the transcript cleanup model writes a short spoken reply. The chat still shows the full reply.`
            : gt`Reads the agent’s whole reply aloud as it is written.`
        }
        control={
          <Select
            value={settings.interactiveVoiceVerbosity}
            onValueChange={(value) => {
              if (value === "verbose" || value === "summary")
                void updateClientSettings({ interactiveVoiceVerbosity: value });
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Read replies`}>
              <SelectValue>
                {settings.interactiveVoiceVerbosity === "summary" ? gt`Summary` : gt`Verbose`}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              <SelectItem value="verbose">
                <span className="flex flex-col">
                  <T>Verbose</T>
                  <span className="text-xs text-muted-foreground">
                    <T>Everything the agent writes</T>
                  </span>
                </span>
              </SelectItem>
              <SelectItem value="summary">
                <span className="flex flex-col">
                  <T>Summary</T>
                  <span className="text-xs text-muted-foreground">
                    <T>A short spoken reply after each turn</T>
                  </span>
                </span>
              </SelectItem>
            </SelectPopup>
          </Select>
        }
      />
      <SettingsRow
        {...setting("interactive-voice-barge-in")}
        title={gt`Interrupt when I speak`}
        description={gt`Talking over a reply stops it and starts listening. Use headphones with the system voice, which the microphone can pick up.`}
        control={
          <Switch
            aria-label={gt`Interrupt when I speak`}
            checked={settings.interactiveVoiceBargeIn}
            onCheckedChange={(checked) =>
              void updateClientSettings({ interactiveVoiceBargeIn: checked })
            }
          />
        }
      />
      <SettingsRow
        {...setting("interactive-voice-acknowledge")}
        title={gt`Acknowledge messages`}
        description={gt`Says a short phrase such as “On it” when your spoken message is sent.`}
        control={
          <Switch
            aria-label={gt`Acknowledge messages`}
            checked={settings.interactiveVoiceAcknowledge}
            onCheckedChange={(checked) =>
              void updateClientSettings({ interactiveVoiceAcknowledge: checked })
            }
          />
        }
      />
      <SettingsRow
        {...setting("interactive-voice-output")}
        title={gt`Speak replies with`}
        description={
          mode === "model"
            ? gt`A neural voice model generates speech in this app. Nothing you hear leaves your device.`
            : mode === "server"
              ? gt`A text-to-speech server you run reads replies aloud, through the OpenAI speech API.`
              : gt`A voice installed on this device reads replies aloud.`
        }
        control={
          <Select
            value={mode}
            onValueChange={(value) => {
              if (value === "system" || value === "server")
                void updateClientSettings({ interactiveVoiceOutput: value });
              else if (value === "model" && mode !== "model")
                void updateClientSettings({ interactiveVoiceOutput: preferredModel });
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Speak replies with`}>
              <SelectValue>
                <span className="flex min-w-0 items-center gap-2">
                  {modeIcon(mode, "size-4")}
                  <span className="truncate">{modeLabel(mode)}</span>
                </span>
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              <SelectItem value="system">
                <span className="flex items-start gap-2">
                  {modeIcon("system", "mt-0.5 size-4")}
                  <span className="flex flex-col">
                    <T>System voice</T>
                    <span className="text-xs text-muted-foreground">
                      <T>Installed with your operating system</T>
                    </span>
                  </span>
                </span>
              </SelectItem>
              <SelectItem value="model">
                <span className="flex items-start gap-2">
                  {modeIcon("model", "mt-0.5 size-4")}
                  <span className="flex flex-col">
                    <T>Voice model</T>
                    <span className="text-xs text-muted-foreground">
                      <T>Supertonic, Kokoro or Chatterbox, on this device</T>
                    </span>
                  </span>
                </span>
              </SelectItem>
              <SelectItem value="server">
                <span className="flex items-start gap-2">
                  {modeIcon("server", "mt-0.5 size-4")}
                  <span className="flex flex-col">
                    <T>Speech server</T>
                    <span className="text-xs text-muted-foreground">
                      <T>Any OpenAI-compatible text-to-speech server</T>
                    </span>
                  </span>
                </span>
              </SelectItem>
            </SelectPopup>
          </Select>
        }
      />
      {output === "kokoro" || output === "kokoro-fp32" ? (
        <SettingsRow
          {...setting("interactive-voice-kokoro-voice")}
          title={gt`Voice`}
          description={gt`Kokoro speaks English with an American or British accent. Each voice downloads the first time it speaks.`}
          control={
            <Select
              value={kokoroVoice(settings.interactiveVoiceKokoroVoice).id}
              onValueChange={(value) => {
                if (value) void updateClientSettings({ interactiveVoiceKokoroVoice: value });
              }}
            >
              <SelectTrigger size="sm" aria-label={gt`Kokoro voice`}>
                <SelectValue>
                  {(() => {
                    const voice = kokoroVoice(settings.interactiveVoiceKokoroVoice);
                    return `${voice.name} · ${voice.accent}`;
                  })()}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {KOKORO_VOICES.map((voice) => (
                  <SelectItem key={voice.id} value={voice.id}>
                    <span className="flex flex-col">
                      <span>
                        {voice.name}
                        {voice.id === "af_heart" ? " ★" : ""}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {voice.accent === "American" ? gt`American English` : gt`British English`}
                        {" · "}
                        {voice.gender === "Female" ? gt`Female` : gt`Male`}
                        {" · "}
                        {gt`Grade ${{ grade: voice.grade }}`}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
      ) : null}
      {output === "supertonic" ? (
        <>
          <SettingsRow
            {...setting("interactive-voice-supertonic-voice")}
            title={gt`Voice`}
            description={gt`Supertonic’s ten voices each speak every language it knows.`}
            control={
              <Select
                value={supertonicVoice(settings.interactiveVoiceSupertonicVoice).id}
                onValueChange={(value) => {
                  if (value) void updateClientSettings({ interactiveVoiceSupertonicVoice: value });
                }}
              >
                <SelectTrigger size="sm" aria-label={gt`Supertonic voice`}>
                  <SelectValue>
                    {supertonicVoice(settings.interactiveVoiceSupertonicVoice).name}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  {SUPERTONIC_VOICES.map((voice) => (
                    <SelectItem key={voice.id} value={voice.id}>
                      {voice.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            }
          />
          <SettingsRow
            {...setting("interactive-voice-supertonic-language")}
            title={gt`Language`}
            description={gt`The language replies are read in. Supertonic reads every reply in this one language.`}
            control={
              <Select
                value={supertonicLanguage(settings.interactiveVoiceSupertonicLanguage).id}
                onValueChange={(value) => {
                  if (value)
                    void updateClientSettings({ interactiveVoiceSupertonicLanguage: value });
                }}
              >
                <SelectTrigger size="sm" aria-label={gt`Supertonic language`}>
                  <SelectValue>
                    <span className="flex min-w-0 items-center gap-2">
                      <LanguagesIcon aria-hidden className="size-4" />
                      <span className="truncate">
                        {supertonicLanguage(settings.interactiveVoiceSupertonicLanguage).name}
                      </span>
                    </span>
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  {SUPERTONIC_LANGUAGES.map((language) => (
                    <SelectItem key={language.id} value={language.id}>
                      {language.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            }
          />
        </>
      ) : null}
      {output === "chatterbox" ? (
        <SettingsRow
          {...setting("interactive-voice-chatterbox-voice")}
          title={gt`Voice`}
          description={gt`Chatterbox copies the voice in a recording. Add 5 to 20 seconds of one person speaking clearly, with no music or background noise.`}
          control={
            <Select
              value={
                settings.interactiveVoiceChatterboxVoice === "custom" && chatterboxVoice.voice
                  ? "custom"
                  : "default"
              }
              onValueChange={(value) => {
                if (value === "default" || value === "custom")
                  void updateClientSettings({ interactiveVoiceChatterboxVoice: value });
              }}
            >
              <SelectTrigger size="sm" aria-label={gt`Chatterbox voice`}>
                <SelectValue>
                  {settings.interactiveVoiceChatterboxVoice === "custom" && chatterboxVoice.voice
                    ? gt`My recording`
                    : gt`Default voice`}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                <SelectItem value="default">
                  <T>Default voice</T>
                </SelectItem>
                <SelectItem value="custom" disabled={!chatterboxVoice.voice}>
                  <span className="flex flex-col">
                    <T>My recording</T>
                    <span className="text-xs text-muted-foreground">
                      {chatterboxVoice.voice
                        ? chatterboxVoice.voice.name
                        : gt`Add a recording first`}
                    </span>
                  </span>
                </SelectItem>
              </SelectPopup>
            </Select>
          }
        >
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border/60 py-2 ps-3 pe-2">
            <MicIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
              {chatterboxVoice.voice
                ? gt`${{ name: chatterboxVoice.voice.name }} · ${{ seconds: chatterboxVoice.voice.seconds }} s`
                : gt`No recording yet. MP3, WAV, M4A and other audio files work.`}
            </p>
            <input
              ref={voiceFileInput}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) chatterboxVoice.save(file);
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={chatterboxVoice.saving}
              onClick={() => voiceFileInput.current?.click()}
            >
              {chatterboxVoice.saving ? <Spinner size="sm" /> : <PlusIcon />}
              {chatterboxVoice.voice ? <T>Replace recording</T> : <T>Add recording</T>}
            </Button>
            {chatterboxVoice.voice ? (
              <Button
                size="icon-sm"
                variant="outline"
                aria-label={gt`Delete my recording`}
                onClick={chatterboxVoice.remove}
              >
                <Trash2Icon />
              </Button>
            ) : null}
          </div>
          {chatterboxVoice.error ? (
            <div className="mt-2 flex items-start gap-3 rounded-lg border border-border/60 bg-muted/30 py-1 ps-3 pe-1">
              <p role="alert" className="min-w-0 flex-1 py-1.5 text-xs text-muted-foreground">
                {chatterboxVoice.error}
              </p>
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`Dismiss recording error`}
                onClick={chatterboxVoice.dismissError}
              >
                <XIcon />
              </Button>
            </div>
          ) : null}
        </SettingsRow>
      ) : null}
      <SettingsRow
        {...setting("interactive-voice-speed")}
        title={gt`Speaking speed`}
        description={
          mode === "server"
            ? gt`Sent to the speech server with each sentence. Some servers ignore it.`
            : gt`How fast Voice Chat and Test voice read replies.`
        }
        control={
          <Select
            value={String(settings.interactiveVoiceSpeed)}
            onValueChange={(value) => {
              if (value)
                void updateClientSettings({
                  interactiveVoiceSpeed: Number(value) as InteractiveVoiceSpeed,
                });
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Speaking speed`}>
              <SelectValue>{`${settings.interactiveVoiceSpeed}×`}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {INTERACTIVE_VOICE_SPEEDS.map((speed) => (
                <SelectItem key={speed} value={String(speed)}>
                  {speed === 1 ? gt`1× (normal)` : `${speed}×`}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
      {mode === "model" ? (
        <SettingsRow
          {...setting("interactive-voice-models")}
          title={gt`Models`}
          description={
            downloads.size > 0
              ? gt`${{ size: formatSize(downloadedBytes) }} downloaded on this device. Delete a model to free the space.`
              : gt`Download a model from Hugging Face, or it downloads the first time it speaks.`
          }
          control={
            <Menu>
              <MenuTrigger
                render={<Button size="sm" variant="outline" />}
                aria-label={
                  downloadedOnly
                    ? gt`Filter models: downloaded only`
                    : gt`Filter models: all models`
                }
              >
                <ListFilterIcon />
                {downloadedOnly ? <T>Downloaded</T> : <T>All models</T>}
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuCheckboxItem checked={downloadedOnly} onCheckedChange={setDownloadedOnly}>
                  <T>Downloaded only</T>
                </MenuCheckboxItem>
              </MenuPopup>
            </Menu>
          }
        >
          <div
            className="mt-3 mb-2 divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60"
            role="region"
            aria-label={gt`Voice Chat models`}
          >
            {visibleModels.map((option) => {
              const active = option === output;
              const downloaded = downloads.has(option);
              const card = {
                output: option,
                active,
                downloaded,
                downloadPercent:
                  models.downloading?.output === option ? models.downloading.percent : null,
                busy: models.downloading !== null,
                gpu,
                onSelect: () => void updateClientSettings({ interactiveVoiceOutput: option }),
                onDownload: () => models.download(option),
                onCancel: models.cancel,
                onDelete: () => models.remove(option),
              };
              return active ? (
                <SettingsSearchTarget key={option} {...setting("interactive-voice-test")}>
                  <VoiceModelCard
                    {...card}
                    testControls={
                      downloaded && card.downloadPercent === null ? (
                        <VoiceSampleButton sample={sample} />
                      ) : null
                    }
                  >
                    <VoiceSampleStatus
                      sample={sample}
                      downloading={loadingModel !== null && !downloads.has(loadingModel)}
                    />
                  </VoiceModelCard>
                </SettingsSearchTarget>
              ) : (
                <VoiceModelCard key={option} {...card} />
              );
            })}
          </div>
          {models.error ? (
            <div className="mb-2 flex items-start gap-3 rounded-lg border border-border/60 bg-muted/30 py-1 ps-3 pe-1">
              <p role="alert" className="min-w-0 flex-1 py-1.5 text-xs text-muted-foreground">
                {models.error}
              </p>
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`Dismiss model error`}
                onClick={models.dismissError}
              >
                <XIcon />
              </Button>
            </div>
          ) : null}
        </SettingsRow>
      ) : mode === "server" ? (
        <SettingsRow
          {...setting("interactive-voice-server")}
          title={gt`Speech server`}
          description={
            serverEndpoint
              ? gt`Each sentence is sent to ${{ endpoint: serverEndpoint }}. The server must allow requests from this app (CORS) and return WAV audio.`
              : gt`Enter the address of a server that offers the OpenAI speech API, such as http://localhost:8000/v1.`
          }
          control={<VoiceSampleButton sample={sample} />}
        >
          <SettingsSearchTarget {...setting("interactive-voice-test")}>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium">
                  <T>Address</T>
                </span>
                <CommitOnBlurInput
                  type="url"
                  placeholder="http://localhost:8000/v1"
                  value={settings.interactiveVoiceServerUrl}
                  onCommit={(value) =>
                    void updateClientSettings({ interactiveVoiceServerUrl: value })
                  }
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">
                  <T>Model</T>
                </span>
                <CommitOnBlurInput
                  placeholder={gt`Server default`}
                  value={settings.interactiveVoiceServerModel}
                  onCommit={(value) =>
                    void updateClientSettings({ interactiveVoiceServerModel: value })
                  }
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">
                  <T>Voice</T>
                </span>
                <CommitOnBlurInput
                  placeholder={gt`Server default`}
                  value={settings.interactiveVoiceServerVoice}
                  onCommit={(value) =>
                    void updateClientSettings({ interactiveVoiceServerVoice: value })
                  }
                />
              </label>
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium">
                  <T>API key</T>
                </span>
                <CommitOnBlurInput
                  type="password"
                  autoComplete="off"
                  placeholder={gt`Optional; sent as a Bearer token`}
                  value={settings.interactiveVoiceServerApiKey}
                  onCommit={(value) =>
                    void updateClientSettings({ interactiveVoiceServerApiKey: value })
                  }
                />
                <span className="text-2xs text-muted-foreground">
                  <T>Saved in this app’s settings on this device, not in a keychain.</T>
                </span>
              </label>
            </div>
            <VoiceSampleStatus sample={sample} downloading={false} />
          </SettingsSearchTarget>
        </SettingsRow>
      ) : (
        <SettingsRow
          {...setting("interactive-voice-test")}
          title={gt`Test voice`}
          description={gt`Plays a sample reply exactly as Voice Chat reads it.`}
          control={<VoiceSampleButton sample={sample} />}
        >
          <VoiceSampleStatus sample={sample} downloading={false} />
        </SettingsRow>
      )}
      {mode === "model" ? (
        <AdvancedSettings targetIds={[setting("interactive-voice-acceleration").id]}>
          <SettingsRow
            {...setting("interactive-voice-acceleration")}
            title={gt`Hardware`}
            description={gt`GPU runs the voice model with WebGPU, and falls back to the CPU when WebGPU isn’t available. Kokoro loads its FP32 model on the GPU.`}
            control={
              <Select
                value={settings.interactiveVoiceAcceleration}
                onValueChange={(value) => {
                  if (value === "cpu" || value === "gpu")
                    void updateClientSettings({ interactiveVoiceAcceleration: value });
                }}
              >
                <SelectTrigger size="sm" aria-label={gt`Voice Chat hardware`}>
                  <SelectValue>{gpu ? gt`GPU` : gt`CPU`}</SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem value="cpu">
                    <T>CPU</T>
                  </SelectItem>
                  <SelectItem value="gpu">
                    <T>GPU</T>
                  </SelectItem>
                </SelectPopup>
              </Select>
            }
          />
        </AdvancedSettings>
      ) : null}
    </>
  );
}

export function VoiceSettingsPanel() {
  const messages = useMessages();
  const setting = useSearchableSetting();
  const gt = useGT();
  const cleanupEnabled = useCleanupGrant() !== null;
  const settings = useClientSettings();
  const settingsScope = useOptionalSettingsScope();
  const destination = useVoiceTranscriptionDestination();
  const appleSpeechLocales = useAppleSpeechLocales();
  const appleSpeechLanguages =
    !appleSpeechLocales.includes(settings.speechLanguage) &&
    supportsAppleSpeechLocale(appleSpeechLocales, settings.speechLanguage)
      ? [...appleSpeechLocales, settings.speechLanguage]
      : appleSpeechLocales;
  const appleSpeechAvailable = appleSpeechLocales.length > 0;
  const appleSpeechLabel = appleSpeechAvailable
    ? APPLE_SPEECH_LABEL
    : gt`Apple Speech (unavailable)`;
  const canManageKey = useEnvironmentScope(destination.environmentId, AuthSettingsWriteScope);
  const [pendingCloud, setPendingCloud] = useState<{
    provider: CloudSpeechProvider;
    environmentId: EnvironmentId;
  } | null>(null);
  const { environments } = useEnvironments();
  const [microphones, setMicrophones] = useState<BrowserMicrophone[]>([]);
  const prepared = destination.cloudProvider ? null : destination.prepared;
  const catalog = useVoiceModels(prepared);

  const microphoneRefreshId = useRef(0);
  const refreshMicrophones = useStableCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const requestId = ++microphoneRefreshId.current;
    const devices = await listAudioInputs().catch(() => null);
    if (requestId !== microphoneRefreshId.current) return;
    if (devices === null) {
      setMicrophones([]);
      return;
    }
    setMicrophones(devices);
    updateMicrophoneOrder((order) => rememberMicrophones(order, devices));
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to microphone device changes while settings are open
  useEffect(() => {
    queueMicrotask(() => void refreshMicrophones());
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.addEventListener) return;
    const onChange = () => void refreshMicrophones();
    mediaDevices.addEventListener("devicechange", onChange);
    return () => mediaDevices.removeEventListener("devicechange", onChange);
  }, [refreshMicrophones]);
  const modelStatus = catalog.status;
  const target = settingsScope?.target;
  const members = settingsScope?.scope.members;
  const project =
    members?.find(
      (member) => member.environmentId === target?.environmentId && member.id === target.projectId,
    ) ?? members?.[0];

  const order = microphoneOrder(settings);
  const selectedMicrophone = preferredMicrophoneId(order, microphones);
  const environmentChoices = environments.map((environment) => ({
    environment,
    value: JSON.stringify(["environment", environment.environmentId]),
  }));
  const cloudGroups = environments
    .filter(
      (environment) => environment.serverConfig?.environment.capabilities.cloudVoiceTranscription,
    )
    .map((environment) => ({
      environment,
      choices: CloudSpeechProvider.literals.map((provider) => ({
        environment,
        provider,
        value: JSON.stringify(["cloud", environment.environmentId, provider]),
      })),
    }));
  const cloudChoices = cloudGroups.flatMap((group) => group.choices);
  const destinationValue = destination.device
    ? DEVICE
    : destination.cloudProvider
      ? JSON.stringify(["cloud", destination.environmentId, destination.cloudProvider])
      : destination.environmentId
        ? JSON.stringify(["environment", destination.environmentId])
        : destination.offerFirstRunSetup
          ? UNSET
          : OFF;
  const cloudEnvironment = environments.find(
    (env) => env.environmentId === pendingCloud?.environmentId,
  );
  const manageLabel = gt`Manage key`;
  const chosenEnvironment = environments.find(
    (environment) => environment.environmentId === destination.environmentId,
  );
  const chosenUnsupported =
    !destination.cloudProvider &&
    chosenEnvironment?.serverConfig != null &&
    chosenEnvironment.serverConfig.environment.capabilities.voiceTranscription !== true;
  const model = prepared && modelStatus?.supported ? modelStatus : null;

  return (
    <SettingsPageContainer
      searchTargetFallbacks={{
        "speech-language":
          model || destination.cloudProvider || destination.device
            ? undefined
            : "voice-transcription-destination",
        "speech-models": prepared ? undefined : "voice-transcription-destination",
        "speech-hardware": prepared && model ? undefined : "voice-transcription-destination",
        "speech-streaming": prepared && model ? undefined : "voice-transcription-destination",
        "transcription-test": !prepared
          ? "voice-transcription-destination"
          : !model || model.state === "missing-model"
            ? "speech-models"
            : undefined,
        "speech-post-processing-model":
          cleanupEnabled && settingsScope ? undefined : "speech-post-processing",
        "speech-correction-word": cleanupEnabled ? undefined : "speech-post-processing",
        "interactive-voice-acceleration": isBrowserVoiceModel(settings.interactiveVoiceOutput)
          ? undefined
          : "interactive-voice-output",
        "interactive-voice-models": isBrowserVoiceModel(settings.interactiveVoiceOutput)
          ? undefined
          : "interactive-voice-output",
        "interactive-voice-kokoro-voice":
          settings.interactiveVoiceOutput === "kokoro" ||
          settings.interactiveVoiceOutput === "kokoro-fp32"
            ? undefined
            : "interactive-voice-output",
        "interactive-voice-supertonic-voice":
          settings.interactiveVoiceOutput === "supertonic" ? undefined : "interactive-voice-output",
        "interactive-voice-supertonic-language":
          settings.interactiveVoiceOutput === "supertonic" ? undefined : "interactive-voice-output",
        "interactive-voice-chatterbox-voice":
          settings.interactiveVoiceOutput === "chatterbox" ? undefined : "interactive-voice-output",
        "interactive-voice-server":
          settings.interactiveVoiceOutput === "server" ? undefined : "interactive-voice-output",
      }}
    >
      <SettingsSection id="voice-input" title={gt`Input`}>
        <SettingsRow
          {...setting("voice-microphone")}
          title={gt`Microphone`}
          description={gt`Voice input uses the first connected microphone in this list.`}
          control={
            <SharedTooltipTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={gt`Refresh microphones`}
                  onClick={() => void refreshMicrophones()}
                >
                  <RefreshCwIcon />
                </Button>
              }
              label={
                <>
                  <T>Refresh microphones</T>
                </>
              }
            />
          }
        >
          <div className="mt-3 pb-2">
            <MicrophoneOrderList order={order} devices={microphones} />
          </div>
        </SettingsRow>
        <MicrophoneTest
          key={selectedMicrophone}
          microphoneId={selectedMicrophone}
          onMicrophoneAccess={() => void refreshMicrophones()}
        />
        <SettingsRow
          {...setting("dictation-shortcut-mode")}
          title={gt`Dictation shortcut`}
          description={`${messages(SHORTCUT_MODES[settings.voiceShortcutMode].hint)}.`}
          control={
            <Select
              value={settings.voiceShortcutMode}
              onValueChange={(value) => {
                if (value)
                  void updateClientSettings({ voiceShortcutMode: value as VoiceShortcutMode });
              }}
            >
              <SelectTrigger size="sm" aria-label={gt`Dictation shortcut mode`}>
                <SelectValue>
                  {messages(SHORTCUT_MODES[settings.voiceShortcutMode].label)}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {(Object.keys(SHORTCUT_MODES) as VoiceShortcutMode[]).map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    <span className="flex flex-col">
                      {messages(SHORTCUT_MODES[mode].label)}
                      <span className="text-xs text-muted-foreground">
                        {messages(SHORTCUT_MODES[mode].hint)}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
      </SettingsSection>

      <SettingsSection id="interactive-voice" title={gt`Voice Chat`}>
        <VoiceChatSettings />
      </SettingsSection>

      <SettingsSection id="voice-transcription" title={gt`Transcription`}>
        <SettingsRow
          {...setting("voice-transcription-destination")}
          title={gt`Transcribe with`}
          description={
            destination.environmentId && chosenUnsupported
              ? gt`${{ label: chosenEnvironment.label }} can’t transcribe audio locally. Choose another destination.`
              : gt`Where your speech is turned into text.`
          }
          control={
            <div className="flex w-full min-w-0 items-center gap-1.5 @min-[32rem]/settings-row:w-auto">
              <Select
                value={destinationValue}
                onValueChange={(value) => {
                  if (!value) return;
                  const cloud = cloudChoices.find((choice) => choice.value === value);
                  if (cloud) {
                    setPendingCloud({
                      environmentId: cloud.environment.environmentId,
                      provider: cloud.provider,
                    });
                    return;
                  }
                  setPendingCloud(null);
                  const chosen = environmentChoices.find((choice) => choice.value === value);
                  if (value === OFF) chooseAudioDestination(null);
                  else if (value === DEVICE) chooseAudioDestination({ kind: "device" });
                  else if (chosen)
                    chooseAudioDestination({
                      kind: "environment",
                      environmentId: chosen.environment.environmentId,
                    });
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={gt`Transcribe with`}
                  className="min-w-0 @min-[32rem]/settings-row:w-auto @min-[32rem]/settings-row:max-w-72"
                >
                  <SelectValue>
                    <span className="flex min-w-0 items-center gap-2">
                      {destination.device ? (
                        <LaptopIcon aria-hidden className="size-4" />
                      ) : destination.cloudProvider ? (
                        <CloudSpeechLogo provider={destination.cloudProvider} />
                      ) : destination.environmentId ? (
                        <MonitorIcon aria-hidden className="size-4" />
                      ) : (
                        <MicOffIcon aria-hidden className="size-4" />
                      )}
                      <span className="truncate">
                        {destination.device
                          ? appleSpeechLabel
                          : destination.cloudProvider
                            ? CLOUD_SPEECH_LABELS[destination.cloudProvider]
                            : destination.environmentId
                              ? (chosenEnvironment?.label ?? gt`Chosen environment (unavailable)`)
                              : destination.offerFirstRunSetup
                                ? gt`Not set`
                                : gt`Off`}
                        {destination.cloudProvider && (
                          <span className="text-muted-foreground">
                            {" via "}
                            {chosenEnvironment?.label ?? gt`unavailable environment`}
                          </span>
                        )}
                      </span>
                    </span>
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem value={OFF}>
                    <span className="flex items-center gap-2">
                      <MicOffIcon aria-hidden className="size-4" />
                      <T>Off</T>
                    </span>
                  </SelectItem>
                  {(appleSpeechAvailable || destination.device) && (
                    <SelectGroup>
                      <SelectGroupLabel>
                        <T>On this Mac</T>
                      </SelectGroupLabel>
                      <SelectItem value={DEVICE}>
                        <span className="flex items-center gap-2">
                          <LaptopIcon aria-hidden className="size-4" />
                          {appleSpeechLabel}
                        </span>
                      </SelectItem>
                    </SelectGroup>
                  )}
                  {environmentChoices.length > 0 && (
                    <SelectGroup>
                      <SelectGroupLabel>
                        <T>On an environment</T>
                      </SelectGroupLabel>
                      {environmentChoices.map(({ environment, value }) => (
                        <SelectItem key={value} value={value}>
                          <span className="flex items-center gap-2">
                            <MonitorIcon aria-hidden className="size-4" />
                            {environment.label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {cloudGroups.map(({ environment, choices }) => (
                    <SelectGroup key={environment.environmentId}>
                      <SelectGroupLabel>
                        <T>
                          Cloud via <Var>{environment.label}</Var>
                        </T>
                      </SelectGroupLabel>
                      {choices.map(({ value, provider }) => (
                        <SelectItem
                          key={value}
                          value={value}
                          aria-label={`${CLOUD_SPEECH_LABELS[provider]} via ${environment.label}`}
                        >
                          <span className="flex items-center gap-2">
                            <CloudSpeechLogo provider={provider} />
                            {CLOUD_SPEECH_LABELS[provider]}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                  {destination.environmentId &&
                  (!chosenEnvironment ||
                    (destination.cloudProvider &&
                      !cloudChoices.some((option) => option.value === destinationValue))) ? (
                    <SelectItem value={destinationValue}>
                      <T>Chosen environment (unavailable)</T>
                    </SelectItem>
                  ) : null}
                </SelectPopup>
              </Select>
              {destination.cloudProvider && chosenEnvironment && canManageKey && (
                <SharedTooltipTrigger
                  render={
                    <Button
                      size="icon-sm"
                      type="button"
                      variant="ghost"
                      aria-label={manageLabel}
                      onClick={() => {
                        if (destination.cloudProvider)
                          setPendingCloud({
                            provider: destination.cloudProvider,
                            environmentId: chosenEnvironment.environmentId,
                          });
                      }}
                    >
                      <KeyRoundIcon aria-hidden className="size-4" />
                    </Button>
                  }
                  label={manageLabel}
                />
              )}
            </div>
          }
        />
        {pendingCloud && cloudEnvironment && (
          <CloudVoiceConfiguration
            key={JSON.stringify(pendingCloud)}
            provider={pendingCloud.provider}
            environment={cloudEnvironment}
            active={
              destination.environmentId === pendingCloud.environmentId &&
              destination.cloudProvider === pendingCloud.provider
            }
            close={() => setPendingCloud(null)}
          />
        )}
        {destination.cloudProvider === "openrouter" && destination.environmentId && (
          <SettingsRow
            title={gt({ context: "speech-to-text model setting" })`Model`}
            description={gt`The OpenRouter model that transcribes your dictation.`}
            control={
              <div className="w-64 max-w-full">
                <OpenRouterDictationModel
                  environmentId={destination.environmentId}
                  model={destination.cloudModel ?? DEFAULT_OPENROUTER_TRANSCRIPTION_MODEL}
                />
              </div>
            }
          />
        )}
        {!destination.cloudProvider && !destination.device && catalog.loading ? (
          <SettingsRow
            title={gt`Language`}
            description={gt`Checking which languages the model supports…`}
            control={<Skeleton shape="card" className="h-8 w-40 sm:h-7" />}
          />
        ) : null}
        {(model || destination.cloudProvider || destination.device) && (
          <SettingsRow
            {...setting("speech-language")}
            title={gt`Language`}
            description={
              destination.device
                ? gt`Automatic uses your Mac’s language. The first use of a language downloads it.`
                : destination.cloudProvider
                  ? gt`The provider detects your language automatically.`
                  : model?.supportsLanguageDetection
                    ? gt`${{ model: model.model }} detects the language automatically.`
                    : model
                      ? gt`${{ model: model.model }} uses one fixed language.`
                      : gt`This model uses one fixed language.`
            }
            control={
              <SpeechLanguageSelect
                automaticLabel={
                  destination.device
                    ? gt({ context: "automatic language detection" })`Auto`
                    : undefined
                }
                model={
                  destination.device
                    ? { languages: appleSpeechLanguages, supportsLanguageDetection: true }
                    : destination.cloudProvider
                      ? cloudSpeechLanguages
                      : model
                }
              />
            }
          />
        )}
        {model?.supportsTranslation ? (
          <SettingsRow
            title={gt`Translate to English`}
            description={gt`Speak any language and get English text.`}
            control={
              <Switch
                aria-label={gt`Translate to English`}
                checked={settings.speechTranslateToEnglish}
                onCheckedChange={(checked) =>
                  void updateClientSettings({ speechTranslateToEnglish: checked })
                }
              />
            }
          />
        ) : null}
        <SettingsRow
          {...setting("speech-silence-filtering")}
          title={gt`Silence filtering`}
          description={
            destination.device
              ? gt`Apple Speech handles silence itself.`
              : destination.cloudProvider === "openai"
                ? gt`OpenAI handles silence itself.`
                : gt`Skip silence and background noise before transcribing.`
          }
          control={
            <Switch
              aria-label={gt`Silence filtering`}
              disabled={destination.device || destination.cloudProvider === "openai"}
              checked={settings.speechSilenceFiltering}
              onCheckedChange={(checked) =>
                void updateClientSettings({ speechSilenceFiltering: checked })
              }
            />
          }
        />
        <SettingsRow
          {...setting("remove-filler-words")}
          title={gt`Remove filler words`}
          description={
            destination.device
              ? gt`Not available with Apple Speech.`
              : gt`Drop “um” and “uh” from transcripts.`
          }
          control={
            <Switch
              aria-label={gt`Remove filler words`}
              disabled={destination.device}
              checked={settings.speechRemoveFillerWords}
              onCheckedChange={(checked) =>
                void updateClientSettings({ speechRemoveFillerWords: checked })
              }
            />
          }
        />
        {prepared ? (
          <SpeechModelBrowser
            key={prepared.environmentId}
            prepared={prepared}
            catalog={catalog}
            testEnvironmentId={
              project?.environmentId ?? target?.environmentId ?? prepared.environmentId
            }
            projectId={project?.id ?? null}
            projectName={project?.title ?? null}
          />
        ) : null}
        {prepared && <AdvancedSpeechSettings prepared={prepared} catalog={catalog} />}
      </SettingsSection>

      <SettingsSection id="voice-dictionary" title={gt`Dictionary`}>
        <SettingsRow
          {...setting("speech-dictionary")}
          title={gt`Your dictionary`}
          description={gt`Names and terms to spell your way, saved on this device.`}
        >
          <div className="mt-3 pb-2">
            <DictionaryEditor
              label="dictionary"
              words={settings.speechCustomWords}
              onChange={(words) => void updateClientSettings({ speechCustomWords: words })}
            />
          </div>
        </SettingsRow>
        <ProjectDictionaryRow />
      </SettingsSection>

      <SettingsSection id={setting("speech-post-processing").id} title={gt`Cleanup`}>
        <SettingsRow
          title={gt`Clean up transcripts`}
          description={gt`Off by default. Sends the transcript and nearby draft text, never audio, to the cleanup model.`}
          control={
            <Switch
              aria-label={gt`Clean up transcripts`}
              checked={cleanupEnabled}
              onCheckedChange={chooseTranscriptCleanup}
            />
          }
        />
        {cleanupEnabled ? (
          <SettingsRow
            title={gt`Instructions`}
            description={
              settings.speechPostProcessingPrompt.mode === "custom"
                ? gt`Your own instructions for cleanup.`
                : gt`Fix punctuation, numbers, lists, and spoken corrections.`
            }
            control={
              <Select
                value={settings.speechPostProcessingPrompt.mode}
                onValueChange={(value) => {
                  if (value === "default" || value === "custom")
                    void updateClientSettings({
                      speechPostProcessingPrompt: {
                        mode: value,
                        customInstructions:
                          value === "custom" &&
                          !settings.speechPostProcessingPrompt.customInstructions.trim()
                            ? DEFAULT_SPEECH_POST_PROCESSING_PROMPT
                            : settings.speechPostProcessingPrompt.customInstructions,
                      },
                    });
                }}
              >
                <SelectTrigger size="sm" aria-label={gt`Cleanup instructions`}>
                  <SelectValue>
                    {settings.speechPostProcessingPrompt.mode === "custom"
                      ? gt`Custom`
                      : gt`Built-in`}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem value="default">
                    <T>Built-in</T>
                  </SelectItem>
                  <SelectItem value="custom">
                    <T>Custom</T>
                  </SelectItem>
                </SelectPopup>
              </Select>
            }
          >
            {settings.speechPostProcessingPrompt.mode === "custom" ? (
              <div className="mt-3 pb-2">
                <Textarea
                  aria-label={gt`Custom cleanup instructions`}
                  maxLength={10_000}
                  value={settings.speechPostProcessingPrompt.customInstructions}
                  onChange={(event) =>
                    void updateClientSettings({
                      speechPostProcessingPrompt: {
                        mode: "custom",
                        customInstructions: event.target.value,
                      },
                    })
                  }
                />
              </div>
            ) : null}
          </SettingsRow>
        ) : null}
        {cleanupEnabled && settingsScope !== null ? <CleanupModelRow /> : null}
        {cleanupEnabled ? (
          <SettingsRow
            {...setting("speech-correction-word")}
            title={gt`Correction cue`}
            description={gt`The phrase you say to fix a mistake, like “scratch that”.`}
            control={
              <Input
                key={settings.speechCorrectionWord}
                defaultValue={settings.speechCorrectionWord}
                maxLength={50}
                placeholder="sorry"
                aria-label={gt`Correction cue`}
                className="@min-[32rem]/settings-row:w-40"
                onBlur={(event) => {
                  const next = event.target.value.trim();
                  if (next !== settings.speechCorrectionWord)
                    void updateClientSettings({ speechCorrectionWord: next });
                }}
              />
            }
          />
        ) : null}
      </SettingsSection>
      <ReadAloudSettingsSection />
    </SettingsPageContainer>
  );
}
