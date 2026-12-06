import { describe, expect, it } from 'vitest';
import { toReveal } from './toReveal';

describe('toReveal', () => {
  it('reports remaining lines until the final index', () => {
    expect(toReveal(4, 0)).toEqual({ displayIndex: 0, hasMoreLines: true });
    expect(toReveal(4, 2)).toEqual({ displayIndex: 2, hasMoreLines: true });
    expect(toReveal(4, 3)).toEqual({ displayIndex: 3, hasMoreLines: false });
    expect(toReveal(1, 0)).toEqual({ displayIndex: 0, hasMoreLines: false });
  });

  it('clamps past-the-end indices back to the last line', () => {
    expect(toReveal(2, 5)).toEqual({ displayIndex: 1, hasMoreLines: false });
  });

  it('keeps index 0 safe when there are no lines', () => {
    expect(toReveal(0, 0)).toEqual({ displayIndex: 0, hasMoreLines: false });
    expect(toReveal(0, 3)).toEqual({ displayIndex: 0, hasMoreLines: false });
  });
});
