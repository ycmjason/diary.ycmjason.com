/**
 * Diary domain service: grounds replies on `SYSTEM_PROMPT`, the current UTC timestamp, and
 * best-effort hourly edge-cached fetches of Jason's live CV and Fishball studio pages, plans
 * session-sticky free-model batches with tier-2 backups and short per-PoP failure cooldowns, and
 * performs up to one pre-header retry.
 */
import { type ChatMessage, type ChatStreamEvent, UpstreamUnavailableError } from '@diary/api';
import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Random from 'effect/Random';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import SYSTEM_PROMPT from '../ai/SYSTEM_PROMPT?raw';
import { EdgeCache, ExecutionCtx, scheduleBackground } from '../platform/cache';
import { extractGroundingText } from '../utils/extractHtmlText';
import {
  isConcreteFreeModelId,
  type ModelBatch,
  makeSeededRandom,
  planModelBatches,
} from '../utils/pickModels';
import {
  type FreeModelPool,
  OpenRouter,
  type OpenRouterAttemptError,
  UPSTREAM_CONNECT_TIMEOUT_MS,
  UPSTREAM_ERROR_MESSAGE,
} from './openrouter';

export const CV_URL = 'https://ycmjason.com/cv.md';
export const FISHBALL_APP_URL = 'https://fishball.app/';
export const FISHBALL_LTD_URL = 'https://fishball.ltd/';
const CV_CACHE_KEY = 'https://cache.diary.internal/cv-v1';
const FISHBALL_APP_CACHE_KEY = 'https://cache.diary.internal/fishball-app-v1';
const FISHBALL_LTD_CACHE_KEY = 'https://cache.diary.internal/fishball.ltd-v1';
const POOL_CACHE_KEY = 'https://cache.diary.internal/models-free-v2';
const COOLDOWN_CACHE_KEY = 'https://cache.diary.internal/models-cooldown-v1';
const GROUNDING_TTL_SECONDS = 3_600;
const POOL_TTL_SECONDS = 900;
export const COOLDOWN_TTL_SECONDS = 60;
const COOLDOWN_MS = COOLDOWN_TTL_SECONDS * 1_000;
const GROUNDING_TIMEOUT = '4 seconds';
const MAX_CV_CHARS = 32_000;
const MAX_FISHBALL_APP_CHARS = 12_000;
const MAX_FISHBALL_LTD_CHARS = 8_000;
const FIRST_ATTEMPT_CONNECT_CAP_MS = 11_000;
const MIN_FIRST_ATTEMPT_BUDGET_MS = 1_000;
const MIN_RETRY_BUDGET_MS = 1_500;

const PoolCacheSchema = Schema.fromJsonString(
  Schema.Struct({
    tier1: Schema.Array(Schema.String),
    tier2: Schema.Array(Schema.String),
  }),
);

const CooldownCacheSchema = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Finite));

const pruneCooldowns = (
  raw: Readonly<Record<string, number>>,
  nowMs: number,
): Record<string, number> => {
  const active: Record<string, number> = {};
  for (const [id, expiresAt] of Object.entries(raw)) {
    if (isConcreteFreeModelId(id) && expiresAt > nowMs) {
      active[id] = expiresAt;
    }
  }
  return active;
};

const collectFailedModels = (
  batch: ModelBatch,
  error: OpenRouterAttemptError,
): readonly string[] => {
  if (error.scope === 'batch') {
    return batch.filter(isConcreteFreeModelId);
  }
  if (error.scope === 'primary') {
    return isConcreteFreeModelId(batch[0]) ? [batch[0]] : [];
  }
  return [];
};

export class Diary extends Context.Service<
  Diary,
  {
    readonly reply: (input: {
      readonly messages: readonly ChatMessage[];
      /** Ephemeral per-visit UUID used strictly for deterministic local model ordering. */
      readonly sessionId?: string | undefined;
    }) => Effect.Effect<Stream.Stream<ChatStreamEvent>, UpstreamUnavailableError>;
  }
