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

createRoot(document.getElementById('root')).render(<App />);
