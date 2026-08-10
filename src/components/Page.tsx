import posthog from 'posthog-js';
import { type ReactNode, useState } from 'react';
import {
  advanceReply,
  beginReading,
  dismissReply,
  endReading,
  reportError,
  submitPromptAndStream,
  useAppStore,
} from '../store/AppStore';
import { toReplyLines } from '../utils/toReplyLines';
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

/** A damp bloom spreading under the surface, before the first word breaks through. */
const Gathering = (): ReactNode => (
  <div className="bloom" role="status" aria-label="The diary is answering" />
);

export const Page = (): ReactNode => {
  const { inputMode, replyMessage, error, isReplying, lineIndex } = useAppStore();
  const [hasInk, setHasInk] = useState(false);

  const hasResponse = replyMessage !== undefined || error !== undefined;
  const showingResponse = hasResponse || isReplying;

  const lines = replyMessage === undefined ? [] : toReplyLines(replyMessage, !isReplying);
  const currentLine = lines[lineIndex];
  const hasMoreLines = lineIndex < lines.length - 1;
  const spokenLine = currentLine ?? error?.line;

  // while the ink is still flowing there may be more to come, so clicking waits
  const onResponseClick = () => {
    if (hasMoreLines) return advanceReply();
    if (isReplying) return;
    dismissReply();
  };

  const onSubmit = async (prompt: string) => {
    if (!prompt.trim()) {
      // the recogniser answered, but with nothing in it
      endReading();
      return reportError(UNREADABLE);
    }
    await submitPromptAndStream(prompt);
    posthog.capture('submit llm', {
      prompt,
      inputMode,
      response: useAppStore.getState().replyMessage,
    });
  };

  const footerHint = showingResponse
    ? hasMoreLines
      ? 'Click to read on'
      : isReplying
        ? ''
        : 'Click to clear the page'
    : inputMode === 'keyboard'
      ? 'Enter to let it soak in'
      : '';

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
              className="flex h-full w-full cursor-pointer flex-col items-start gap-5 px-7 pt-8 pb-5 text-left text-ink"
            >
              <div aria-live="polite" className="w-full">
                {spokenLine ? (
                  <Faded key={`${lineIndex}-${spokenLine}`} duration={LINE_FADE}>
                    <InkLine text={spokenLine} />
                  </Faded>
                ) : (
                  isReplying && <Gathering />
                )}
              </div>
              {error && (
                <p className="max-w-[44ch] text-pretty border-ink/15 border-t pt-4 text-left text-[0.88rem] text-ink-faded italic">
                  {error.reason}
                </p>
              )}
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
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-center transition-opacity duration-500"
                  style={{ opacity: hasInk ? 0 : 1 }}
                >
                  <p className="text-[1.05rem] text-ink-faded italic">
                    Write anywhere on this page.
                  </p>
                  <p className="text-[0.72rem] text-ink-faded uppercase tracking-[0.2em]">
                    It reads a moment after you stop
                  </p>
                </div>
              </div>
            ) : (
              <div className="h-full px-7">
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
        <PenToggle />
        <p className="whitespace-nowrap text-[0.66rem] text-ink-faded uppercase tracking-[0.12em] sm:text-[0.7rem] sm:tracking-[0.18em]">
          {footerHint}
        </p>
      </div>
    </div>
  );
};
