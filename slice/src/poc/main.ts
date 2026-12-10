import { mount } from 'svelte';
import '../ui/global.css';
import Dash from './Dash.svelte';

mount(Dash, { target: document.getElementById('app')! });
