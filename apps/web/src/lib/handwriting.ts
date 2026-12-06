/**
 * Effect service wrapping Google's public handwriting IME endpoint.
 * Canvas drawing and absorption live in plain TypeScript; network IO, schema decoding, and the
 * timeout budget live here.
 */
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as HttpBody from 'effect/http/HttpBody';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

export const GOOGLE_HANDWRITING_API =
  'https://www.google.com/inputtools/request?ime=handwriting&app=mobilesearch&cs=1&oe=UTF-8';

/** The recognition service can accept the request and then never answer. */
export const RECOGNISE_TIMEOUT = '12 seconds';

export type HandwritingTrace = readonly [
  xs: readonly number[],
  ys: readonly number[],
  ts: readonly number[],
];

export type HandwritingRequest = {
  readonly width: number;
  readonly height: number;
  readonly language: 'en';
  readonly ink: readonly HandwritingTrace[];
};

const HandwritingMatchTupleSchema = Schema.TupleWithRest(
  Schema.Tuple([Schema.String, Schema.Array(Schema.String)]),
  [Schema.Unknown],
);

const GoogleHandwritingSuccessSchema = Schema.Tuple([
  Schema.Literal('SUCCESS'),
  Schema.Array(HandwritingMatchTupleSchema),
]);

const GoogleHandwritingFailureSchema = Schema.TupleWithRest(Schema.Tuple([Schema.String]), [
  Schema.Unknown,
]);

const GoogleHandwritingResponseSchema = Schema.Union([
  GoogleHandwritingSuccessSchema,
  GoogleHandwritingFailureSchema,
]);

const GoogleHandwritingPayloadSchema = Schema.Struct({
  options: Schema.Literal('enable_pre_space'),
  requests: Schema.Array(
    Schema.Struct({
      writing_guide: Schema.Struct({
        writing_area_width: Schema.Finite,
        writing_area_height: Schema.Finite,
      }),
      ink: Schema.Array(
        Schema.Tuple([
          Schema.Array(Schema.Finite),
          Schema.Array(Schema.Finite),
          Schema.Array(Schema.Finite),
        ]),
      ),
      language: Schema.Literal('en'),
    }),
  ),
});

export class HandwritingError extends Schema.TaggedError<HandwritingError>()('HandwritingError', {
  message: Schema.String,
}) {}

export class HandwritingRecognizer extends Context.Service<
  HandwritingRecognizer,
  {
    readonly recognize: (request: HandwritingRequest) => Effect.Effect<string, HandwritingError>;
  }
>()('@diary/web/lib/HandwritingRecognizer') {
  static readonly layer = Layer.effect(
    HandwritingRecognizer,
    Effect.gen(function* () {
      const httpClient = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
      const encodeBody = Schema.encodeEffect(Schema.fromJsonString(GoogleHandwritingPayloadSchema));

      return HandwritingRecognizer.of({
        recognize: Effect.fn('HandwritingRecognizer.recognize')(
          function* (input) {
            if (input.ink.length === 0) return '';

            const body = yield* encodeBody({
              options: 'enable_pre_space',
              requests: [
                {
                  writing_guide: {
                    writing_area_width: input.width,
                    writing_area_height: input.height,
                  },
                  ink: input.ink,
                  language: input.language,
                },
              ],
            }).pipe(Effect.orDie);

            const request = HttpClientRequest.post(GOOGLE_HANDWRITING_API).pipe(
              HttpClientRequest.setBody(HttpBody.text(body, 'application/json')),
            );

            const response = yield* httpClient.execute(request).pipe(
              Effect.mapError(
                () =>
                  new HandwritingError({
                    message: 'Could not reach the handwriting recognition service.',
                  }),
              ),
            );

            const decoded = yield* HttpClientResponse.schemaBodyJson(
              GoogleHandwritingResponseSchema,
            )(response).pipe(
              Effect.mapError(
                () =>
                  new HandwritingError({
                    message: 'Unexpected response from the handwriting recognition service.',
                  }),
              ),
            );

            if (decoded[0] !== 'SUCCESS') {
              return yield* new HandwritingError({
                message: `Handwriting recognition failed: ${decoded[0]}`,
              });
            }

            const matches = decoded[1];
            if (!Array.isArray(matches)) return '';
            const firstEntry = matches[0];
            if (!Array.isArray(firstEntry)) return '';
            const candidates = firstEntry[1];
            return Array.isArray(candidates) && typeof candidates[0] === 'string'
              ? candidates[0]
              : '';
          },
          Effect.timeoutOrElse({
            duration: RECOGNISE_TIMEOUT,
            orElse: () =>
              Effect.fail(
                new HandwritingError({
                  message: 'The handwriting recognition service timed out.',
                }),
              ),
          }),
        ),
      });
    }),
  );
}
