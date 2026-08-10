import posthog from 'posthog-js';
import { type ReactNode, useState } from 'react';
import {
  advanceReply,
  beginReading,
  closeDiary,
  dismissReply,
  endReading,
  reportError,
  submitPromptAndStream,
  useAppStore,
} from '../store/AppStore';
import { toReplyLines } from '../utils/toReplyLines';
import { toReveal } from '../utils/toReveal';
import { PageHead, pageDate } from './Endpaper';
import { Faded } from './Faded';
import { InkLine } from './InkLine';
import { MultilineInput } from './MultilineInput';
import { OCRCanvasWithTimeout } from './OCRCanvasWithTimeout';
import { PenToggle } from './PenToggle';

const TURN_FADE = 700;
const LINE_FADE = 420;
/** how long the paper waits for the hand to come back before it reads the page */
const SETTLE_BEFORE_READING = 1500;

const UNREADABLE = {
  line: 'I could not make out your hand.',
  reason: 'Write a little larger, or take up the keys.',
} as const;

/**
 * A damp bloom spreading under the surface, before the first word breaks through.
 *
 * It says so in words too: the bloom sits inside the reply's live region, and a nested
 * role="status" on an empty element is a thing several screen readers decline to read.
 */
const Gathering = (): ReactNode => (
  <>
    <div className="bloom" aria-hidden="true" />
    <span className="sr-only">The diary is answering</span>
  </>
);

/** The diary as it looks from the desk: a board, the spine, and the rule under the name. */
const ShutBook = (): ReactNode => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
    <rect x="4" y="2.5" width="16" height="19" rx="2" fill="currentColor" />
    <rect x="7.4" y="2.5" width="1.5" height="19" fill="var(--color-page)" />
    <rect x="11.4" y="15.4" width="6" height="1.5" rx="0.75" fill="var(--color-page)" />
  </svg>
);

/**
 * The way back to the shut book on the desk. Phones get the board alone — three labels
 * across the foot of a 360px page is one too many — and the name is on the button.
 */
const CloseDiary = (): ReactNode => (
  <button
    onClick={closeDiary}
    type="button"
    aria-label="Close the diary"
    className="group -m-2 flex items-center gap-2 p-2 text-ink-faded transition-colors hover:text-ink"
  >
    <span className="text-ink transition-transform duration-300 group-hover:-translate-y-0.5">
      <ShutBook />
    </span>
    <span className="hidden whitespace-nowrap text-[0.72rem] uppercase tracking-[0.13em] md:inline">
      Close the diary
    </span>
  </button>
);

