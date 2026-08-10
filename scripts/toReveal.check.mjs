// Run with: pnpm test  (Node strips the TS types on import, no test framework needed)
import assert from 'node:assert/strict';
import { toReveal } from '../src/utils/toReveal.ts';

// a four-line answer, read from the top: more to come, nothing armed yet
assert.deepEqual(toReveal(4, 0), { displayIndex: 0, hasMoreLines: true, isArmed: false });
assert.deepEqual(toReveal(4, 2), { displayIndex: 2, hasMoreLines: true, isArmed: false });

// the last line: nothing more to read, and the page is not yet armed to close
assert.deepEqual(toReveal(4, 3), { displayIndex: 3, hasMoreLines: false, isArmed: false });

// one step past it: the answer is still drawn, and the next click clears the page
assert.deepEqual(toReveal(4, 4), { displayIndex: 3, hasMoreLines: false, isArmed: true });

// a one-line answer arms on the very first click, and never reports more to read
assert.deepEqual(toReveal(1, 0), { displayIndex: 0, hasMoreLines: false, isArmed: false });
assert.deepEqual(toReveal(1, 1), { displayIndex: 0, hasMoreLines: false, isArmed: true });

// the failure case this was written for: the reader clicks ahead while the reply is
// streaming, then the finished split turns out to be shorter. The drawn line is clamped
// back to the end instead of coming back undefined and blanking the page.
assert.deepEqual(toReveal(2, 5), { displayIndex: 1, hasMoreLines: false, isArmed: true });

// no lines at all — an error is showing, or nothing has been said yet. Index 0 must stay
// in range, and nothing may claim to be armed, or the first click would clear the page.
assert.deepEqual(toReveal(0, 0), { displayIndex: 0, hasMoreLines: false, isArmed: false });
assert.deepEqual(toReveal(0, 3), { displayIndex: 0, hasMoreLines: false, isArmed: false });

console.log('toReveal: all checks passed');
