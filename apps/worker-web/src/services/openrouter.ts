/**
 * OpenRouter platform service built on Effect `HttpClient`, `Schema`, `Stream`, and `Sse`.
 * Locks every request to `:free` models (and `openrouter/free`) with zero-price provider routing.
 */
import { type ChatMessage, type ChatStreamEvent, MAX_MODEL_ID_CHARS } from '@diary/api';
import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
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
import {
  FREE_ROUTER,
  isConcreteFreeModelId,
  isFreeModelId,
  type ModelBatch,
} from '../utils/pickModels';

export const OPENROUTER_MODELS_URL =
  'https://openrouter.ai/api/v1/models?max_price=0&supported_parameters=tools&min_intelligence_index=0&sort=intelligence-high-to-low';
export const OPENROUTER_BACKUP_MODELS_URL =
  'https://openrouter.ai/api/v1/models?max_price=0&supported_parameters=tools';
export const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

const POOL_SIZE = 10;
const BACKUP_POOL_SIZE = 10;
const MODELS_TIMEOUT = '5 seconds';
export const UPSTREAM_CONNECT_TIMEOUT_MS = 18_000;
export const UPSTREAM_SILENCE_TIMEOUT = '20 seconds';
const MAX_COMPLETION_TOKENS = 800;
const TEMPERATURE = 0.7;

export const UPSTREAM_ERROR_MESSAGE =
  'Every free model is busy, rate-limited, or not answering. Try again in a moment.';

export type FreeModelPool = {
  /** Intelligence-ranked `:free` models (preferred on attempt 1). */
  readonly tier1: readonly string[];
  /** Unscored `:free` backups used only when `tier1` is exhausted or cooling down. */
  readonly tier2: readonly string[];
};

/**
 * Internal pre-header failure classification so `Diary` can retry retryable failures with
 * `catchTag` (never catching client interruption) and scope cooldowns accurately.
 */
export class OpenRouterAttemptError extends Schema.TaggedError<OpenRouterAttemptError>()(
  'OpenRouterAttemptError',
  {
    retryable: Schema.Boolean,
    scope: Schema.Literals(['batch', 'primary', 'none']),
    reason: Schema.String,
  },
) {}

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
    // Plain string keeps provider sorting inside the selected model rather than reordering models.
    sort: Schema.Literal('latency'),
  }),
  messages: Schema.Array(
    Schema.Struct({
      role: Schema.Literals(['system', 'user', 'assistant']),
      content: Schema.String,
    }),
  ),
});

