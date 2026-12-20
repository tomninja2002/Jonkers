import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { account, startAutoSync } from './lib/sync';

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
