import type { ReactNode } from 'react';
import { Endpaper } from './components/Endpaper';
import { Page } from './components/Page';
import { openDiary, useAppStore } from './store/AppStore';

/** Blind-tooled panel, a rubbed gilt rule, and a name pressed into the hide. */
const CoverFront = (): ReactNode => (
  <div className="flex h-full flex-col items-center justify-end pb-[15%]">
    <span className="gilt-rule mb-5 block h-px w-14" />
    <span className="gilt whitespace-nowrap text-[0.82rem] uppercase tracking-[0.44em]">
      Y. C. M. Jason
    </span>
  </div>
);

function App(): ReactNode {
  const isOpen = useAppStore(({ isOpen }) => isOpen);

  return (
    <main
      className="stage"
      // shut, the book turns to face the cursor. Open, .tilt stops reading these.
      onPointerMove={({ currentTarget, clientX, clientY }) => {
        currentTarget.style.setProperty(
          '--tilt-y',
          `${(clientX / window.innerWidth - 0.5) * 10}deg`,
        );
        currentTarget.style.setProperty(
          '--tilt-x',
          `${(clientY / window.innerHeight - 0.5) * 6}deg`,
        );
      }}
    >
      <div className="candlelight" />

      <div className="tilt">
        <div className="book" data-open={isOpen}>
          <div className="book-shadow" />
          <div className="spine" />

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
        className="on-dark absolute inset-0 z-20 flex items-end justify-center pb-[max(1.25rem,calc(50svh-var(--page-h)/2-2.75rem))] transition-opacity duration-500"
        style={{ opacity: isOpen ? 0 : 1 }}
      >
        <span className="animate-breathe whitespace-nowrap text-[0.7rem] text-gilt uppercase tracking-[0.42em]">
          Open the diary
        </span>
      </button>
    </main>
  );
}

export default App;
