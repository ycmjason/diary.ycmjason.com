import { useAtomSet } from '@effect/atom-react';
import * as Exit from 'effect/Exit';
import * as Atom from 'effect/reactivity/Atom';
import posthog from 'posthog-js';
import { type ReactNode, useState } from 'react';
import type { HandwritingRequest } from '../lib/handwriting';
import { askDiaryAtom, recognizeHandwritingAtom } from '../lib/runtime';
import {
  advanceReply,
  beginReading,
  dismissReply,
  endReading,
  isActiveRequest,
  reportError,
  useAppStore,
} from '../store/AppStore';
import { clsx } from '../utils/clsx';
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

export const Page = (): ReactNode => {
  const { inputMode, replyMessage, error, isReplying, lineIndex, lastPrompt } = useAppStore();
  const [hasInk, setHasInk] = useState(false);
  const askDiary = useAtomSet(askDiaryAtom, { mode: 'promiseExit' });
  const resetAskDiary = useAtomSet(askDiaryAtom);
  const recognizeHandwriting = useAtomSet(recognizeHandwritingAtom, { mode: 'promiseExit' });

  const hasResponse = replyMessage !== undefined || error !== undefined;
  const showingResponse = hasResponse || isReplying;

  const lines = replyMessage === undefined ? [] : toReplyLines(replyMessage, !isReplying);
  const { displayIndex, hasMoreLines } = toReveal(lines.length, lineIndex);
  const spokenLine = lines[displayIndex] ?? error?.line;

  const onSubmit = async (prompt: string) => {
    if (!prompt.trim()) {
      // the recogniser answered, but with nothing in it
      endReading();
      return reportError(UNREADABLE);
    }
    const exit = await askDiary(prompt);
    if (!Exit.isSuccess(exit) || exit.value.isStale) return;
    // how often the free pool is exhausted is the most operationally useful thing this
    // site can know, and a failed turn used to log only `response: undefined`
    const { response: written, model, error: failure } = exit.value;
    posthog.capture('submit llm', {
      prompt,
      inputMode,
      response: written,
      model,
      failed: failure !== undefined,
      failureReason: failure?.reason,
    });
  };

  const onRecognize = async (request: HandwritingRequest): Promise<string | undefined> => {
    const exit = await recognizeHandwriting(request);
    return Exit.isSuccess(exit) ? exit.value : undefined;
  };

  const onResponseClick = () => {
    // while the ink is still flowing there may be more to come, so clicking waits
    if (hasMoreLines) return advanceReply();
    if (isReplying) return;
    // a failed turn keeps its question, so the click that used to wipe the page asks again
    if (error) {
      if (lastPrompt) {
        void onSubmit(lastPrompt);
      } else {
        dismissReply();
      }
      return;
    }
    // the last line closes on the click that lands on it. The arm step that used to sit
    // here bought one stray click of safety and charged every reader an extra click for it
    resetAskDiary(Atom.Reset);
    dismissReply();
  };

  const footerHint = ((): string => {
    // There is no send button anywhere in this interface, by design, which leaves this
    // one line as the only thing that can teach either mode how to submit.
    if (!showingResponse) {
      return inputMode === 'keyboard'
        ? 'Enter to let it soak in'
        : 'It reads a moment after you stop';
    }
    if (isReplying && !hasMoreLines) return '';
    if (error) return lastPrompt ? 'Click to ask again' : 'Click to clear the page';
    return hasMoreLines ? 'Click to continue' : 'Click to close the page';
  })();

  return (
    <div className="page">
      <PageHead className="shrink-0 md:hidden" />

      <div className="hidden shrink-0 px-7 pt-7 md:block">
        <p className="text-right text-[length:var(--type-label)] text-ink-faded uppercase tracking-[0.26em]">
          {pageDate}
        </p>
        <hr className="mt-2.5 border-ink/12" />
      </div>

      {/* a floor, not min-h-0: the paper you write on is the last thing that should
          give up its height when the head and the foot want more */}
      <div className="relative min-h-[13rem] grow">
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
                  <p className="mt-5 max-w-[44ch] text-pretty border-ink/15 border-t pt-4 text-left text-[length:var(--type-print)] text-ink-faded italic">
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
                  onPageDrunk={() => beginReading()}
                  onRecognize={onRecognize}
                  onRecognized={({ text, requestId }) => {
                    // `Atom.Reset` interrupts recognition but leaves an older `promiseExit` waiter
                    // subscribed until the next call resolves; ignore any stale turn token.
                    if (requestId !== undefined && !isActiveRequest(requestId)) return;
                    void onSubmit(text);
                  }}
                  onRecognizeFailed={({ requestId }) => {
                    if (requestId !== undefined && !isActiveRequest(requestId)) return;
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
                  className={clsx(
                    'pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center transition-opacity duration-500',
                    hasInk ? 'opacity-0' : 'opacity-100',
                  )}
                >
                  <p className="text-[length:var(--type-note)] text-ink-faded italic">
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
                  onSubmit={text => void onSubmit(text)}
                  textareaProps={{
                    className:
                      'text-center font-yours text-[length:var(--type-yours)] text-ink-wet',
                  }}
                />
              </div>
            )}
          </Faded>
        )}
      </div>

      <div className="flex shrink-0 flex-col items-start gap-1.5 px-5 py-4 md:px-7">
        {/* min-h holds the line whether or not there is anything to say, so the foot does
            not lift while the ink is gathering. The smallest step in the system, tracked
            widest, because a running foot is pressed matter and not a sentence. */}
        <p className="min-h-[0.9rem] whitespace-nowrap text-[length:var(--type-label)] text-ink-faded uppercase tracking-[0.16em]">
          {footerHint}
        </p>
        {/* The toggle stands down while the diary answers — nothing to switch mid-reply.
            It comes back for a failure, because the reason line says "take up the keys"
            and that advice is worthless while the control it names is off the page. The
            slot keeps its height either way, so the foot never moves under the answer. */}
        <div className="flex min-h-11 items-center">
          {(!showingResponse || error) && <PenToggle />}
        </div>
      </div>
    </div>
  );
};
