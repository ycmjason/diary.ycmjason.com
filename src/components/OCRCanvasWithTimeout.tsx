import { type HTMLAttributes, useEffect, useRef } from 'react';
import type { HandwritingRecognizerCanvasController } from '../handwriting/HandwritingRecognizerCanvasController';
import { OCRCanvas } from './OCRCanvas';

/** CSS pixels of travel below which the page is holding a smudge, not a word. */
const MIN_INK_TRAVEL = 12;

/**
 * Waits for the hand to stop, lets the paper drink the ink, and submits whatever the
 * strokes said. Recognition runs during the absorption so the two costs overlap.
 */
export const OCRCanvasWithTimeout = ({
  timeout,
  onRecognized,
  onRecognizeFailed,
  onInkChange,
  onPageDrunk,
  readonly,
  ...props
}: {
  timeout: number;
  onRecognized: (e: { text: string }) => void;
  onRecognizeFailed: () => void;
  /** fires when the page goes from blank to written on, and back */
  onInkChange?: (hasInk: boolean) => void;
  /** the ink is gone but the words are not read yet */
  onPageDrunk?: () => void;
  readonly?: boolean;
} & HTMLAttributes<HTMLCanvasElement>) => {
  const pendingRef = useRef<{ timer: number; abort: AbortController } | null>(null);

  const cancelPending = () => {
    if (!pendingRef.current) return;
    clearTimeout(pendingRef.current.timer);
    pendingRef.current.abort.abort();
    pendingRef.current = null;
  };

  const onInkChangeRef = useRef(onInkChange);
  onInkChangeRef.current = onInkChange;

  useEffect(
    () => () => {
      // a canvas that goes away takes its ink with it, so the hint comes back
      onInkChangeRef.current?.(false);
      const pending = pendingRef.current;
      if (!pending) return;
      clearTimeout(pending.timer);
      pending.abort.abort();
    },
    [],
  );

  return (
    <OCRCanvas
      readonly={readonly}
      onDrawStart={() => {
        cancelPending();
        onInkChange?.(true);
      }}
      onDrawEnd={({
        canvasController,
      }: {
        canvasController: HandwritingRecognizerCanvasController;
      }) => {
        cancelPending();

        // A tap is not a question. Below this the page holds nothing anyone could read,
        // and reading it anyway used to answer a stray click — the likeliest first
        // gesture on a big blank rectangle — with "I could not make out your hand."
        if (canvasController.inkTravel < MIN_INK_TRAVEL) {
          canvasController.clear();
          onInkChange?.(false);
          return;
        }

        const abort = new AbortController();
        const timer = window.setTimeout(async () => {
          if (abort.signal.aborted) return;

          // start the round trip before the ink goes, so the wait is shared
          const recognition = canvasController.recognize();
          // an abort mid-flight is the user drawing again, not a failure
          recognition.catch(() => {});

          await canvasController.absorb();
          if (abort.signal.aborted) return;

          // The ink is gone, so there is nothing left to take back: from here the
          // submission is committed. Dropping the pending entry matters because
          // onPageDrunk swaps this canvas out for the reply, and the unmount would
          // otherwise abort the very submission that caused it.
          pendingRef.current = null;
          canvasController.clear();
          onInkChange?.(false);
          onPageDrunk?.();

          try {
            onRecognized({ text: await recognition });
          } catch {
            onRecognizeFailed();
          }
        }, timeout);

        pendingRef.current = { timer, abort };
      }}
      {...props}
    />
  );
};
