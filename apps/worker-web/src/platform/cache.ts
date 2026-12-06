/**
 * Best-effort HTTP cache service backed by Cloudflare's `caches.default` (plus an in-memory layer
 * for Node tests) and per-request `ExecutionCtx` `waitUntil` support for background cache fills.
 */
import * as Clock from 'effect/Clock';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

export class ExecutionCtx extends Context.Service<
  ExecutionCtx,
  { readonly waitUntil: (promise: Promise<unknown>) => void }
>()('@diary/worker-web/platform/ExecutionCtx') {}

/** Runs background work detached from the request scope and keeps the isolate alive via `waitUntil`. */
export const scheduleBackground = (work: Effect.Effect<void>): Effect.Effect<void> =>
  Effect.gen(function* () {
    const ctx = yield* Effect.serviceOption(ExecutionCtx);
    const fiber = yield* Effect.forkDetach(work);
    if (Option.isSome(ctx)) {
      ctx.value.waitUntil(
        new Promise<void>(resolve => {
          fiber.addObserver(() => resolve());
        }),
      );
    }
  });

export class EdgeCache extends Context.Service<
  EdgeCache,
  {
    readonly get: (keyUrl: string) => Effect.Effect<Option.Option<string>>;
    readonly put: (input: {
      readonly keyUrl: string;
      readonly value: string;
      readonly ttlSeconds: number;
    }) => Effect.Effect<void>;
  }
>()('@diary/worker-web/platform/EdgeCache') {
  static readonly layerCloudflare = Layer.succeed(
    EdgeCache,
    EdgeCache.of({
      get: Effect.fn('EdgeCache.get')(function* (keyUrl) {
        return yield* Effect.tryPromise(async () => {
          const cached = await caches.default.match(new Request(keyUrl));
          return cached === undefined ? Option.none<string>() : Option.some(await cached.text());
        }).pipe(Effect.catchCause(() => Effect.succeed(Option.none<string>())));
      }),
      put: Effect.fn('EdgeCache.put')(function* ({ keyUrl, value, ttlSeconds }) {
        yield* Effect.tryPromise(() =>
          caches.default.put(
            new Request(keyUrl),
            new Response(value, {
              headers: {
                'content-type': 'text/plain; charset=utf-8',
                'cache-control': `public, max-age=${ttlSeconds}`,
              },
            }),
          ),
        ).pipe(Effect.ignoreCause({ log: true, message: 'edge cache write failed' }));
      }),
    }),
  );

  static readonly layerMemory = Layer.sync(EdgeCache, () => {
    const entries = new Map<string, { readonly value: string; readonly expiresAt: number }>();
    return EdgeCache.of({
      get: Effect.fn('EdgeCache.memory.get')(function* (keyUrl) {
        const entry = entries.get(keyUrl);
        if (entry === undefined) return Option.none();
        const now = yield* Clock.currentTimeMillis;
        if (now >= entry.expiresAt) {
          entries.delete(keyUrl);
          return Option.none();
        }
        return Option.some(entry.value);
      }),
      put: Effect.fn('EdgeCache.memory.put')(function* ({ keyUrl, value, ttlSeconds }) {
        const now = yield* Clock.currentTimeMillis;
        entries.set(keyUrl, { value, expiresAt: now + ttlSeconds * 1_000 });
      }),
    });
  });
}
