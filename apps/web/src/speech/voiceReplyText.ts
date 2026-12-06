/**
 * Markdown structure (tables, fences, code, links, emoji) is silent for a listener: reading it
 * aloud turns a reply into noise like "pipe step pipe tool pipe result".
 */
function speakableText(raw: string): string {
  const text = raw
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^\s*(?:#{1,6}|[-*>+]|\d+[.)])\s+/gm, "")
    .replace(/`|\*{1,3}|__|~~/g, "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]|\uFE0F/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return /[\p{L}\p{N}]/u.test(text) ? text : "";
}

/** Return the raw offset consumed so later snapshots can revise the unfinished sentence. */
export function consumeVoiceText(
  text: string,
  offset: number,
  streaming: boolean,
  speak: (sentence: string) => void,
): number {
  while (offset < text.length) {
    const rest = text.slice(offset);
    // Consume the whole row before splitting sentences. Otherwise a period or the clip
    // length limit can leave the rest of a cell looking like a fresh line of prose.
    if (/^[\t ]*\|/.test(rest) || /^\s*:?-{3,}:?[\t ]*\|/.test(rest)) {
      const newline = rest.indexOf("\n");
      if (newline === -1) return streaming ? offset : text.length;
      offset += newline + 1;
      continue;
    }
    if (offset === 0 || text[offset - 1] === "\n") {
      const listMarker = /^[\t ]*\d+[.)][\t ]+/.exec(rest);
      if (listMarker) {
        offset += listMarker[0].length;
        continue;
      }
    }
    const fence = /(?:```|~~~)/.exec(rest);
    if (fence?.index === 0) {
      const close = rest.indexOf(fence[0], fence[0].length);
      if (close < 0) return streaming ? offset : text.length;
      offset += close + fence[0].length;
      continue;
    }
    const prose = rest.slice(0, fence?.index);
    // Newlines also finish headings and list entries. Bound unpunctuated text for short TTS clips.
    // A trailing period in a partial token may still become a filename or decimal.
    const boundary = /[.!?](?:["'”’)]*)(?=\s)|[。！？]|\n/.exec(prose);
    let end = boundary ? boundary.index + boundary[0].length : prose.length;
    if (end > 260) {
      const space = prose.lastIndexOf(" ", 260);
      end = space > 0 ? space : 260;
    } else if (!boundary && !fence && streaming) {
      return offset;
    }
    const spoken = speakableText(prose.slice(0, end));
    if (spoken) speak(spoken);
    offset += end;
  }
  return offset;
}
