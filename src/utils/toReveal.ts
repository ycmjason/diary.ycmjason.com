export type Reveal = {
  /** the line to draw; never past the end, even when the cursor is */
  displayIndex: number;
  /** there is more of the answer behind this line */
  hasMoreLines: boolean;
  /** the answer has been read to the end, and one more click closes the page */
  isArmed: boolean;
};

/**
 * Where the reveal has got to, given how many lines the reply currently has.
 *
 * The cursor is allowed to sit one step past the last line. That step is the armed
 * state: the answer is still on the page, and the next click is the one that clears it.
 * Closing costs two clicks because there is no transcript to recover an answer from.
 *
 * It can also end up past the end without being armed for it: while the reply streams,
 * lines are the raw newline split, and the finished split can be shorter. So the drawn
 * line is clamped rather than allowed to come back undefined and blank the page.
 */
export const toReveal = (lineCount: number, lineIndex: number): Reveal => {
  const lastIndex = lineCount - 1;

  return {
    displayIndex: Math.min(lineIndex, Math.max(lastIndex, 0)),
    hasMoreLines: lineIndex < lastIndex,
    isArmed: lineCount > 0 && lineIndex > lastIndex,
  };
};
