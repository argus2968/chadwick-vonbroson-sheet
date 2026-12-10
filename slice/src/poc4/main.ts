import { mount } from 'svelte';
import '../ui/global.css';
import Vista from './Vista.svelte';

mount(Vista, { target: document.getElementById('app')! });
