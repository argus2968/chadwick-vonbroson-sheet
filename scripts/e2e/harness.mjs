import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { access, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const REPO_ROOT = path.resolve(__dirname, '../..');
export const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR || path.join(os.tmpdir(), 'chadwick-v2-e2e-screenshots');

export function resolveChromeExecutablePath() {
  for (const envVar of [process.env.PLAYWRIGHT_CHROME_PATH, process.env.CHROME_EXECUTABLE]) {
    const trimmed = envVar?.trim();
    if (trimmed && existsSync(trimmed)) {
      return trimmed;
    }
  }

  const candidates = [];
  if (process.platform === 'win32') {
    const pf = process.env.PROGRAMFILES;
    const pf86 = process.env['PROGRAMFILES(X86)'];
    const localAppData = process.env.LOCALAPPDATA;
    if (pf) candidates.push(path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    if (pf86) candidates.push(path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    if (localAppData) candidates.push(path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    if (pf86) candidates.push(path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      path.join(os.homedir(), 'Applications', 'Google Chrome.app', 'Contents/MacOS/Google Chrome'),
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser'
    );
  }

  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export const CHROME_PATH = resolveChromeExecutablePath();

export const CHROME_WEBGL_ARGS = Object.freeze([
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-webgl',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
]);

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function raceWithTimeout(promise, ms, onTimeout) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((resolve, reject) => {
        timer = setTimeout(() => {
          try {
            resolve(typeof onTimeout === 'function' ? onTimeout() : onTimeout);
          } catch (err) {
            reject(err);
          }
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function fileExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDir(dirPath) {
  await mkdir(dirPath, { recursive: true });
  return dirPath;
}

export async function createTempDir(prefix = 'chadwick-e2e-') {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function withTempDir(prefixOrFn, maybeFn) {
  const prefix = typeof prefixOrFn === 'function' ? 'chadwick-e2e-' : prefixOrFn;
  const fn = typeof prefixOrFn === 'function' ? prefixOrFn : maybeFn;
  assert.equal(typeof fn, 'function', 'withTempDir requires a callback function');
  const tmpDir = await createTempDir(prefix);
  try {
    return await fn(tmpDir);
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err && err.code === 'EPERM') return true;
    return false;
  }
}

export function estimateTokens(text) {
  return Math.ceil(String(text ?? '').length / 4);
}

export function mergeNodeOptions(existing) {
  const flag = '--no-warnings=ExperimentalWarning';
  const cur = String(existing ?? '').trim();
  if (!cur) return flag;
  if (cur.includes(flag)) return cur;
  return `${cur} ${flag}`;
}

export function runExecFile(cmd, args = [], opts = {}) {
  const { cwd = REPO_ROOT, env = process.env, timeoutMs = 30_000 } = opts;
  return new Promise((resolve) => {
    const start = Date.now();
    execFile(
      cmd,
      args,
      {
        cwd,
        env: { ...env, NODE_OPTIONS: mergeNodeOptions(env.NODE_OPTIONS) },
        timeout: timeoutMs,
        maxBuffer: 16 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        const exitCode =
          error && typeof error.code === 'number'
            ? error.code
            : error
              ? 1
              : 0;
        resolve({
          exitCode,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
          durationMs: Date.now() - start,
          error: error ?? null,
        });
      }
    );
  });
}

// ---------------------------------------------------------------------------
// Suite Registry Helper
// ---------------------------------------------------------------------------

export function defineSuite(meta, tests) {
  assert.ok(meta && typeof meta.id === 'string' && meta.id.length > 0, 'Suite requires id');
  assert.ok([1, 2, 3, 4].includes(meta.tier), `Suite ${meta.id} requires tier 1..4`);
  assert.ok(Array.isArray(tests) && tests.length > 0, `Suite ${meta.id} requires >= 1 test`);
  const seen = new Set();
  const normalized = tests.map((t) => {
    assert.ok(t && typeof t.id === 'string' && t.id.length > 0, `Test in ${meta.id} missing id`);
    assert.ok(typeof t.name === 'string' && t.name.length > 0, `Test ${t.id} missing name`);
    assert.ok(typeof t.fn === 'function', `Test ${t.id} missing fn`);
    assert.ok(!seen.has(t.id), `Duplicate test id ${t.id} in suite ${meta.id}`);
    seen.add(t.id);
    return {
      id: t.id,
      name: t.name,
      area: t.area ?? meta.area ?? 'General',
      features: Array.isArray(t.features) ? t.features : [],
      timeoutMs: t.timeoutMs ?? 90_000,
      fn: t.fn,
    };
  });
  return {
    id: meta.id,
    tier: meta.tier,
    area: meta.area ?? 'General',
    title: meta.title ?? meta.id,
    tests: normalized,
  };
}

// ---------------------------------------------------------------------------
// Envelope Normalizers (tolerate minor REST wrapper shapes without relaxing semantics)
// ---------------------------------------------------------------------------

export function unwrapList(body, candidateKeys = ['items', 'campaigns', 'heroes', 'hits', 'entries']) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === 'object') {
    for (const key of candidateKeys) {
      if (Array.isArray(body[key])) return body[key];
    }
    if (body.data && typeof body.data === 'object') {
      for (const key of candidateKeys) {
        if (Array.isArray(body.data[key])) return body.data[key];
      }
    }
  }
  return [];
}

export function unwrapCampaign(body) {
  if (!body || typeof body !== 'object') return null;
  if (body.campaign && typeof body.campaign === 'object') return body.campaign;
  if (body.data?.campaign && typeof body.data.campaign === 'object') return body.data.campaign;
  if (body.schemaVersion === 4 || (body.id && body.party && body.scenes)) return body;
  return null;
}

export function unwrapHero(body) {
  if (!body || typeof body !== 'object') return null;
  if (body.hero && typeof body.hero === 'object') return body.hero;
  if (body.character && typeof body.character === 'object') return body.character;
  if (body.data?.hero && typeof body.data.hero === 'object') return body.data.hero;
  if (body.id && (body.name || body.identity || body.abilities)) return body;
  return null;
}

export function unwrapHits(body) {
  return unwrapList(body, ['hits', 'results', 'entries', 'items']);
}

export function unwrapRoom(body) {
  if (!body || typeof body !== 'object') return null;
  if (body.room && typeof body.room === 'object') return body.room;
  if (body.roomCode) return body;
  return null;
}

export function unwrapToolJson(callResult) {
  assert.ok(callResult && typeof callResult === 'object', 'MCP tool call result must be an object');
  const content = Array.isArray(callResult.content) ? callResult.content : [];
  const textParts = content
    .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text);
  const rawText = textParts.join('\n');
  let parsed = null;
  if (callResult.structuredContent && typeof callResult.structuredContent === 'object') {
    parsed = callResult.structuredContent;
  } else if (rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }
  return {
    isError: Boolean(callResult.isError),
    text: rawText,
    json: parsed,
    tokens: estimateTokens(rawText || JSON.stringify(parsed ?? '')),
    raw: callResult,
  };
}

export async function callToolOk(client, name, args = {}, label = name, reqTimeoutMs) {
  const raw =
    reqTimeoutMs !== undefined
      ? await client.callTool(name, args, reqTimeoutMs)
      : await client.callTool(name, args);
  const res = unwrapToolJson(raw);
  assert.equal(
    res.isError,
    false,
    `[${label}] MCP tool "${name}" unexpectedly failed: ${res.text || JSON.stringify(res.raw)}`
  );
  return res;
}

/**
 * Reads persisted Schema v4 campaign records directly from browser IndexedDB (`chadwick_v2_table` / `campaigns`)
 * and optionally triggers a real UI `.campaign.json` download if `[data-testid="export-campaign-btn"]` is visible.
 * Proves 100% browser-originated IndexedDB data with ZERO SQLite-to-SQLite simulation.
 */
export async function extractSoloBundleFromIndexedDb(page) {
  const idbDump = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = window.indexedDB.open('chadwick_v2_table');
        req.onerror = () =>
          reject(new Error(`Failed to open IndexedDB "chadwick_v2_table": ${req.error?.message ?? 'unknown'}`));
        req.onsuccess = () => {
          const db = req.result;
          try {
            const storeNames = Array.from(db.objectStoreNames);
            if (!storeNames.includes('campaigns')) {
              db.close();
              reject(
                new Error(
                  `IndexedDB "chadwick_v2_table" missing "campaigns" object store; found: ${JSON.stringify(storeNames)}`
                )
              );
              return;
            }
            const tx = db.transaction('campaigns', 'readonly');
            const getAllReq = tx.objectStore('campaigns').getAll();
            getAllReq.onerror = () => {
              db.close();
              reject(new Error(`IndexedDB campaigns.getAll() failed: ${getAllReq.error?.message ?? 'unknown'}`));
            };
            getAllReq.onsuccess = () => {
              const records = Array.isArray(getAllReq.result) ? getAllReq.result : [];
              db.close();
              resolve({ storeNames, records });
            };
          } catch (err) {
            db.close();
            reject(err);
          }
        };
      })
  );

  assert.ok(
    idbDump.records.length >= 1,
    `Expected >= 1 persisted campaign record in browser IndexedDB "chadwick_v2_table/campaigns", got 0 (stores: ${JSON.stringify(idbDump.storeNames)})`
  );

  const normalizeRecord = (rec) => {
    if (!rec || typeof rec !== 'object') return null;
    if (rec.schemaVersion === 4 && rec.party && rec.scenes) return rec;
    if (rec.campaign && typeof rec.campaign === 'object') return rec.campaign;
    if (rec.data && typeof rec.data === 'object') return rec.data;
    if (typeof rec.json === 'string') return JSON.parse(rec.json);
    if (typeof rec.payload === 'string') return JSON.parse(rec.payload);
    return null;
  };

  const idbCampaign = idbDump.records.map(normalizeRecord).find((c) => c && c.schemaVersion === 4);
  assert.ok(
    idbCampaign && idbCampaign.id && idbCampaign.party,
    `IndexedDB "campaigns" store did not contain a valid Schema v4 Campaign: ${JSON.stringify(idbDump.records).slice(0, 400)}`
  );

  // If the UI exposes a real 1-click `.campaign.json` export button, exercise the actual download flow too
  const exportBtn = page.getByTestId('export-campaign-btn');
  if ((await exportBtn.count()) > 0 && (await exportBtn.first().isVisible())) {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 5000 }),
      exportBtn.first().click(),
    ]);
    const dlPath = await download.path();
    assert.ok(dlPath, 'UI export-campaign-btn download path was null');
    const parsedBundle = JSON.parse(await readFile(dlPath, 'utf8'));
    return {
      source: 'ui-download+indexeddb',
      idbCampaign,
      bundle: parsedBundle,
    };
  }

  return {
    source: 'indexeddb-direct',
    idbCampaign,
    bundle: {
      kind: 'chadwick-campaign-bundle',
      schemaVersion: 4,
      exportedAt: Date.now(),
      campaign: idbCampaign,
    },
  };
}

