// A local driver for the styles fixes of Milestone 3: headless pages kept open so a fault can be
// reproduced and looked at step by step. Same idea as joy-driver.mjs, but it opens the dev server
// (default http://localhost:5234/) so a stylesheet edit shows without a build.
// Listens on 127.0.0.1:5236 only. Headless; opens no window.
//
//   node scripts/checks/proof/st-driver.mjs [url]
//   POST /open?name=a&w=1280&h=1300&theme=paper[&touch=1][&query=?stress]
//   POST /run?name=a      body: the body of an async function (page, lib, ctx, S, shot) => ...; returns JSON
//   POST /close?name=a
//   POST /quit
import http from 'node:http';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import * as lib from './joy-lib.mjs';

const URL0 = process.argv[2] ?? 'http://localhost:5234/';
const outDir = path.join(lib.root, 'docs', 'design', 'shots', 'm3', 'proof', 'styles-fix');
mkdirSync(outDir, { recursive: true });
const browser = await lib.launch();
const sessions = new Map();
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

async function open({ w, h, theme = 'paper', touch = false, query = '' }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: false, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('st.cleared')) {
      localStorage.clear();
      sessionStorage.setItem('st.cleared', '1');
    }
    window.__faces = [];
    const cycle = [0.67, 0.55, 0.8, 0.35, 0.62, 0.48, 0.9, 0.3];
    let i = 0;
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      const next = window.__faces.shift();
      const r = next ? (next[0] - 0.5) / next[1] : cycle[i++ % cycle.length];
      buf[0] = Math.floor(r * 0x1_0000_0000);
      return buf;
    };
    const mr = Math.random;
    Math.random = () => {
      const next = window.__faces.shift();
      return next ? (next[0] - 0.5) / next[1] : mr();
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(URL0 + query, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  if (theme !== 'paper') {
    await page.getByRole('button', { name: new RegExp(`^${theme} theme`, 'i') }).first().click();
    await page.mouse.move(2, 2);
    await page.waitForTimeout(500);
  }
  await page.mouse.move(2, 2);
  return { ctx, page, errors };
}

const read = (req) =>
  new Promise((res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => res(Buffer.concat(chunks).toString('utf8')));
  });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const name = u.searchParams.get('name') ?? 'a';
  const send = (code, obj) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj, null, 1));
  };
  try {
    if (u.pathname === '/open') {
      if (sessions.has(name)) await sessions.get(name).ctx.close();
      const s = await open({ w: Number(u.searchParams.get('w') ?? 1280), h: Number(u.searchParams.get('h') ?? 1300), theme: u.searchParams.get('theme') ?? 'paper', touch: u.searchParams.get('touch') === '1', query: u.searchParams.get('query') ?? '' });
      s.S = {};
      sessions.set(name, s);
      return send(200, { ok: true, name });
    }
    if (u.pathname === '/run') {
      const s = sessions.get(name);
      if (!s) return send(404, { error: `no session ${name}` });
      const body = await read(req);
      const fn = new AsyncFunction('page', 'lib', 'ctx', 'S', 'shot', body);
      const before = s.errors.length;
      const shot = async (file, opts = {}) => {
        const p = path.join(outDir, `${file}.png`);
        await s.page.screenshot({ path: p, fullPage: !!opts.full, clip: opts.clip });
        return p;
      };
      const result = await fn(s.page, lib, s.ctx, s.S, shot);
      return send(200, { result, newErrors: s.errors.slice(before) });
    }
    if (u.pathname === '/close') {
      const s = sessions.get(name);
      if (s) await s.ctx.close();
      sessions.delete(name);
      return send(200, { ok: true });
    }
    if (u.pathname === '/quit') {
      send(200, { ok: true });
      for (const s of sessions.values()) await s.ctx.close().catch(() => {});
      await browser.close();
      server.close();
      process.exit(0);
    }
    send(404, { error: 'unknown' });
  } catch (e) {
    send(500, { error: String(e?.message ?? e), stack: String(e?.stack ?? '').split('\n').slice(0, 6).join('\n') });
  }
});
server.listen(5236, '127.0.0.1', () => console.log(`styles driver on 127.0.0.1:5236 -> ${URL0}`));
