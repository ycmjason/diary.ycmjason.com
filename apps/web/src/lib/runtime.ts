/**
 * Root Effect Atom runtime for the diary SPA.
 * Every browser network call enters through these atoms so components never call `Effect.run*`.
 */

import { buildChatTurn } from '@diary/api';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as Atom from 'effect/reactivity/Atom';
import {
  appendReplyDelta,
  beginReading,
  commitTurn,
  failRequest,
  finishRequest,
  getHistory,
  getSessionId,
  isActiveRequest,
} from '../store/AppStore';
import { toReplyLines } from '../utils/toReplyLines';
import {
  DiaryClient,
  type DiaryError,
  EMPTY_REPLY_ERROR,
  TOO_LONG_ERROR,
  toDiaryError,
} from './diary';
import { HandwritingRecognizer, type HandwritingRequest } from './handwriting';

// Must run before any atom mounts: never leak `b3` / `traceparent` headers to third parties or
// trigger CORS preflights on Google's handwriting endpoint.
Atom.runtime.addGlobalLayer(Layer.succeed(HttpClient.TracerPropagationEnabled, false));

const WebLive = Layer.mergeAll(DiaryClient.layer, HandwritingRecognizer.layer).pipe(
  Layer.provide(FetchHttpClient.layer),
);

export const webRuntime = Atom.runtime(WebLive);

export type AskDiaryOutcome = {
  readonly isStale: boolean;
  readonly response: string | undefined;
  readonly model: string | undefined;
  readonly error: DiaryError | undefined;
};

/**
 * Pure Effect workflow shared by `askDiaryAtom` and unit tests: streams one diary turn, guards
 * every store update with `requestId`, and commits history only after a terminal `done` event
 * containing at least one drawable line.
 */
export const runDiaryTurn = Effect.fn('diary.runDiaryTurn')(function* (prompt: string) {
  const requestId = beginReading(prompt);
  const sessionId = getSessionId();
  const turn = buildChatTurn(getHistory(), prompt, sessionId);

  if (turn === undefined) {
    failRequest(requestId, TOO_LONG_ERROR);
    finishRequest(requestId);
    return {
      isStale: !isActiveRequest(requestId),
      response: undefined,
      model: undefined,
      error: TOO_LONG_ERROR,
    } satisfies AskDiaryOutcome;
  }

  const diary = yield* DiaryClient;

  return yield* diary
    .streamReply({
      messages: turn,
      sessionId,
      onDelta: delta => appendReplyDelta(requestId, delta),
    })
    .pipe(
      Effect.match({
        onSuccess: ({ text: written, model }) => {
          if (!isActiveRequest(requestId)) {
            return {
              isStale: true,
              response: undefined,
              model: undefined,
              error: undefined,
            } satisfies AskDiaryOutcome;
          }
          if (written.length === 0 || toReplyLines(written, true).length === 0) {
            failRequest(requestId, EMPTY_REPLY_ERROR);
            return {
              isStale: false,
              response: undefined,
              model,
              error: EMPTY_REPLY_ERROR,
            } satisfies AskDiaryOutcome;
          }
          commitTurn(requestId, turn, written);
          return {
            isStale: false,
            response: written,
            model,
            error: undefined,
          } satisfies AskDiaryOutcome;
        },
        onFailure: failure => {
          const diaryError = toDiaryError(failure);
          if (!isActiveRequest(requestId)) {
            return {
              isStale: true,
              response: undefined,
              model: undefined,
              error: undefined,
            } satisfies AskDiaryOutcome;
          }
          failRequest(requestId, diaryError);
          return {
            isStale: false,
            response: undefined,
            model: undefined,
            error: diaryError,
          } satisfies AskDiaryOutcome;
        },
      }),
      Effect.ensuring(Effect.sync(() => finishRequest(requestId))),
    );
});

/** Submits a question to `/api/chat`; calling again or passing `Atom.Reset` interrupts in-flight IO. */
export const askDiaryAtom = webRuntime.fn((prompt: string) => runDiaryTurn(prompt));

/** Recognizes drawn canvas strokes via Google's handwriting IME endpoint. */
export const recognizeHandwritingAtom = webRuntime.fn((request: HandwritingRequest) =>
  Effect.gen(function* () {
    const recognizer = yield* HandwritingRecognizer;
    return yield* recognizer.recognize(request);
  }),
);
