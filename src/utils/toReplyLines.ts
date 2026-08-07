const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' });

// a "line" longer than this ignored the prompt, so fall back to sentence splitting
const MAX_LINE_WORDS = 15;

const toSentences = (line: string): string[] =>
  [...SENTENCES.segment(line)].map(({ segment }) => segment.trim()).filter(Boolean);

/**
 * The model is asked for one thought per line, so newlines are the primary split.
 * `isComplete` is false while streaming: the trailing line is still being written, and
 * sentence-splitting a half-written line would make it jump around as it grows.
 */
export const toReplyLines = (replyMessage: string, isComplete: boolean): string[] => {
  const lines = replyMessage
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  if (!isComplete) return lines;
  return lines.flatMap(line =>
    line.split(/\s+/).length > MAX_LINE_WORDS ? toSentences(line) : [line],
  );
};
