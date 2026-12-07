// The "hands" review of the table (Milestone 3): one headless page kept open and driven by the
// pointer only, the way a person does it: look, pick, click. Every click goes through page.mouse at
// coordinates (never a selector click), so a cover over a control takes the click as it would for him.
// Opens the built single file from disk (dist-single/index.html). Changes no source file.
// Listens on 127.0.0.1:5261 only. Headless; opens no window.
//
//   node scripts/checks/proof/hands-driver.mjs
//   POST /open?w=1280&h=1300            a fresh browser on the real defaults
//   POST /look?name=frame[&clip=x,y,w,h][&full=1]   save a frame
//   POST /find?q=text                   visible things whose label holds the text, with their centres
//   POST /things?clip=x,y,w,h           every control in a region
//   POST /click?x=&y=[&name=frame][&wait=1300][&dbl=1]   move, press, report what answered
//   POST /hover?x=&y=[&name=frame]      move only, report what answered
//   POST /drag?x1=&y1=&x2=&y2=[&name=]  press, move, release
//   POST /wheel?dy=                     scroll wheel at the pointer
//   POST /type?text=                    type into the field that has the caret (numbers and words only)
//   POST /key?k=Enter                   one key (used only where a field needs Enter or Tab)
//   POST /faces   body: [[face, sides], ...]   the next dice (only for cases that need a certain roll)
//   POST /eval    body: an expression read in the page (reading only)
//   POST /clip                          what is on the clipboard
//   POST /count[?reset=1]               clicks, keys and pointer travel since the last reset
//   POST /quit
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const file = path.join(root, 'dist-single', 'index.html');
// HANDS_SUB=r2 keeps a later round's frames beside (not over) the first round's.
const outDir = path.join(root, 'docs', 'design', 'shots', 'm3', 'table-review', 'hands', process.env.HANDS_SUB ?? '');
fs.mkdirSync(outDir, { recursive: true });
const logFile = path.join(outDir, 'clicks.jsonl');

const browser = await chromium.launch({ headless: true });
let S = null; // { ctx, page, errors, at: {x,y}, clicks, keys, travel }
const differ = await (await browser.newContext()).newPage();
await differ.setContent('<canvas id="a"></canvas><canvas id="b"></canvas>');

/** Pixels that differ between two PNG buffers, and the box that holds them. */
async function diff(a, b) {
  return differ.evaluate(
    async ([a64, b64]) => {
      const load = (s) =>
        new Promise((res) => {
          const i = new Image();
          i.onload = () => res(i);
          i.src = 'data:image/png;base64,' + s;
        });
      const [ia, ib] = await Promise.all([load(a64), load(b64)]);
      const w = ia.width;
      const h = ia.height;
      const px = (img) => {
        const c = new OffscreenCanvas(w, h);
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, w, h).data;
      };
      const da = px(ia);
      const db = px(ib);
      let n = 0;
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) {
            n++;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      return n ? { px: n, box: [x0, y0, x1 - x0 + 1, y1 - y0 + 1] } : { px: 0 };
    },
    [a.toString('base64'), b.toString('base64')],
  );
}

async function open({ w, h }) {
  if (S) await S.ctx.close().catch(() => {});
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: false, isMobile: false, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__faces = [];
    const real = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (buf) => {
      if (!(buf instanceof Uint32Array) || buf.length !== 1) return real(buf);
      const next = window.__faces.shift();
      if (!next) return real(buf);
      buf[0] = Math.floor(((next[0] - 0.5) / next[1]) * 0x1_0000_0000);
      return buf;
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  const external = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => /^https?:/.test(r.url()) && external.push(r.url()));
  await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  await page.mouse.move(640, 4);
  S = { ctx, page, errors, external, at: { x: 640, y: 4 }, clicks: 0, keys: 0, travel: 0, w, h };
  return { ok: true, w, h };
}

