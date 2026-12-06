/**
 * Lightweight, zero-dependency HTML-to-plain-text extractor for grounding prompts from trusted
 * static pages (e.g. `fishball.app`, `fishball.ltd`). Prefers raw Markdown/plain text untouched
 * when a server negotiates `Accept: text/markdown`.
 */

const MAX_HTML_INPUT_CHARS = 256_000;

const BLOCK_TAG_RE =
  /<\/?(?:address|article|aside|blockquote|br|dd|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|tbody|td|tfoot|th|thead|tr|ul)\b[^>]*>/gi;

const NON_CONTENT_BLOCK_RE =
  /<(script|style|svg|noscript|template|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

const TRAILING_NON_CONTENT_RE = /<(script|style|svg|noscript|template|iframe)\b[\s\S]*$/i;

const BODY_RE = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/i;

const ENTITY_RE = /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  copy: '©',
  gt: '>',
  hellip: '…',
  ldquo: '“',
  lsquo: '‘',
  lt: '<',
  mdash: '—',
  middot: '·',
  nbsp: ' ',
  ndash: '–',
  quot: '"',
  rdquo: '”',
  rsquo: '’',
};

const decodeEntities = (text: string): string =>
  text.replace(ENTITY_RE, (full, token: string) => {
    const lower = token.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isInteger(code) && code > 0 && code <= 0x10_ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10_ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return NAMED_ENTITIES[lower] ?? full;
  });

/**
 * Strips non-content markup (`<head>`, comments, `<script>`, `<style>`, `<svg>`, `<noscript>`,
 * `<template>`, `<iframe>`) and HTML tags into compact, line-broken plain text.
 */
export const extractHtmlText = (rawHtml: string): string => {
  const bounded = rawHtml.slice(0, MAX_HTML_INPUT_CHARS);
  const bodyMatch = BODY_RE.exec(bounded);
  const body = bodyMatch?.[1] ?? bounded;

  const withoutNoise = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<!--[\s\S]*$/, ' ')
    .replace(NON_CONTENT_BLOCK_RE, ' ')
    .replace(TRAILING_NON_CONTENT_RE, ' ')
    .replace(BLOCK_TAG_RE, '\n')
    .replace(/<[^>]+>/g, ' ');

  return decodeEntities(withoutNoise)
    .split('\n')
    .map(line => line.replace(/[ \t\r\f\v]+/g, ' ').trim())
    .filter(line => line.length > 0)
    .join('\n');
};

/**
 * Returns Markdown/plain-text responses trimmed as-is (supporting Cloudflare Markdown for Agents
 * via `Accept: text/markdown`), otherwise extracts compact plain text from HTML.
 */
export const extractGroundingText = (body: string, contentType: string | undefined): string => {
  const mime = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (mime === 'text/markdown' || mime === 'text/plain') {
    return body.trim();
  }
  return extractHtmlText(body);
};
