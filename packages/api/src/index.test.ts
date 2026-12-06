import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as OpenApi from 'effect/http-api/OpenApi';
import * as Schema from 'effect/Schema';
import {
  buildChatTurn,
  type ChatMessage,
  ChatRequestSchema,
  ChatStreamEventSchema,
  DiaryApi,
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_CHARS,
  MAX_REQUEST_BYTES,
  MAX_REQUEST_MESSAGES,
  MAX_TOTAL_CHARS,
} from './index';

const makeTurns = (count: number, content = 'hello'): ChatMessage[] =>
  Array.from({ length: count }, (_, index): ChatMessage[] => [
    { role: 'user', content: `q${index + 1}: ${content}` },
    { role: 'assistant', content: `a${index + 1}: ${content}` },
  ]).flat();

describe('@diary/api', () => {
  it.effect('accepts six completed turns plus the seventh user question (13 messages)', () =>
    Effect.gen(function* () {
      const messages = [...makeTurns(6), { role: 'user' as const, content: '  seventh?  ' }];
      expect(messages).toHaveLength(MAX_REQUEST_MESSAGES);
      const decoded = yield* Schema.decodeUnknownEffect(ChatRequestSchema)({ messages });
      expect(decoded.messages).toHaveLength(13);
      expect(decoded.messages.at(-1)?.content).toBe('seventh?');
    }),
  );

  it.effect('rejects more than 13 messages, empty payloads, and assistant-ending payloads', () =>
    Effect.gen(function* () {
      const tooMany = yield* Effect.flip(
        Schema.decodeUnknownEffect(ChatRequestSchema)({
          messages: [...makeTurns(7), { role: 'user', content: 'eighth' }],
        }),
      );
      expect(tooMany._tag).toBe('SchemaError');

      const empty = yield* Effect.flip(
        Schema.decodeUnknownEffect(ChatRequestSchema)({ messages: [] }),
      );
      expect(empty._tag).toBe('SchemaError');

      const trailingAssistant = yield* Effect.flip(
        Schema.decodeUnknownEffect(ChatRequestSchema)({ messages: makeTurns(1) }),
      );
      expect(trailingAssistant._tag).toBe('SchemaError');
    }),
  );

  it.effect('rejects messages exceeding MAX_MESSAGE_CHARS or MAX_TOTAL_CHARS', () =>
    Effect.gen(function* () {
      const singleTooLong = yield* Effect.flip(
        Schema.decodeUnknownEffect(ChatRequestSchema)({
          messages: [{ role: 'user', content: 'a'.repeat(MAX_MESSAGE_CHARS + 1) }],
        }),
      );
      expect(singleTooLong._tag).toBe('SchemaError');

      const totalTooLong = yield* Effect.flip(
        Schema.decodeUnknownEffect(ChatRequestSchema)({
          messages: [
            ...makeTurns(3, 'x'.repeat(1_700)),
            { role: 'user', content: 'y'.repeat(100) },
          ],
        }),
      );
      expect(totalTooLong._tag).toBe('SchemaError');
    }),
  );

  it.effect('round-trips SSE chat events', () =>
    Effect.gen(function* () {
      const codec = Schema.fromJsonString(ChatStreamEventSchema);
      for (const event of [
        { type: 'delta' as const, delta: 'Ramen first.' },
        { type: 'done' as const },
        {
          type: 'error' as const,
          code: 'UpstreamUnavailableError' as const,
          message: 'Every free model is busy.',
        },
      ]) {
        const raw = yield* Schema.encodeEffect(codec)(event);
        const decoded = yield* Schema.decodeUnknownEffect(codec)(raw);
        expect(decoded).toEqual(event);
      }
    }),
  );

  it('trims oldest complete (user, assistant) pairs to stay within count, char, and byte caps', () => {
    const sixTurns = makeTurns(6);
    expect(sixTurns).toHaveLength(MAX_HISTORY_MESSAGES);
    const seventh = buildChatTurn(sixTurns, 'Why Deno?');
    expect(seventh).toHaveLength(13);
    expect(seventh?.[0]?.content).toBe('q1: hello');
    expect(seventh?.at(-1)).toEqual({ role: 'user', content: 'Why Deno?' });

    const heavyTurns = makeTurns(6, '漢'.repeat(1_200));
    const trimmed = buildChatTurn(heavyTurns, 'Still here?');
    expect(trimmed).toBeDefined();
    expect(trimmed!.length % 2).toBe(1);
    expect(trimmed!.at(-1)).toEqual({ role: 'user', content: 'Still here?' });
    expect(trimmed!.reduce((sum, m) => sum + m.content.length, 0)).toBeLessThanOrEqual(
      MAX_TOTAL_CHARS,
    );
    expect(
      new TextEncoder().encode(JSON.stringify({ messages: trimmed })).byteLength,
    ).toBeLessThanOrEqual(MAX_REQUEST_BYTES);
  });

  it.effect('normalizes overlong prior history messages to pass ChatRequestSchema', () =>
    Effect.gen(function* () {
      const longReply = `${'a'.repeat(MAX_MESSAGE_CHARS - 5)}     ${'b'.repeat(160)}`;
      const turn = buildChatTurn(
        [
          { role: 'user', content: 'Tell me everything.' },
          { role: 'assistant', content: longReply },
        ],
        'What next?',
      );
      expect(turn).toBeDefined();
      const decoded = yield* Schema.decodeUnknownEffect(ChatRequestSchema)({ messages: turn });
      expect(decoded.messages).toHaveLength(3);
      expect(decoded.messages[1]?.content).toBe('a'.repeat(MAX_MESSAGE_CHARS - 5));
      expect(decoded.messages[2]).toEqual({ role: 'user', content: 'What next?' });
    }),
  );

  it('rejects empty or oversized current prompts in buildChatTurn', () => {
    expect(buildChatTurn([], '   ')).toBeUndefined();
    expect(buildChatTurn([], 'a'.repeat(MAX_MESSAGE_CHARS + 1))).toBeUndefined();
  });

  it('generates an OpenAPI document without throwing', () => {
    const doc = OpenApi.fromApi(DiaryApi);
    expect(doc.paths['/api/chat']).toBeDefined();
    expect(doc.paths['/api/health']).toBeDefined();
  });
});
