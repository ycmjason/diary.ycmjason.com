/**
 * Effect v4 `HttpApi` router for `/api/*`. Static SPA assets are served directly by Cloudflare
 * Workers Static Assets on the same origin, so no CORS headers are emitted.
 */
import {
  ChatAbuseGuard,
  DiaryApi,
  ForbiddenOriginError,
  InvalidRequestError,
  RateLimitedError,
  RequestValidation,
} from '@diary/api';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as HttpRouter from 'effect/http/HttpRouter';
import * as HttpServer from 'effect/http/HttpServer';
import * as HttpServerError from 'effect/http/HttpServerError';
import * as HttpServerRequest from 'effect/http/HttpServerRequest';
import * as HttpServerResponse from 'effect/http/HttpServerResponse';
import * as HttpApiBuilder from 'effect/http-api/HttpApiBuilder';
import * as HttpApiMiddleware from 'effect/http-api/HttpApiMiddleware';
import * as Layer from 'effect/Layer';
import { AllowedOrigins, isTrustedOrigin } from '../platform/origin';
import { clientKey, RateLimits } from '../platform/rate-limits';
import { Diary } from '../services/diary';

const errorResponse = (
  status: number,
  error: { readonly code: string; readonly message: string },
) =>
  HttpServerResponse.jsonUnsafe(error, {
    status,
    headers: { 'x-content-type-options': 'nosniff' },
  });

const internalError = (cause: Cause.Cause<unknown>, annotations: Record<string, unknown> = {}) =>
  Effect.logError('unhandled', cause).pipe(
    Effect.annotateLogs(annotations),
    Effect.as(
      errorResponse(500, {
        code: 'InternalServerError',
        message: 'An unexpected error occurred on the server — try again shortly.',
      }),
    ),
  );

const handleServerError = (reason: HttpServerError.HttpServerErrorReason) => {
  if (reason._tag === 'RequestParseError') {
    if (reason.reason === 'BodyTooLarge') {
      return Effect.succeed(
        errorResponse(413, {
          code: 'PayloadTooLargeError',
          message: 'Request body exceeds the maximum allowed size.',
        }),
      );
    }
    return Effect.succeed(
      errorResponse(400, {
        code: 'InvalidRequestError',
        message: 'Request body must be valid JSON.',
      }),
    );
  }
  return internalError(reason.cause === undefined ? Cause.empty : Cause.die(reason.cause), {
    reason: reason._tag,
    path: new URL(reason.request.url, 'http://path.invalid').pathname,
  });
};

const ErrorContract = HttpRouter.middleware<{ handles: HttpServerError.HttpServerError }>()(
  httpEffect =>
    httpEffect.pipe(
      Effect.catchReason(
        'HttpServerError',
        'RouteNotFound',
        () =>
          Effect.succeed(
            errorResponse(404, {
              code: 'NotFound',
              message: 'No endpoint matches this method and path.',
            }),
          ),
        handleServerError,
      ),
      Effect.catchCauseFilter(Cause.findDefect, (defect, cause) => {
        // `HttpApiBuilder`'s JSON body reader wraps `httpRequest.text` in `Effect.orDie`, so a
        // `MaxBodySize` breach arrives here as a defect carrying `RequestParseError(BodyTooLarge)`.
        if (
          HttpServerError.isHttpServerError(defect) &&
          defect.reason._tag === 'RequestParseError'
        ) {
          return handleServerError(defect.reason);
        }
        return internalError(cause);
      }),
    ),
  { global: true },
);

const RequestValidationLive = HttpApiMiddleware.layerSchemaErrorTransform(
  RequestValidation,
  error => {
    // Response/body encoding failures are our own bug and surface as a logged 500 defect.
    if (error.kind === 'Body' || error.kind === 'ResponseHeaders') {
      return Effect.die(error);
    }
    return Effect.fail(
      new InvalidRequestError({
        message: 'Invalid request payload.',
      }),
    );
  },
);

const ChatAbuseGuardLive = Layer.effect(
  ChatAbuseGuard,
  Effect.gen(function* () {
    const allowedOrigins = yield* AllowedOrigins;
    const rateLimits = yield* RateLimits;

    return ChatAbuseGuard.of(
      Effect.fn(function* (httpEffect) {
        const { headers } = yield* HttpServerRequest.HttpServerRequest;

        if (
          !isTrustedOrigin(
            { origin: headers['origin'], 'sec-fetch-site': headers['sec-fetch-site'] },
            allowedOrigins,
          )
        ) {
          return yield* new ForbiddenOriginError({
            message: 'Requests must originate from an allowed diary origin.',
          });
        }

        const isAllowed = yield* rateLimits.allows(clientKey(headers['cf-connecting-ip']));
        if (!isAllowed) {
          return yield* new RateLimitedError({
            message: 'Too many questions in a short time. Wait a moment, then ask again.',
          });
        }

        return yield* httpEffect;
      }),
    );
  }),
);

const ResponseHeaders = HttpRouter.middleware(
  httpEffect =>
    httpEffect.pipe(
      Effect.map(response => {
        const contentType = response.headers['content-type'] ?? '';
        if (contentType.includes('text/event-stream')) {
          return response.pipe(
            HttpServerResponse.setHeader('cache-control', 'no-cache, no-transform'),
            HttpServerResponse.setHeader('x-accel-buffering', 'no'),
            HttpServerResponse.setHeader('x-content-type-options', 'nosniff'),
          );
        }
        return HttpServerResponse.setHeader(response, 'x-content-type-options', 'nosniff');
      }),
    ),
  { global: true },
);

const ChatHandlers = HttpApiBuilder.group(
  DiaryApi,
  'chat',
  Effect.fn(function* (handlers) {
    const diary = yield* Diary;
    return handlers.handleAll({
      // Marked interruptible so aborting `Request.signal` before response headers cancels upstream IO.
      stream: Effect.fn(function* ({ payload }) {
        return yield* diary.reply({ messages: payload.messages, sessionId: payload.sessionId });
      }, Effect.interruptible),
    });
  }),
);

const SystemHandlers = HttpApiBuilder.group(
  DiaryApi,
  'system',
  Effect.fn(function* (handlers) {
    return handlers.handleAll({
      health: () => Effect.succeed({ name: 'diary' as const, status: 'ok' as const }),
    });
  }),
);

const ApiLive = HttpApiBuilder.layer(DiaryApi).pipe(
  Layer.provide(ChatHandlers),
  Layer.provide(SystemHandlers),
  Layer.provide(ChatAbuseGuardLive),
  Layer.provide(RequestValidationLive),
);

export const HttpApp = ApiLive.pipe(
  Layer.provide(ResponseHeaders),
  Layer.provide(ErrorContract),
  Layer.provide(HttpServer.layerServices),
);