const lines = (page) => page.evaluate(() => document.body.innerText.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean));
function textDiff(a, b) {
  const count = (l) => l.reduce((m, s) => m.set(s, (m.get(s) ?? 0) + 1), new Map());
  const ca = count(a);
  const cb = count(b);
  const added = [];
  const removed = [];
  for (const [s, n] of cb) if (n > (ca.get(s) ?? 0)) added.push(s.slice(0, 160));
  for (const [s, n] of ca) if (n > (cb.get(s) ?? 0)) removed.push(s.slice(0, 160));
  return { added: added.slice(0, 30), removed: removed.slice(0, 30) };
}
const hitAt = (page, x, y) =>
  page.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return null;
      const inter = el.closest('button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="checkbox"], [role="switch"], [tabindex], label, summary');
      const d = (e) =>
        e
          ? {
              tag: e.tagName.toLowerCase(),
              cls: String(e.className?.baseVal ?? e.className ?? '').slice(0, 90),
              label: (e.getAttribute('aria-label') ?? e.innerText ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120),
              disabled: !!e.disabled || e.getAttribute('aria-disabled') === 'true',
              cursor: getComputedStyle(e).cursor,
              title: e.getAttribute('title'),
              box: (() => {
                const r = e.getBoundingClientRect();
                return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
              })(),
            }
          : null;
      return { under: d(el), control: d(inter) };
    },
    [x, y],
  );
const stage = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const t = (s) => (q(s)?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return {
      beat: q('.ev')?.getAttribute('data-beat') ?? null,
      title: t('.ev__title b'),
      total: t('.sun__total'),
      verdict: t('.verdict'),
      dice: [...document.querySelectorAll('.ev__dice .sdie')].map((d) => `${d.textContent.trim()}${d.dataset.state === 'dropped' ? 'x' : ''}`),
      tokens: Object.fromEntries([...document.querySelectorAll('.ttoken[data-token]')].map((b) => [b.dataset.token, b.dataset.used === 'true' ? 'used' : 'ready'])),
      phase: q('.table')?.getAttribute('data-phase') ?? null,
      focus: (() => {
        const a = document.activeElement;
        return a && a !== document.body ? `${a.tagName.toLowerCase()}.${String(a.className).slice(0, 40)}` : null;
      })(),
      scrollY: Math.round(scrollY),
    };
  });

async function moveTo(x, y) {
  const d = Math.hypot(x - S.at.x, y - S.at.y);
  await S.page.mouse.move(x, y, { steps: Math.max(4, Math.min(30, Math.round(d / 40))) });
  S.travel += d;
  S.at = { x, y };
  return Math.round(d);
}
const frame = (name) => path.join(outDir, name.endsWith('.png') ? name : `${name}.png`);
const log = (o) => fs.appendFileSync(logFile, JSON.stringify(o) + '\n');
const clipOf = (s) => {
  if (!s) return undefined;
  const [x, y, width, height] = s.split(',').map(Number);
  return { x, y, width, height };
};

async function click(u) {
  const page = S.page;
  const x = Number(u.get('x'));
  const y = Number(u.get('y'));
  const wait = Number(u.get('wait') ?? 1300);
  const name = u.get('name');
  const moved = await moveTo(x, y);
  await page.waitForTimeout(260);
  const idle0 = await page.screenshot();
  await page.waitForTimeout(140);
  const before = await page.screenshot();
  const idle = await diff(idle0, before);
  const hit = await hitAt(page, x, y);
  const t0 = await lines(page);
  const errs0 = S.errors.length;
  await page.mouse.down();
  await page.waitForTimeout(40);
  await page.mouse.up();
  if (u.get('dbl')) {
    await page.waitForTimeout(60);
    await page.mouse.down();
    await page.mouse.up();
    S.clicks++;
  }
  S.clicks++;
  await page.waitForTimeout(110);
  const s1 = await page.screenshot();
  await page.waitForTimeout(300);
  const s2 = await page.screenshot();
  await page.waitForTimeout(Math.max(0, wait - 450));
  const s3 = await page.screenshot();
  const t1 = await lines(page);
  const out = {
    act: 'click',
    at: [x, y],
    moved,
    hit,
    idleNoise: idle.px,
    at150ms: await diff(before, s1),
    at450ms: await diff(before, s2),
    [`at${wait}ms`]: await diff(before, s3),
    text: textDiff(t0, t1),
    stage: await stage(page),
    errors: S.errors.slice(errs0),
    totals: { clicks: S.clicks, keys: S.keys, travel: Math.round(S.travel) },
  };
  if (name) {
    fs.writeFileSync(frame(name), s3);
    if (u.get('early')) fs.writeFileSync(frame(`${name}-150ms`), s1);
    out.frame = frame(name);
  }
  log({ t: new Date().toISOString(), ...out });
  return out;
}

