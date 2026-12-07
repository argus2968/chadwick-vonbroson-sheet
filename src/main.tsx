// First: records the pristine page for the portable file and loads an embedded character before
// the store reads storage (src/export/boot.ts).
import './export/boot';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
