import { mount } from 'svelte';
import '../ui/global.css';
import Dash3D from './Dash3D.svelte';

mount(Dash3D, { target: document.getElementById('app')! });
