import { describe, expect, it } from 'vitest';
import { FREE_ROUTER, isFreeModelId, pickModels } from './pickModels';

const POOL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map(name => `vendor/${name}:free`);

describe('pickModels', () => {
  it('always terminates with openrouter/free', () => {
    for (const value of [0, 0.5, 0.999]) {
      expect(pickModels(POOL, () => value).at(-1)).toBe(FREE_ROUTER);
    }
  });

  it('biases toward earlier higher-intelligence entries while still reaching the tail', () => {
    expect(pickModels(POOL, () => 0).slice(0, 2)).toEqual(['vendor/a:free', 'vendor/b:free']);
    expect(pickModels(POOL, () => 0.999)[0]).toBe('vendor/j:free');
    expect(pickModels(POOL, () => 0.5)[0]).toBe('vendor/c:free');
  });

  it('never repeats the first pick in the fallback slot and caps length at three', () => {
    for (const value of [0, 0.5, 0.999]) {
      const chain = pickModels(POOL, () => value);
      expect(chain).toHaveLength(3);
      expect(chain[0]).not.toBe(chain[1]);
    }
  });

  it('handles one-model and empty pools without padding duplicates or undefined', () => {
    expect(pickModels(['vendor/a:free'], () => 0.5)).toEqual(['vendor/a:free', FREE_ROUTER]);
    expect(pickModels([], () => 0.5)).toEqual([FREE_ROUTER]);
  });

  it('strips any non-:free or duplicate router entries from the pool', () => {
    expect(pickModels(['openai/gpt-5', FREE_ROUTER, 'meta/llama:free'], () => 0)).toEqual([
      'meta/llama:free',
      FREE_ROUTER,
    ]);
    expect(isFreeModelId('openai/gpt-5')).toBe(false);
    expect(isFreeModelId('meta/llama:free')).toBe(true);
    expect(isFreeModelId(FREE_ROUTER)).toBe(true);
  });
});
