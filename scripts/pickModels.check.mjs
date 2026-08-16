// Run with: pnpm test  (Node strips the TS types on import, no test framework needed)
import assert from 'node:assert/strict';
import { pickModels } from '../src/utils/pickModels.ts';

const POOL = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

// Math.random is the only input that isn't the pool, so pin it rather than sample.
const withRandom = (value, run) => {
  const real = Math.random;
  Math.random = () => value;
  try {
    return run();
  } finally {
    Math.random = real;
  }
};

// the whole point of the change: the router is always the last link, so a chain whose
// picks are all rate-limited upstream still has somewhere to go
for (const value of [0, 0.5, 0.999]) {
  assert.equal(withRandom(value, () => pickModels(POOL)).at(-1), 'openrouter/free');
}

// the bias lands on the best model at the bottom of the range and the worst at the top,
// so the pool is genuinely spread rather than always resolving to the leader
assert.deepEqual(withRandom(0, () => pickModels(POOL)).slice(0, 2), ['a', 'b']);
assert.equal(withRandom(0.999, () => pickModels(POOL))[0], 'j');

// 0.5 squared is 0.25, so a ten-model pool lands on index 2 — still near the front
assert.equal(withRandom(0.5, () => pickModels(POOL))[0], 'c');

// the second pick can never repeat the first, or a "fallback" would retry a shut door
for (const value of [0, 0.5, 0.999]) {
  const [first, second] = withRandom(value, () => pickModels(POOL));
  assert.notEqual(first, second);
}

// OpenRouter rejects a fallback list longer than three
assert.equal(withRandom(0.5, () => pickModels(POOL)).length, 3);

// a one-model pool has nothing to fall back to but the router, and must not pad the
// chain with a repeat or an undefined
assert.deepEqual(withRandom(0.5, () => pickModels(['a'])), ['a', 'openrouter/free']);

// the failure this was written for: the catalogue fetch failed, so the pool is empty.
// Indexing it must not put `undefined` at the head of the chain.
assert.deepEqual(withRandom(0.5, () => pickModels([])), ['openrouter/free']);

console.log('pickModels: all checks passed');
