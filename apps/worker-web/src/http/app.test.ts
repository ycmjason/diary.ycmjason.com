import '../temporal';
import { type ChatStreamEvent, MAX_REQUEST_BYTES } from '@diary/api';
import { describe, expect, it } from '@effect/vitest';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpRouter from 'effect/http/HttpRouter';
import * as Layer from 'effect/Layer';
import * as Logger from 'effect/Logger';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import * as Stream from 'effect/Stream';
import * as TestClock from 'effect/testing/TestClock';
import { makeWorkerLayer } from '../layer';
import { EdgeCache } from '../platform/cache';
import { type RateLimitBinding, RateLimits } from '../platform/rate-limits';
import { CV_URL } from '../services/diary';
import { OPENROUTER_CHAT_URL, OPENROUTER_MODELS_URL, OpenRouter } from '../services/openrouter';
import { HttpApp } from './app';

const SECRET_KEY = 'sk-or-v1-test-sentinel-do-not-leak';
const ORIGIN = 'https://diary.ycmjason.com';
const encoder = new TextEncoder();

const makeLimiter = (limit: number): RateLimitBinding => {
  const counts = new Map<string, number>();
  return {
    limit: async ({ key }) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return { success: next <= limit };
    },
  };
};

const makeTestHandler = (options: {
  readonly fetch: typeof fetch;
  readonly burstLimit?: number;
  readonly minuteLimit?: number;
  readonly logs?: unknown[];
  readonly omitApiKey?: boolean;
}) => {
  const captured = options.logs ?? [];
  const captureLogger = Logger.make(({ message, cause }) => {
    captured.push({ message, cause: String(cause) });
  });

  const workerLayer = makeWorkerLayer(
    {
      ...(options.omitApiKey ? {} : { OPENROUTER_API_KEY: SECRET_KEY }),
      ALLOWED_ORIGINS: ORIGIN,
    },
    {
      httpClient: FetchHttpClient.layer.pipe(
        Layer.provide(Layer.succeed(FetchHttpClient.Fetch, options.fetch)),
      ),
      rateLimits: RateLimits.layer({
        burst: makeLimiter(options.burstLimit ?? 100),
        minute: makeLimiter(options.minuteLimit ?? 100),
      }),
      edgeCache: EdgeCache.layerMemory,
    },
  ).pipe(Layer.provideMerge(Logger.layer([captureLogger])));

  const runtime = ManagedRuntime.make(workerLayer);
  const { handler, dispose } = HttpRouter.toWebHandler(
    HttpApp.pipe(Layer.provideMerge(workerLayer)),
    { memoMap: runtime.memoMap, disableLogger: true },
  );

  return {
    handler,
    logs: captured,
    cleanup: async () => {
      await dispose();
      await runtime.dispose();
    },
  };
};

const chatRequest = (
  body: string,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
): Request =>
  new Request(`${ORIGIN}/api/chat`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      'sec-fetch-site': 'same-origin',
      'cf-connecting-ip': '203.0.113.10',
      ...headers,
    },
    body,
    signal,
  });

const parseSseData = (text: string): readonly ChatStreamEvent[] =>
  text
    .split('\n\n')
    .map(frame =>
      frame
        .split('\n')
        .filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trim())
        .join('\n'),
    )
    .filter(Boolean)
    .map(raw => JSON.parse(raw) as ChatStreamEvent);

const sseBody = (chunks: readonly string[]): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });

describe('Worker HttpApp', () => {
  it('serves GET /api/health and returns JSON 404 for unmatched /api routes', async () => {
    const app = makeTestHandler({ fetch: async () => new Response('unexpected', { status: 500 }) });
    try {
      const health = await app.handler(new Request(`${ORIGIN}/api/health`));
      expect(health.status).toBe(200);
      expect(health.headers.get('x-content-type-options')).toBe('nosniff');
      expect(await health.json()).toEqual({ name: 'diary', status: 'ok' });

      const missing = await app.handler(new Request(`${ORIGIN}/api/nope`));
      expect(missing.status).toBe(404);
      expect(await missing.json()).toMatchObject({ code: 'NotFound' });
    } finally {
      await app.cleanup();
    }
  });

  it('rejects missing Origin, foreign Origin, and cross-site Sec-Fetch-Site with 403', async () => {
    let fetchCalls = 0;
    const app = makeTestHandler({
      fetch: async () => {
        fetchCalls += 1;
        return new Response('nope', { status: 500 });
      },
    });
    const body = JSON.stringify({ messages: [{ role: 'user', content: 'Hi' }] });

    try {
      const noOrigin = new Request(`${ORIGIN}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
      const r1 = await app.handler(noOrigin);
      expect(r1.status).toBe(403);
      expect(await r1.json()).toMatchObject({ code: 'ForbiddenOriginError' });

      const evilOrigin = await app.handler(chatRequest(body, { origin: 'https://evil.example' }));
      expect(evilOrigin.status).toBe(403);

      const crossSite = await app.handler(chatRequest(body, { 'sec-fetch-site': 'cross-site' }));
      expect(crossSite.status).toBe(403);

      expect(fetchCalls).toBe(0);
    } finally {
      await app.cleanup();
    }
  });

  it('enforces per-IP rate limits across the same IPv6 /64 prefix with 429', async () => {
    const app = makeTestHandler({
      burstLimit: 2,
      minuteLimit: 10,
      fetch: async input => {
        const url = String(input);
        if (url === CV_URL) return new Response('CV text', { status: 200 });
        if (url === OPENROUTER_MODELS_URL) return new Response(JSON.stringify({ data: [] }));
        return new Response(
          sseBody([
            'data: {"choices":[{"delta":{"content":"Hi."},"finish_reason":"stop"}]}\n\n',
            'data: [DONE]\n\n',
          ]),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        );
      },
    });
    const body = JSON.stringify({ messages: [{ role: 'user', content: 'Hi' }] });

    try {
      const r1 = await app.handler(chatRequest(body, { 'cf-connecting-ip': '2001:db8:a:b::1' }));
      expect(r1.status).toBe(200);
      await r1.text();

      const r2 = await app.handler(chatRequest(body, { 'cf-connecting-ip': '2001:db8:a:b::9999' }));
      expect(r2.status).toBe(200);
      await r2.text();

      const r3 = await app.handler(chatRequest(body, { 'cf-connecting-ip': '2001:db8:a:b::ffff' }));
      expect(r3.status).toBe(429);
      expect(await r3.json()).toMatchObject({ code: 'RateLimitedError' });
    } finally {
      await app.cleanup();
    }
  });

  it('enforces MAX_REQUEST_BYTES (413) and schema bounds (400) before calling OpenRouter', async () => {
    let fetchCalls = 0;
    const app = makeTestHandler({
      fetch: async () => {
        fetchCalls += 1;
        return new Response('', { status: 500 });
      },
    });

    try {
      const oversized = JSON.stringify({
        messages: [{ role: 'user', content: 'x'.repeat(MAX_REQUEST_BYTES + 10) }],
      });
      const r413 = await app.handler(chatRequest(oversized));
      expect(r413.status).toBe(413);
      expect(await r413.json()).toMatchObject({ code: 'PayloadTooLargeError' });

      // Streaming body without Content-Length must also stop at MAX_REQUEST_BYTES.
      const chunkedBody = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('{"messages":[{"role":"user","content":"'));
          controller.enqueue(encoder.encode('x'.repeat(MAX_REQUEST_BYTES)));
          controller.enqueue(encoder.encode('"}]}'));
          controller.close();
        },
      });
      const chunkedReq = new Request(`${ORIGIN}/api/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          'sec-fetch-site': 'same-origin',
          'cf-connecting-ip': '203.0.113.10',
        },
        body: chunkedBody,
        // @ts-expect-error duplex is required by Node's undici Request for ReadableStream bodies
        duplex: 'half',
      });
      const r413Chunked = await app.handler(chunkedReq);
      expect(r413Chunked.status).toBe(413);
      expect(await r413Chunked.json()).toMatchObject({ code: 'PayloadTooLargeError' });

      const rInvalidJson = await app.handler(chatRequest('{not json'));
      expect(rInvalidJson.status).toBe(400);
      expect(await rInvalidJson.json()).toMatchObject({ code: 'InvalidRequestError' });

      const rEmpty = await app.handler(chatRequest(JSON.stringify({ messages: [] })));
      expect(rEmpty.status).toBe(400);
      expect(await rEmpty.json()).toMatchObject({ code: 'InvalidRequestError' });

      const fourteen = Array.from({ length: 14 }, (_, i) => ({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: `m${i}`,
      }));
      const rTooMany = await app.handler(chatRequest(JSON.stringify({ messages: fourteen })));
      expect(rTooMany.status).toBe(400);

      expect(fetchCalls).toBe(0);
    } finally {
      await app.cleanup();
    }
  });

  it('filters to strictly zero-priced :free models, accepts 13 messages, caches CV/pool, and streams SSE', async () => {
    let cvFetches = 0;
    let modelFetches = 0;
    let seenHeaders: Headers | undefined;
    let seenPayload: Record<string, unknown> | undefined;

    const app = makeTestHandler({
      fetch: async (input, init) => {
        const url = String(input);
        if (url === CV_URL) {
          cvFetches += 1;
          return new Response('Senior TypeScript engineer', { status: 200 });
        }
        if (url === OPENROUTER_MODELS_URL) {
          modelFetches += 1;
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: 'paid/model:free',
                  pricing: { prompt: '0.001', completion: '0' },
                },
                {
                  id: 'openai/gpt-5',
                  pricing: { prompt: '0', completion: '0' },
                },
                {
                  id: 'reasoner/only:free',
                  reasoning: { mandatory: true },
                  pricing: { prompt: '0', completion: '0' },
                },
                {
                  id: 'good/model-a:free',
                  pricing: { prompt: '0', completion: '0' },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url === OPENROUTER_CHAT_URL) {
          seenHeaders = new Headers(init?.headers);
          seenPayload = JSON.parse(new TextDecoder().decode(init?.body as Uint8Array)) as Record<
            string,
            unknown
          >;
          return new Response(
            sseBody([
              ': OPENROUTER PROCESSING\n\n',
              'data: {"choices":[{"delta":{"content":"Ramen "}}]}\n\n',
              'data: {"choices":[{"delta":{"content":"first."},"finish_reason":"stop"}]}\n\n',
              'data: [DONE]\n\n',
            ]),
            { status: 200, headers: { 'content-type': 'text/event-stream' } },
          );
        }
        return new Response('unexpected', { status: 500 });
      },
    });

    const thirteen = [
      ...Array.from({ length: 6 }, (_, i) => [
        { role: 'user', content: `q${i + 1}` },
        { role: 'assistant', content: `a${i + 1}` },
      ]).flat(),
      { role: 'user', content: 'Favourite food?' },
    ];

    try {
      const res = await app.handler(chatRequest(JSON.stringify({ messages: thirteen })));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/event-stream');
      expect(res.headers.get('cache-control')).toBe('no-cache, no-transform');
      expect(res.headers.get('x-accel-buffering')).toBe('no');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');

      const events = parseSseData(await res.text());
      expect(events).toEqual([
        { type: 'delta', delta: 'Ramen ' },
        { type: 'delta', delta: 'first.' },
        { type: 'done' },
      ]);

      expect(seenHeaders?.get('authorization')).toBe(`Bearer ${SECRET_KEY}`);
      expect(seenHeaders?.get('http-referer')).toBe(ORIGIN);
      expect(seenHeaders?.get('traceparent')).toBeNull();
      expect(seenHeaders?.get('b3')).toBeNull();
      expect(seenPayload).toMatchObject({
        model: 'good/model-a:free',
        models: ['good/model-a:free', 'openrouter/free'],
        stream: true,
        max_completion_tokens: 800,
        tool_choice: 'none',
        reasoning: { effort: 'none' },
        provider: { max_price: { prompt: 0, completion: 0 } },
      });

      // Allow detached cache-fill fibers to complete, then verify a second request hits cache.
      await new Promise(resolve => setTimeout(resolve, 20));
      const res2 = await app.handler(
        chatRequest(JSON.stringify({ messages: [{ role: 'user', content: 'Again?' }] })),
      );
      await res2.text();
      expect(cvFetches).toBe(1);
      expect(modelFetches).toBe(1);
    } finally {
      await app.cleanup();
    }
  });

  it('degrades gracefully when CV and model lookups fail, and hides upstream errors/secrets on 503', async () => {
    const logs: unknown[] = [];
    const app = makeTestHandler({
      logs,
      fetch: async input => {
        const url = String(input);
        if (url === CV_URL || url === OPENROUTER_MODELS_URL) {
          return new Response('down', { status: 502 });
        }
        return new Response('upstream quota exceeded internal detail', { status: 429 });
      },
    });

    try {
      const res = await app.handler(
        chatRequest(JSON.stringify({ messages: [{ role: 'user', content: 'Hello?' }] })),
      );
      expect(res.status).toBe(503);
      const text = await res.text();
      expect(text).not.toContain(SECRET_KEY);
      expect(text).not.toContain('internal detail');
      expect(JSON.parse(text)).toMatchObject({ code: 'UpstreamUnavailableError' });
      expect(JSON.stringify(logs)).not.toContain(SECRET_KEY);
    } finally {
      await app.cleanup();
    }
  });

  it('cancels a stalled non-2xx upstream body without reading or logging its contents', async () => {
    const logs: unknown[] = [];
    let bodyCanceled = false;
    let bodyPulled = false;

    const app = makeTestHandler({
      logs,
      fetch: async input => {
        const url = String(input);
        if (url === CV_URL) return new Response('', { status: 200 });
        if (url === OPENROUTER_MODELS_URL) return new Response(JSON.stringify({ data: [] }));
        return new Response(
          new ReadableStream<Uint8Array>(
            {
              pull(controller) {
                bodyPulled = true;
                controller.enqueue(encoder.encode('echoed-upstream-secret-xyz'));
                return new Promise(() => undefined);
              },
              cancel() {
                bodyCanceled = true;
              },
            },
            { highWaterMark: 0 },
          ),
          { status: 429 },
        );
      },
    });

    try {
      const res = await app.handler(
        chatRequest(JSON.stringify({ messages: [{ role: 'user', content: 'Hello?' }] })),
      );
      expect(res.status).toBe(503);
      expect(bodyCanceled).toBe(true);
      expect(bodyPulled).toBe(false);
      expect(await res.json()).toMatchObject({ code: 'UpstreamUnavailableError' });
      expect(JSON.stringify(logs)).not.toContain(SECRET_KEY);
      expect(JSON.stringify(logs)).not.toContain('echoed-upstream-secret-xyz');
    } finally {
      await app.cleanup();
    }
  });

  it('keeps /api/health at 200 and returns typed 503 on /api/chat when OPENROUTER_API_KEY is missing', async () => {
    let fetchCalls = 0;
    const app = makeTestHandler({
      omitApiKey: true,
      fetch: async input => {
        const url = String(input);
        if (url === CV_URL) return new Response('', { status: 200 });
        if (url === OPENROUTER_MODELS_URL) return new Response(JSON.stringify({ data: [] }));
        fetchCalls += 1;
        return new Response('unexpected', { status: 500 });
      },
    });

    try {
      const health = await app.handler(new Request(`${ORIGIN}/api/health`));
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ name: 'diary', status: 'ok' });

      const chat = await app.handler(
        chatRequest(JSON.stringify({ messages: [{ role: 'user', content: 'Hello?' }] })),
      );
      expect(chat.status).toBe(503);
      expect(await chat.json()).toMatchObject({ code: 'UpstreamUnavailableError' });
      expect(fetchCalls).toBe(0);
    } finally {
      await app.cleanup();
    }
  });

  it('maps mid-stream upstream error and premature EOF to safe terminal SSE error events', async () => {
    const cases: readonly (readonly string[])[] = [
      [
        'data: {"choices":[{"delta":{"content":"Part"}}]}\n\n',
        'data: {"error":{"code":502,"message":"secret provider stacktrace"}}\n\n',
      ],
      ['data: {"choices":[{"delta":{"content":"Cut off mid-sentence"}}]}\n\n'],
      ['data: {"choices":[{"finish_reason":"error"}]}\n\n'],
    ];

    for (const chunks of cases) {
      const app = makeTestHandler({
        fetch: async input => {
          const url = String(input);
          if (url === CV_URL) return new Response('', { status: 200 });
          if (url === OPENROUTER_MODELS_URL) return new Response(JSON.stringify({ data: [] }));
          return new Response(sseBody(chunks), {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          });
        },
      });
      try {
        const res = await app.handler(
          chatRequest(JSON.stringify({ messages: [{ role: 'user', content: 'Hi' }] })),
        );
        expect(res.status).toBe(200);
        const body = await res.text();
        expect(body).not.toContain('secret provider stacktrace');
        expect(body).not.toContain('effect/http-api/stream/failure');
        const events = parseSseData(body);
        expect(events.at(-1)).toMatchObject({
          type: 'error',
          code: 'UpstreamUnavailableError',
        });
      } finally {
        await app.cleanup();
      }
    }
  });

  it('aborts upstream fetch when the client disconnects before response headers', async () => {
    let upstreamAborted = false;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>(resolve => {
      markStarted = resolve;
    });

    const app = makeTestHandler({
      fetch: async (input, init) => {
        const url = String(input);
        if (url === CV_URL) return new Response('', { status: 200 });
        if (url === OPENROUTER_MODELS_URL) return new Response(JSON.stringify({ data: [] }));
        markStarted?.();
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            upstreamAborted = true;
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      },
    });

    const controller = new AbortController();
    try {
      const pending = app.handler(
        chatRequest(
          JSON.stringify({ messages: [{ role: 'user', content: 'Wait...' }] }),
          {},
          controller.signal,
        ),
      );
      await started;
      controller.abort();
      await pending.catch(() => undefined);
      await new Promise(resolve => setTimeout(resolve, 25));
      expect(upstreamAborted).toBe(true);
    } finally {
      await app.cleanup();
    }
  });

  it('cancels upstream stream without error logs when the client disconnects mid-stream', async () => {
    let upstreamCanceled = false;
    const logs: unknown[] = [];

    const app = makeTestHandler({
      logs,
      fetch: async input => {
        const url = String(input);
        if (url === CV_URL) return new Response('', { status: 200 });
        if (url === OPENROUTER_MODELS_URL) return new Response(JSON.stringify({ data: [] }));
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                encoder.encode('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n'),
              );
            },
            cancel() {
              upstreamCanceled = true;
            },
          }),
          { status: 200, headers: { 'content-type': 'text/event-stream' } },
        );
      },
    });

    try {
      const res = await app.handler(
        chatRequest(JSON.stringify({ messages: [{ role: 'user', content: 'Hi' }] })),
      );
      expect(res.status).toBe(200);
      const reader = res.body!.getReader();
      const first = await reader.read();
      expect(first.done).toBe(false);
      await reader.cancel();
      await new Promise(resolve => setTimeout(resolve, 25));
      expect(upstreamCanceled).toBe(true);
      expect(logs.filter(entry => JSON.stringify(entry).includes('stream failed'))).toHaveLength(0);
    } finally {
      await app.cleanup();
    }
  });

  it.effect('times out a keepalive-only upstream OpenRouter stream cleanly under TestClock', () =>
    Effect.gen(function* () {
      let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
      const layer = OpenRouter.layer.pipe(
        Layer.provide(
          FetchHttpClient.layer.pipe(
            Layer.provide(
              Layer.succeed(FetchHttpClient.Fetch, async () => {
                return new Response(
                  new ReadableStream<Uint8Array>({
                    start(controller) {
                      streamController = controller;
                      controller.enqueue(encoder.encode(': OPENROUTER PROCESSING\n\n'));
                    },
                  }),
                  { status: 200, headers: { 'content-type': 'text/event-stream' } },
                );
              }),
            ),
          ),
        ),
        Layer.provide(
          ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENROUTER_API_KEY: SECRET_KEY })),
        ),
      );

      const fiber = yield* Effect.forkChild(
        Effect.gen(function* () {
          const openRouter = yield* OpenRouter;
          const stream = yield* openRouter.streamChat({
            models: ['openrouter/free'],
            systemPrompts: ['You are Jason.'],
            messages: [{ role: 'user', content: 'Hello?' }],
          });
          return yield* Stream.runCollect(stream);
        }).pipe(Effect.provide(layer)),
      );

      yield* TestClock.adjust('10 seconds');
      streamController?.enqueue(encoder.encode(': OPENROUTER PROCESSING\n\n'));
      yield* TestClock.adjust('11 seconds');
      const events = yield* Fiber.join(fiber);
      expect([...events]).toEqual([
        {
          type: 'error',
          code: 'UpstreamUnavailableError',
          message:
            'Every free model is busy, rate-limited, or not answering. Try again in a moment.',
        },
      ]);
    }),
  );

  it.effect('times out metadata-only OpenRouter SSE frames under TestClock', () =>
    Effect.gen(function* () {
      let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
      const layer = OpenRouter.layer.pipe(
        Layer.provide(
          FetchHttpClient.layer.pipe(
            Layer.provide(
              Layer.succeed(FetchHttpClient.Fetch, async () => {
                return new Response(
                  new ReadableStream<Uint8Array>({
                    start(controller) {
                      streamController = controller;
                      controller.enqueue(encoder.encode('data: {"choices":[]}\n\n'));
                    },
                  }),
                  { status: 200, headers: { 'content-type': 'text/event-stream' } },
                );
              }),
            ),
          ),
        ),
        Layer.provide(
          ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENROUTER_API_KEY: SECRET_KEY })),
        ),
      );

      const fiber = yield* Effect.forkChild(
        Effect.gen(function* () {
          const openRouter = yield* OpenRouter;
          const stream = yield* openRouter.streamChat({
            models: ['openrouter/free'],
            systemPrompts: ['You are Jason.'],
            messages: [{ role: 'user', content: 'Hello?' }],
          });
          return yield* Stream.runCollect(stream);
        }).pipe(Effect.provide(layer)),
      );

      yield* TestClock.adjust('10 seconds');
      streamController?.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":""}}]}\n\n'));
      yield* TestClock.adjust('11 seconds');
      const events = yield* Fiber.join(fiber);
      expect([...events]).toEqual([
        {
          type: 'error',
          code: 'UpstreamUnavailableError',
          message:
            'Every free model is busy, rate-limited, or not answering. Try again in a moment.',
        },
      ]);
    }),
  );
});