// ---------------------------------------------------------------------------
// Playwright Loader & Chrome 158 SwiftShader WebGL2 Helpers
// ---------------------------------------------------------------------------

let cachedPlaywright = null;

export async function loadPlaywright() {
  if (cachedPlaywright) return cachedPlaywright;
  try {
    const mod = await import('playwright');
    const pw = mod.chromium ? mod : mod.default;
    if (pw?.chromium) {
      cachedPlaywright = pw;
      return pw;
    }
  } catch {
    // Fallback to CJS resolution below
  }
  const req = createRequire(import.meta.url);
  const mod = req(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
  const pw = mod?.chromium ? mod : mod?.default;
  assert.ok(pw?.chromium, 'Failed to load Playwright chromium launcher from "playwright"');
  cachedPlaywright = pw;
  return pw;
}

export async function launchWebGlBrowser(opts = {}) {
  const pw = await loadPlaywright();
  const {
    headless = true,
    executablePath = resolveChromeExecutablePath(),
    extraArgs = [],
    slowMo = 0,
  } = opts;
  return pw.chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless,
    slowMo,
    args: [...CHROME_WEBGL_ARGS, ...extraArgs],
  });
}

export async function createAuditedPage(browser, opts = {}) {
  const {
    viewport = { width: 1440, height: 900 },
    isMobile = false,
    hasTouch = false,
    deviceScaleFactor = 1,
    reducedMotion = 'no-preference',
    extraHTTPHeaders,
    initScript,
  } = opts;

  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch,
    deviceScaleFactor,
    reducedMotion,
    extraHTTPHeaders,
  });

  if (initScript) {
    await context.addInitScript(initScript);
  }

  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const webglErrors = [];

  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (type === 'error') {
      consoleErrors.push(text);
    }
    if (/webgl|shader|glsl|invalid_operation|framebuffer/i.test(text) && (type === 'error' || type === 'warning')) {
      if (/error|fail|compile|link|lost/i.test(text)) {
        webglErrors.push(text);
      }
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err?.stack || err?.message || String(err));
  });

  return {
    context,
    page,
    consoleErrors,
    pageErrors,
    webglErrors,
    get errors() {
      return [...consoleErrors, ...pageErrors, ...webglErrors];
    },
    clearErrors() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      webglErrors.length = 0;
    },
    assertNoErrors(label = 'page') {
      assert.equal(
        pageErrors.length,
        0,
        `[${label}] Uncaught pageerror(s):\n${pageErrors.join('\n')}`
      );
      assert.equal(
        consoleErrors.length,
        0,
        `[${label}] Console error(s):\n${consoleErrors.join('\n')}`
      );
      assert.equal(
        webglErrors.length,
        0,
        `[${label}] WebGL shader/context error(s):\n${webglErrors.join('\n')}`
      );
    },
    async close() {
      await context.close().catch(() => {});
    },
  };
}

