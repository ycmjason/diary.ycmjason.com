import { AnimatePresence } from 'motion/react';
import posthog from 'posthog-js';
import type { ReactNode } from 'react';
import { Faded } from './components/Faded';
import { InputModeButton } from './components/InputModeButton';
import { MultilineInput } from './components/MultilineInput';
import { OCRCanvasWithTimeout } from './components/OCRCanvasWithTimeout';
import { VintagePaper } from './components/VintagePaper';
import {
  advanceReply,
  dismissReply,
  reportError,
  submitPromptAndStream,
  useAppStore,
} from './store/AppStore';
import { toReplyLines } from './utils/toReplyLines';

const REPLY_FADE_DURATION = 800;
const LINE_FADE_DURATION = 500;

function App(): ReactNode {
  const { isReplying, replyMessage, errorMessage, lineIndex, inputMode } = useAppStore();
  const hasResponse = replyMessage !== undefined || errorMessage !== undefined;

  const lines = replyMessage === undefined ? [] : toReplyLines(replyMessage, !isReplying);
  const currentLine = lines[lineIndex];
  const hasMoreLines = lineIndex < lines.length - 1;

  // while the ink is still flowing there may be more to come, so clicking waits
  const onResponseClick = () => {
    if (hasMoreLines) return advanceReply();
    if (isReplying) return;
    dismissReply();
  };

  const onSubmit = async (prompt: string) => {
    await submitPromptAndStream(prompt);
    posthog.capture('submit llm', {
      prompt,
      inputMode,
      response: useAppStore.getState().replyMessage,
    });
  };

  return (
    <div className="mx-auto flex min-h-svh max-w-6xl flex-col items-center gap-4 p-4">
      <VintagePaper className="relative flex h-[calc(100svh-2rem)] max-h-[calc(1.4141*(100lvw-2rem))] flex-col">
        <div className="m-4">
          <h1>YCMJason's Diary</h1>
          <div className="text-xs">
            (Disclaimer: Information is most probably wrong. Opinions are not my own. Do not trust
            the diary!)
          </div>
        </div>
        <div
          className="relative grow overflow-y-auto"
          style={{ scrollbarColor: 'rgba(50, 50, 50, 0.7) transparent' }}
        >
          <AnimatePresence mode="wait">
            {!hasResponse && !isReplying ? (
              <Faded key="input" duration={REPLY_FADE_DURATION} className="h-full w-full">
                {
                  {
                    handwriting: (
                      <div className="h-full w-full">
                        <OCRCanvasWithTimeout
                          readonly={isReplying || hasResponse}
                          className="h-full w-full"
                          timeout={1500}
                          onRecognized={({ text }) => onSubmit(text)}
                          onRecognizeFailed={() =>
                            reportError(
                              "Couldn't read that — the handwriting service didn't answer.",
                            )
                          }
                        />
                      </div>
                    ),
                    keyboard: (
                      <div className="h-full px-4">
                        {!isReplying && !hasResponse && (
                          <MultilineInput
                            onSubmit={text => onSubmit(text)}
                            className="h-full w-full rounded border"
                            textareaProps={{
                              className:
                                'text-center font-(family-name:--font-family-cursive) text-amber-800 font-bold text-2xl',
                            }}
                          />
                        )}
                      </div>
                    ),
                  }[inputMode]
                }
              </Faded>
            ) : (
              <Faded
                key="response"
                tabIndex={0}
                onClick={onResponseClick}
                duration={REPLY_FADE_DURATION}
                className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-6 p-4 text-center text-amber-800"
              >
                <AnimatePresence mode="wait">
                  {currentLine && (
                    <Faded key={lineIndex} duration={LINE_FADE_DURATION}>
                      <p className="font-(family-name:--font-family-cursive) whitespace-pre-wrap text-2xl">
                        {currentLine}
                      </p>
                    </Faded>
                  )}
                </AnimatePresence>
                {errorMessage && (
                  <p className="max-w-prose border-amber-800/30 border-t pt-4 text-sm opacity-60">
                    {errorMessage}
                  </p>
                )}
              </Faded>
            )}
          </AnimatePresence>
        </div>

        <div className="mt-auto flex w-full items-end p-4">
          <InputModeButton />
          <Faded duration={REPLY_FADE_DURATION} className="ml-auto">
            {hasResponse && (
              <p className="text-sm">
                {hasMoreLines ? '(Click to read on...)' : '(Click anywhere to continue...)'}
              </p>
            )}
          </Faded>
        </div>
      </VintagePaper>
    </div>
  );
}

export default App;
