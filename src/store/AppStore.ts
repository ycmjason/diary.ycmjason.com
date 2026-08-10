import type { ModelMessage } from '@tanstack/ai';
import { create } from 'zustand';
import { streamText } from '../ai/streamText';
import { toReplyLines } from '../utils/toReplyLines';

/**
 * The diary remembers the conversation, but only the last few turns: free models have
 * small context windows, and the pages before that are as good as closed.
 */
const MAX_HISTORY = 12;

// ponytail: module-level, not store state. Nothing renders the transcript — that is the
// whole point of it — so putting it in the store would only cost re-renders. `lastPrompt`
// is in the store precisely because the footer hint does read it.
let history: ModelMessage[] = [];

/**
 * A free model that is overloaded does not always fail — sometimes the stream simply
 * never produces anything and never closes, which leaves the diary thinking forever.
 */
const SILENCE_LIMIT = 20_000;

const withDeadline = async <T>(work: Promise<T>): Promise<T> => {
  let timer: number | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('The diary went quiet.')), SILENCE_LIMIT);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

export type DiaryError = {
  // what the diary says, in its own voice
  line: string;
  // what actually went wrong, in plain English
  reason: string;
};

export const useAppStore = create<{
  isOpen: boolean;
  inputMode: 'keyboard' | 'handwriting';
  // raw streamed text; the UI reveals it a line at a time via toReplyLines
  replyMessage: string | undefined;
  lineIndex: number;
  // kept apart from replyMessage so the UI can say "this failed" instead of rendering
  // an apology in Jason's handwriting as though the diary had answered
  error: DiaryError | undefined;
  isReplying: boolean;
  // the question behind the current page, kept so a failed turn can be asked again
  // rather than rewritten by hand
  lastPrompt: string | undefined;
}>(() => ({
  isOpen: false,
  inputMode: 'handwriting',
  replyMessage: undefined,
  lineIndex: 0,
  error: undefined,
  isReplying: false,
  lastPrompt: undefined,
}));

export const openDiary = (): void => useAppStore.setState({ isOpen: true });

/**
 * Shutting the book leaves the page blank. Reopening on yesterday's answer would read
 * as though the diary had been sitting open at it all along, and the first click on a
 * half-read reply would close the page rather than the book.
 *
 * `history` is deliberately left alone: the diary remembers the conversation across a
 * shut cover, the way it remembers everything else.
 */
export const closeDiary = (): void =>
  useAppStore.setState({
    isOpen: false,
    replyMessage: undefined,
    error: undefined,
    lineIndex: 0,
  });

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

export const reportError = (error: DiaryError): void =>
  useAppStore.setState({ error, replyMessage: undefined, lineIndex: 0 });

/**
 * The page is blank again but the words are still in the air: recognition may still be
 * running. The diary has to look busy from the moment the ink goes, not from the
 * moment the model is reached.
 *
 * The prompt is only known once the hand has been read, so the handwriting path begins
 * without one. Until there is a question there is nothing a failed turn could ask again.
 */
export const beginReading = (prompt?: string): void =>
  useAppStore.setState({
    isReplying: true,
    replyMessage: undefined,
    error: undefined,
    lineIndex: 0,
    lastPrompt: prompt,
  });

export const endReading = (): void => useAppStore.setState({ isReplying: false });

export const advanceReply = (): void =>
  useAppStore.setState(({ lineIndex }) => ({ lineIndex: lineIndex + 1 }));

export const dismissReply = (): void =>
  useAppStore.setState({ replyMessage: undefined, error: undefined, lineIndex: 0 });

export const submitPromptAndStream = async (prompt: string): Promise<void> => {
  beginReading(prompt);

  // only committed to `history` once the diary actually answers, so a failed turn does
  // not leave a question hanging in front of the next one
  const turn: ModelMessage[] = [...history, { role: 'user', content: prompt }];

  try {
    const stream = await withDeadline(streamText(turn));
    const chunks = stream[Symbol.asyncIterator]();

    for (;;) {
      const { done, value: chunk } = await withDeadline(chunks.next());
      if (done) break;
      if (chunk.type === 'TEXT_MESSAGE_CONTENT') {
        useAppStore.setState(state => ({
          replyMessage: `${state.replyMessage ?? ''}${chunk.delta}`,
        }));
      } else if (chunk.type === 'RUN_ERROR') {
        throw new Error(chunk.message);
      }
    }

    const written = useAppStore.getState().replyMessage;
    if (!written || toReplyLines(written, true).length === 0) {
      // reasoning models can burn the whole token budget thinking and never speak
      reportError({
        line: 'It thought about it, and thought better of it.',
        reason: 'The model spent its whole budget reasoning and never wrote an answer. Ask again.',
      });
      return;
    }

    const answered: ModelMessage[] = [...turn, { role: 'assistant', content: written }];
    history = answered.slice(-MAX_HISTORY);
  } catch {
    // every fallback model failed, or none of them ever spoke: usually the day's free
    // quota, or the whole free pool rate-limited upstream
    reportError({
      line: 'The ink will not come.',
      reason: 'Every free model is busy, rate-limited, or not answering. Try again in a moment.',
    });
  } finally {
    useAppStore.setState({ isReplying: false });
  }
};