export async function withBrowser(optsOrFn, maybeFn) {
  const opts = typeof optsOrFn === 'function' ? {} : optsOrFn;
  const fn = typeof optsOrFn === 'function' ? optsOrFn : maybeFn;
  const browser = await launchWebGlBrowser(opts);
  try {
    return await fn(browser);
  } finally {
    await browser.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Deterministic Mock `cloudflared` Binary Generator
// ---------------------------------------------------------------------------

export async function createMockCloudflared(tmpDir, opts = {}) {
  const {
    url = 'https://e2e-mock-table.trycloudflare.com',
    exitCode = null,
    delayMs = 80,
    filename = 'mock-cloudflared.mjs',
  } = opts;

  await ensureDir(tmpDir);
  const scriptPath = path.join(tmpDir, filename);
  const metaPath = path.join(tmpDir, `${filename}.meta.json`);

  const script = `#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
const metaPath = ${JSON.stringify(metaPath)};
const url = ${JSON.stringify(url)};
const exitCode = ${JSON.stringify(exitCode)};
const delayMs = ${JSON.stringify(delayMs)};
const meta = {
  pid: process.pid,
  argv: process.argv.slice(2),
  startedAt: Date.now(),
  url,
};
writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
setTimeout(() => {
  if (typeof exitCode === 'number') {
    process.stderr.write('ERR mock cloudflared forced exit ' + exitCode + '\\n');
    process.exit(exitCode);
    return;
  }
  process.stderr.write('INF +--------------------------------------------------------------------------------------------+\\n');
  process.stderr.write('INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |\\n');
  process.stderr.write('INF |  ' + url + '                                                        |\\n');
  process.stderr.write('INF +--------------------------------------------------------------------------------------------+\\n');
}, delayMs);
const timer = setInterval(() => {}, 60_000);
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(timer);
  process.exit(0);
}
process.stdin.resume();
process.stdin.on('end', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('SIGBREAK', shutdown);
`;

  await writeFile(scriptPath, script, 'utf8');
  await chmod(scriptPath, 0o755).catch(() => {});

  let binPath = scriptPath;
  if (process.platform === 'win32') {
    const cmdFilename = /\.mjs$/i.test(filename)
      ? filename.replace(/\.mjs$/i, '.cmd')
      : `${filename}.cmd`;
    const cmdPath = path.join(tmpDir, cmdFilename);
    const cmdWrapper = `@echo off\r\n"${process.execPath}" "%~dp0${filename}" %*\r\n`;
    await writeFile(cmdPath, cmdWrapper, 'utf8');
    binPath = cmdPath;
  }

  return {
    binPath,
    scriptPath,
    metaPath,
    url,
    async readMeta(timeoutMs = 5000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await fileExists(metaPath)) {
          const text = await readFile(metaPath, 'utf8');
          if (text.trim()) return JSON.parse(text);
        }
        await sleep(50);
      }
      throw new Error(`Mock cloudflared metadata file was not created at ${metaPath}`);
    },
  };
}

// ---------------------------------------------------------------------------
// Authoritative Server Launcher (`packages/server`)
// ---------------------------------------------------------------------------

const PORT_REGEX_BASE =
  /(?:https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]):|"port"\s*:\s*|listening\s+(?:on|at)\s+.*?:)(\d{2,5})/i;
const PORT_REGEX_DELIM =
  /(?:https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]):|"port"\s*:\s*|listening\s+(?:on|at)\s+.*?:)(\d{2,5})(?=[^0-9])/i;

function resolveTsxImportSpecifier() {
  try {
    return import.meta.resolve('tsx');
  } catch {
    return 'tsx';
  }
}

function signalChild(child, signal, killGroup = false) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    if (killGroup || signal === 'SIGKILL') {
      try {
        execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
      } catch {
        // Ignore taskkill errors if process already exited
      }
    }
    try {
      child.kill(signal);
    } catch {
      // Ignore ESRCH if process already exited
    }
    return;
  }
  if (killGroup) {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // Fall through to direct child.kill if process group already exited
    }
  }
  try {
    child.kill(signal);
  } catch {
    // Ignore ESRCH if process already exited
  }
}

function extractPort(text, requireDelimiter = true) {
  const m = text.match(requireDelimiter ? PORT_REGEX_DELIM : PORT_REGEX_BASE);
  if (!m) return null;
  const candidate = Number(m[1]);
  return candidate > 0 && candidate < 65536 ? candidate : null;
}

