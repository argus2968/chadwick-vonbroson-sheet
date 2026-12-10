import { mount } from 'svelte';
import '../ui/global.css';
import Play from './Play.svelte';

mount(Play, { target: document.getElementById('app')! });
