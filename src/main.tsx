import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { installBackendFetchInterceptor } from './os/backendConfig';

installBackendFetchInterceptor();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Service Worker Proxy (/sw-proxy.js) is registered on demand by proxyService when the user
// activates Ultraviolet/Scramjet proxy browsing. On AI Studio preview hosts (ais-dev/ais-pre),
// clean up any previously registered SW so it never intercepts preview auth cookies or adds boot traffic.
if ('serviceWorker' in navigator && typeof window !== 'undefined') {
  const isAiStudioPreview = /^ais-(dev|pre)-.*\.run\.app$/i.test(window.location.hostname);
  if (isAiStudioPreview) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        regs.forEach((reg) => {
          reg.unregister().catch(() => {});
        });
      })
      .catch(() => {});
  }
}