export async function startServer(opts = {}) {
  const {
    dbPath: providedDbPath = null,
    cloudflaredBin = '/nonexistent/cloudflared-e2e-missing',
    port: requestedPort = 0,
    extraEnv = {},
    startupTimeoutMs = 20_000,
  } = opts;

  const ownsTmpDir = !providedDbPath;
  const tmpDir = providedDbPath ? path.dirname(providedDbPath) : await createTempDir('chadwick-srv-');
  await ensureDir(tmpDir);
  const dbPath = providedDbPath || path.join(tmpDir, 'table.sqlite');

  const distCli = path.join(REPO_ROOT, 'packages/server/dist/cli.js');
  const srcCli = path.join(REPO_ROOT, 'packages/server/src/cli.ts');

  const useDist = await fileExists(distCli);
  const cmd = process.execPath;
  const args = useDist
    ? ['--no-warnings=ExperimentalWarning', distCli]
    : ['--no-warnings=ExperimentalWarning', '--import', resolveTsxImportSpecifier(), srcCli];

  const env = {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(requestedPort),
    DB_PATH: dbPath,
    SQLITE_PATH: dbPath,
    CLOUDFLARED_BIN: cloudflaredBin,
    NODE_OPTIONS: mergeNodeOptions(process.env.NODE_OPTIONS),
    ...extraEnv,
  };

  const child = spawn(cmd, args, {
    cwd: REPO_ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    windowsHide: true,
  });

  const stdoutChunks = [];
  const stderrChunks = [];
  let boundPort = requestedPort > 0 ? Number(requestedPort) : null;
  let spawnError = null;
  let exitedEarly = null;

  child.stdout.on('data', (chunk) => {
    stdoutChunks.push(chunk.toString('utf8'));
    if (!boundPort) {
      boundPort = extractPort(stdoutChunks.join(''), true);
    }
  });

  child.stderr.on('data', (chunk) => {
    stderrChunks.push(chunk.toString('utf8'));
    if (!boundPort) {
      boundPort = extractPort(stderrChunks.join(''), true);
    }
  });

  const exitPromise = new Promise((resolve) => {
    let settled = false;
    const done = (info) => {
      if (settled) return;
      settled = true;
      resolve(info);
    };
    child.once('exit', (code, signal) => {
      exitedEarly = { code, signal };
      done(exitedEarly);
    });
    child.on('error', (err) => {
      spawnError = err;
      exitedEarly = exitedEarly ?? { code: null, signal: null, error: err };
      done(exitedEarly);
    });
  });

  const getLogs = () => ({
    stdout: stdoutChunks.join(''),
    stderr: stderrChunks.join(''),
  });

  async function killChild() {
    if (!spawnError && !exitedEarly && child.exitCode === null && child.signalCode === null && child.pid) {
      // Send SIGTERM strictly to child.pid (NOT process group) so T2-F8 genuinely
      // verifies that the server's own SIGTERM handler cleans up child cloudflared PIDs.
      signalChild(child, 'SIGTERM', false);
      const winner = await raceWithTimeout(exitPromise.then(() => 'exited'), 4000, 'timeout');
      if (winner === 'timeout' && child.exitCode === null && child.signalCode === null) {
        // Hard-kill fallback kills the entire POSIX process group to guarantee 0 orphans.
        signalChild(child, 'SIGKILL', true);
        await raceWithTimeout(exitPromise, 2000, null);
      }
    }
  }

  // Wait for bound port + /api/health returning 200 { ok: true }
  const deadline = Date.now() + startupTimeoutMs;
  let lastHealthErr = 'Server has not logged a bound port yet';
  let ready = false;
  let lastChunkCount = 0;

  while (Date.now() < deadline) {
    if (spawnError) {
      const logs = getLogs();
      if (ownsTmpDir) await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      throw new Error(
        `Server failed to spawn (${cmd} ${args.join(' ')}): ${spawnError.message}\n` +
          `STDOUT:\n${logs.stdout}\nSTDERR:\n${logs.stderr}`
      );
    }
    if (exitedEarly) {
      const logs = getLogs();
      if (ownsTmpDir) await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      throw new Error(
        `Server exited prematurely (code=${exitedEarly.code}, signal=${exitedEarly.signal}).\n` +
          `STDOUT:\n${logs.stdout}\nSTDERR:\n${logs.stderr}`
      );
    }
    if (!boundPort) {
      const stdoutAll = stdoutChunks.join('');
      const stderrAll = stderrChunks.join('');
      boundPort = extractPort(stdoutAll, true) ?? extractPort(stderrAll, true);
      const curChunkCount = stdoutChunks.length + stderrChunks.length;
      if (!boundPort && curChunkCount > 0 && curChunkCount === lastChunkCount) {
        // Stability-guarded fallback for servers emitting a port without trailing newline
        boundPort = extractPort(stdoutAll, false) ?? extractPort(stderrAll, false);
      }
      lastChunkCount = curChunkCount;
    }
    if (boundPort) {
      try {
        const res = await fetch(`http://127.0.0.1:${boundPort}/api/health`, {
          signal: AbortSignal.timeout(1500),
        });
        if (res.status === 200) {
          const json = await res.json().catch(() => null);
          if (json && json.ok === true) {
            ready = true;
            break;
          }
          lastHealthErr = `Health returned 200 but invalid JSON: ${JSON.stringify(json)}`;
        } else {
          lastHealthErr = `Health returned HTTP ${res.status}`;
        }
      } catch (err) {
        lastHealthErr = err?.message || String(err);
      }
    }
    await sleep(100);
  }

  if (!ready) {
    await killChild();
    const logs = getLogs();
    if (ownsTmpDir) await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw new Error(
      `Server failed to become ready within ${startupTimeoutMs}ms (boundPort=${boundPort}; lastErr=${lastHealthErr}).\n` +
        `STDOUT:\n${logs.stdout}\nSTDERR:\n${logs.stderr}`
    );
  }

  const baseUrl = `http://127.0.0.1:${boundPort}`;
  const wsBaseUrl = `ws://127.0.0.1:${boundPort}`;

  async function fetchRaw(urlPath, init = {}) {
    const target = urlPath.startsWith('http') ? urlPath : `${baseUrl}${urlPath}`;
    return fetch(target, {
      signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
      ...init,
    });
  }

  async function request(urlPath, init = {}) {
    const headers = { ...(init.headers ?? {}) };
    let body = init.body;
    if (body !== undefined && typeof body === 'object' && !(body instanceof Uint8Array)) {
      if (!headers['content-type'] && !headers['Content-Type']) {
        headers['content-type'] = 'application/json';
      }
      body = JSON.stringify(body);
    }
    const res = await fetchRaw(urlPath, { ...init, headers, body });
    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    let json = null;
    if (contentType.includes('application/json') || text.trim().startsWith('{') || text.trim().startsWith('[')) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return {
      status: res.status,
      ok: res.ok,
      headers: res.headers,
      contentType,
      text,
      json,
    };
  }

  return {
    baseUrl,
    wsBaseUrl,
    port: boundPort,
    dbPath,
    tmpDir,
    pid: child.pid,
    get stdout() {
      return stdoutChunks.join('');
    },
    get stderr() {
      return stderrChunks.join('');
    },
    getLogs,
    fetchRaw,
    request,
    async stop({ keepDb = false } = {}) {
      await killChild();
      if (ownsTmpDir && !keepDb) {
        await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    },
  };
}

export async function withLiveServer(optsOrFn, maybeFn) {
  const opts = typeof optsOrFn === 'function' ? {} : optsOrFn;
  const fn = typeof optsOrFn === 'function' ? optsOrFn : maybeFn;
  const server = await startServer(opts);
  try {
    return await fn(server);
  } finally {
    await server.stop();
  }
}

// ---------------------------------------------------------------------------
// Demo & Room Session Bootstrap Helpers
// ---------------------------------------------------------------------------

export async function joinHeroSeat(server, roomCode, payload) {
  const res = await server.request(`/api/rooms/${encodeURIComponent(roomCode)}/join`, {
    method: 'POST',
    body: payload,
  });
  assert.ok(
    res.status === 200 || res.status === 201,
    `Expected POST /api/rooms/${roomCode}/join 200/201, got ${res.status}: ${res.text}`
  );
  assert.ok(res.json && typeof res.json === 'object', `Join response not JSON: ${res.text}`);
  const seatCode = res.json.seatCode ?? res.json.token;
  assert.ok(typeof seatCode === 'string' && seatCode.length > 0, `Join missing seatCode: ${res.text}`);
  return {
    seatCode,
    heroId: res.json.heroId ?? payload.heroId ?? null,
    wsUrl:
      res.json.wsUrl ||
      `${server.wsBaseUrl}/ws?room=${encodeURIComponent(roomCode)}&token=${encodeURIComponent(seatCode)}${
        res.json.heroId || payload.heroId
          ? `&heroId=${encodeURIComponent(res.json.heroId ?? payload.heroId)}`
          : ''
      }`,
    raw: res.json,
  };
}

export async function createDemoSession(server, { name, joinHeroCount = 2 } = {}) {
  const demoRes = await server.request('/api/campaigns/demo', {
    method: 'POST',
    body: name ? { name } : {},
  });
  assert.ok(
    demoRes.status === 200 || demoRes.status === 201,
    `POST /api/campaigns/demo failed (${demoRes.status}): ${demoRes.text}`
  );
  const campaign = unwrapCampaign(demoRes.json);
  assert.ok(campaign && campaign.id, `POST /api/campaigns/demo returned invalid campaign: ${demoRes.text}`);

  let room = unwrapRoom(demoRes.json);
  if (!room || !room.gmToken || !room.mcpBearerToken) {
    const roomRes = await server.request('/api/rooms', {
      method: 'POST',
      body: { campaignId: campaign.id },
    });
    assert.ok(
      roomRes.status === 200 || roomRes.status === 201,
      `POST /api/rooms failed (${roomRes.status}): ${roomRes.text}`
    );
    room = unwrapRoom(roomRes.json) ?? roomRes.json;
  }

  assert.ok(room?.roomCode, `Room missing roomCode: ${JSON.stringify(room)}`);
  assert.ok(room?.gmToken, `Room missing gmToken: ${JSON.stringify(room)}`);
  assert.ok(room?.mcpBearerToken, `Room missing mcpBearerToken: ${JSON.stringify(room)}`);

  const partyEntries = Object.entries(campaign.party ?? {});
  const heroes = partyEntries.map(([id, h]) => ({ id, ...h }));
  const heroIds = partyEntries.map(([id]) => id);

  const seats = {};
  const count = Math.min(joinHeroCount, heroIds.length);
  for (let i = 0; i < count; i++) {
    const hid = heroIds[i];
    seats[hid] = await joinHeroSeat(server, room.roomCode, {
      playerName: `Player ${i + 1}`,
      heroId: hid,
    });
  }

  return {
    campaign,
    campaignId: campaign.id,
    room,
    roomCode: room.roomCode,
    gmToken: room.gmToken,
    mcpBearerToken: room.mcpBearerToken,
    inviteUrl: room.inviteUrl || `${server.baseUrl}/join/${room.roomCode}`,
    qrSvg: room.qrSvg || '',
    gmWsUrl: `${server.wsBaseUrl}/ws?room=${encodeURIComponent(room.roomCode)}&token=${encodeURIComponent(room.gmToken)}`,
    heroes,
    heroIds,
    seats,
  };
}

// ---------------------------------------------------------------------------
// Raw WebSocket Frame Sniffer (Node 22 Built-in globalThis.WebSocket)
// ---------------------------------------------------------------------------

function decodeWsMessageData(data) {
  if (typeof data === 'string') return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8');
  }
  return String(data ?? '');
}

