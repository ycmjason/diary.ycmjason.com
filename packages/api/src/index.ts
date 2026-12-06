/**
 * Shared Effect v4 HTTP API contract for YCMJason's Diary.
 *
 * Declares request/SSE schemas, typed API errors (`code` on the wire), and the `DiaryApi`
 * `HttpApi` definition consumed by both `@diary/worker-web` and `@diary/web`.
 */
import * as HttpApi from 'effect/http-api/HttpApi';
import * as HttpApiEndpoint from 'effect/http-api/HttpApiEndpoint';
import * as HttpApiGroup from 'effect/http-api/HttpApiGroup';
import * as HttpApiMiddleware from 'effect/http-api/HttpApiMiddleware';
import * as HttpApiSchema from 'effect/http-api/HttpApiSchema';
import * as OpenApi from 'effect/http-api/OpenApi';
import * as Schema from 'effect/Schema';

/** Completed messages kept in visit memory (6 user + assistant turns). */
export const MAX_HISTORY_MESSAGES = 12;

/** Completed history plus the newly submitted user message (so the 7th turn fits). */
export const MAX_REQUEST_MESSAGES = MAX_HISTORY_MESSAGES + 1;

/** Maximum trimmed character length of any single message in a request. */
export const MAX_MESSAGE_CHARS = 2_000;

/** Maximum combined character length across all messages in one request. */
export const MAX_TOTAL_CHARS = 10_000;

/** Strict UTF-8 request body cap enforced before JSON parsing on `POST /api/chat`. */
export const MAX_REQUEST_BYTES = 16_384;

/** Maximum trimmed character length of an upstream model identifier echoed on `done`. */
export const MAX_MODEL_ID_CHARS = 128;

export const ErrorMessageSchema = Schema.String.annotate({
  description:
    'Human-readable explanation of what went wrong. Match on `code`, not on this message text.',
});

const wireSchemas = new WeakMap<object, unknown>();

const toWire = <
  S extends Schema.Top & {
    readonly fields: { readonly _tag: Schema.Top; readonly message: Schema.Top };
    readonly identifier: string;
  },
>(
  error: S,
) =>
  error.pipe(
    Schema.encodeKeys({ _tag: 'code' }),
    Schema.annotateEncoded({ identifier: error.identifier }),
  );

/**
 * Memoized wire encoding for `Schema.TaggedError` API errors: renames `_tag` to `code` so the
 * server returns `{ code, message }` and `HttpApiClient` decodes it back into the tagged class.
 */
export const coded = <S extends Parameters<typeof toWire>[0]>(
  error: S,
): ReturnType<typeof toWire<S>> => {
  const known = wireSchemas.get(error);
  if (known !== undefined) {
    // ponytail: WeakMap cannot correlate key and value generics; only `toWire(error)` is stored.
    return known as ReturnType<typeof toWire<S>>;
  }
  const wire = toWire(error);
  wireSchemas.set(error, wire);
  return wire;
};

/** Request body or headers failed schema validation. */
export class InvalidRequestError extends Schema.TaggedError<InvalidRequestError>()(
  'InvalidRequestError',
  { message: ErrorMessageSchema },
  { httpApiStatus: 400 },
) {}

/** Request originated from an untrusted or missing `Origin` / cross-site fetch metadata. */
export class ForbiddenOriginError extends Schema.TaggedError<ForbiddenOriginError>()(
  'ForbiddenOriginError',
  { message: ErrorMessageSchema },
  { httpApiStatus: 403 },
) {}

/** Request body exceeded `MAX_REQUEST_BYTES`. */
export class PayloadTooLargeError extends Schema.TaggedError<PayloadTooLargeError>()(
  'PayloadTooLargeError',
  { message: ErrorMessageSchema },
  { httpApiStatus: 413 },
) {}

/** Caller exceeded the Worker's per-IP request allowance. */
export class RateLimitedError extends Schema.TaggedError<RateLimitedError>()(
  'RateLimitedError',
  { message: ErrorMessageSchema },
  { httpApiStatus: 429 },
) {}

/** Every free upstream model failed, timed out, or was rate-limited. */
export class UpstreamUnavailableError extends Schema.TaggedError<UpstreamUnavailableError>()(
  'UpstreamUnavailableError',
  { message: ErrorMessageSchema },
  { httpApiStatus: 503 },
) {}

