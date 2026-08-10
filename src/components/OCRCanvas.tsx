import { type HTMLAttributes, useEffect, useRef } from 'react';
import { HandwritingRecognizerCanvasController } from '../handwriting/HandwritingRecognizerCanvasController';
import { useStableCallback } from '../hooks/useStableCallback';
import { clsx } from '../utils/clsx';
import { getRootCSSVariable } from '../utils/getCSSVariable';

export const OCRCanvas = ({
  onDrawStart,
  onDrawEnd,
  onReady,
  className,
  readonly = false,
  ...props
}: {
  onDrawStart?: (e: { canvasController: HandwritingRecognizerCanvasController }) => void;
  onDrawEnd?: (e: { canvasController: HandwritingRecognizerCanvasController }) => void;
  onReady?: (e: { canvasController: HandwritingRecognizerCanvasController }) => void;
  readonly?: boolean;
} & HTMLAttributes<HTMLCanvasElement>) => {
  const canvasControllerRef = useRef<HandwritingRecognizerCanvasController | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const onDrawStartStable = useStableCallback(() => {
    const canvasController = canvasControllerRef.current;
    if (canvasController === null) return;
    onDrawStart?.({ canvasController });
  });
  const onDrawEndStable = useStableCallback(() => {
    const canvasController = canvasControllerRef.current;
    if (canvasController === null) return;
    onDrawEnd?.({ canvasController });
  });
  const onReadyStable = useStableCallback(
    (canvasController: HandwritingRecognizerCanvasController) => onReady?.({ canvasController }),
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const canvasController = new HandwritingRecognizerCanvasController(canvas, {
      strokeStyle: getRootCSSVariable('--color-ink-wet'),
      bleedStyle: getRootCSSVariable('--color-ink-wet'),
      onDrawStart: onDrawStartStable,
      onDrawEnd: onDrawEndStable,
    });
    canvasControllerRef.current = canvasController;
    onReadyStable(canvasController);

    // the page resizes with the viewport, and a resized backing store is a blank one
    const observer = new ResizeObserver(() => canvasController.resize());
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      canvasController.destroy();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={clsx(
        className,
        !readonly && 'cursor-crosshair touch-none',
        readonly && 'pointer-events-none',
      )}
      {...props}
    />
  );
};