export async function createWsSniffer(wsUrl, { timeoutMs = 10_000, allowReject = false } = {}) {
  assert.equal(typeof globalThis.WebSocket, 'function', 'Node 22 globalThis.WebSocket is required');

  const rawFrames = [];
  const frames = [];
  const waiters = [];
  let closedInfo = null;
  let openResolved = false;

  const ws = new globalThis.WebSocket(wsUrl);
  ws.binaryType = 'arraybuffer';

  function rejectAllWaiters(message) {
    while (waiters.length > 0) {
      const w = waiters.shift();
      clearTimeout(w.timer);
      w.reject(new Error(message));
    }
  }

  const closePromise = new Promise((resolve) => {
    ws.addEventListener('close', (ev) => {
      closedInfo = { code: ev.code, reason: ev.reason, wasClean: ev.wasClean };
      resolve(closedInfo);
      rejectAllWaiters(`WebSocket closed (code=${ev.code}, reason=${ev.reason}) while waiting for frame`);
    });
  });

  ws.addEventListener('message', (ev) => {
    const raw = decodeWsMessageData(ev.data);
    rawFrames.push(raw);
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { _raw: raw };
    }
    const frameIdx = frames.length;
    frames.push(parsed);

    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      if (frameIdx >= w.fromIndex && w.predicate(parsed, raw)) {
        waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve({ frame: parsed, raw, index: frameIdx });
      }
    }
  });

  const opened = await new Promise((resolve, reject) => {
    let settled = false;
    const settle = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(val);
    };

    const timer = setTimeout(() => {
      // IMPORTANT (Node 22 undici WebSocket): settle BEFORE ws.close() because
      // ws.close() synchronously dispatches an 'error' event on CONNECTING sockets.
      settle(reject, new Error(`WebSocket open timed out after ${timeoutMs}ms: ${wsUrl}`));
      try {
        ws.close();
      } catch {
        // ignore close error on connecting socket
      }
    }, timeoutMs);

    ws.addEventListener('open', () => {
      openResolved = true;
      settle(resolve, { opened: true });
    });

    ws.addEventListener('error', (err) => {
      if (allowReject) {
        settle(resolve, { opened: false, error: err?.message || 'WebSocket error' });
      } else if (!openResolved) {
        settle(reject, new Error(`WebSocket connection failed for ${wsUrl}: ${err?.message || 'error'}`));
      }
    });

    ws.addEventListener('close', (ev) => {
      if (!openResolved) {
        if (allowReject) {
          settle(resolve, { opened: false, code: ev.code, reason: ev.reason });
        } else {
          settle(reject, new Error(`WebSocket closed before opening (code=${ev.code}, reason=${ev.reason}): ${wsUrl}`));
        }
      }
    });
  });

  function send(obj) {
    assert.equal(ws.readyState, globalThis.WebSocket.OPEN, 'Cannot send on non-OPEN WebSocket');
    ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
  }

  function mark() {
    return frames.length;
  }

  function waitForFrame(predicate, waitMs = 10_000, fromIndex = 0) {
    const start = Number.isInteger(fromIndex) && fromIndex > 0 ? fromIndex : 0;
    for (let i = start; i < frames.length; i++) {
      if (predicate(frames[i], rawFrames[i])) {
        return Promise.resolve({ frame: frames[i], raw: rawFrames[i], index: i });
      }
    }
    if (closedInfo) {
      return Promise.reject(new Error(`WebSocket already closed (code=${closedInfo.code})`));
    }
    return new Promise((resolve, reject) => {
      const entry = {
        fromIndex: start,
        predicate,
        resolve,
        reject,
        timer: setTimeout(() => {
          const idx = waiters.indexOf(entry);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(
            new Error(
              `Timed out after ${waitMs}ms waiting for WS frame (fromIndex=${start}, totalFrames=${frames.length}). ` +
                `Seen types since #${start}: [${frames
                  .slice(start)
                  .map((f) => f?.type)
                  .join(', ')}]`
            )
          );
        }, waitMs),
      };
      waiters.push(entry);
    });
  }

  function waitForNextFrame(predicate, waitMs = 10_000) {
    return waitForFrame(predicate, waitMs, frames.length);
  }

  function rawText() {
    return rawFrames.join('\n');
  }

  function assertNoCanaries(canaries, label = 'ws') {
    assert.ok(
      Array.isArray(canaries) && canaries.length > 0,
      `[${label}] assertNoCanaries requires a non-empty array of canary strings`
    );
    const joined = rawText();
    for (const canary of canaries) {
      assert.ok(
        typeof canary === 'string' && canary.length > 0,
        `[${label}] Invalid canary (${typeof canary}: ${JSON.stringify(canary)}) — must be a non-empty string`
      );
      assert.equal(
        joined.includes(canary),
        false,
        `[${label}] WIRE SECURITY LEAK DETECTED! Raw WebSocket stream contained forbidden canary: "${canary}"`
      );
    }
  }

  async function close() {
    if (ws.readyState === globalThis.WebSocket.OPEN || ws.readyState === globalThis.WebSocket.CONNECTING) {
      ws.close();
      await raceWithTimeout(closePromise, 2000, null);
    }
    rejectAllWaiters('WebSocket sniffer closed while waiting for frame');
  }

  return {
    ws,
    opened: opened.opened,
    openResult: opened,
    rawFrames,
    frames,
    send,
    mark,
    waitForFrame,
    waitForNextFrame,
    waitForStateFull: (ms = 10_000) => waitForFrame((f) => f?.type === 'state:full', ms),
    waitForClose: (ms = 5_000) => raceWithTimeout(closePromise, ms, () => closedInfo),
    rawText,
    assertNoCanaries,
    getClosed: () => closedInfo,
    close,
  };
}

