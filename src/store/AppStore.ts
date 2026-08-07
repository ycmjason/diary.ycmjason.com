import { create } from 'zustand';
import { streamText } from '../ai/streamText';

export const useAppStore = create<{
  inputMode: 'keyboard' | 'handwriting';
  // raw streamed text; the UI reveals it a line at a time via toReplyLines
  replyMessage: string | undefined;
  lineIndex: number;
  // kept apart from replyMessage so the UI can say "this failed" instead of rendering
  // an apology in Jason's handwriting as though the diary had answered
  errorMessage: string | undefined;
  isReplying: boolean;
}>(() => ({
  inputMode: 'handwriting',
  replyMessage: undefined,
  lineIndex: 0,
  errorMessage: undefined,
  isReplying: false,
}));

export const toggleInputMode = (): void => {
  useAppStore.setState(({ inputMode }) => ({
    inputMode: (
      {
        keyboard: 'handwriting',
        handwriting: 'keyboard',
      } as const
    )[inputMode],
  }));
};

export const reportError = (errorMessage: string): void => useAppStore.setState({ errorMessage });

export const advanceReply = (): void =>
  useAppStore.setState(({ lineIndex }) => ({ lineIndex: lineIndex + 1 }));

export const dismissReply = (): void =>
  useAppStore.setState({ replyMessage: undefined, errorMessage: undefined, lineIndex: 0 });

export const submitPromptAndStream = async (prompt: string): Promise<void> => {
  useAppStore.setState({ isReplying: true, errorMessage: undefined, lineIndex: 0 });

  try {
    const stream = await streamText(prompt);

    for await (const chunk of stream) {
      if (chunk.type === 'TEXT_MESSAGE_CONTENT') {
        useAppStore.setState(state => ({
          replyMessage: `${state.replyMessage ?? ''}${chunk.delta}`,
        }));
      } else if (chunk.type === 'RUN_ERROR') {
        throw new Error(chunk.message);
      }
    }

    if (!useAppStore.getState().replyMessage) {
      // reasoning models can burn the whole token budget thinking and never speak
      reportError('The model thought about it and never actually answered. Try again?');
    }
  } catch {
    // every fallback model failed: usually the day's free quota, or the whole free pool
    // rate-limited upstream
    reportError('Every free model is busy or rate-limited right now. Try again in a moment.');
  } finally {
    useAppStore.setState({ isReplying: false });
  }
};
