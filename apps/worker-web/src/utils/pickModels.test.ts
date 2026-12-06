import { describe, expect, it } from 'vitest';
import {
  FREE_ROUTER,
  isConcreteFreeModelId,
  isFreeModelId,
  makeSeededRandom,
  planModelBatches,
} from './pickModels';

const POOL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map(name => `vendor/${name}:free`);

describe('planModelBatches', () => {
  it('always builds at most two batches of <= 3 models and ends the final batch with openrouter/free', () => {
    expect(planModelBatches({ tier1: [], nextRandom: () => 0 })).toEqual([[FREE_ROUTER]]);
    expect(planModelBatches({ tier1: POOL.slice(0, 1), nextRandom: () => 0 })).toEqual([
      ['vendor/a:free', FREE_ROUTER],
    ]);
    expect(planModelBatches({ tier1: POOL.slice(0, 2), nextRandom: () => 0 })).toEqual([
      ['vendor/a:free', 'vendor/b:free', FREE_ROUTER],
    ]);
    expect(planModelBatches({ tier1: POOL.slice(0, 3), nextRandom: () => 0 })).toEqual([
      ['vendor/a:free', 'vendor/b:free', 'vendor/c:free'],
      [FREE_ROUTER],
    ]);
    expect(planModelBatches({ tier1: POOL.slice(0, 4), nextRandom: () => 0 })).toEqual([
      ['vendor/a:free', 'vendor/b:free', 'vendor/c:free'],
      ['vendor/d:free', FREE_ROUTER],
    ]);
    expect(planModelBatches({ tier1: POOL.slice(0, 5), nextRandom: () => 0 })).toEqual([
      ['vendor/a:free', 'vendor/b:free', 'vendor/c:free'],
      ['vendor/d:free', 'vendor/e:free', FREE_ROUTER],
    ]);
  });

  it('biases tier1 toward higher-intelligence entries while still reaching the tail', () => {
    expect(planModelBatches({ tier1: POOL, nextRandom: () => 0 })[0]).toEqual([
      'vendor/a:free',
      'vendor/b:free',
      'vendor/c:free',
    ]);
    expect(planModelBatches({ tier1: POOL, nextRandom: () => 0.999 })[0][0]).toBe('vendor/j:free');
    expect(planModelBatches({ tier1: POOL, nextRandom: () => 0.5 })[0][0]).toBe('vendor/c:free');
  });

  it('places unscored tier2 backups strictly behind tier1 and deduplicates overlaps', () => {
    const batches = planModelBatches({
      tier1: ['vendor/a:free', 'vendor/b:free'],
      tier2: ['vendor/b:free', 'backup/x:free', 'backup/y:free'],
      nextRandom: () => 0,
    });
    expect(batches).toEqual([
      ['vendor/a:free', 'vendor/b:free', 'backup/x:free'],
      ['backup/y:free', FREE_ROUTER],
    ]);
  });

  it('orders before filtering cooled-down models so cooling one pick never shifts unaffected picks', () => {
    const seed = '550e8400-e29b-41d4-a716-446655440000';
    const baseline = planModelBatches({
      tier1: POOL,
      nextRandom: makeSeededRandom(seed),
    });
    const first = baseline[0][0];
    const second = baseline[0][1];
    const third = baseline[0][2];
    expect(second).toBeDefined();
    expect(third).toBeDefined();

    const afterCooldown = planModelBatches({
      tier1: POOL,
      cooledDown: new Set([second as string, 'retired/ghost:free']),
      nextRandom: makeSeededRandom(seed),
    });
    expect(afterCooldown[0][0]).toBe(first);
    expect(afterCooldown[0][1]).toBe(third);
    expect(afterCooldown.flat()).not.toContain(second);

    const allCooled = planModelBatches({
      tier1: POOL.slice(0, 3),
      tier2: ['backup/x:free'],
      cooledDown: new Set([...POOL.slice(0, 3), 'backup/x:free']),
      nextRandom: makeSeededRandom(seed),
    });
    expect(allCooled).toEqual([[FREE_ROUTER]]);
  });

  it('produces identical sequences regardless of UUID hex casing', () => {
    const lower = planModelBatches({
      tier1: POOL,
      tier2: ['backup/x:free', 'backup/y:free'],
      nextRandom: makeSeededRandom('550e8400-e29b-41d4-a716-4466554400aa'),
    });
    const upper = planModelBatches({
      tier1: POOL,
      tier2: ['backup/x:free', 'backup/y:free'],
      nextRandom: makeSeededRandom('550E8400-E29B-41D4-A716-4466554400AA'),
    });
    expect(lower).toEqual(upper);
  });

  it('strips non-:free and duplicate router entries', () => {
    expect(
      planModelBatches({
        tier1: ['openai/gpt-5', FREE_ROUTER, 'meta/llama:free', 'meta/llama:free'],
        tier2: ['anthropic/claude'],
        nextRandom: () => 0,
      }),
    ).toEqual([['meta/llama:free', FREE_ROUTER]]);
    expect(isFreeModelId('openai/gpt-5')).toBe(false);
    expect(isFreeModelId(FREE_ROUTER)).toBe(true);
    expect(isConcreteFreeModelId(FREE_ROUTER)).toBe(false);
    expect(isConcreteFreeModelId('meta/llama:free')).toBe(true);
  });
});