// ---------------------------------------------------------------------------
// MCP `stdio` JSON-RPC 2.0 Client (Newline-Delimited Framing per SDK v1.32.2)
// ---------------------------------------------------------------------------

export async function createStdioMcpClient(opts = {}) {
  const {
    serverUrl = null,
    mcpToken = null,
    dbPath = null,
    extraEnv = {},
    timeoutMs = 15_000,
    autoInitialize = true,
  } = opts;

  const distStdio = path.join(REPO_ROOT, 'packages/mcp/dist/stdio.js');
  const srcStdio = path.join(REPO_ROOT, 'packages/mcp/src/stdio.ts');
  const useDist = await fileExists(distStdio);

  const cliArgs = [];
  if (serverUrl) cliArgs.push('--server-url', serverUrl);
  if (mcpToken) cliArgs.push('--token', mcpToken);

  const cmd = process.execPath;
  const args = useDist
    ? ['--no-warnings=ExperimentalWarning', distStdio, ...cliArgs]
    : ['--no-warnings=ExperimentalWarning', '--import', resolveTsxImportSpecifier(), srcStdio, ...cliArgs];

  const env = {
    ...process.env,
    NODE_OPTIONS: mergeNodeOptions(process.env.NODE_OPTIONS),
    ...(serverUrl ? { CHADWICK_SERVER_URL: serverUrl } : {}),
    ...(mcpToken ? { CHADWICK_MCP_TOKEN: mcpToken } : {}),
    ...(dbPath ? { DB_PATH: dbPath, SQLITE_PATH: dbPath } : {}),
    ...extraEnv,
  };

  const child = spawn(cmd, args, {
    cwd: REPO_ROOT,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    windowsHide: true,
  });

  let nextId = 1;
  let stdoutBuf = '';
  const stderrChunks = [];
  const pending = new Map();
  const notifications = [];
  let spawnError = null;
  let exitInfo = null;
  let protocolError = null;

  function rejectAllPending(err) {
    for (const [, p] of pending) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    pending.clear();
  }

  child.stderr.on('data', (chunk) => {
    stderrChunks.push(chunk.toString('utf8'));
  });

  child.stdin.on('error', (err) => {
    const wrapped = new Error(
      `MCP stdio stdin error (${err?.code || err?.message || err})\nSTDERR:\n${stderrChunks.join('')}`
    );
    if (!protocolError) protocolError = wrapped;
    rejectAllPending(wrapped);
  });

  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString('utf8');
    let nlIdx;
    while ((nlIdx = stdoutBuf.indexOf('\n')) !== -1) {
      const line = stdoutBuf.slice(0, nlIdx).trim();
      stdoutBuf = stdoutBuf.slice(nlIdx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        // Non-JSON printed to stdout violates MCP stdio transport contract!
        // Persist protocolError so even pre-RPC non-JSON stdout fails initialize()/rpc() immediately.
        protocolError = new Error(
          `MCP stdio server wrote non-JSON line to stdout: "${line}"\nSTDERR:\n${stderrChunks.join('')}`
        );
        rejectAllPending(protocolError);
        return;
      }
      if (msg && typeof msg === 'object' && msg.id !== undefined && pending.has(msg.id)) {
        const entry = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        entry.resolve(msg);
      } else {
        notifications.push(msg);
      }
    }
  });

  const exitPromise = new Promise((resolve) => {
    let settled = false;
    const done = (info) => {
      if (settled) return;
      settled = true;
      resolve(info);
    };
    child.once('exit', (code, signal) => {
      exitInfo = { code, signal };
      rejectAllPending(
        new Error(
          `MCP stdio child exited (code=${code}, signal=${signal}) with pending request.\nSTDERR:\n${stderrChunks.join('')}`
        )
      );
      done(exitInfo);
    });
    child.on('error', (err) => {
      spawnError = err;
      exitInfo = exitInfo ?? { code: null, signal: null, error: err };
      rejectAllPending(
        new Error(`MCP stdio child spawn/process error: ${err.message}\nSTDERR:\n${stderrChunks.join('')}`)
      );
      done(exitInfo);
    });
  });

  function rpc(method, params = {}, reqTimeoutMs = timeoutMs) {
    if (protocolError) {
      return Promise.reject(protocolError);
    }
    if (spawnError) {
      return Promise.reject(
        new Error(`MCP stdio child failed to spawn: ${spawnError.message}\nSTDERR:\n${stderrChunks.join('')}`)
      );
    }
    if (exitInfo || child.exitCode !== null || child.signalCode !== null) {
      const code = exitInfo?.code ?? child.exitCode;
      const signal = exitInfo?.signal ?? child.signalCode;
      return Promise.reject(
        new Error(
          `MCP stdio child already exited (code=${code}, signal=${signal}) before RPC "${method}".\nSTDERR:\n${stderrChunks.join('')}`
        )
      );
    }
    const id = nextId++;
    const payload = { jsonrpc: '2.0', id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          new Error(
            `MCP stdio RPC "${method}" timed out after ${reqTimeoutMs}ms.\nSTDERR:\n${stderrChunks.join('')}`
          )
        );
      }, reqTimeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        child.stdin.write(`${JSON.stringify(payload)}\n`);
      } catch (err) {
        pending.delete(id);
        clearTimeout(timer);
        reject(new Error(`MCP stdio stdin write failed for "${method}": ${err.message}`));
      }
    });
  }

  function notify(method, params = {}) {
    if (exitInfo || spawnError || child.exitCode !== null || child.signalCode !== null || !child.stdin.writable) {
      return;
    }
    const payload = { jsonrpc: '2.0', method, params };
    try {
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    } catch {
      // handled by stdin error listener / exit state
    }
  }

  let initResponse = null;

  async function initialize() {
    initResponse = await rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'chadwick-e2e-stdio', version: '1.0.0' },
    });
    assert.ok(!initResponse.error, `MCP stdio initialize error: ${JSON.stringify(initResponse.error)}`);
    notify('notifications/initialized', {});
    return initResponse;
  }

  async function close() {
    if (!exitInfo && !spawnError && child.exitCode === null && child.signalCode === null && child.pid) {
      try {
        child.stdin.end();
      } catch {
        // ignore
      }
      signalChild(child, 'SIGTERM', false);
      const done = await raceWithTimeout(exitPromise.then(() => true), 3000, false);
      if (!done && child.exitCode === null && child.signalCode === null) {
        signalChild(child, 'SIGKILL', true);
        await raceWithTimeout(exitPromise, 1000, null);
      }
    }
  }

  const client = {
    pid: child.pid,
    notifications,
    getStderr: () => stderrChunks.join(''),
    initialize,
    rpc,
    notify,
    async listTools() {
      const res = await rpc('tools/list', {});
      assert.ok(!res.error, `tools/list error: ${JSON.stringify(res.error)}`);
      return res.result;
    },
    async callTool(name, args = {}, reqTimeoutMs = timeoutMs) {
      const res = await rpc('tools/call', { name, arguments: args }, reqTimeoutMs);
      if (res.error) {
        return { isError: true, error: res.error, content: [{ type: 'text', text: res.error.message || JSON.stringify(res.error) }] };
      }
      return res.result;
    },
    async listResources() {
      const res = await rpc('resources/list', {});
      assert.ok(!res.error, `resources/list error: ${JSON.stringify(res.error)}`);
      return res.result;
    },
    async readResource(uri) {
      return rpc('resources/read', { uri });
    },
    async listPrompts() {
      const res = await rpc('prompts/list', {});
      assert.ok(!res.error, `prompts/list error: ${JSON.stringify(res.error)}`);
      return res.result;
    },
    async getPrompt(name, args = {}) {
      return rpc('prompts/get', { name, arguments: args });
    },
    close,
  };

  if (autoInitialize) {
    try {
      await initialize();
    } catch (err) {
      await close();
      throw err;
    }
  }

  return client;
}

