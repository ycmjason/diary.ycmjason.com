import { describe, expect, it } from 'vitest';
import { clientKey } from './rate-limits';

describe('clientKey', () => {
  it('returns fallback bucket when cf-connecting-ip is absent or blank', () => {
    expect(clientKey(undefined)).toBe('no-client-ip');
    expect(clientKey('   ')).toBe('no-client-ip');
  });

  it('preserves IPv4 addresses verbatim', () => {
    expect(clientKey('203.0.113.42')).toBe('203.0.113.42');
  });

  it('normalizes IPv6 hosts in the same /64 prefix to the same key', () => {
    const a = clientKey('2001:db8:1:2::1');
    const b = clientKey('2001:0DB8:0001:0002:abcd:ef01:2345:6789');
    expect(a).toBe('2001:0db8:0001:0002::/64');
    expect(b).toBe(a);
    expect(clientKey('::1')).toBe('0000:0000:0000:0000::/64');
    expect(clientKey('fe80::1%eth0')).toBe('fe80:0000:0000:0000::/64');
  });

  it('normalizes IPv4-mapped IPv6 addresses to their IPv4 address', () => {
    expect(clientKey('::ffff:198.51.100.7')).toBe('198.51.100.7');
    expect(clientKey('::ffff:c633:6407')).toBe('198.51.100.7');
  });
});
