// First: the portable-file start-up step (keeps the pristine page, reads an embedded character).
import '../../../export/boot';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../styles/fonts.css';
import '../../../styles/tokens.css';
import './lab.css';
import { Lab } from './Lab';
import { ClassicLab } from './ClassicLab';

// ?theme=paper | dark | grimoire (any theme tokens.css defines); ?view=classic for panel C
const q = new URLSearchParams(window.location.search);
document.documentElement.dataset.theme = q.get('theme') ?? 'paper';

createRoot(document.getElementById('lab')!).render(<StrictMode>{q.get('view') === 'classic' ? <ClassicLab /> : <Lab />}</StrictMode>);
