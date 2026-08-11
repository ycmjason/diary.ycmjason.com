export type Reveal = {
  /** the line to draw; never past the end, even when the cursor is */
  displayIndex: number;
  /** there is more of the answer behind this line */
  hasMoreLines: boolean;
};

/**
 * Where the reveal has got to, given how many lines the reply currently has.
 *
 * The last line closes on the click that lands on it. There used to be an armed step one
 * past the end, so that closing cost two clicks and an unread answer was never one stray
 * click from gone — but it charged every reader an extra click on every answer to buy it.
 *
 * The cursor can still end up past the end: while the reply streams,
 * lines are the raw newline split, and the finished split can be shorter. So the drawn
 * line is clamped rather than allowed to come back undefined and blank the page.
 */
export const toReveal = (lineCount: number, lineIndex: number): Reveal => {
  const lastIndex = lineCount - 1;

  return {
    displayIndex: Math.min(lineIndex, Math.max(lastIndex, 0)),
    hasMoreLines: lineIndex < lastIndex,
  };
};
