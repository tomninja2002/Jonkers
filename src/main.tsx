import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { account, startAutoSync } from './lib/sync';
import { registerSW } from 'virtual:pwa-register';

// Check for a new version on start, whenever the app comes back to the front, and hourly; apply it right away.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => void reg.update().catch(() => {});
    setInterval(check, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  },
});

// Finish a Microsoft sign-in redirect before the router reads the URL.
account()
  .catch((e) => console.warn('Sign-in not ready', e))
  .finally(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    startAutoSync();
  });
