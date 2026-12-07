import { describe, expect, it } from 'vitest';
import {
  resolveSponsorHref,
  SPONSOR_ENQUIRY_URL,
  SPONSOR_LIST,
  SPONSOR_SOURCE_DIARY,
  shuffleSponsors,
} from './sponsors';

describe('diary sponsors catalog', () => {
  it('tags outbound sponsor links with utm_source=diary.ycmjason.com', () => {
    const aceIt = SPONSOR_LIST.find(entry => entry.id === 'ace-it-liuk');
    expect(aceIt).toBeDefined();
    if (aceIt === undefined) {
      return;
    }

    const desktop = new URL(
      resolveSponsorHref(aceIt, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)'),
    );
    expect(desktop.origin + desktop.pathname).toBe('https://liuk.fsh.ba/');
    expect(desktop.searchParams.get('utm_source')).toBe(SPONSOR_SOURCE_DIARY);
    expect(desktop.searchParams.get('utm_medium')).toBe('sponsor_banner');

    const taskShuffle = SPONSOR_LIST.find(entry => entry.id === 'taskshuffle');
    expect(taskShuffle).toBeDefined();
    if (taskShuffle !== undefined) {
      const taskDesktop = new URL(
        resolveSponsorHref(taskShuffle, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0)'),
      );
      expect(taskDesktop.origin + taskDesktop.pathname).toBe('https://taskshuffle.fsh.ba/');
      expect(taskDesktop.searchParams.get('utm_source')).toBe(SPONSOR_SOURCE_DIARY);
    }

    const android = new URL(resolveSponsorHref(aceIt, 'Mozilla/5.0 (Linux; Android 15; Pixel 9)'));
    expect(android.searchParams.get('id')).toBe('app.fishball.ace_it.liuk');
    expect(android.searchParams.get('referrer')).toContain(`utm_source=${SPONSOR_SOURCE_DIARY}`);
  });

  it('routes sponsor enquiries to goblet.ycmjason.com with ?sponsor=1 and attribution', () => {
    const enquiry = new URL(SPONSOR_ENQUIRY_URL);
    expect(enquiry.origin + enquiry.pathname).toBe('https://goblet.ycmjason.com/');
    expect(enquiry.searchParams.get('sponsor')).toBe('1');
    expect(enquiry.searchParams.get('utm_source')).toBe(SPONSOR_SOURCE_DIARY);
  });

  it('shuffles without mutating SPONSOR_LIST', () => {
    const original = SPONSOR_LIST.map(entry => entry.id);
    const makeRng = (seed: number) => {
      let state = seed >>> 0;
      return () => {
        state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
        return state / 4_294_967_296;
      };
    };
    const first = shuffleSponsors(SPONSOR_LIST, makeRng(3)).map(entry => entry.id);
    const second = shuffleSponsors(SPONSOR_LIST, makeRng(99)).map(entry => entry.id);
    expect(SPONSOR_LIST.map(entry => entry.id)).toEqual(original);
    expect(first).not.toEqual(second);
    expect([...first].sort()).toEqual([...original].sort());
  });
});
