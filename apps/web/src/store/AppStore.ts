import { type ChatMessage, MAX_HISTORY_MESSAGES, MAX_MESSAGE_CHARS } from '@diary/api';
import { create } from 'zustand';
import type { DiaryError } from '../lib/diary';

// ponytail: module-level, not store state. Nothing renders the transcript — that is the whole
// point of it — so putting it in the store would only cost re-renders. `lastPrompt` stays in the
// store because the footer hint reads it.
let history: readonly ChatMessage[] = [];

// Monotonic token incremented on every new turn, dismiss, or diary close so a late streaming
// chunk or completion can never write back into a closed or cleared page.
let activeRequestId = 0;

// Ephemeral per-visit UUID kept in memory beside `history` (persists across closing the cover,
// gone on reload, never stored or logged). `null` means not yet generated.
let sessionId: string | undefined | null = null;

const createSessionId = (): string | undefined => {
  try {
    return globalThis.crypto?.randomUUID?.();
  } catch {
    // Insecure origins (e.g. LAN `http://192.168.x`) lack `crypto.randomUUID`; omit cleanly.
    return undefined;
  }
};

export type { DiaryError };

export const useAppStore = create<{
  isOpen: boolean;
  inputMode: 'keyboard' | 'handwriting';
  /** Raw streamed text; the UI reveals it a line at a time via `toReplyLines`. */
  replyMessage: string | undefined;
  lineIndex: number;
  /**
   * Kept apart from `replyMessage` so the UI says "this failed" instead of rendering an apology in
   * Jason's handwriting as though the diary had answered.
   */
  error: DiaryError | undefined;
  isReplying: boolean;
  /** The question behind the current page, kept so a failed turn can be asked again. */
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

export const getHistory = (): readonly ChatMessage[] => history;

export const getSessionId = (): string | undefined => {
  if (sessionId === null) {
    sessionId = createSessionId();
  }
  return sessionId;
};

export const isActiveRequest = (requestId: number): boolean => requestId === activeRequestId;

/** Resets store, memory, visit session ID, and request counter between unit tests. */
export const resetDiaryStore = (): void => {
  history = [];
  activeRequestId = 0;
  sessionId = null;
  useAppStore.setState({
    isOpen: false,
    inputMode: 'handwriting',
    replyMessage: undefined,
    lineIndex: 0,
    error: undefined,
    isReplying: false,
    lastPrompt: undefined,
  });
};

export const openDiary = (): void => useAppStore.setState({ isOpen: true });

/**
 * Shutting the book leaves the page blank and invalidates any in-flight reply.
 *
 * `history` is deliberately left alone: the diary remembers completed turns across a shut cover,
 * the way it remembers everything else.
 */
export const closeDiary = (): void => {
  activeRequestId += 1;
  useAppStore.setState({
    isOpen: false,
    isReplying: false,
    replyMessage: undefined,
    error: undefined,
    lineIndex: 0,
  });
};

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

export const reportError = (error: DiaryError): void => {
  activeRequestId += 1;
  useAppStore.setState({ error, replyMessage: undefined, isReplying: false, lineIndex: 0 });
};

/**
 * The page is blank again but the words are still in the air: recognition may still be running.
 * The diary looks busy from the moment the ink goes, not from the moment the model is reached.
 * Returns a request token that guards every subsequent streaming update for this turn.
 */
export const beginReading = (prompt?: string): number => {
  activeRequestId += 1;
  useAppStore.setState({
    isReplying: true,
    replyMessage: undefined,
    error: undefined,
    lineIndex: 0,
    lastPrompt: prompt,
  });
  return activeRequestId;
};

export const appendReplyDelta = (requestId: number, delta: string): void => {
  if (requestId !== activeRequestId) return;
  useAppStore.setState(state => ({
    replyMessage: `${state.replyMessage ?? ''}${delta}`,
  }));
};

export const failRequest = (requestId: number, error: DiaryError): void => {
  if (requestId !== activeRequestId) return;
  useAppStore.setState({ error, replyMessage: undefined, lineIndex: 0 });
};

export const commitTurn = (
  requestId: number,
  turn: readonly ChatMessage[],
  reply: string,
): void => {
  if (requestId !== activeRequestId) return;
  const boundedReply = reply.trim().slice(0, MAX_MESSAGE_CHARS).trim();
  if (boundedReply.length === 0) return;
  const answered: readonly ChatMessage[] = [...turn, { role: 'assistant', content: boundedReply }];
  history = answered.slice(-MAX_HISTORY_MESSAGES);
};

export const finishRequest = (requestId: number): void => {
  if (requestId !== activeRequestId) return;
  useAppStore.setState({ isReplying: false });
};

export const endReading = (): void => useAppStore.setState({ isReplying: false });

export const advanceReply = (): void =>
  useAppStore.setState(({ lineIndex }) => ({ lineIndex: lineIndex + 1 }));

export const dismissReply = (): void => {
  activeRequestId += 1;
  useAppStore.setState({
    replyMessage: undefined,
    error: undefined,
    isReplying: false,
    lineIndex: 0,
  });
};
