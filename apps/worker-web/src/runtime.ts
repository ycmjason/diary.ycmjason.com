/**
 * The only module that reads `env` from `cloudflare:workers`. Built eagerly at isolate load so no
 * layer performs IO during construction.
 */
import { env } from 'cloudflare:workers';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as Logger from 'effect/Logger';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import { makeWorkerLayer } from './layer';
import { EdgeCache } from './platform/cache';
import { type RateLimitBinding, RateLimits } from './platform/rate-limits';

export type WorkerEnv = {
  readonly OPENROUTER_API_KEY?: string | undefined;
  readonly ALLOWED_ORIGINS: string;
  readonly CHAT_BURST_LIMIT: RateLimitBinding;
  readonly CHAT_MINUTE_LIMIT: RateLimitBinding;
};

const workerEnv = env as WorkerEnv;

export const WorkerLive = makeWorkerLayer(
  {
    OPENROUTER_API_KEY: workerEnv.OPENROUTER_API_KEY,
    ALLOWED_ORIGINS: workerEnv.ALLOWED_ORIGINS,
  },
  {
    httpClient: FetchHttpClient.layer,
    rateLimits: RateLimits.layer({
      burst: workerEnv.CHAT_BURST_LIMIT,
      minute: workerEnv.CHAT_MINUTE_LIMIT,
    }),
    edgeCache: EdgeCache.layerCloudflare,
  },
).pipe(Layer.provideMerge(Logger.layer([Logger.consoleJson])));

export const runtime = ManagedRuntime.make(WorkerLive);