// ---------------------------------------------------------------------------
// Streamable HTTP `/mcp` JSON-RPC 2.0 Client (JSON + SSE Response Parser)
// ---------------------------------------------------------------------------

function parseSseJsonRpc(sseText, targetId) {
  const messages = [];
  const events = sseText.split(/\r?\n\r?\n/);
  for (const ev of events) {
    const dataLines = ev
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    if (dataLines.length === 0) continue;
    const payload = dataLines.join('\n');
    try {
      messages.push(JSON.parse(payload));
    } catch {
      // ignore heartbeat/non-JSON comments
    }
  }
  if (targetId !== undefined) {
    return messages.find((m) => m && typeof m === 'object' && m.id === targetId) ?? null;
  }
  return messages[messages.length - 1] ?? null;
}

export async function createHttpMcpClient(opts = {}) {
  const {
    baseUrl,
    mcpToken,
    timeoutMs = 15_000,
    autoInitialize = true,
  } = opts;
  assert.ok(baseUrl, 'createHttpMcpClient requires baseUrl');

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/mcp`;
  let nextId = 1;
  let sessionId = null;
  let protocolVersion = '2025-03-26';

  async function rawPost(body, customHeaders = {}, reqTimeoutMs = timeoutMs) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(mcpToken ? { Authorization: `Bearer ${mcpToken}` } : {}),
      ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
      ...(protocolVersion ? { 'Mcp-Protocol-Version': protocolVersion } : {}),
      ...customHeaders,
    };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(reqTimeoutMs),
    });
    const newSession = res.headers.get('mcp-session-id');
    if (newSession) sessionId = newSession;
    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    let parsed = null;
    if (contentType.includes('text/event-stream')) {
      parsed = parseSseJsonRpc(text, typeof body === 'object' ? body.id : undefined);
    } else if (text.trim()) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    return {
      status: res.status,
      ok: res.ok,
      headers: res.headers,
      contentType,
      text,
      json: parsed,
    };
  }

  async function rpc(method, params = {}, reqTimeoutMs = timeoutMs) {
    const id = nextId++;
    const res = await rawPost({ jsonrpc: '2.0', id, method, params }, {}, reqTimeoutMs);
    assert.ok(
      res.status === 200 || res.status === 202,
      `HTTP /mcp "${method}" returned HTTP ${res.status}: ${res.text}`
    );
    assert.ok(
      res.json && typeof res.json === 'object',
      `HTTP /mcp "${method}" did not return matching JSON-RPC body for id=${id}: ${res.text}`
    );
    assert.equal(
      res.json.id,
      id,
      `HTTP /mcp "${method}" returned mismatched JSON-RPC id (expected ${id}, got ${res.json.id}): ${res.text}`
    );
    return res.json;
  }

  async function notify(method, params = {}) {
    const res = await rawPost({ jsonrpc: '2.0', method, params });
    assert.ok(
      res.status === 200 || res.status === 202 || res.status === 204,
      `HTTP /mcp notification "${method}" returned HTTP ${res.status}: ${res.text}`
    );
    return res;
  }

  async function initialize() {
    const res = await rpc('initialize', {
      protocolVersion,
      capabilities: {},
      clientInfo: { name: 'chadwick-e2e-http', version: '1.0.0' },
    });
    assert.ok(!res.error, `HTTP /mcp initialize error: ${JSON.stringify(res.error)}`);
    if (res.result?.protocolVersion) {
      protocolVersion = res.result.protocolVersion;
    }
    await notify('notifications/initialized', {});
    return res;
  }

  async function close() {
    if (!sessionId) return;
    await fetch(endpoint, {
      method: 'DELETE',
      headers: {
        ...(mcpToken ? { Authorization: `Bearer ${mcpToken}` } : {}),
        'Mcp-Session-Id': sessionId,
        'Mcp-Protocol-Version': protocolVersion,
      },
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
    sessionId = null;
  }

  const client = {
    endpoint,
    getSessionId: () => sessionId,
    rawPost,
    initialize,
    rpc,
    notify,
    async listTools() {
      const res = await rpc('tools/list', {});
      assert.ok(!res.error, `HTTP tools/list error: ${JSON.stringify(res.error)}`);
      return res.result;
    },
    async callTool(name, args = {}, reqTimeoutMs = timeoutMs) {
      const res = await rpc('tools/call', { name, arguments: args }, reqTimeoutMs);
      if (res.error) {
        return { isError: true, error: res.error, content: [{ type: 'text', text: res.error.message || JSON.stringify(res.error) }] };
      }
      return res.result;
    },
    async listResources() {
      const res = await rpc('resources/list', {});
      assert.ok(!res.error, `HTTP resources/list error: ${JSON.stringify(res.error)}`);
      return res.result;
    },
    async readResource(uri) {
      return rpc('resources/read', { uri });
    },
    async listPrompts() {
      const res = await rpc('prompts/list', {});
      assert.ok(!res.error, `HTTP prompts/list error: ${JSON.stringify(res.error)}`);
      return res.result;
    },
    async getPrompt(name, args = {}) {
      return rpc('prompts/get', { name, arguments: args });
    },
    close,
  };

  if (autoInitialize) {
    await initialize();
  }

  return client;
}
