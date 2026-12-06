import { type ChatMessage, MAX_MESSAGE_CHARS } from '@diary/api';
import { describe, expect, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as TestClock from 'effect/testing/TestClock';
import {
  beginReading,
  closeDiary,
  getHistory,
  getSessionId,
  isActiveRequest,
  openDiary,
  resetDiaryStore,
  useAppStore,
} from '../store/AppStore';
import { DiaryClient, EMPTY_REPLY_ERROR, RATE_LIMITED_ERROR, UPSTREAM_ERROR } from './diary';
import { runDiaryTurn } from './runtime';

const encoder = new TextEncoder();

const sseResponse = (chunks: readonly string[]): Response =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
  );

const layerFromFetch = (fakeFetch: typeof fetch) =>
  DiaryClient.layer.pipe(
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(Layer.succeed(FetchHttpClient.Fetch, fakeFetch)),
    Layer.provide(Layer.succeed(HttpClient.TracerPropagationEnabled, false)),
  );

describe('DiaryClient & runDiaryTurn', () => {
  it.effect(
    'streams deltas, commits history only on terminal done, and sends 13 messages on the 7th turn',
    () =>
      Effect.gen(function* () {
        resetDiaryStore();
        openDiary();
        const seenPayloads: ChatMessage[][] = [];
        const seenSessions: (string | undefined)[] = [];

        const layer = layerFromFetch(async (_input, init) => {
          const bodyText = new TextDecoder().decode(init?.body as Uint8Array);
          const parsed = JSON.parse(bodyText) as {
            messages: ChatMessage[];
            sessionId?: string;
          };
          seenPayloads.push(parsed.messages);
          seenSessions.push(parsed.sessionId);
          const turnNumber = seenPayloads.length;
          return sseResponse([
            `data: ${JSON.stringify({ type: 'delta', delta: `Line ${turnNumber}.` })}\n\n`,
            `data: ${JSON.stringify({ type: 'done', model: 'google/gemma-4-31b-it:free' })}\n\n`,
          ]);
        });

        for (let i = 1; i <= 7; i++) {
          const outcome = yield* runDiaryTurn(`Question ${i}`).pipe(Effect.provide(layer));
          expect(outcome.error).toBeUndefined();
          expect(outcome.response).toBe(`Line ${i}.`);
          expect(outcome.model).toBe('google/gemma-4-31b-it:free');
        }

        expect(seenSessions[0]).toBeDefined();
        expect(new Set(seenSessions).size).toBe(1);
        closeDiary();
        openDiary();
        expect(getSessionId()).toBe(seenSessions[0]);

        expect(seenPayloads[5]).toHaveLength(11);
        expect(seenPayloads[6]).toHaveLength(13);
        expect(seenPayloads[6]?.[0]).toEqual({ role: 'user', content: 'Question 1' });
        expect(seenPayloads[6]?.at(-1)).toEqual({ role: 'user', content: 'Question 7' });
        expect(getHistory()).toHaveLength(12);
        expect(getHistory()[0]).toEqual({ role: 'user', content: 'Question 2' });
      }),
  );

  it.effect(
    'maps 429 to the tailored rate-limit reason and keeps failed turns out of history on retry',
    () =>
      Effect.gen(function* () {
        resetDiaryStore();
        openDiary();
        let calls = 0;
        const seenCounts: number[] = [];

        const layer = layerFromFetch(async (_input, init) => {
          calls += 1;
          const parsed = JSON.parse(new TextDecoder().decode(init?.body as Uint8Array)) as {
            messages: ChatMessage[];
          };
          seenCounts.push(parsed.messages.length);
          if (calls === 1) {
            return new Response(
              JSON.stringify({ code: 'RateLimitedError', message: 'Slow down.' }),
              { status: 429, headers: { 'content-type': 'application/json' } },
            );
          }
          return sseResponse([
            `data: ${JSON.stringify({ type: 'delta', delta: 'Ramen first.' })}\n\n`,
            `data: ${JSON.stringify({ type: 'done' })}\n\n`,
          ]);
        });

        const failed = yield* runDiaryTurn('Favourite food?').pipe(Effect.provide(layer));
        expect(failed.error).toEqual(RATE_LIMITED_ERROR);
        expect(useAppStore.getState().error).toEqual(RATE_LIMITED_ERROR);
        expect(useAppStore.getState().lastPrompt).toBe('Favourite food?');
        expect(getHistory()).toHaveLength(0);

        const retried = yield* runDiaryTurn('Favourite food?').pipe(Effect.provide(layer));
        expect(retried.error).toBeUndefined();
        expect(retried.response).toBe('Ramen first.');
        expect(seenCounts).toEqual([1, 1]);
        expect(getHistory()).toHaveLength(2);
      }),
  );

  it.effect(
    'maps 503, mid-stream error events, and premature EOF without done to upstream error',
    () =>
      Effect.gen(function* () {
        const cases: readonly Response[] = [
          new Response(JSON.stringify({ code: 'UpstreamUnavailableError', message: 'busy' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          }),
          sseResponse([
            `data: ${JSON.stringify({ type: 'delta', delta: 'Half' })}\n\n`,
            `data: ${JSON.stringify({ type: 'error', code: 'UpstreamUnavailableError', message: 'lost' })}\n\n`,
          ]),
          sseResponse([`data: ${JSON.stringify({ type: 'delta', delta: 'Truncated' })}\n\n`]),
        ];

        for (const response of cases) {
          resetDiaryStore();
          openDiary();
          const outcome = yield* runDiaryTurn('Hello?').pipe(
            Effect.provide(layerFromFetch(async () => response)),
          );
          expect(outcome.error).toEqual(UPSTREAM_ERROR);
          expect(getHistory()).toHaveLength(0);
        }
      }),
  );

  it.effect('treats emoji-only completed replies as empty reasoning exhaustion', () =>
    Effect.gen(function* () {
      resetDiaryStore();
      openDiary();
      const outcome = yield* runDiaryTurn('Say something').pipe(
        Effect.provide(
          layerFromFetch(async () =>
            sseResponse([
              `data: ${JSON.stringify({ type: 'delta', delta: '🔥✨' })}\n\n`,
              `data: ${JSON.stringify({ type: 'done', model: 'vendor/emoji:free' })}\n\n`,
            ]),
          ),
        ),
      );
      expect(outcome.error).toEqual(EMPTY_REPLY_ERROR);
      expect(outcome.model).toBe('vendor/emoji:free');
      expect(getHistory()).toHaveLength(0);
    }),
  );

  it.effect('times out a keepalive-only stream after 20 seconds without an application event', () =>
    Effect.gen(function* () {
      resetDiaryStore();
      openDiary();
      let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
      const layer = layerFromFetch(
        async () =>
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                streamController = controller;
                controller.enqueue(encoder.encode(': keepalive\n\n'));
              },
            }),
            { status: 200, headers: { 'content-type': 'text/event-stream' } },
          ),
      );

      const fiber = yield* Effect.forkChild(
        runDiaryTurn('Are you there?').pipe(Effect.provide(layer)),
      );
      yield* TestClock.adjust('10 seconds');
      streamController?.enqueue(encoder.encode(': keepalive\n\n'));
      yield* TestClock.adjust('11 seconds');
      const outcome = yield* Fiber.join(fiber);
      expect(outcome.error).toEqual(UPSTREAM_ERROR);
      expect(getHistory()).toHaveLength(0);
    }),
  );

  it.effect('truncates replies over MAX_MESSAGE_CHARS in history so follow-up turns succeed', () =>
    Effect.gen(function* () {
      resetDiaryStore();
      openDiary();
      const longReply = 'w'.repeat(MAX_MESSAGE_CHARS + 160);
      const seenPayloads: ChatMessage[][] = [];

      const layer = layerFromFetch(async (_input, init) => {
        const parsed = JSON.parse(new TextDecoder().decode(init?.body as Uint8Array)) as {
          messages: ChatMessage[];
        };
        seenPayloads.push(parsed.messages);
        const reply = seenPayloads.length === 1 ? longReply : 'Still here.';
        return sseResponse([
          `data: ${JSON.stringify({ type: 'delta', delta: reply })}\n\n`,
          `data: ${JSON.stringify({ type: 'done' })}\n\n`,
        ]);
      });

      const first = yield* runDiaryTurn('Write a lot.').pipe(Effect.provide(layer));
      expect(first.error).toBeUndefined();
      expect(first.response).toBe(longReply);
      expect(getHistory()[1]?.content).toHaveLength(MAX_MESSAGE_CHARS);

      const second = yield* runDiaryTurn('Follow up?').pipe(Effect.provide(layer));
      expect(second.error).toBeUndefined();
      expect(second.response).toBe('Still here.');
      expect(seenPayloads).toHaveLength(2);
      expect(seenPayloads[1]?.[1]?.content).toHaveLength(MAX_MESSAGE_CHARS);
    }),
  );

  it('invalidates prior reading tokens when the diary closes before recognition settles', () => {
    resetDiaryStore();
    openDiary();
    const firstToken = beginReading();
    expect(isActiveRequest(firstToken)).toBe(true);

    closeDiary();
    expect(isActiveRequest(firstToken)).toBe(false);

    openDiary();
    const secondToken = beginReading();
    expect(isActiveRequest(firstToken)).toBe(false);
    expect(isActiveRequest(secondToken)).toBe(true);
  });

  it('omits sessionId cleanly when crypto.randomUUID is unavailable', () => {
    resetDiaryStore();
    const original = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
      configurable: true,
      value: () => {
        throw new Error('insecure context');
      },
    });
    try {
      expect(getSessionId()).toBeUndefined();
    } finally {
      Object.defineProperty(globalThis.crypto, 'randomUUID', {
        configurable: true,
        value: original,
      });
      resetDiaryStore();
    }
  });

  it.effect('ignores late deltas and completion after closing the diary mid-reply', () =>
    Effect.gen(function* () {
      resetDiaryStore();
      openDiary();
      const started = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();

      const stubLayer = Layer.succeed(
        DiaryClient,
        DiaryClient.of({
          streamReply: ({ onDelta }) =>
            Effect.gen(function* () {
              yield* Deferred.succeed(started, undefined);
              yield* Deferred.await(release);
              onDelta('Ghost reply.');
              return { text: 'Ghost reply.', model: 'vendor/ghost:free' };
            }),
        }),
      );

      const fiber = yield* Effect.forkChild(
        runDiaryTurn('Who are you?').pipe(Effect.provide(stubLayer)),
      );
      yield* Deferred.await(started);
      closeDiary();
      yield* Deferred.succeed(release, undefined);

      const outcome = yield* Fiber.join(fiber);
      expect(outcome.isStale).toBe(true);
      expect(useAppStore.getState().isOpen).toBe(false);
      expect(useAppStore.getState().replyMessage).toBeUndefined();
      expect(useAppStore.getState().error).toBeUndefined();
      expect(getHistory()).toHaveLength(0);
    }),
  );
});
