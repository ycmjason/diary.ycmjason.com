// Run with: pnpm test  (Node strips the TS types on import, no test framework needed)
import assert from 'node:assert/strict';
import { toReveal } from '../src/utils/toReveal.ts';

// a four-line answer, read from the top: more to come
assert.deepEqual(toReveal(4, 0), { displayIndex: 0, hasMoreLines: true });
assert.deepEqual(toReveal(4, 2), { displayIndex: 2, hasMoreLines: true });

// the last line: nothing more to read, so the click that lands here closes the page
assert.deepEqual(toReveal(4, 3), { displayIndex: 3, hasMoreLines: false });

// a one-line answer has nothing more to read from the very first click
assert.deepEqual(toReveal(1, 0), { displayIndex: 0, hasMoreLines: false });

// the failure case this was written for: the reader clicks ahead while the reply is
// streaming, then the finished split turns out to be shorter. The drawn line is clamped
// back to the end instead of coming back undefined and blanking the page.
assert.deepEqual(toReveal(2, 5), { displayIndex: 1, hasMoreLines: false });

// no lines at all — an error is showing, or nothing has been said yet. Index 0 must stay
// in range rather than come back undefined and blank the page.
assert.deepEqual(toReveal(0, 0), { displayIndex: 0, hasMoreLines: false });
assert.deepEqual(toReveal(0, 3), { displayIndex: 0, hasMoreLines: false });

console.log('toReveal: all checks passed');
