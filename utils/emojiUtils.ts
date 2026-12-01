import emojiRegex from "emoji-regex";

export interface EmojiInfo {
  isEmojiOnly: boolean;
  count: number;
}

export interface EmojiTextSegment {
  text: string;
  isEmoji: boolean;
}

export function getEmojiInfo(text: string): EmojiInfo {
  const trimmed = text.trim();
  if (!trimmed) {
    return { isEmojiOnly: false, count: 0 };
  }

  const regex = emojiRegex();
  const matches = trimmed.match(regex) ?? [];
  if (matches.length === 0) {
    return { isEmojiOnly: false, count: 0 };
  }

  // Remove all emojis and whitespace; if nothing remains, it is emoji-only
  const leftover = trimmed.replace(regex, "").replace(/\s/g, "");

  return {
    isEmojiOnly: leftover.length === 0,
    count: matches.length,
  };
}

export function splitEmojiSegments(text: string): EmojiTextSegment[] {
  if (!text) return [];

  const regex = emojiRegex();
  const segments: EmojiTextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }

    const matchIndex = match.index;
    if (matchIndex > lastIndex) {
      segments.push({ text: text.slice(lastIndex, matchIndex), isEmoji: false });
    }
    segments.push({ text: match[0], isEmoji: true });
    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), isEmoji: false });
  }

  return segments;
}
