/**
 * Diary domain service: grounds replies on `SYSTEM_PROMPT`, the current UTC timestamp, and a
 * best-effort edge-cached fetch of Jason's live CV, then picks a free-model fallback chain and
 * delegates streaming to `OpenRouter`.
 */
import type { ChatMessage, ChatStreamEvent, UpstreamUnavailableError } from '@diary/api';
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
import type * as Stream from 'effect/Stream';
import SYSTEM_PROMPT from '../ai/SYSTEM_PROMPT?raw';
import { EdgeCache, scheduleBackground } from '../platform/cache';
import { pickModels } from '../utils/pickModels';
import { OpenRouter } from './openrouter';

export const CV_URL = 'https://ycmjason.com/cv.md';
const CV_CACHE_KEY = 'https://cache.diary.internal/cv-v1';
const POOL_CACHE_KEY = 'https://cache.diary.internal/models-free-v1';
const CV_TTL_SECONDS = 3_600;
const POOL_TTL_SECONDS = 900;
const CV_TIMEOUT = '4 seconds';
const MAX_CV_CHARS = 32_000;

const PoolCacheSchema = Schema.fromJsonString(Schema.Array(Schema.String));

export class Diary extends Context.Service<
  Diary,
  {
    readonly reply: (
      messages: readonly ChatMessage[],
    ) => Effect.Effect<Stream.Stream<ChatStreamEvent>, UpstreamUnavailableError>;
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

      const loadCv = Effect.fn('Diary.loadCv')(function* () {
        const cached = yield* cache.get(CV_CACHE_KEY);
        if (Option.isSome(cached)) return cached.value;

        const fetched = yield* httpClient.execute(HttpClientRequest.get(CV_URL)).pipe(
          Effect.flatMap(response => response.text),
          Effect.timeoutOrElse({
            duration: CV_TIMEOUT,
            orElse: () => Effect.succeed(''),
          }),
          Effect.map(text => text.slice(0, MAX_CV_CHARS)),
          Effect.catchCause(cause =>
            Cause.hasInterruptsOnly(cause)
              ? Effect.interrupt
              : Effect.logWarning('cv fetch failed', cause).pipe(Effect.as('')),
          ),
        );

        if (fetched !== '') {
          yield* scheduleBackground(
            cache.put({ keyUrl: CV_CACHE_KEY, value: fetched, ttlSeconds: CV_TTL_SECONDS }),
          );
        }
        return fetched;
      });

      const loadPool = Effect.fn('Diary.loadPool')(function* () {
        const cached = yield* cache.get(POOL_CACHE_KEY);
        if (Option.isSome(cached)) {
          const decoded = decodePool(cached.value);
          if (Option.isSome(decoded) && decoded.value.length > 0) return decoded.value;
        }

        const fetched = yield* openRouter.fetchFreeModelPool();
        if (fetched.length > 0) {
          const encoded = yield* encodePool(fetched).pipe(Effect.orDie);
          yield* scheduleBackground(
            cache.put({ keyUrl: POOL_CACHE_KEY, value: encoded, ttlSeconds: POOL_TTL_SECONDS }),
          );
        }
        return fetched;
      });

      return Diary.of({
        reply: Effect.fn('Diary.reply')(function* (messages) {
          const [cv, pool, nowMs, drawFirst, drawSecond] = yield* Effect.all(
            [loadCv(), loadPool(), Clock.currentTimeMillis, Random.next, Random.next],
            { concurrency: 2 },
          );

          const draws = [drawFirst, drawSecond];
          let drawIndex = 0;
          const models = pickModels(pool, () => {
            const value = draws[drawIndex] ?? 0;
            drawIndex += 1;
            return value;
          });

          const todayIso = Temporal.Instant.fromEpochMilliseconds(nowMs).toString();
          const systemPrompts = [
            `Today's date: ${todayIso}\n${SYSTEM_PROMPT}`,
            ...(cv !== '' ? [`### Jason Yu's CV\n\n${cv}`] : []),
          ];

          return yield* openRouter.streamChat({ models, systemPrompts, messages });
        }),
      });
    }),
  );
}
