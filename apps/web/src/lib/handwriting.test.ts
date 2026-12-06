import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as TestClock from 'effect/testing/TestClock';
import { HandwritingRecognizer, type HandwritingRequest } from './handwriting';

const SAMPLE_REQUEST: HandwritingRequest = {
  width: 400,
  height: 300,
  language: 'en',
  ink: [[[10, 20], [30, 40], []]],
};

const layerFromFetch = (fakeFetch: typeof fetch) =>
  HandwritingRecognizer.layer.pipe(
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(Layer.succeed(FetchHttpClient.Fetch, fakeFetch)),
    Layer.provide(Layer.succeed(HttpClient.TracerPropagationEnabled, false)),
  );

describe('HandwritingRecognizer', () => {
  it.effect('returns the top match and tolerates trailing Google IME metadata elements', () =>
    Effect.gen(function* () {
      let seenHeaders: Headers | undefined;
      const layer = layerFromFetch(async (_input, init) => {
        seenHeaders = new Headers(init?.headers);
        return new Response(
          JSON.stringify([
            'SUCCESS',
            [['hash', ['hello world', 'hello'], [], { is_html_escaped: false }]],
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      });

      const result = yield* Effect.gen(function* () {
        const recognizer = yield* HandwritingRecognizer;
        return yield* recognizer.recognize(SAMPLE_REQUEST);
      }).pipe(Effect.provide(layer));

      expect(result).toBe('hello world');
      expect(seenHeaders?.get('traceparent')).toBeNull();
      expect(seenHeaders?.get('b3')).toBeNull();
    }),
  );

  it.effect('fails with HandwritingError on non-SUCCESS status or HTTP error', () =>
    Effect.gen(function* () {
      const apiFailure = yield* Effect.flip(
        Effect.gen(function* () {
          const recognizer = yield* HandwritingRecognizer;
          return yield* recognizer.recognize(SAMPLE_REQUEST);
        }).pipe(
          Effect.provide(
            layerFromFetch(
              async () =>
                new Response(JSON.stringify(['FAILED_TO_PARSE_REQUEST_BODY']), {
                  status: 200,
                  headers: { 'content-type': 'application/json' },
                }),
            ),
          ),
        ),
      );
      expect(apiFailure._tag).toBe('HandwritingError');

      const httpFailure = yield* Effect.flip(
        Effect.gen(function* () {
          const recognizer = yield* HandwritingRecognizer;
          return yield* recognizer.recognize(SAMPLE_REQUEST);
        }).pipe(Effect.provide(layerFromFetch(async () => new Response('nope', { status: 503 })))),
      );
      expect(httpFailure._tag).toBe('HandwritingError');
    }),
  );

  it.effect('times out after 12 seconds when Google IME hangs', () =>
    Effect.gen(function* () {
      const layer = layerFromFetch(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      );

      const fiber = yield* Effect.forkChild(
        Effect.flip(
          Effect.gen(function* () {
            const recognizer = yield* HandwritingRecognizer;
            return yield* recognizer.recognize(SAMPLE_REQUEST);
          }).pipe(Effect.provide(layer)),
        ),
      );
      yield* TestClock.adjust('13 seconds');
      const error = yield* Fiber.join(fiber);
      expect(error._tag).toBe('HandwritingError');
    }),
  );
});
