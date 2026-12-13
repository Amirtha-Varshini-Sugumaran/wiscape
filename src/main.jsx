import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/fraunces/full-italic.css';
import '@fontsource-variable/manrope';
import './styles.css';

const savedTheme = localStorage.getItem('wiscape:theme');
document.documentElement.dataset.theme = savedTheme && savedTheme !== 'system'
  ? savedTheme
  : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

document.documentElement.dataset.look = localStorage.getItem('wiscape:look') || 'studio';

// When a new version of Wiscape is installed in the background, switch to it
// right away instead of waiting for the next visit.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    location.reload();
  });
  const check = () => navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
  check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
}

createRoot(document.getElementById('root')).render(<App />);