async function hover(u) {
  const page = S.page;
  const x = Number(u.get('x'));
  const y = Number(u.get('y'));
  const name = u.get('name');
  const before = await page.screenshot();
  const t0 = await lines(page);
  const moved = await moveTo(x, y);
  await page.waitForTimeout(Number(u.get('wait') ?? 700));
  const after = await page.screenshot();
  const t1 = await lines(page);
  const out = { act: 'hover', at: [x, y], moved, hit: await hitAt(page, x, y), change: await diff(before, after), text: textDiff(t0, t1), totals: { clicks: S.clicks, keys: S.keys, travel: Math.round(S.travel) } };
  if (name) {
    fs.writeFileSync(frame(name), after);
    out.frame = frame(name);
  }
  log({ t: new Date().toISOString(), ...out });
  return out;
}

async function drag(u) {
  const page = S.page;
  const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((k) => Number(u.get(k)));
  const name = u.get('name');
  await moveTo(x1, y1);
  await page.waitForTimeout(250);
  const before = await page.screenshot();
  const t0 = await lines(page);
  const hit = await hitAt(page, x1, y1);
  await page.mouse.down();
  await page.waitForTimeout(120);
  const mid = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  await moveTo(mid.x, mid.y);
  await page.waitForTimeout(200);
  const held = await page.screenshot();
  await moveTo(x2, y2);
  await page.waitForTimeout(250);
  const over = await hitAt(page, x2, y2);
  const heldEnd = await page.screenshot();
  await page.mouse.up();
  S.clicks++;
  await page.waitForTimeout(900);
  const after = await page.screenshot();
  const t1 = await lines(page);
  const out = { act: 'drag', from: [x1, y1], to: [x2, y2], hit, over, whileHeld: await diff(before, held), afterDrop: await diff(before, after), text: textDiff(t0, t1), stage: await stage(page), totals: { clicks: S.clicks, keys: S.keys, travel: Math.round(S.travel) } };
  if (name) {
    fs.writeFileSync(frame(`${name}-held`), heldEnd);
    fs.writeFileSync(frame(name), after);
    out.frame = frame(name);
  }
  log({ t: new Date().toISOString(), ...out });
  return out;
}

async function find(q) {
  return S.page.evaluate((q) => {
    const needle = q.toLowerCase();
    const out = [];
    const seen = new Set();
    const vis = (e) => {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) return null;
      return r;
    };
    const push = (e, why) => {
      const r = vis(e);
      if (!r || seen.has(e)) return;
      seen.add(e);
      const c = e.closest('button, a[href], input, select, textarea, [role="button"], [role="tab"], [tabindex], label, summary');
      const cx = Math.round(r.x + r.width / 2);
      const cy = Math.round(r.y + r.height / 2);
      const top = document.elementFromPoint(cx, cy);
      out.push({
        why,
        text: (e.getAttribute('aria-label') ?? e.innerText ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90),
        tag: e.tagName.toLowerCase(),
        cls: String(e.className?.baseVal ?? e.className ?? '').slice(0, 60),
        centre: [cx, cy],
        size: [Math.round(r.width), Math.round(r.height)],
        onScreen: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
        covered: top ? !(e === top || e.contains(top) || top.contains(e)) : true,
        control: c ? `${c.tagName.toLowerCase()}.${String(c.className).slice(0, 50)}${c.disabled || c.getAttribute('aria-disabled') === 'true' ? ' [disabled]' : ''}` : null,
        cursor: getComputedStyle(e).cursor,
      });
    };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.toLowerCase().includes(needle) && n.parentElement && !n.parentElement.closest('script, style')) push(n.parentElement, 'text');
    for (const e of document.querySelectorAll('[aria-label], [title], [placeholder]'))
      if ([e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('placeholder')].some((s) => s && s.toLowerCase().includes(needle))) push(e, 'label');
    return out.slice(0, 40);
  }, q);
}

