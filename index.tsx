import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = createRoot(rootElement);
// Wait until the opening has drawn the logo: starting the 3D scene earlier would make the drawing stutter
Promise.resolve((window as any).logoDrawn).then(() => root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
));

// Register the service worker (production only, so local development is never cached)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const register = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
  // splash.ts loads this file, so the page may have finished loading already
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}
