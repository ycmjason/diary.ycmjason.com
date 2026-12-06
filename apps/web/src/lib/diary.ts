/**
 * Typed Effect client for the same-origin `/api/chat` SSE endpoint.
 * Enforces the 20s initial-byte / per-event silence budget, rejects premature EOF without a
 * terminal `done` event, and maps API errors into in-character `DiaryError` copy.
 */
import { type ChatMessage, DiaryApi } from '@diary/api';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as HttpApiClient from 'effect/http-api/HttpApiClient';
import * as Layer from 'effect/Layer';
import * as Ref from 'effect/Ref';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

/**
 * A free model that is overloaded does not always fail — sometimes the stream simply never
 * produces anything and never closes, which leaves the diary thinking forever.
 */
export const SILENCE_LIMIT = '20 seconds';

export type DiaryError = {
  /** What the diary says, in its own voice. */
  readonly line: string;
  /** What actually went wrong, in plain English. */
  readonly reason: string;
};

export const RATE_LIMITED_ERROR: DiaryError = {
  line: 'The ink will not come.',
  reason: 'Too many questions in a short time. Wait a moment, then ask again.',
};

export const UPSTREAM_ERROR: DiaryError = {
  line: 'The ink will not come.',
  reason: 'Every free model is busy, rate-limited, or not answering. Try again in a moment.',
};

export const TOO_LONG_ERROR: DiaryError = {
  line: 'The ink will not come.',
  reason: 'That question is too long for one page. Write a little less.',
};

export const EMPTY_REPLY_ERROR: DiaryError = {
  line: 'It thought about it, and thought better of it.',
  reason: 'The model spent its whole budget reasoning and never wrote an answer. Ask again.',
};

export class StreamReplyError extends Schema.TaggedError<StreamReplyError>()('StreamReplyError', {
  kind: Schema.Literals(['rate-limited', 'too-long', 'upstream']),
  message: Schema.String,
}) {}

export const toDiaryError = (error: StreamReplyError): DiaryError => {
  switch (error.kind) {
    case 'rate-limited':
      return RATE_LIMITED_ERROR;
    case 'too-long':
      return TOO_LONG_ERROR;
    case 'upstream':
      return UPSTREAM_ERROR;
  }
};

export type StreamReplyResult = {
  readonly text: string;
  /** Upstream model slug reported on the terminal `done` event, if present. */
  readonly model: string | undefined;
};

export class DiaryClient extends Context.Service<
  DiaryClient,
  {
    readonly streamReply: (input: {
      readonly messages: readonly ChatMessage[];
      readonly sessionId?: string | undefined;
      readonly onDelta: (delta: string) => void;
    }) => Effect.Effect<StreamReplyResult, StreamReplyError>;
  }
>()('@diary/web/lib/DiaryClient') {
  static readonly layer = Layer.effect(
    DiaryClient,
    Effect.gen(function* () {
      const baseUrl = globalThis.location?.origin ?? 'http://localhost';
      const api = yield* HttpApiClient.make(DiaryApi, { baseUrl });

      return DiaryClient.of({
        streamReply: Effect.fn('DiaryClient.streamReply')(function* ({
          messages,
          sessionId,
          onDelta,
        }) {
          const payload = sessionId === undefined ? { messages } : { messages, sessionId };
          const stream = yield* api.chat.stream({ payload }).pipe(
            Effect.timeoutOrElse({
              duration: SILENCE_LIMIT,
              orElse: () =>
                Effect.fail(
                  new StreamReplyError({ kind: 'upstream', message: 'The diary went quiet.' }),
                ),
            }),
            Effect.catchTags({
              RateLimitedError: error =>
                Effect.fail(new StreamReplyError({ kind: 'rate-limited', message: error.message })),
              InvalidRequestError: error =>
                Effect.fail(new StreamReplyError({ kind: 'too-long', message: error.message })),
              PayloadTooLargeError: error =>
                Effect.fail(new StreamReplyError({ kind: 'too-long', message: error.message })),
              ForbiddenOriginError: error =>
                Effect.fail(new StreamReplyError({ kind: 'upstream', message: error.message })),
              UpstreamUnavailableError: error =>
                Effect.fail(new StreamReplyError({ kind: 'upstream', message: error.message })),
            }),
            Effect.mapError(error =>
              error._tag === 'StreamReplyError'
                ? error
                : new StreamReplyError({ kind: 'upstream', message: 'The diary went quiet.' }),
            ),
          );

          const textRef = yield* Ref.make('');
          const modelRef = yield* Ref.make<string | undefined>(undefined);
          const isDoneRef = yield* Ref.make(false);

          yield* stream.pipe(
            Stream.mapError(
              () => new StreamReplyError({ kind: 'upstream', message: 'The diary stream broke.' }),
            ),
            Stream.timeoutOrElse({
              duration: SILENCE_LIMIT,
              orElse: () =>
                Stream.fail(
                  new StreamReplyError({ kind: 'upstream', message: 'The diary went quiet.' }),
                ),
            }),
            Stream.takeUntil(event => event.type === 'done' || event.type === 'error'),
            Stream.runForEach(event => {
              switch (event.type) {
                case 'delta':
                  return Ref.update(textRef, current => `${current}${event.delta}`).pipe(
                    Effect.andThen(Effect.sync(() => onDelta(event.delta))),
                  );
                case 'done':
                  return Ref.set(modelRef, event.model).pipe(
                    Effect.andThen(Ref.set(isDoneRef, true)),
                  );
                case 'error':
                  return Effect.fail(
                    new StreamReplyError({ kind: 'upstream', message: event.message }),
                  );
              }
            }),
          );

          const isDone = yield* Ref.get(isDoneRef);
          if (!isDone) {
            return yield* new StreamReplyError({
              kind: 'upstream',
              message: 'The diary stopped mid-sentence.',
            });
          }

          return {
            text: yield* Ref.get(textRef),
            model: yield* Ref.get(modelRef),
          };
        }),
      });
    }),
  );
}
