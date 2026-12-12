// The player: one window, one place, your character. It talks to the game through one door (a SessionHost) and
// draws with one stage. Which door is decided here and nowhere else.
import { mount } from 'svelte';
import type { SessionHost } from '@table/stage';
import './app.css';
import App from './ui/App.svelte';
import NoGame from './ui/NoGame.svelte';
import { HostClient } from './host/HostClient';
import { FixtureHost } from './host/FixtureHost';

async function faces(base: string): Promise<void> {
  const F = (family: string, file: string, d: FontFaceDescriptors) => new FontFace(family, `url(${base}fonts/${file}) format('woff2')`, { display: 'block', ...d });
  const all = [F('Archivo', 'archivo-latin-wdth-normal.woff2', { weight: '100 900', stretch: '62% 125%' }), F('Fraunces', 'fraunces-latin-opsz-normal.woff2', { weight: '100 900' }), F('Fraunces', 'fraunces-latin-opsz-italic.woff2', { weight: '100 900', style: 'italic' })];
  await Promise.all(all.map((f) => f.load().then((l) => { document.fonts.add(l); }, () => undefined)));      // a missing face falls back to the system's
}
async function open(): Promise<SessionHost | null> {
  const q = new URLSearchParams(location.search);
  // a recorded fight, for building and checking the screen: asked for in the address, or built in on purpose
  // (`VITE_RECORDED=1 vite build` makes a copy that can be shown where no host can run)
  if (q.has('fixture') || import.meta.env.VITE_RECORDED) return FixtureHost.open(q.get('fixture') || 'fight');
  const real = new HostClient(); return (await real.alive()) ? real : null;
}

const target = document.getElementById('app')!;
open().then(async (host) => {
  if (!host) { mount(NoGame, { target }); return; }
  await faces(host.assetBase);
  mount(App, { target, props: { host } });
}).catch((e) => { console.error(e); mount(NoGame, { target }); });