export const ChatRoleSchema = Schema.Literals(['user', 'assistant']).annotate({
  description: 'Speaker role in the diary conversation.',
});
export type ChatRole = typeof ChatRoleSchema.Type;

export const ChatMessageSchema = Schema.Struct({
  role: ChatRoleSchema,
  content: Schema.Trim.pipe(
    Schema.annotateEncoded({
      description: `Message text (trimmed, 1–${MAX_MESSAGE_CHARS} characters).`,
    }),
    Schema.check(Schema.isMinLength(1), Schema.isMaxLength(MAX_MESSAGE_CHARS)),
  ),
}).annotate({ description: 'One turn in the diary conversation.' });
export type ChatMessage = typeof ChatMessageSchema.Type;

const totalChars = (messages: readonly ChatMessage[]): number =>
  messages.reduce((sum, message) => sum + message.content.length, 0);

const hasTrailingUserMessage = Schema.makeFilter<readonly ChatMessage[]>(
  messages => messages.at(-1)?.role === 'user',
  {
    identifier: 'HasTrailingUserMessage',
    description: 'The final message in a chat request must be authored by the user.',
    message: 'The last message must have role "user".',
  },
);

const withinTotalCharBudget = Schema.makeFilter<readonly ChatMessage[]>(
  messages => totalChars(messages) <= MAX_TOTAL_CHARS,
  {
    identifier: 'WithinTotalCharBudget',
    description: `Combined message length must not exceed ${MAX_TOTAL_CHARS} characters.`,
    message: `Total message length must be at most ${MAX_TOTAL_CHARS} characters.`,
  },
);

export const SessionIdSchema = Schema.String.pipe(
  Schema.check(Schema.isUUID()),
  Schema.annotate({
    description:
      'Optional ephemeral per-visit UUID used solely to keep model selection steady within a visit.',
  }),
);

export const ChatRequestSchema = Schema.Struct({
  messages: Schema.Array(ChatMessageSchema)
    .annotate({
      description: `Conversation history (up to ${MAX_HISTORY_MESSAGES} prior messages) followed by the current user question.`,
    })
    .pipe(
      Schema.check(
        Schema.isMinLength(1),
        Schema.isMaxLength(MAX_REQUEST_MESSAGES),
        hasTrailingUserMessage,
        withinTotalCharBudget,
      ),
    ),
  sessionId: Schema.optionalKey(SessionIdSchema),
}).annotate({ description: 'Payload accepted by `POST /api/chat`.' });
export type ChatRequest = typeof ChatRequestSchema.Type;

export const ChatDeltaEventSchema = Schema.Struct({
  type: Schema.Literal('delta'),
  delta: Schema.String.annotate({ description: 'Incremental reply text token from the model.' }),
}).annotate({ description: 'Incremental text chunk.' });

export const ChatDoneEventSchema = Schema.Struct({
  type: Schema.Literal('done'),
  model: Schema.optionalKey(
    Schema.Trim.pipe(
      Schema.annotateEncoded({
        description: `Optional upstream model slug that completed the reply (1–${MAX_MODEL_ID_CHARS} characters).`,
      }),
      Schema.check(Schema.isMinLength(1), Schema.isMaxLength(MAX_MODEL_ID_CHARS)),
    ),
  ),
}).annotate({ description: 'Clean end-of-reply marker.' });

export const ChatErrorCodeSchema = Schema.Literals(['UpstreamUnavailableError']).annotate({
  description: 'Safe terminal error code sent after SSE response headers are flushed.',
});

export const ChatErrorEventSchema = Schema.Struct({
  type: Schema.Literal('error'),
  code: ChatErrorCodeSchema,
  message: ErrorMessageSchema,
}).annotate({ description: 'Safe terminal failure event after streaming has started.' });

export const ChatStreamEventSchema = Schema.Union([
  ChatDeltaEventSchema,
  ChatDoneEventSchema,
  ChatErrorEventSchema,
]).annotate({ description: 'Application-level SSE data event emitted by `POST /api/chat`.' });
export type ChatStreamEvent = typeof ChatStreamEventSchema.Type;

