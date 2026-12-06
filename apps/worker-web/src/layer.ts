/**
 * Worker dependency graph builder shared by `runtime.ts` (live Cloudflare bindings) and Vitest
 * suites (scripted `FetchHttpClient`, in-memory `EdgeCache`, and fake `RateLimits`).
 */
import { MAX_REQUEST_BYTES } from '@diary/api';
import * as ByteSize from 'effect/ByteSize';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpServerRequest from 'effect/http/HttpServerRequest';
import * as Layer from 'effect/Layer';
import type { EdgeCache } from './platform/cache';
import { AllowedOrigins } from './platform/origin';
import type { RateLimits } from './platform/rate-limits';
import { Diary } from './services/diary';
import { OpenRouter } from './services/openrouter';

export type WorkerConfigEnv = {
  readonly OPENROUTER_API_KEY?: string | undefined;
  readonly ALLOWED_ORIGINS: string;
};

export const makeWorkerLayer = (
  configEnv: WorkerConfigEnv,
  platform: {
    readonly httpClient: Layer.Layer<HttpClient.HttpClient>;
    readonly rateLimits: Layer.Layer<RateLimits>;
    readonly edgeCache: Layer.Layer<EdgeCache>;
  },
) => {
  const configProvider = ConfigProvider.layer(
    ConfigProvider.fromUnknown(configEnv, { preserveEmptyStrings: true }),
  );
  const httpClient = platform.httpClient.pipe(
    Layer.provideMerge(Layer.succeed(HttpClient.TracerPropagationEnabled, false)),
  );
  const openRouter = OpenRouter.layer.pipe(
    Layer.provide(httpClient),
    Layer.provide(configProvider),
  );
  const diary = Diary.layer.pipe(
    Layer.provide(openRouter),
    Layer.provide(httpClient),
    Layer.provide(platform.edgeCache),
  );
  const origins = AllowedOrigins.layer.pipe(Layer.provide(configProvider));
  const bodyLimit = Layer.succeed(HttpServerRequest.MaxBodySize, ByteSize.bytes(MAX_REQUEST_BYTES));

  return Layer.mergeAll(diary, origins, platform.rateLimits, bodyLimit).pipe(Layer.orDie);
};
