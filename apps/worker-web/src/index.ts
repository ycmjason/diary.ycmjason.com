import './temporal';
import * as Context from 'effect/Context';
import * as HttpRouter from 'effect/http/HttpRouter';
import * as Layer from 'effect/Layer';
import { HttpApp } from './http/app';
import { ExecutionCtx } from './platform/cache';
import { runtime, type WorkerEnv, WorkerLive } from './runtime';

// Built once per isolate sharing the runtime's memoMap so `fetch` reuses one service graph.
const { handler } = HttpRouter.toWebHandler(HttpApp.pipe(Layer.provideMerge(WorkerLive)), {
  memoMap: runtime.memoMap,
  disableLogger: true,
});

export default {
  // Only `/api/*` reaches this Worker (`cloudflare.config.ts`); static assets and SPA fallback
  // are served directly by Cloudflare Workers Static Assets.
  fetch: (request, _env, ctx) => handler(request, Context.make(ExecutionCtx, ctx)),
} satisfies ExportedHandler<WorkerEnv>;
