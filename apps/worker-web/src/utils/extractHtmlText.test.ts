import { describe, expect, it } from 'vitest';
import { extractGroundingText, extractHtmlText } from './extractHtmlText';

describe('extractHtmlText', () => {
  it('extracts compact line-broken body text and drops head, scripts, styles, svg, and comments', () => {
    const html = `<!doctype html>
      <html>
        <head>
          <title>Ignored Title</title>
          <style>.a { color: red; }</style>
        </head>
        <body>
          <!-- secret comment -->
          <main>
            <h1>Fishball</h1>
            <p>Small &amp; useful apps &mdash; TaskShuffle&#39;s here&#x21;</p>
            <script>window.__DATA__ = "noise";</script>
            <svg viewBox="0 0 10 10"><path d="M0 0"/><text>icon</text></svg>
            <noscript>Enable JS</noscript>
            <template><p>Hidden template</p></template>
            <div><span>iOS</span><span>Android</span></div>
          </main>
        </body>
      </html>`;

    expect(extractHtmlText(html)).toBe(
      ['Fishball', "Small & useful apps — TaskShuffle's here!", 'iOS Android'].join('\n'),
    );
  });

  it('decodes entities in a single pass without double-unescaping and trims truncated trailing scripts', () => {
    const html = '<body><p>&amp;lt;b&amp;gt;safe&amp;lt;/b&amp;gt;</p><script>unterminated()';
    expect(extractHtmlText(html)).toBe('&lt;b&gt;safe&lt;/b&gt;');
  });

  it('passes through text/markdown and text/plain unchanged in extractGroundingText', () => {
    const md = '  # Fishball\n\n- **TaskShuffle** — one task at a time.  ';
    expect(extractGroundingText(md, 'text/markdown; charset=utf-8')).toBe(md.trim());
    expect(extractGroundingText(md, 'text/plain')).toBe(md.trim());
    expect(extractGroundingText('<body><h1>Fishball</h1></body>', 'text/html; charset=utf-8')).toBe(
      'Fishball',
    );
  });
});
