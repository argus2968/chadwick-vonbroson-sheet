import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../styles/fonts.css';
import './lab.css';
import { Lab } from './Lab';

const q = new URLSearchParams(window.location.search);
document.documentElement.dataset.theme = q.get('theme') === 'dark' ? 'dark' : 'paper';

createRoot(document.getElementById('lab')!).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
