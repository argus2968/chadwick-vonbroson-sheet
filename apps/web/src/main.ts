import './styles/fonts.css';
import './styles/tokens.css';
import './styles/reset.css';
import './styles/print.css';

import { initAudio } from '@chadwick/graphics';
import { mount } from 'svelte';
import App from './App.svelte';
import { initTheme } from './lib/theme.svelte';

initTheme();
initAudio();

const target = document.getElementById('app');
if (!target) {
  throw new Error('Mount target #app not found');
}

const app = mount(App, { target });

export default app;
