import { RegistryProvider } from '@effect/atom-react';
import { MotionConfig } from 'motion/react';
import posthog from 'posthog-js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

if (import.meta.env.PROD && import.meta.env.VITE_POSTHOG_KEY) {
  posthog.init(import.meta.env.VITE_POSTHOG_KEY, {
    ...(import.meta.env.VITE_POSTHOG_HOST ? { api_host: import.meta.env.VITE_POSTHOG_HOST } : {}),
    person_profiles: 'always',
  });
}

const rootElement = document.getElementById('root');
if (rootElement === null) throw new Error('Cannot find #root element.');

createRoot(rootElement).render(
  <StrictMode>
    <RegistryProvider>
      {/* the stylesheet cannot reach motion's JS-driven animations; this can */}
      <MotionConfig reducedMotion="user">
        <App />
      </MotionConfig>
    </RegistryProvider>
  </StrictMode>,
);
