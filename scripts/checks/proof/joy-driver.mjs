// A small local driver for the "is it a joy?" review: keeps headless pages open so a session can be
// played step by step the way a person plays (each step sees what the last one left).
// Listens on 127.0.0.1:5225 only. Headless; opens dist-single/index.html from disk.
//
//   node scripts/checks/proof/joy-driver.mjs            start
//   POST /open?name=a&w=1280&h=1300&theme=paper          a fresh browser context
//   POST /run?name=a      body: the body of an async function (page, lib, ctx, S) => ...; returns JSON
//   POST /close?name=a
//   POST /quit
import http from 'node:http';
import * as lib from './joy-lib.mjs';

const browser = await lib.launch();
const sessions = new Map();
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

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
      const s = await lib.open(browser, { w: Number(u.searchParams.get('w') ?? 1280), h: Number(u.searchParams.get('h') ?? 1300), theme: u.searchParams.get('theme') ?? 'paper', touch: u.searchParams.get('touch') === '1' });
      s.S = {};
      sessions.set(name, s);
      return send(200, { ok: true, name });
    }
    if (u.pathname === '/run') {
      const s = sessions.get(name);
      if (!s) return send(404, { error: `no session ${name}` });
      const body = await read(req);
      const fn = new AsyncFunction('page', 'lib', 'ctx', 'S', body);
      const before = s.errors.length;
      const result = await fn(s.page, lib, s.ctx, s.S);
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
server.listen(5225, '127.0.0.1', () => console.log('joy driver on 127.0.0.1:5225'));
