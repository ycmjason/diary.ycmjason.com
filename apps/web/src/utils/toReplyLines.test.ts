import { describe, expect, it } from 'vitest';
import { toReplyLines } from './toReplyLines';

describe('toReplyLines', () => {
  it('splits newline-separated thoughts when complete', () => {
    expect(toReplyLines('Deno is underrated.\nNode is legacy.', true)).toEqual([
      'Deno is underrated.',
      'Node is legacy.',
    ]);
  });

  it('does not sentence-split a half-written trailing line while streaming', () => {
    expect(toReplyLines('Deno is underrated.\nNode is le', false)).toEqual([
      'Deno is underrated.',
      'Node is le',
    ]);
  });

  it('falls back to sentence splitting for an overlong single line without breaking abbreviations', () => {
    expect(
      toReplyLines(
        'Built mjcal for Cantonese Mahjong. Handles house rules, e.g. flowers and kongs, with 14k+ downloads. Try it at mjcal.app!',
        true,
      ),
    ).toEqual([
      'Built mjcal for Cantonese Mahjong.',
      'Handles house rules, e.g. flowers and kongs, with 14k+ downloads.',
      'Try it at mjcal.app!',
    ]);
  });

  it('keeps a short single line intact', () => {
    expect(toReplyLines('London, UK!', true)).toEqual(['London, UK!']);
  });

  it('drops blank lines and stray indentation', () => {
    expect(toReplyLines('  Ramen first.  \n\n\n  Sushi second.  \n', true)).toEqual([
      'Ramen first.',
      'Sushi second.',
    ]);
  });

  it('strips emoji and removes lines that contained only emoji', () => {
    expect(toReplyLines('Deno is underrated 🔥\nNode is legacy 😏', true)).toEqual([
      'Deno is underrated',
      'Node is legacy',
    ]);
    expect(toReplyLines('Real answer.\n🎉🎉', true)).toEqual(['Real answer.']);
  });
});
