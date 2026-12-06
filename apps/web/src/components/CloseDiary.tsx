import { useAtomSet } from '@effect/atom-react';
import * as Atom from 'effect/reactivity/Atom';
import type { ReactNode } from 'react';
import { askDiaryAtom, recognizeHandwritingAtom } from '../lib/runtime';
import { closeDiary } from '../store/AppStore';
import { clsx } from '../utils/clsx';

/**
 * The diary as it looks from the desk: a board, the spine, and the rule under the name.
 * The board takes the text colour and the cut-outs take whatever it is lying on, so the
 * same drawing works in ink on paper and in pencil on the dark paste-down.
 */
const ShutBook = (): ReactNode => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <rect x="4" y="2.5" width="16" height="19" rx="2" fill="currentColor" />
    <rect x="7.4" y="2.5" width="1.5" height="19" fill="var(--knockout, var(--color-page))" />
    <rect
      x="11.4"
      y="15.4"
      width="6"
      height="1.5"
      rx="0.75"
      fill="var(--knockout, var(--color-page))"
    />
  </svg>
);

/**
 * The way back to the shut book on the desk. It belongs to the book rather than to the
 * page, so on a spread it sits on the paste-down with the other things about the object.
 * The phone has no paste-down, and gets it at the foot of the page instead — board only,
 * because three labels across a 360px foot is one too many. The name is on the button.
 */
export const CloseDiary = ({ className }: { className?: string }): ReactNode => {
  const resetAskDiary = useAtomSet(askDiaryAtom);
  const resetRecognize = useAtomSet(recognizeHandwritingAtom);

  return (
    <button
      onClick={() => {
        resetAskDiary(Atom.Reset);
        resetRecognize(Atom.Reset);
        closeDiary();
      }}
      type="button"
      aria-label="Close the diary"
      className={clsx('group -m-3 flex items-center gap-2 p-3 transition-colors', className)}
    >
      <span className="transition-transform duration-300 group-hover:-translate-y-0.5">
        <ShutBook />
      </span>
      <span className="hidden whitespace-nowrap text-[length:var(--type-label)] uppercase tracking-[0.13em] md:inline">
        Close the diary
      </span>
    </button>
  );
};
