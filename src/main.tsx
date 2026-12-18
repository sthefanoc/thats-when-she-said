import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { registerAppServiceWorker } from './lib/pwaAndNotifications';

if (import.meta.env.MODE !== 'test' && typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    void registerAppServiceWorker();
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
