// Install Temporal globally before any Worker module reads it. Always convert from
// `Clock.currentTimeMillis` rather than calling `Temporal.Now` directly on Workers.
import { installImplementation } from 'temporal-polyfill/shim';

if (!('Temporal' in globalThis)) {
  installImplementation();
}
