import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect, useRef, useState } from "react";
import { useThreadVisibleTurnItems } from "../state/entities";
import { consumeVoiceText } from "./voiceReplyText";

/** Subscribe to token updates only while voice chat is open, outside the composer render. */
export function VoiceChatReplies(props: {
  threadRef: ScopedThreadRef;
  enqueue: (text: string) => void;
}) {
  const rows = useThreadVisibleTurnItems(props.threadRef);
  const [baseline] = useState(() => rows.at(-1)?.position ?? -1);
  const offsets = useRef(new Map<string, number>());
  const { enqueue } = props;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- forward new assistant text to the speech queue as the thread streams
  useEffect(() => {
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
      const offset = offsets.current.get(item.id) ?? 0;
      if (offset >= item.text.length) continue;
      offsets.current.set(item.id, consumeVoiceText(item.text, offset, item.streaming, enqueue));
    }
  }, [rows, baseline, enqueue]);

  return null;
}
