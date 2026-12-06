/**
 * Cloudflare Workers Rate Limiting bindings wrapped as an Effect platform service, with IPv6 `/64`
 * normalization so one IPv6 host cannot spend a fresh allowance per interface address.
 */
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

export type RateLimitKind = 'burst' | 'minute';

export type RateLimitBinding = {
  readonly limit: (options: { readonly key: string }) => Promise<{ readonly success: boolean }>;
};

export class RateLimits extends Context.Service<
  RateLimits,
  {
    readonly allows: (key: string) => Effect.Effect<boolean>;
  }
>()('@diary/worker-web/platform/RateLimits') {
  static readonly layer = (bindings: {
    readonly burst: RateLimitBinding;
    readonly minute: RateLimitBinding;
  }) =>
    Layer.succeed(
      RateLimits,
      RateLimits.of({
        allows: Effect.fn('RateLimits.allows')(function* (key) {
          const burst = yield* Effect.tryPromise(() => bindings.burst.limit({ key })).pipe(
            Effect.orDie,
          );
          if (!burst.success) return false;
          const minute = yield* Effect.tryPromise(() => bindings.minute.limit({ key })).pipe(
            Effect.orDie,
          );
          return minute.success;
        }),
      }),
    );
}

const IPV6_GROUPS = 8;

const expandIpv4Tail = (group: string): readonly string[] => {
  const parts = group.split('.');
  if (parts.length !== 4) return [group];
  const nums = parts.map(part => Number.parseInt(part, 10));
  if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return [group];
  const [a = 0, b = 0, c = 0, d = 0] = nums;
  return [((a << 8) | b).toString(16), ((c << 8) | d).toString(16)];
};

/**
 * Derives the rate-limit bucket key from Cloudflare's `cf-connecting-ip` header.
 * IPv6 addresses collapse to their `/64` prefix; IPv4-mapped IPv6 normalizes to IPv4.
 */
export const clientKey = (rawIp: string | undefined): string => {
  const ip = rawIp?.trim();
  if (ip === undefined || ip === '') return 'no-client-ip';
  if (!ip.includes(':')) return ip;

  const zoneStripped = ip.split('%')[0] ?? ip;
  const [head = '', tail] = zoneStripped.split('::');
  const leading = head === '' ? [] : head.split(':').flatMap(expandIpv4Tail);
  const trailing = tail === undefined || tail === '' ? [] : tail.split(':').flatMap(expandIpv4Tail);
  const zeros = Array.from(
    {
      length: tail === undefined ? 0 : Math.max(0, IPV6_GROUPS - leading.length - trailing.length),
    },
    () => '0',
  );
  const groups = [...leading, ...zeros, ...trailing].map(group =>
    group.toLowerCase().padStart(4, '0'),
  );

  // `::ffff:a.b.c.d` maps onto a single IPv4 client rather than lumping every v4 host under `/64`.
  if (
    groups.length === IPV6_GROUPS &&
    groups.slice(0, 5).every(group => group === '0000') &&
    groups[5] === 'ffff'
  ) {
    const hi = Number.parseInt(groups[6] ?? '0', 16);
    const lo = Number.parseInt(groups[7] ?? '0', 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }

  return `${groups.slice(0, 4).join(':')}::/64`;
};