const UpstreamChunkSchema = Schema.Struct({
  model: Schema.optionalKey(Schema.NullOr(Schema.String)),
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

const isRetryableStatus = (status: number): boolean =>
  status === 404 || status === 408 || status === 429 || status >= 500;

const normalizeModelId = (raw: string | null | undefined): string | undefined => {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, MAX_MODEL_ID_CHARS).trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

const safeErrorEvent = (): ChatStreamEvent => ({
  type: 'error',
  code: 'UpstreamUnavailableError',
  message: UPSTREAM_ERROR_MESSAGE,
});

const doneEvent = (model: string | undefined): ChatStreamEvent =>
  model === undefined ? { type: 'done' } : { type: 'done', model };

const preDeltaCulprit = (
  resolvedModel: string | undefined,
  routeModels: ModelBatch,
): readonly string[] => {
  if (resolvedModel !== undefined && isConcreteFreeModelId(resolvedModel)) {
    return [resolvedModel];
  }
  const primary = routeModels[0];
  return isConcreteFreeModelId(primary) ? [primary] : [];
};

export class OpenRouter extends Context.Service<
  OpenRouter,
  {
    /** Fetches intelligence-ranked `tier1` and unscored `tier2` free models; empty arrays on error. */
    readonly fetchFreeModelPool: () => Effect.Effect<FreeModelPool>;
    /**
     * Opens a streaming chat completion against one OpenRouter free-model batch.
     * Pre-header failures become `OpenRouterAttemptError`; post-header failures fold into a single
     * safe terminal `{ type: 'error' }` SSE event.
     */
    readonly streamChat: (input: {
      readonly models: ModelBatch;
      readonly systemPrompts: readonly string[];
      readonly messages: readonly ChatMessage[];
      readonly connectTimeoutMs?: number | undefined;
      readonly attempt?: number | undefined;
      /** Receives concrete `:free` model IDs discovered failing/skipped during stream decoding. */
      readonly onCooldownModels?: ((models: readonly string[]) => void) | undefined;
    }) => Effect.Effect<Stream.Stream<ChatStreamEvent>, OpenRouterAttemptError>;
  }
>()('@diary/worker-web/services/OpenRouter') {
  static readonly layer = Layer.effect(
    OpenRouter,
    Effect.gen(function* () {
      // Default to empty redacted string so an absent secret never crashes `/api/health` at layer
      // build; `streamChat` checks and fails with a non-retryable attempt error mapped to 503.
      const apiKey = yield* Config.withDefault(
        Config.Redacted('OPENROUTER_API_KEY'),
        Redacted.make(''),
      );
      const baseClient = yield* HttpClient.HttpClient;
      const encodeChatBody = Schema.encodeEffect(
        Schema.fromJsonString(ChatCompletionRequestSchema),
      );
      const decodeChunk = Schema.decodeUnknownOption(Schema.fromJsonString(UpstreamChunkSchema));

      const fetchCatalog = (url: string, label: string): Effect.Effect<readonly string[]> =>
        baseClient.pipe(
          HttpClient.filterStatusOk,
          client => client.execute(HttpClientRequest.get(url)),
          Effect.flatMap(HttpClientResponse.schemaBodyJson(ModelsResponseSchema)),
          Effect.timeoutOrElse({
            duration: MODELS_TIMEOUT,
            orElse: () => Effect.succeed({ data: [] }),
          }),
          Effect.map(({ data }) =>
            data
              .filter(
                model =>
                  isConcreteFreeModelId(model.id) &&
                  model.reasoning?.mandatory !== true &&
                  isZeroPrice(model.pricing?.prompt) &&
                  isZeroPrice(model.pricing?.completion),
              )
              .map(({ id }) => id),
          ),
          Effect.catchCause(cause =>
            Cause.hasInterruptsOnly(cause)
              ? Effect.interrupt
              : Effect.logWarning(`openrouter ${label} model lookup failed`, cause).pipe(
                  Effect.as([] as readonly string[]),
                ),
          ),
        );

      return OpenRouter.of({
        fetchFreeModelPool: Effect.fn('OpenRouter.fetchFreeModelPool')(function* () {
          const [rawTier1, rawTier2] = yield* Effect.all(
            [
              fetchCatalog(OPENROUTER_MODELS_URL, 'tier1'),
              fetchCatalog(OPENROUTER_BACKUP_MODELS_URL, 'tier2'),
            ],
            { concurrency: 2 },
          );
          const tier1 = rawTier1.slice(0, POOL_SIZE);
          const tier1Set = new Set(tier1);
          const tier2 = rawTier2.filter(id => !tier1Set.has(id)).slice(0, BACKUP_POOL_SIZE);
          return { tier1, tier2 };
        }),

        streamChat: Effect.fn('OpenRouter.streamChat')(function* ({
          models,
          systemPrompts,
          messages,
          connectTimeoutMs = UPSTREAM_CONNECT_TIMEOUT_MS,
          attempt = 1,
          onCooldownModels,
        }) {
          if (Redacted.value(apiKey).trim() === '') {
            return yield* Effect.logError('openrouter api key is empty').pipe(
              Effect.andThen(
                new OpenRouterAttemptError({
                  retryable: false,
                  scope: 'none',
                  reason: 'missing_api_key',
                }),
              ),
            );
          }

          const verifiedModels = models.filter(isFreeModelId);
          const routeModels: ModelBatch =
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
            provider: {
              max_price: { prompt: 0, completion: 0 },
              sort: 'latency',
            },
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

          const attemptStartedAt = yield* Clock.currentTimeMillis;
          const boundedConnectMs = Math.max(1, Math.floor(connectTimeoutMs));

          const response = yield* baseClient.execute(request).pipe(
            Effect.timeoutOrElse({
              duration: `${boundedConnectMs} millis`,
              orElse: () =>
                Effect.logWarning('openrouter connect timed out').pipe(
                  Effect.annotateLogs({
                    model: routeModels[0],
                    attempt,
                    timeoutMs: boundedConnectMs,
                  }),
                  Effect.andThen(
                    new OpenRouterAttemptError({
                      retryable: true,
                      scope: 'primary',
                      reason: 'connect_timeout',
                    }),
                  ),
                ),
            }),
            Effect.catchTag('HttpClientError', error =>
              Effect.logWarning('openrouter request failed', Cause.fail(error.reason._tag)).pipe(
                Effect.annotateLogs({ model: routeModels[0], attempt }),
                Effect.andThen(
                  new OpenRouterAttemptError({
                    retryable: true,
                    scope: 'primary',
                    reason: error.reason._tag,
                  }),
                ),
              ),
            ),
          );

          const headersMs = Math.max(0, (yield* Clock.currentTimeMillis) - attemptStartedAt);

          if (response.status < 200 || response.status >= 300) {
            // Acquire and immediately close the stream scope so the underlying ReadableStream is
            // canceled without pulling a single byte or logging raw upstream text.
            yield* Effect.scoped(Stream.toPull(response.stream)).pipe(
              Effect.asVoid,
              Effect.timeoutOrElse({ duration: '1 second', orElse: () => Effect.void }),
              Effect.catchCause(() => Effect.void),
            );
            const retryable = isRetryableStatus(response.status);
            yield* Effect.logWarning('openrouter rejected request').pipe(
              Effect.annotateLogs({
                status: response.status,
                model: routeModels[0],
                attempt,
                headersMs,
                retryable,
              }),
            );
            return yield* new OpenRouterAttemptError({
              retryable,
              scope: retryable ? 'batch' : 'none',
              reason: `http_${response.status}`,
            });
          }

          const recordCooldown = (ids: readonly string[]): void => {
            if (ids.length === 0 || onCooldownModels === undefined) return;
            onCooldownModels(ids);
          };

          return Stream.unwrap(
            Effect.gen(function* () {
              const stateRef = yield* Ref.make<{
                readonly terminated: 'none' | 'done' | 'error';
                readonly hasFinishReason: boolean;
                readonly hasDelta: boolean;
                readonly resolvedModel: string | undefined;
                readonly checkedSkips: boolean;
              }>({
                terminated: 'none',
                hasFinishReason: false,
                hasDelta: false,
                resolvedModel: undefined,
                checkedSkips: false,
              });

              const logCompleted = (
                resolvedModel: string | undefined,
                hasDelta: boolean,
              ): Effect.Effect<void> =>
                Effect.logInfo('openrouter stream completed').pipe(
                  Effect.annotateLogs({
                    model: resolvedModel ?? 'unknown',
                    requestedModel: routeModels[0],
                    attempt,
                    retried: attempt > 1,
                    headersMs,
                    empty: !hasDelta,
                  }),
                );

              const noteModel = (rawModel: string | null | undefined): Effect.Effect<void> =>
                Effect.gen(function* () {
                  const normalized = normalizeModelId(rawModel);
                  if (normalized === undefined) return;
                  const state = yield* Ref.get(stateRef);
                  const resolvedModel = state.resolvedModel ?? normalized;
                  if (!state.checkedSkips) {
                    // Only cool exact earlier members of `routeModels`; when `winnerIndex === -1`
                    // (e.g. `openrouter/free` or a variant slug), fail safe instead of falsely
                    // cooling a healthy primary.
                    const winnerIndex = routeModels.indexOf(resolvedModel);
                    if (winnerIndex > 0) {
                      recordCooldown(
                        routeModels.slice(0, winnerIndex).filter(isConcreteFreeModelId),
                      );
                    }
                    yield* Ref.update(stateRef, current => ({
                      ...current,
                      resolvedModel: current.resolvedModel ?? resolvedModel,
                      checkedSkips: true,
                    }));
                  }
                });

              const upstreamEvents = response.stream.pipe(
                Stream.decodeText(),
                Stream.pipeThroughChannel(Sse.decode()),
                Stream.mapEffect(event =>
                  Effect.gen(function* () {
                    const data = event.data.trim();
                    if (data === '') return [] as readonly ChatStreamEvent[];
                    if (data === '[DONE]') {
                      const state = yield* Ref.updateAndGet(stateRef, current => ({
                        ...current,
                        terminated: 'done' as const,
                      }));
                      // Cool down clean zero-delta completions (e.g. reasoning exhaustion) so a
                      // sticky session rotates off the model on tap-to-retry.
                      if (!state.hasDelta) {
                        recordCooldown(preDeltaCulprit(state.resolvedModel, routeModels));
                      }
                      yield* logCompleted(state.resolvedModel, state.hasDelta);
                      return [doneEvent(state.resolvedModel)] as readonly ChatStreamEvent[];
                    }

                    const parsed = decodeChunk(data);
                    if (parsed._tag === 'None') return [] as readonly ChatStreamEvent[];
                    const chunk = parsed.value;
                    yield* noteModel(chunk.model);

                    if (chunk.error !== undefined) {
                      const state = yield* Ref.updateAndGet(stateRef, current => ({
                        ...current,
                        terminated: 'error' as const,
                      }));
                      if (!state.hasDelta) {
                        recordCooldown(preDeltaCulprit(state.resolvedModel, routeModels));
                      }
                      yield* Effect.logWarning('openrouter emitted mid-stream error').pipe(
                        Effect.annotateLogs({
                          model: state.resolvedModel ?? routeModels[0],
                          attempt,
                          upstreamCode: chunk.error.code ?? 'unknown',
                        }),
                      );
                      return [safeErrorEvent()] as readonly ChatStreamEvent[];
                    }

                    const choice = chunk.choices?.[0];
                    if (choice === undefined) return [] as readonly ChatStreamEvent[];

                    if (choice.finish_reason === 'error') {
                      const state = yield* Ref.updateAndGet(stateRef, current => ({
                        ...current,
                        terminated: 'error' as const,
                      }));
                      if (!state.hasDelta) {
                        recordCooldown(preDeltaCulprit(state.resolvedModel, routeModels));
                      }
                      yield* Effect.logWarning('openrouter finished with error').pipe(
                        Effect.annotateLogs({
                          model: state.resolvedModel ?? routeModels[0],
                          attempt,
                        }),
                      );
                      return [safeErrorEvent()] as readonly ChatStreamEvent[];
                    }

                    if (
                      choice.finish_reason !== undefined &&
                      choice.finish_reason !== null &&
                      choice.finish_reason !== ''
                    ) {
                      yield* Ref.update(stateRef, current => ({
                        ...current,
                        hasFinishReason: true,
                      }));
                    }

                    const delta = choice.delta?.content;
                    if (typeof delta === 'string' && delta.length > 0) {
                      yield* Ref.update(stateRef, current => ({ ...current, hasDelta: true }));
                      return [{ type: 'delta', delta }] as readonly ChatStreamEvent[];
                    }
                    return [] as readonly ChatStreamEvent[];
                  }),
                ),
                Stream.flatMap(items => Stream.fromIterable(items)),
                // Placed after filtering so metadata-only SSE frames (`choices: []`, empty deltas)
                // cannot keep a silent upstream open past the deadline.
                Stream.timeoutOrElse({
                  duration: UPSTREAM_SILENCE_TIMEOUT,
                  orElse: () =>
                    Stream.fail(
                      new OpenRouterAttemptError({
                        retryable: false,
                        scope: 'primary',
                        reason: 'stream_silence_timeout',
                      }),
                    ),
                }),
                Stream.takeUntil(item => item.type === 'done' || item.type === 'error'),
              );

              const trailingStatus = Stream.unwrap(
                Effect.gen(function* () {
                  const state = yield* Ref.get(stateRef);
                  if (state.terminated !== 'none') return Stream.empty;
                  if (state.hasFinishReason) {
                    if (!state.hasDelta) {
                      recordCooldown(preDeltaCulprit(state.resolvedModel, routeModels));
                    }
                    yield* logCompleted(state.resolvedModel, state.hasDelta);
                    return Stream.succeed<ChatStreamEvent>(doneEvent(state.resolvedModel));
                  }
                  if (!state.hasDelta) {
                    recordCooldown(preDeltaCulprit(state.resolvedModel, routeModels));
                  }
                  yield* Effect.logWarning('openrouter stream ended prematurely').pipe(
                    Effect.annotateLogs({
                      model: state.resolvedModel ?? routeModels[0],
                      attempt,
                    }),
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
                      if (!state.hasDelta) {
                        recordCooldown(preDeltaCulprit(state.resolvedModel, routeModels));
                      }
                      yield* Effect.logError('openrouter stream failed', cause).pipe(
                        Effect.annotateLogs({
                          model: state.resolvedModel ?? routeModels[0],
                          attempt,
                        }),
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