async function things(clip) {
  return S.page.evaluate((c) => {
    const out = [];
    for (const e of document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [role="tab"], [tabindex]:not([tabindex="-1"]), summary')) {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      if (c && (cx < c.x || cx > c.x + c.width || cy < c.y || cy > c.y + c.height)) continue;
      if (!c && (r.bottom < 0 || r.top > innerHeight)) continue;
      out.push(
        `${Math.round(cx)},${Math.round(cy)} ${Math.round(r.width)}x${Math.round(r.height)} ${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className ?? '').split(' ').slice(0, 2).join('.')}${e.disabled || e.getAttribute('aria-disabled') === 'true' ? ' [disabled]' : ''} "${(e.getAttribute('aria-label') ?? e.innerText ?? e.value ?? '').replace(/\s+/g, ' ').trim().slice(0, 70)}"`,
      );
    }
    return out;
  }, clip ?? null);
}

const read = (req) =>
  new Promise((res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => res(Buffer.concat(chunks).toString('utf8')));
  });
const within = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms} ms`)), ms))]);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const u = url.searchParams;
  const send = (code, obj) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj, null, 1));
  };
  try {
    const body = await read(req);
    const p = url.pathname;
    if (p === '/open') return send(200, await within(open({ w: Number(u.get('w') ?? 1280), h: Number(u.get('h') ?? 1300) }), 30000));
    if (p === '/quit') {
      send(200, { ok: true });
      await browser.close().catch(() => {});
      server.close();
      process.exit(0);
    }
    if (!S) return send(409, { error: 'open first' });
    const page = S.page;
    if (p === '/look') {
      const name = u.get('name') ?? 'look';
      await page.screenshot({ path: frame(name), clip: clipOf(u.get('clip')), fullPage: !!u.get('full') });
      return send(200, { frame: frame(name), stage: await stage(page) });
    }
    if (p === '/find') return send(200, await within(find(u.get('q') ?? ''), 15000));
    if (p === '/things') return send(200, await within(things(clipOf(u.get('clip'))), 15000));
    if (p === '/click') return send(200, await within(click(u), 30000));
    if (p === '/hover') return send(200, await within(hover(u), 20000));
    if (p === '/drag') return send(200, await within(drag(u), 30000));
    if (p === '/wheel') {
      await page.mouse.wheel(0, Number(u.get('dy') ?? 300));
      await page.waitForTimeout(450);
      return send(200, { scrollY: await page.evaluate(() => Math.round(scrollY)), pageHeight: await page.evaluate(() => document.documentElement.scrollHeight) });
    }
    if (p === '/type') {
      const text = u.get('text') ?? '';
      const t0 = await lines(page);
      await page.keyboard.type(text, { delay: 40 });
      S.keys += text.length;
      await page.waitForTimeout(500);
      const out = { act: 'type', text, text2: textDiff(t0, await lines(page)), stage: await stage(page), totals: { clicks: S.clicks, keys: S.keys, travel: Math.round(S.travel) } };
      log({ t: new Date().toISOString(), ...out });
      return send(200, out);
    }
    if (p === '/key') {
      const t0 = await lines(page);
      await page.keyboard.press(u.get('k'));
      S.keys++;
      await page.waitForTimeout(600);
      const out = { act: 'key', key: u.get('k'), text: textDiff(t0, await lines(page)), stage: await stage(page), totals: { clicks: S.clicks, keys: S.keys, travel: Math.round(S.travel) } };
      log({ t: new Date().toISOString(), ...out });
      return send(200, out);
    }
    if (p === '/faces') {
      await page.evaluate((x) => (window.__faces = x), JSON.parse(body));
      return send(200, { ok: true });
    }
    if (p === '/eval') return send(200, { result: await within(page.evaluate(body), 15000) });
    if (p === '/clip') return send(200, { clipboard: await page.evaluate(() => navigator.clipboard.readText()).catch((e) => `unreadable: ${e.message}`) });
    if (p === '/count') {
      const out = { clicks: S.clicks, keys: S.keys, travel: Math.round(S.travel), errors: S.errors, external: S.external };
      if (u.get('reset')) {
        S.clicks = 0;
        S.keys = 0;
        S.travel = 0;
      }
      return send(200, out);
    }
    send(404, { error: 'unknown' });
  } catch (e) {
    send(500, { error: String(e?.message ?? e), stack: String(e?.stack ?? '').split('\n').slice(0, 5).join('\n') });
  }
});
server.listen(5261, '127.0.0.1', () => console.log(`hands driver on 127.0.0.1:5261 -> ${file}`));
