// Run with: pnpm test  (Node strips the TS types on import, no test framework needed)
import assert from 'node:assert/strict';
import { toReplyLines } from '../src/utils/toReplyLines.ts';

// the happy path: the model followed the prompt and gave us one thought per line
assert.deepEqual(toReplyLines('Deno is underrated.\nNode is legacy.', true), [
  'Deno is underrated.',
  'Node is legacy.',
]);

// mid-stream the trailing line is half-written, and must not be sentence-split
assert.deepEqual(toReplyLines('Deno is underrated.\nNode is le', false), [
  'Deno is underrated.',
  'Node is le',
]);

// a model that ignored the prompt: one long line falls back to sentence splitting,
// without breaking on `e.g.`, `mjcal.app` or `14k+`
assert.deepEqual(
  toReplyLines(
    'Built mjcal for Cantonese Mahjong. Handles house rules, e.g. flowers and kongs, with 14k+ downloads. Try it at mjcal.app!',
    true,
  ),
  [
    'Built mjcal for Cantonese Mahjong.',
    'Handles house rules, e.g. flowers and kongs, with 14k+ downloads.',
    'Try it at mjcal.app!',
  ],
);

// a short single line is left alone rather than chopped up
assert.deepEqual(toReplyLines('London, UK!', true), ['London, UK!']);

// blank lines and stray indentation from the model are dropped
assert.deepEqual(toReplyLines('  Ramen first.  \n\n\n  Sushi second.  \n', true), [
  'Ramen first.',
  'Sushi second.',
]);

// models garnish with emoji; a fountain pen cannot draw one
assert.deepEqual(toReplyLines('Deno is underrated 🔥\nNode is legacy 😏', true), [
  'Deno is underrated',
  'Node is legacy',
]);

// a line that was nothing but emoji leaves no empty line behind
assert.deepEqual(toReplyLines('Real answer.\n🎉🎉', true), ['Real answer.']);

console.log('toReplyLines: all checks passed');
