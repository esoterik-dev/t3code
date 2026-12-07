import type { InteractiveVoiceVerbosity, ScopedThreadRef } from "@t3tools/contracts";
import { useEffect, useRef, useState } from "react";
import { useStableCallback } from "../hooks/useStableCallback";
import { useThreadVisibleTurnItems } from "../state/entities";
import { consumeVoiceText } from "./voiceReplyText";

/** Subscribe to token updates only while voice chat is open, outside the composer render. */
export function VoiceChatReplies(props: {
  threadRef: ScopedThreadRef;
  enqueue: (text: string) => void;
  verbosity: InteractiveVoiceVerbosity;
  /** True while the agent's turn is still running; summaries wait for it to finish. */
  running: boolean;
  /** Condenses a finished turn into speech. Null when no environment can summarize. */
  summarize: ((request: string, reply: string) => Promise<string>) | null;
  onSummaryPendingChange: (pending: boolean) => void;
  /** Increases each time the user talks over a reply; drops any summary still in flight. */
  interruption: number;
}) {
  const rows = useThreadVisibleTurnItems(props.threadRef);
  const [baseline] = useState(() => rows.at(-1)?.position ?? -1);
  const offsets = useRef(new Map<string, number>());
  const summarized = useRef(new Set<string>());
  const { enqueue, verbosity, running } = props;
  const summaryMode = verbosity === "summary" && props.summarize !== null;
  const summarize = useStableCallback((request: string, reply: string) =>
    props.summarize ? props.summarize(request, reply) : Promise.reject(new Error("unavailable")),
  );
  const setPending = useStableCallback(props.onSummaryPendingChange);
  const generation = useRef(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- forward new assistant text to the speech queue as the thread streams
  useEffect(() => {
    if (summaryMode) return;
    const first = rows.findLastIndex((row) => row.position <= baseline) + 1;
    for (let i = first; i < rows.length; i++) {
      const row = rows[i]!;
      const item = row.item;
      if (
        row.visibility === "inherited" ||
        item.type !== "assistant_message" ||
        item.delivery === "async"
      )
        continue;
      // Text already summarized stays summarized after switching back to verbose.
      if (summarized.current.has(item.id)) continue;
      const offset = offsets.current.get(item.id) ?? 0;
      if (offset >= item.text.length) continue;
      offsets.current.set(item.id, consumeVoiceText(item.text, offset, item.streaming, enqueue));
    }
  }, [rows, baseline, enqueue, summaryMode]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- summarize each finished turn once and queue the spoken result
  useEffect(() => {
    if (!summaryMode || running) return;
    const first = rows.findLastIndex((row) => row.position <= baseline) + 1;
    const pending: { id: string; text: string }[] = [];
    let request = "";
    for (let i = first; i < rows.length; i++) {
      const row = rows[i]!;
      const item = row.item;
      if (row.visibility === "inherited") continue;
      if (item.type === "user_message") {
        // A new user message starts a new turn; earlier unread text belongs to the old one.
        request = item.text;
        continue;
      }
      if (item.type !== "assistant_message" || item.delivery === "async") continue;
      if (summarized.current.has(item.id) || offsets.current.has(item.id)) continue;
      if (item.streaming) return;
      pending.push({ id: item.id, text: item.text });
    }
    const reply = pending
      .map((part) => part.text.trim())
      .filter(Boolean)
      .join("\n\n");
    for (const part of pending) summarized.current.add(part.id);
    if (!reply) return;
    const current = ++generation.current;
    setPending(true);
    summarize(request, reply)
      .then((text) => {
        if (generation.current !== current) return;
        const spoken = text.trim();
        if (spoken) consumeVoiceText(spoken, 0, false, enqueue);
      })
      .catch(() => {
        if (generation.current !== current) return;
        // Speak the full reply rather than nothing when the summarizer is unavailable.
        consumeVoiceText(reply, 0, false, enqueue);
      })
      .finally(() => {
        if (generation.current === current) setPending(false);
      });
  }, [rows, baseline, enqueue, summaryMode, running, summarize, setPending]);

  const [initialInterruption] = useState(props.interruption);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the user's speech drops the summary being prepared, so it is never read
  useEffect(() => {
    if (props.interruption === initialInterruption) return;
    generation.current += 1;
    setPending(false);
  }, [props.interruption, initialInterruption, setPending]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drop an in-flight summary when voice chat closes
  useEffect(
    () => () => {
      generation.current += 1;
      setPending(false);
    },
    [setPending],
  );

  return null;
}
