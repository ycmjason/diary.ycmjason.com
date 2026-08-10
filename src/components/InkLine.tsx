import type { ReactNode } from 'react';

/** how far apart the words surface, in ms */
const WORD_STAGGER = 55;

/**
 * A line of the diary's reply, welling up through the paper one word at a time —
 * pale and diffuse first, then sharpening as the fibre takes it.
 */
export const InkLine = ({ text }: { text: string }): ReactNode => (
  // the Short Measure Rule: a diary line, not a paragraph. It held on the phone and was
  // dropped entirely on desktop, where the line had the most room to run long.
  <p className="max-w-[26ch] font-hand text-[clamp(1.6rem,2.9vw,2.3rem)] leading-[1.42]">
    {text.split(' ').map((word, index) => (
      <span
        // words repeat within a line, so position is the only stable identity
        key={`${index}-${word}`}
        className="inline-block animate-wick whitespace-pre"
        style={{ animationDelay: `${index * WORD_STAGGER}ms` }}
      >
        {word}{' '}
      </span>
    ))}
  </p>
);
