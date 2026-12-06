/**
 * OpenRouter platform service built on Effect `HttpClient`, `Schema`, `Stream`, and `Sse`.
 * Locks every request to `:free` models (and `openrouter/free`) with zero-price provider routing.
 */
import type { ChatMessage, ChatStreamEvent } from '@diary/api';
import { UpstreamUnavailableError } from '@diary/api';
import * as Cause from 'effect/Cause';
import * as Config from 'effect/Config';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Sse from 'effect/encoding/Sse';
import * as HttpBody from 'effect/http/HttpBody';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';
import * as Ref from 'effect/Ref';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { FREE_ROUTER, isFreeModelId } from '../utils/pickModels';

export const OPENROUTER_MODELS_URL =
  'https://openrouter.ai/api/v1/models?max_price=0&supported_parameters=tools&min_intelligence_index=0&sort=intelligence-high-to-low';
export const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

const POOL_SIZE = 10;
const MODELS_TIMEOUT = '5 seconds';
export const UPSTREAM_CONNECT_TIMEOUT = '18 seconds';
export const UPSTREAM_SILENCE_TIMEOUT = '20 seconds';
const MAX_COMPLETION_TOKENS = 800;
const TEMPERATURE = 0.7;

export const UPSTREAM_ERROR_MESSAGE =
  'Every free model is busy, rate-limited, or not answering. Try again in a moment.';

// Never called. Declaring any tool forces OpenRouter to skip models without tool calling, which
// keeps the free router off content-classifier models that reply "User Safety: safe".
const NOOP_TOOL = {
  type: 'function' as const,
  function: {
    name: 'noop',
    description: 'Never call this tool.',
    parameters: {
      type: 'object' as const,
      properties: {},
    },
  },
};

const ModelDescriptorSchema = Schema.Struct({
  id: Schema.String,
  reasoning: Schema.optionalKey(
    Schema.Struct({
      mandatory: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  pricing: Schema.optionalKey(
    Schema.Struct({
      prompt: Schema.optionalKey(Schema.String),
      completion: Schema.optionalKey(Schema.String),
    }),
  ),
});

const ModelsResponseSchema = Schema.Struct({
  data: Schema.Array(ModelDescriptorSchema),
});

const ChatCompletionRequestSchema = Schema.Struct({
  model: Schema.String,
  models: Schema.Array(Schema.String),
  stream: Schema.Literal(true),
  temperature: Schema.Finite,
  max_completion_tokens: Schema.Int,
  reasoning: Schema.Struct({
    effort: Schema.Literal('none'),
  }),
  tools: Schema.Array(
    Schema.Struct({
      type: Schema.Literal('function'),
      function: Schema.Struct({
        name: Schema.String,
        description: Schema.String,
        parameters: Schema.Struct({
          type: Schema.Literal('object'),
          properties: Schema.Struct({}),
        }),
      }),
    }),
  ),
  tool_choice: Schema.Literal('none'),
  provider: Schema.Struct({
    max_price: Schema.Struct({
      prompt: Schema.Literal(0),
      completion: Schema.Literal(0),
    }),
  }),
  messages: Schema.Array(
    Schema.Struct({
      role: Schema.Literals(['system', 'user', 'assistant']),
      content: Schema.String,
    }),
  ),
});

const UpstreamChunkSchema = Schema.Struct({
  error: Schema.optionalKey(
    Schema.Struct({
      message: Schema.optionalKey(Schema.String),
      code: Schema.optionalKey(Schema.Union([Schema.String, Schema.Finite])),
    }),
  ),
  choices: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        delta: Schema.optionalKey(
          Schema.Struct({
            content: Schema.optionalKey(Schema.NullOr(Schema.String)),
          }),
        ),
        finish_reason: Schema.optionalKey(Schema.NullOr(Schema.String)),
      }),
    ),
  ),
});

const isZeroPrice = (raw: string | undefined): boolean => {
  if (raw === undefined || raw.trim() === '') return false;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed === 0;
};

const safeErrorEvent = (): ChatStreamEvent => ({
  type: 'error',
  code: 'UpstreamUnavailableError',
  message: UPSTREAM_ERROR_MESSAGE,
});

export class OpenRouter extends Context.Service<
  OpenRouter,
  {
    /** Fetches the top free, tool-capable, non-mandatory-reasoning models; returns `[]` on error. */
    readonly fetchFreeModelPool: () => Effect.Effect<readonly string[]>;
    /**
     * Opens a streaming chat completion against OpenRouter's free pool.
     * Pre-header failures become `UpstreamUnavailableError` (503); post-header failures fold into
     * a single safe terminal `{ type: 'error' }` SSE event.
     */
    readonly streamChat: (input: {
      readonly models: readonly [string, ...string[]];
      readonly systemPrompts: readonly string[];
      readonly messages: readonly ChatMessage[];
    }) => Effect.Effect<Stream.Stream<ChatStreamEvent>, UpstreamUnavailableError>;
  }