export const HealthResponseSchema = Schema.Struct({
  name: Schema.Literal('diary'),
  status: Schema.Literal('ok'),
}).annotate({ description: 'Liveness probe response.' });
export type HealthResponse = typeof HealthResponseSchema.Type;

export const ChatStreamResponseSchema = HttpApiSchema.StreamSse({
  data: ChatStreamEventSchema,
  keepAlive: '10 seconds',
});

/** Converts schema decode failures on incoming requests to typed `400` / `413` API errors. */
export class RequestValidation extends HttpApiMiddleware.Service<RequestValidation>()(
  '@diary/api/RequestValidation',
  { error: [coded(InvalidRequestError), coded(PayloadTooLargeError)] },
) {}

/** Enforces same-origin `Origin` / `Sec-Fetch-Site` and per-IP rate limits on `POST /api/chat`. */
export class ChatAbuseGuard extends HttpApiMiddleware.Service<ChatAbuseGuard>()(
  '@diary/api/ChatAbuseGuard',
  { error: [coded(ForbiddenOriginError), coded(RateLimitedError)] },
) {}

export const ChatGroup = HttpApiGroup.make('chat')
  .annotate(OpenApi.Title, 'Chat')
  .add(
    HttpApiEndpoint.post('stream', '/api/chat', {
      payload: ChatRequestSchema,
      success: ChatStreamResponseSchema,
      error: [coded(UpstreamUnavailableError)],
    }),
  )
  .middleware(ChatAbuseGuard);

export const SystemGroup = HttpApiGroup.make('system')
  .annotate(OpenApi.Title, 'System')
  .add(
    HttpApiEndpoint.get('health', '/api/health', {
      success: HealthResponseSchema,
    }),
  );

export const DiaryApi = HttpApi.make('diary')
  .annotate(OpenApi.Title, "YCMJason's Diary API")
  .add(ChatGroup)
  .add(SystemGroup)
  .middleware(RequestValidation);

const textEncoder = new TextEncoder();

const encodedRequestBytes = (
  messages: readonly ChatMessage[],
  sessionId?: string | undefined,
): number =>
  textEncoder.encode(
    JSON.stringify(sessionId === undefined ? { messages } : { messages, sessionId }),
  ).byteLength;

/**
 * Combines prior completed history with the new trimmed prompt and trims the oldest complete
 * `(user, assistant)` pairs first (then any lone leading message) until count, character, and
 * UTF-8 JSON byte budgets fit (including optional `sessionId` wire overhead). Never exceeds
 * `MAX_MESSAGE_CHARS` on the current prompt (returns `undefined` if the prompt itself is empty or
 * alone cannot fit the server caps).
 */
export const buildChatTurn = (
  history: readonly ChatMessage[],
  rawPrompt: string,
  sessionId?: string | undefined,
): readonly ChatMessage[] | undefined => {
  const prompt = rawPrompt.trim();
  if (prompt.length === 0 || prompt.length > MAX_MESSAGE_CHARS) return undefined;

  const current: ChatMessage = { role: 'user', content: prompt };
  if (encodedRequestBytes([current], sessionId) > MAX_REQUEST_BYTES) return undefined;

  // Normalize prior entries so a verbose model reply (>MAX_MESSAGE_CHARS) can never fail schema
  // validation and lock out later turns in the same visit.
  const prior = history.slice(-MAX_HISTORY_MESSAGES).flatMap(message => {
    const content = message.content.trim().slice(0, MAX_MESSAGE_CHARS).trim();
    return content.length === 0 ? [] : [{ role: message.role, content }];
  });
  const fits = (candidate: readonly ChatMessage[]): boolean =>
    candidate.length <= MAX_REQUEST_MESSAGES &&
    totalChars(candidate) <= MAX_TOTAL_CHARS &&
    encodedRequestBytes(candidate, sessionId) <= MAX_REQUEST_BYTES;

  const dropOldest = (remaining: readonly ChatMessage[]): readonly ChatMessage[] => {
    const candidate = [...remaining, current];
    if (fits(candidate) || remaining.length === 0) return candidate;
    const dropCount =
      remaining.length >= 2 && remaining[0]?.role === 'user' && remaining[1]?.role === 'assistant'
        ? 2
        : 1;
    return dropOldest(remaining.slice(dropCount));
  };

  return dropOldest(prior);
};