>()('@diary/worker-web/services/Diary') {
  static readonly layer = Layer.effect(
    Diary,
    Effect.gen(function* () {
      const httpClient = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
      const cache = yield* EdgeCache;
      const openRouter = yield* OpenRouter;
      const decodePool = Schema.decodeUnknownOption(PoolCacheSchema);
      const encodePool = Schema.encodeEffect(PoolCacheSchema);
      const decodeCooldowns = Schema.decodeUnknownOption(CooldownCacheSchema);
      const encodeCooldowns = Schema.encodeEffect(CooldownCacheSchema);

      const loadGroundingSource = Effect.fn('Diary.loadGroundingSource')(function* ({
        url,
        cacheKey,
        label,
        maxChars,
        accept,
        stripHtml,
      }: {
        readonly url: string;
        readonly cacheKey: string;
        readonly label: string;
        readonly maxChars: number;
        readonly accept: string;
        readonly stripHtml: boolean;
      }) {
        const cached = yield* cache.get(cacheKey);
        if (Option.isSome(cached)) return cached.value;

        const request = HttpClientRequest.get(url).pipe(
          HttpClientRequest.setHeader('accept', accept),
        );
        const fetched = yield* httpClient.execute(request).pipe(
          Effect.flatMap(response =>
            response.text.pipe(
              Effect.map(body =>
                stripHtml ? extractGroundingText(body, response.headers['content-type']) : body,
              ),
            ),
          ),
          Effect.timeoutOrElse({
            duration: GROUNDING_TIMEOUT,
            orElse: () => Effect.succeed(''),
          }),
          Effect.map(text => text.trim().slice(0, maxChars).trim()),
          Effect.catchCause(cause =>
            Cause.hasInterruptsOnly(cause)
              ? Effect.interrupt
              : Effect.logWarning(`${label} fetch failed`, cause).pipe(Effect.as('')),
          ),
        );

        if (fetched !== '') {
          yield* scheduleBackground(
            cache.put({ keyUrl: cacheKey, value: fetched, ttlSeconds: GROUNDING_TTL_SECONDS }),
          );
        }
        return fetched;
      });

      const loadPool = Effect.fn('Diary.loadPool')(function* (): Effect.fn.Return<FreeModelPool> {
        const cached = yield* cache.get(POOL_CACHE_KEY);
        if (Option.isSome(cached)) {
          const decoded = decodePool(cached.value);
          if (Option.isSome(decoded) && decoded.value.tier1.length > 0) {
            return decoded.value;
          }
        }

        const fetched = yield* openRouter.fetchFreeModelPool();
        // Never cache a degraded all-tier-2 pool when the intelligence-ranked tier-1 fetch failed.
        if (fetched.tier1.length > 0) {
          const encoded = yield* encodePool(fetched).pipe(Effect.orDie);
          yield* scheduleBackground(
            cache.put({ keyUrl: POOL_CACHE_KEY, value: encoded, ttlSeconds: POOL_TTL_SECONDS }),
          );
        }
        return fetched;
      });

      const loadCooldowns = Effect.fn('Diary.loadCooldowns')(function* (nowMs: number) {
        const cached = yield* cache.get(COOLDOWN_CACHE_KEY);
        if (Option.isNone(cached)) return {} as Record<string, number>;
        const decoded = decodeCooldowns(cached.value);
        return Option.isSome(decoded) ? pruneCooldowns(decoded.value, nowMs) : {};
      });

      return Diary.of({
        reply: Effect.fn('Diary.reply')(function* ({ messages, sessionId }) {
          // Anchor the 18s pre-header budget before cold cache fetches so total wait stays inside
          // the browser's 20s initial silence limit.
          const requestStartedAt = yield* Clock.currentTimeMillis;
          const deadlineMs = requestStartedAt + UPSTREAM_CONNECT_TIMEOUT_MS;
          const execCtx = yield* Effect.serviceOption(ExecutionCtx);

          const [cv, fishballApp, fishballLtd, pool, activeCooldowns, anonA, anonB] =
            yield* Effect.all(
              [
                loadGroundingSource({
                  url: CV_URL,
                  cacheKey: CV_CACHE_KEY,
                  label: 'cv',
                  maxChars: MAX_CV_CHARS,
                  accept: 'text/markdown, text/plain;q=0.9',
                  stripHtml: false,
                }),
                loadGroundingSource({
                  url: FISHBALL_APP_URL,
                  cacheKey: FISHBALL_APP_CACHE_KEY,
                  label: 'fishball.app',
                  maxChars: MAX_FISHBALL_APP_CHARS,
                  accept: 'text/markdown, text/html;q=0.9',
                  stripHtml: true,
                }),
                loadGroundingSource({
                  url: FISHBALL_LTD_URL,
                  cacheKey: FISHBALL_LTD_CACHE_KEY,
                  label: 'fishball.ltd',
                  maxChars: MAX_FISHBALL_LTD_CHARS,
                  accept: 'text/markdown, text/html;q=0.9',
                  stripHtml: true,
                }),
                loadPool(),
                loadCooldowns(requestStartedAt),
                sessionId === undefined ? Random.next : Effect.succeed(0),
                sessionId === undefined ? Random.next : Effect.succeed(0),
              ],
              { concurrency: 'unbounded' },
            );

          const nextRandom = makeSeededRandom(sessionId ?? `anon:${anonA}:${anonB}`);
          const batches = planModelBatches({
            tier1: pool.tier1,
            tier2: pool.tier2,
            cooledDown: new Set(Object.keys(activeCooldowns)),
            nextRandom,
          });

          const pendingCooldowns = new Set<string>();
          let flushed = false;

          const recordCooldowns = (ids: readonly string[]): void => {
            for (const id of ids) {
              if (isConcreteFreeModelId(id)) pendingCooldowns.add(id);
            }
          };

          // Accumulate all failures from this request and persist at most once, re-reading the
          // cache inside the background write so concurrent requests' cooldowns are preserved.
          const flushCooldowns = (): Effect.Effect<void> =>
            Effect.suspend(() => {
              if (flushed || pendingCooldowns.size === 0) return Effect.void;
              flushed = true;
              const additions = [...pendingCooldowns];
              const write = Effect.gen(function* () {
                const nowMs = yield* Clock.currentTimeMillis;
                const latest = yield* loadCooldowns(nowMs);
                const expiresAt = nowMs + COOLDOWN_MS;
                for (const id of additions) {
                  latest[id] = expiresAt;
                }
                const encoded = yield* encodeCooldowns(latest).pipe(Effect.orDie);
                yield* cache.put({
                  keyUrl: COOLDOWN_CACHE_KEY,
                  value: encoded,
                  ttlSeconds: COOLDOWN_TTL_SECONDS,
                });
              });
              const scheduled = scheduleBackground(write);
              return Option.isSome(execCtx)
                ? Effect.provideService(scheduled, ExecutionCtx, execCtx.value)
                : scheduled;
            });

          const todayIso = Temporal.Instant.fromEpochMilliseconds(requestStartedAt).toString();
          const systemPrompts = [
            `Today's date: ${todayIso}\n${SYSTEM_PROMPT}`,
            ...(cv !== '' ? [`### Jason Yu's CV\n\n${cv}`] : []),
            ...(fishballApp !== '' ? [`### Fishball Apps (fishball.app)\n\n${fishballApp}`] : []),
            ...(fishballLtd !== '' ? [`### Fishball Ltd (fishball.ltd)\n\n${fishballLtd}`] : []),
          ];

          const [firstBatch, secondBatch] = batches;
          const remainingBeforeFirst = deadlineMs - (yield* Clock.currentTimeMillis);
          const firstTimeoutMs =
            secondBatch === undefined
              ? Math.max(MIN_FIRST_ATTEMPT_BUDGET_MS, remainingBeforeFirst)
              : Math.max(
                  MIN_FIRST_ATTEMPT_BUDGET_MS,
                  Math.min(FIRST_ATTEMPT_CONNECT_CAP_MS, remainingBeforeFirst),
                );

          const openBatch = (batch: ModelBatch, connectTimeoutMs: number, attempt: number) =>
            openRouter.streamChat({
              models: batch,
              systemPrompts,
              messages,
              connectTimeoutMs,
              attempt,
              onCooldownModels: recordCooldowns,
            });

          const failUnavailable = () =>
            flushCooldowns().pipe(
              Effect.andThen(new UpstreamUnavailableError({ message: UPSTREAM_ERROR_MESSAGE })),
            );

          const stream = yield* openBatch(firstBatch, firstTimeoutMs, 1).pipe(
            Effect.catchTag('OpenRouterAttemptError', firstError =>
              Effect.gen(function* () {
                recordCooldowns(collectFailedModels(firstBatch, firstError));
                if (!firstError.retryable || secondBatch === undefined) {
                  return yield* failUnavailable();
                }

                // Measure remaining budget *after* the failed response body cancel completes.
                const remainingBeforeSecond = deadlineMs - (yield* Clock.currentTimeMillis);
                if (remainingBeforeSecond < MIN_RETRY_BUDGET_MS) {
                  return yield* failUnavailable();
                }

                yield* Effect.logInfo('openrouter retrying with backup batch').pipe(
                  Effect.annotateLogs({
                    reason: firstError.reason,
                    primaryModel: firstBatch[0],
                    nextModel: secondBatch[0],
                    remainingMs: remainingBeforeSecond,
                  }),
                );

                return yield* openBatch(secondBatch, remainingBeforeSecond, 2).pipe(
                  Effect.onInterrupt(() => flushCooldowns()),
                  Effect.catchTag('OpenRouterAttemptError', secondError => {
                    recordCooldowns(collectFailedModels(secondBatch, secondError));
                    return failUnavailable();
                  }),
                );
              }),
            ),
          );

          return stream.pipe(Stream.ensuring(flushCooldowns()));
        }),
      });
    }),
  );
}