>()('@diary/worker-web/services/OpenRouter') {
  static readonly layer = Layer.effect(
    OpenRouter,
    Effect.gen(function* () {
      // Default to empty redacted string so an absent secret never crashes `/api/health` at layer
      // build; `streamChat` checks and responds with typed 503 `UpstreamUnavailableError`.
      const apiKey = yield* Config.withDefault(
        Config.Redacted('OPENROUTER_API_KEY'),
        Redacted.make(''),
      );
      const baseClient = yield* HttpClient.HttpClient;
      const encodeChatBody = Schema.encodeEffect(
        Schema.fromJsonString(ChatCompletionRequestSchema),
      );
      const decodeChunk = Schema.decodeUnknownOption(Schema.fromJsonString(UpstreamChunkSchema));

      return OpenRouter.of({
        fetchFreeModelPool: Effect.fn('OpenRouter.fetchFreeModelPool')(function* () {
          return yield* baseClient.pipe(
            HttpClient.filterStatusOk,
            client => client.execute(HttpClientRequest.get(OPENROUTER_MODELS_URL)),
            Effect.flatMap(HttpClientResponse.schemaBodyJson(ModelsResponseSchema)),
            Effect.timeoutOrElse({
              duration: MODELS_TIMEOUT,
              orElse: () => Effect.succeed({ data: [] }),
            }),
            Effect.map(({ data }) =>
              data
                .filter(
                  model =>
                    model.id.endsWith(':free') &&
                    model.reasoning?.mandatory !== true &&
                    isZeroPrice(model.pricing?.prompt) &&
                    isZeroPrice(model.pricing?.completion),
                )
                .slice(0, POOL_SIZE)
                .map(({ id }) => id),
            ),
            Effect.catchCause(cause =>
              Cause.hasInterruptsOnly(cause)
                ? Effect.interrupt
                : Effect.logWarning('openrouter model lookup failed', cause).pipe(
                    Effect.as([] as readonly string[]),
                  ),
            ),
          );
        }),

        streamChat: Effect.fn('OpenRouter.streamChat')(function* ({
          models,
          systemPrompts,
          messages,
        }) {
          if (Redacted.value(apiKey).trim() === '') {
            return yield* Effect.logError('openrouter api key is empty').pipe(
              Effect.andThen(new UpstreamUnavailableError({ message: UPSTREAM_ERROR_MESSAGE })),
            );
          }

          const verifiedModels = models.filter(isFreeModelId);
          const routeModels: readonly [string, ...string[]] =
            verifiedModels[0] === undefined
              ? [FREE_ROUTER]
              : [verifiedModels[0], ...verifiedModels.slice(1)];

          const body = yield* encodeChatBody({
            model: routeModels[0],
            models: routeModels,
            stream: true,
            temperature: TEMPERATURE,
            max_completion_tokens: MAX_COMPLETION_TOKENS,
            reasoning: { effort: 'none' },
            tools: [NOOP_TOOL],
            tool_choice: 'none',
            provider: { max_price: { prompt: 0, completion: 0 } },
            messages: [
              ...systemPrompts.map(content => ({ role: 'system' as const, content })),
              ...messages.map(({ role, content }) => ({ role, content })),
            ],
          }).pipe(Effect.orDie);

          const request = HttpClientRequest.post(OPENROUTER_CHAT_URL).pipe(
            HttpClientRequest.bearerToken(apiKey),
            HttpClientRequest.setHeader('accept', 'text/event-stream'),
            HttpClientRequest.setHeader('http-referer', 'https://diary.ycmjason.com'),
            HttpClientRequest.setHeader('x-openrouter-title', "YCMJason's Diary"),
            HttpClientRequest.setBody(HttpBody.text(body, 'application/json')),
          );

          const response = yield* baseClient.execute(request).pipe(
            Effect.timeoutOrElse({
              duration: UPSTREAM_CONNECT_TIMEOUT,
              orElse: () =>
                Effect.fail(new UpstreamUnavailableError({ message: UPSTREAM_ERROR_MESSAGE })),
            }),
            Effect.catchTag('HttpClientError', error =>
              Effect.logWarning('openrouter request failed', Cause.fail(error.reason._tag)).pipe(
                Effect.andThen(new UpstreamUnavailableError({ message: UPSTREAM_ERROR_MESSAGE })),
              ),
            ),
          );

          if (response.status < 200 || response.status >= 300) {
            // Acquire and immediately close the stream scope so the underlying ReadableStream is
            // canceled without pulling a single byte or logging raw upstream text.
            yield* Effect.scoped(Stream.toPull(response.stream)).pipe(
              Effect.asVoid,
              Effect.timeoutOrElse({ duration: '1 second', orElse: () => Effect.void }),
              Effect.catchCause(() => Effect.void),
            );
            yield* Effect.logWarning('openrouter rejected request').pipe(
              Effect.annotateLogs({ status: response.status, model: routeModels[0] }),
            );
            return yield* new UpstreamUnavailableError({ message: UPSTREAM_ERROR_MESSAGE });
          }

          return Stream.unwrap(
            Effect.gen(function* () {
              const stateRef = yield* Ref.make<{
                readonly terminated: 'none' | 'done' | 'error';
                readonly hasFinishReason: boolean;
              }>({ terminated: 'none', hasFinishReason: false });

              const upstreamEvents = response.stream.pipe(
                Stream.decodeText(),
                Stream.pipeThroughChannel(Sse.decode()),
                Stream.mapEffect(event =>
                  Effect.gen(function* () {
                    const data = event.data.trim();
                    if (data === '') return [] as readonly ChatStreamEvent[];
                    if (data === '[DONE]') {
                      yield* Ref.update(stateRef, state => ({
                        ...state,
                        terminated: 'done' as const,
                      }));
                      return [{ type: 'done' }] as readonly ChatStreamEvent[];
                    }

                    const parsed = decodeChunk(data);
                    if (parsed._tag === 'None') return [] as readonly ChatStreamEvent[];
                    const chunk = parsed.value;

                    if (chunk.error !== undefined) {
                      yield* Effect.logWarning('openrouter emitted mid-stream error').pipe(
                        Effect.annotateLogs({
                          model: routeModels[0],
                          upstreamCode: chunk.error.code ?? 'unknown',
                        }),
                      );
                      yield* Ref.update(stateRef, state => ({
                        ...state,
                        terminated: 'error' as const,
                      }));
                      return [safeErrorEvent()] as readonly ChatStreamEvent[];
                    }

                    const choice = chunk.choices?.[0];
                    if (choice === undefined) return [] as readonly ChatStreamEvent[];

                    if (choice.finish_reason === 'error') {
                      yield* Effect.logWarning('openrouter finished with error').pipe(
                        Effect.annotateLogs({ model: routeModels[0] }),
                      );
                      yield* Ref.update(stateRef, state => ({
                        ...state,
                        terminated: 'error' as const,
                      }));
                      return [safeErrorEvent()] as readonly ChatStreamEvent[];
                    }

                    if (
                      choice.finish_reason !== undefined &&
                      choice.finish_reason !== null &&
                      choice.finish_reason !== ''
                    ) {
                      yield* Ref.update(stateRef, state => ({ ...state, hasFinishReason: true }));
                    }

                    const delta = choice.delta?.content;
                    return typeof delta === 'string' && delta.length > 0
                      ? ([{ type: 'delta', delta }] as readonly ChatStreamEvent[])
                      : ([] as readonly ChatStreamEvent[]);
                  }),
                ),
                Stream.flatMap(items => Stream.fromIterable(items)),
                // Placed after filtering so metadata-only SSE frames (`choices: []`, empty deltas)
                // cannot keep a silent upstream open past the deadline.
                Stream.timeoutOrElse({
                  duration: UPSTREAM_SILENCE_TIMEOUT,
                  orElse: () =>
                    Stream.fail(new UpstreamUnavailableError({ message: UPSTREAM_ERROR_MESSAGE })),
                }),
                Stream.takeUntil(item => item.type === 'done' || item.type === 'error'),
              );

              const trailingStatus = Stream.unwrap(
                Effect.gen(function* () {
                  const state = yield* Ref.get(stateRef);
                  if (state.terminated !== 'none') return Stream.empty;
                  if (state.hasFinishReason) {
                    return Stream.succeed<ChatStreamEvent>({ type: 'done' });
                  }
                  yield* Effect.logWarning('openrouter stream ended prematurely').pipe(
                    Effect.annotateLogs({ model: routeModels[0] }),
                  );
                  return Stream.succeed<ChatStreamEvent>(safeErrorEvent());
                }),
              );

              return Stream.concat(upstreamEvents, trailingStatus).pipe(
                Stream.catchCause(cause => {
                  if (Cause.hasInterruptsOnly(cause)) return Stream.empty;
                  return Stream.unwrap(
                    Effect.gen(function* () {
                      const state = yield* Ref.get(stateRef);
                      if (state.terminated !== 'none') return Stream.empty;
                      yield* Effect.logError('openrouter stream failed', cause).pipe(
                        Effect.annotateLogs({ model: routeModels[0] }),
                      );
                      return Stream.succeed<ChatStreamEvent>(safeErrorEvent());
                    }),
                  );
                }),
              );
            }),
          );
        }),
      });
    }),
  );
}
