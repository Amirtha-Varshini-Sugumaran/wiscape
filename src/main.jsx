import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

const savedTheme = localStorage.getItem('wiscape:theme');
document.documentElement.dataset.theme = savedTheme && savedTheme !== 'system'
  ? savedTheme
  : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

createRoot(document.getElementById('root')).render(<App />);
