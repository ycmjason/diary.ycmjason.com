// Safari lacks native Temporal, so load the polyfill only where missing. No static imports are
// permitted here (`pnpm check:web-entry`) so no module reads `Temporal` before it is installed.
if (!('Temporal' in globalThis)) await import('temporal-polyfill/global');
await import('./boot');

export {};
