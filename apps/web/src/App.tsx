import { useAtomSet } from '@effect/atom-react';
import * as Atom from 'effect/reactivity/Atom';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Endpaper } from './components/Endpaper';
import { Page } from './components/Page';
import { SponsorBanner } from './components/SponsorBanner';
import { SponsorModalHost } from './components/SponsorModalHost';
import { askDiaryAtom, recognizeHandwritingAtom } from './lib/runtime';
import { closeDiary, dismissReply, openDiary, useAppStore } from './store/AppStore';
import { clsx } from './utils/clsx';

/** Blind-tooled panel, a rubbed gilt rule, and a name pressed into the hide. */
const CoverFront = (): ReactNode => (
  <div className="flex h-full flex-col items-center justify-end pb-[15%]">
    <span className="gilt-rule mb-5 block h-px w-14" />
    <span className="gilt whitespace-nowrap text-[length:var(--type-gilt)] uppercase tracking-[0.44em]">
      Y. C. M. Jason
    </span>
  </div>
);

export function App(): ReactNode {
  const isOpen = useAppStore(({ isOpen }) => isOpen);
  const resetAskDiary = useAtomSet(askDiaryAtom);
  const resetRecognize = useAtomSet(recognizeHandwritingAtom);
  const [sponsorOpen, setSponsorOpen] = useState(false);
  const sponsorTriggerRef = useRef<HTMLElement | null>(null);

  const openSponsor = useCallback(() => {
    sponsorTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSponsorOpen(true);
  }, []);

  const closeSponsor = useCallback(() => {
    setSponsorOpen(false);
    const trigger = sponsorTriggerRef.current;
    sponsorTriggerRef.current = null;
    requestAnimationFrame(() => {
      const target =
        trigger !== null &&
        trigger !== document.body &&
        trigger.isConnected &&
        trigger.closest('[aria-hidden="true"]') === null
          ? trigger
          : document.querySelector<HTMLElement>('[data-sponsor-cta="primary"]');
      target?.focus();
    });
  }, []);

  // Escape backs out one layer at a time, wherever the focus happens to be — including
  // inside the textarea, where the alternative is hunting for a button you cannot tab to
  // quickly. Two layers, because there is no transcript: an answer still on the page is
  // the only copy of it, and one keystroke should not be able to take it and the book.
  useEffect(() => {
    if (!isOpen || sponsorOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const { replyMessage, error, isReplying } = useAppStore.getState();
      if (replyMessage !== undefined || error !== undefined || isReplying) {
        resetAskDiary(Atom.Reset);
        resetRecognize(Atom.Reset);
        return dismissReply();
      }
      resetAskDiary(Atom.Reset);
      resetRecognize(Atom.Reset);
      closeDiary();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, sponsorOpen, resetAskDiary, resetRecognize]);

  return (
    <>
      <main
        className="stage"
        inert={sponsorOpen}
        // Where the cursor is, as -0.5…0.5 from the middle of the desk. How far the book
        // turns, where the candle catches it and where its shadow falls are all read off
        // these two numbers in CSS, so the angles stay next to the thing they light.
        onPointerMove={({ currentTarget, clientX, clientY }) => {
          currentTarget.style.setProperty('--mx', `${clientX / window.innerWidth - 0.5}`);
          currentTarget.style.setProperty('--my', `${clientY / window.innerHeight - 0.5}`);
        }}
      >
        <SponsorBanner onOpenEnquiry={openSponsor} />
        <div className="candlelight" />

        <div className="tilt">
          <div className="book" data-open={isOpen}>
            <div className="book-shadow" />
            <div className="spine" />

            {/* the sides of the shut book, standing in real z between page and board */}
            <span className="back-board" />
            <span className="edge edge--spine" />
            <span className="edge edge--fore" />
            <span className="edge edge--head" />
            <span className="edge edge--tail" />

            {/* the cover comes first so the reading order matches the spread: the title and
              the disclaimer are the leftmost thing on screen, and used to be announced
              last, after the page they introduce. Depth is set by transform, not by
              source order, so the book looks the same either way. */}
            <div className="cover">
              <div className="cover-face cover-face--front">
                <CoverFront />
              </div>
              <div className="cover-face cover-face--back" inert={!isOpen}>
                <div className="pastedown hidden md:block">
                  <Endpaper />
                </div>
              </div>
            </div>

            {/* nothing inside a shut book is reachable, by pointer or by tab */}
            <div className="text-block" inert={!isOpen}>
              <Page />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={openDiary}
          inert={isOpen}
          className={clsx(
            'on-dark absolute inset-x-0 top-[var(--sponsor-bar-h)] bottom-0 z-20 flex items-end justify-center pb-[max(0.85rem,calc(50svh-var(--sponsor-bar-h)/2-var(--page-h)/2-2.75rem))] transition-opacity duration-500',
            isOpen ? 'opacity-0' : 'opacity-100',
          )}
        >
          <span className="animate-breathe whitespace-nowrap text-[length:var(--type-gilt)] text-gilt uppercase tracking-[0.42em]">
            Open the diary
          </span>
        </button>
      </main>
      {sponsorOpen ? <SponsorModalHost onClose={closeSponsor} /> : null}
    </>
  );
}
