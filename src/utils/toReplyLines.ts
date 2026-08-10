const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' });

// a "line" longer than this ignored the prompt, so fall back to sentence splitting
const MAX_LINE_WORDS = 15;

// A 1943 fountain pen cannot draw a colour emoji, and models reach for them anyway.
const PICTOGRAPHS =
  /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\uFE0F|\u200D|\u20E3/gu;

const deEmoji = (line: string): string => line.replace(PICTOGRAPHS, '').replace(/\s+/g, ' ').trim();

const toSentences = (line: string): string[] =>
  [...SENTENCES.segment(line)].map(({ segment }) => segment.trim()).filter(Boolean);

/**
 * The model is asked for one thought per line, so newlines are the primary split.
 * `isComplete` is false while streaming: the trailing line is still being written, and
 * sentence-splitting a half-written line would make it jump around as it grows.
 */
export const toReplyLines = (replyMessage: string, isComplete: boolean): string[] => {
  const lines = replyMessage.split('\n').map(deEmoji).filter(Boolean);

  if (!isComplete) return lines;
  return lines.flatMap(line =>
    line.split(/\s+/).length > MAX_LINE_WORDS ? toSentences(line) : [line],
  );
};
