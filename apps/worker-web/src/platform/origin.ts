/**
 * Same-origin guard for `POST /api/chat`.
 * Requires an exact allowed `Origin` header and rejects cross-site `Sec-Fetch-Site` metadata.
 */
import * as Config from 'effect/Config';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

export const parseAllowedOrigins = (raw: string): ReadonlySet<string> =>
  new Set(
    raw
      .split(',')
      .map(entry => entry.trim())
      .filter(Boolean),
  );

export const isTrustedOrigin = (
  headers: {
    readonly origin?: string | undefined;
    readonly 'sec-fetch-site'?: string | undefined;
  },
  allowedOrigins: ReadonlySet<string>,
): boolean => {
  const secFetchSite = headers['sec-fetch-site']?.trim().toLowerCase();
  if (secFetchSite === 'cross-site') return false;

  const origin = headers.origin?.trim();
  if (origin === undefined || origin === '') return false;
  return allowedOrigins.has(origin);
};

export class AllowedOrigins extends Context.Service<AllowedOrigins, ReadonlySet<string>>()(
  '@diary/worker-web/platform/AllowedOrigins',
) {
  static readonly layer = Layer.effect(
    AllowedOrigins,
    Effect.gen(function* () {
      const raw = yield* Config.String('ALLOWED_ORIGINS');
      return parseAllowedOrigins(raw);
    }),
  );
}