export const Page = (): ReactNode => {
  const { inputMode, replyMessage, error, isReplying, lineIndex, lastPrompt } = useAppStore();
  const [hasInk, setHasInk] = useState(false);

  const hasResponse = replyMessage !== undefined || error !== undefined;
  const showingResponse = hasResponse || isReplying;

  const lines = replyMessage === undefined ? [] : toReplyLines(replyMessage, !isReplying);
  const { displayIndex, hasMoreLines, isArmed } = toReveal(lines.length, lineIndex);
  const spokenLine = lines[displayIndex] ?? error?.line;

  const onSubmit = async (prompt: string) => {
    if (!prompt.trim()) {
      // the recogniser answered, but with nothing in it
      endReading();
      return reportError(UNREADABLE);
    }
    await submitPromptAndStream(prompt);
    // how often the free pool is exhausted is the most operationally useful thing this
    // site can know, and a failed turn used to log only `response: undefined`
    const { replyMessage: written, error: failure } = useAppStore.getState();
    posthog.capture('submit llm', {
      prompt,
      inputMode,
      response: written,
      failed: failure !== undefined,
      failureReason: failure?.reason,
    });
  };

  const onResponseClick = () => {
    // while the ink is still flowing there may be more to come, so clicking waits
    if (hasMoreLines) return advanceReply();
    if (isReplying) return;
    // a failed turn keeps its question, so the click that used to wipe the page asks again
    if (error) {
      if (lastPrompt) onSubmit(lastPrompt);
      else dismissReply();
      return;
    }
    // reading to the end arms the close; clearing the page is never one stray click away
    if (!isArmed) return advanceReply();
    dismissReply();
  };

  const footerHint = ((): string => {
    if (!showingResponse) return inputMode === 'keyboard' ? 'Enter to let it soak in' : '';
    // one word for every click: read on, close, it makes no odds which line you are on
    if (isReplying && !hasMoreLines) return '';
    if (error) return lastPrompt ? 'Click to ask again' : 'Click to clear the page';
    return 'Click to continue';
  })();

  return (
    <div className="page">
      <PageHead className="shrink-0 md:hidden" />

      <div className="hidden shrink-0 px-7 pt-7 md:block">
        <p className="text-right text-[0.66rem] text-ink-faded uppercase tracking-[0.26em]">
          {pageDate}
        </p>
        <hr className="mt-2.5 border-ink/12" />
      </div>

      <div className="relative min-h-0 grow">
        {showingResponse ? (
          <Faded key="response" duration={TURN_FADE} className="h-full w-full">
            <button
              type="button"
              onClick={onResponseClick}
              // px-5 on the phone so the reply lines up with the head and the footer
              className="flex h-full w-full cursor-pointer flex-col items-start gap-5 px-5 pt-8 pb-5 text-left text-ink md:px-7"
            >
              <div aria-live="polite" className="w-full">
                {/* the fade is keyed on the line, never on its text: while the ink is
                    still flowing the text changes on every chunk, and keying on it
                    remounted the line and restarted the wick a dozen times a reply.
                    InkLine keys its own words, so growth is handled there. */}
                {spokenLine ? (
                  <Faded key={displayIndex} duration={LINE_FADE}>
                    <InkLine text={spokenLine} />
                  </Faded>
                ) : (
                  isReplying && <Gathering />
                )}
                {/* inside the live region: the reason is the half of a failure that
                    tells you what to do about it */}
                {error && (
                  <p className="mt-5 max-w-[44ch] text-pretty border-ink/15 border-t pt-4 text-left text-[0.88rem] text-ink-faded italic">
                    {error.reason}
                  </p>
                )}
              </div>
            </button>
          </Faded>
        ) : (
          <Faded
            key={`input-${inputMode}`}
            duration={TURN_FADE}
            exit={{ filter: 'opacity(0) blur(3px)', y: 7 }}
            className="h-full w-full"
          >
            {inputMode === 'handwriting' ? (
              <div className="relative h-full w-full">
                <OCRCanvasWithTimeout
                  className="h-full w-full"
                  timeout={SETTLE_BEFORE_READING}
                  onInkChange={setHasInk}
                  onPageDrunk={beginReading}
                  onRecognized={({ text }) => onSubmit(text)}
                  onRecognizeFailed={() => {
                    endReading();
                    reportError({
                      line: UNREADABLE.line,
                      reason:
                        "The handwriting service didn't answer. Try again, or take up the keys.",
                    });
                  }}
                />
                {/* the only instruction the default mode has: it used to be
                    aria-hidden, which left anyone on a screen reader with a silent,
                    undrawable canvas and no hint that the keys exist */}
                <div
                  className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center transition-opacity duration-500"
                  style={{ opacity: hasInk ? 0 : 1 }}
                >
                  <p className="text-[1.05rem] text-ink-faded italic">
                    Write anywhere on this page
                  </p>
                  <p className="sr-only">
                    This page is written on with a pointer. To type instead, use the “Use Keyboard”
                    control at the foot of the page.
                  </p>
                </div>
              </div>
            ) : (
              <div className="h-full px-5 md:px-7">
                <MultilineInput
                  onSubmit={onSubmit}
                  textareaProps={{
                    className:
                      'text-center font-yours text-[clamp(1.3rem,2.5vw,1.7rem)] text-ink-wet',
                  }}
                />
              </div>
            )}
          </Faded>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-4 md:px-7">
        {/* the toggle stands down while the diary answers: nothing to switch mid-reply,
            and a long line wants the whole width of the foot. The way out stays put. */}
        <div className="flex items-center gap-4 md:gap-5">
          <CloseDiary />
          {!showingResponse && <PenToggle />}
        </div>
        <p className="whitespace-nowrap text-[0.66rem] text-ink-faded uppercase tracking-[0.12em] md:text-[0.7rem] md:tracking-[0.18em]">
          {footerHint}
        </p>
      </div>
    </div>
  );
};
