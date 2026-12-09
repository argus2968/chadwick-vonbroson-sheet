#!/usr/bin/env node
import { readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, SCREENSHOT_DIR } from './harness.mjs';

const VALID_TIERS = new Set(['1', '2', '3', '4', 'all']);

function printHelp() {
  console.log(`Chadwick V2 — Opaque-Box 4-Tier E2E Runner

Usage:
  node scripts/e2e/run-e2e.mjs [options]

Options:
  --tier=1|2|3|4|all   Select tier(s) to execute (default: all)
  --filter=<substr>    Run only tests matching substring (id, name, area, or suite)
  --list               Discover and list all matched tests without executing
  --fail-fast          Stop immediately after the first test failure
  --json               Emit machine-readable JSON summary to stdout
  --help, -h           Show this usage guide

Environment Variables:
  E2E_SCREENSHOT_DIR   Override screenshot output directory
                       (default: os.tmpdir()/chadwick-v2-e2e-screenshots -> ${path.join(os.tmpdir(), 'chadwick-v2-e2e-screenshots')}, active: ${SCREENSHOT_DIR})
  PLAYWRIGHT_CHROME_PATH / CHROME_EXECUTABLE
                       Override Chrome binary path (default: auto-detected OS Chrome/Edge or Playwright Chromium)

Exit Codes:
  0  All matched tests passed (matched > 0, failed === 0, skipped === 0)
  1  One or more tests failed, or 0 tests matched
  2  Invalid CLI usage or arguments
`);
}

function parseArgs(argv) {
  const opts = {
    tier: 'all',
    filter: '',
    list: false,
    failFast: false,
    json: false,
    help: false,
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--list') {
      opts.list = true;
    } else if (arg === '--fail-fast') {
      opts.failFast = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg.startsWith('--tier=')) {
      const val = arg.slice('--tier='.length).trim().toLowerCase();
      if (!VALID_TIERS.has(val)) {
        return { error: `Invalid --tier value "${val}". Expected one of: 1, 2, 3, 4, all.` };
      }
      opts.tier = val;
    } else if (arg.startsWith('--filter=')) {
      opts.filter = arg.slice('--filter='.length).trim();
    } else {
      return { error: `Unknown argument "${arg}". Run with --help for usage.` };
    }
  }
  return { opts };
}

async function discoverSuites(tierSelection) {
  const tiers = tierSelection === 'all' ? [1, 2, 3, 4] : [Number(tierSelection)];
  const discovered = [];

  for (const tierNum of tiers) {
    const dir = path.join(REPO_ROOT, 'tests', 'e2e', `tier${tierNum}`);
    let entries = [];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      throw new Error(`Failed to scan tier${tierNum} directory (${dir}): ${err.message}`);
    }
    const files = entries
      .filter((e) => e.isFile() && e.name.endsWith('.e2e.mjs'))
      .map((e) => e.name)
      .sort();

    const tierSuites = [];
    for (const file of files) {
      const absPath = path.join(dir, file);
      const relPath = path.relative(REPO_ROOT, absPath);
      const mod = await import(pathToFileURL(absPath).href);
      const suite = mod.default ?? mod.suite;
      if (!suite || !Array.isArray(suite.tests)) {
        throw new Error(`Suite file ${relPath} does not export a valid defineSuite(...) default export`);
      }
      tierSuites.push({
        tier: tierNum,
        file: relPath,
        suite,
      });
    }
    tierSuites.sort((a, b) =>
      String(a.suite.tests[0]?.id ?? a.file).localeCompare(
        String(b.suite.tests[0]?.id ?? b.file),
        undefined,
        { numeric: true }
      )
    );
    discovered.push(...tierSuites);
  }
  return discovered;
}

function matchesFilter(entry, test, filter) {
  if (!filter) return true;
  const needle = filter.toLowerCase();
  const hay = [
    test.id,
    test.name,
    test.area,
    entry.suite.id,
    entry.suite.title,
    entry.file,
    `tier${entry.tier}`,
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(needle);
}

async function runWithTimeout(test) {
  const timeoutMs = test.timeoutMs ?? 90_000;
  let timer;
  try {
    await Promise.race([
      Promise.resolve().then(() => test.fn()),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Test ${test.id} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(`Error: ${parsed.error}\n`);
    printHelp();
    process.exit(2);
  }

  const { opts } = parsed;
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  const entries = await discoverSuites(opts.tier);
  const plan = [];
  for (const entry of entries) {
    const matched = entry.suite.tests.filter((t) => matchesFilter(entry, t, opts.filter));
    if (matched.length > 0) {
      plan.push({ ...entry, tests: matched });
    }
  }

  const totalMatched = plan.reduce((sum, p) => sum + p.tests.length, 0);

  if (opts.list) {
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            tier: opts.tier,
            filter: opts.filter || null,
            totalMatched,
            suites: plan.map((p) => ({
              tier: p.tier,
              file: p.file,
              id: p.suite.id,
              count: p.tests.length,
              tests: p.tests.map((t) => ({ id: t.id, name: t.name, area: t.area, features: t.features })),
            })),
          },
          null,
          2
        )
      );
    } else {
      const perTier = new Map();
      for (const p of plan) {
        console.log(`\n[Tier ${p.tier}] ${p.file} — ${p.suite.title} (${p.tests.length} tests)`);
        perTier.set(p.tier, (perTier.get(p.tier) ?? 0) + p.tests.length);
        for (const t of p.tests) {
          console.log(`  - ${t.id} [${t.area}]: ${t.name}`);
        }
      }
      console.log('\n--- Discovery Summary ---');
      for (const [tier, count] of [...perTier.entries()].sort((a, b) => a[0] - b[0])) {
        console.log(`  Tier ${tier}: ${count} tests`);
      }
      console.log(`  TOTAL:  ${totalMatched} tests across ${plan.length} suite file(s)`);
    }
    process.exit(totalMatched > 0 ? 0 : 1);
  }

  if (totalMatched === 0) {
    const msg = `No E2E tests matched (tier=${opts.tier}, filter=${opts.filter || '(none)'}).`;
    if (opts.json) {
      console.log(JSON.stringify({ ok: false, error: msg, totalMatched: 0, passed: 0, failed: 0, skipped: 0 }, null, 2));
    } else {
      console.error(msg);
    }
    process.exit(1);
  }

  const startedAt = Date.now();
  const tierStats = new Map();
  const results = [];
  let passed = 0;
  let failed = 0;
  const skipped = 0;
  let stopEarly = false;

  for (const p of plan) {
    if (stopEarly) break;
    if (!tierStats.has(p.tier)) tierStats.set(p.tier, { passed: 0, failed: 0, total: 0 });
    if (!opts.json) {
      console.log(`\n=== [Tier ${p.tier}] ${p.suite.title} (${p.file}) ===`);
    }

    for (const test of p.tests) {
      if (stopEarly) break;
      const t0 = Date.now();
      const ts = tierStats.get(p.tier);
      ts.total++;
      try {
        await runWithTimeout(test);
        const ms = Date.now() - t0;
        passed++;
        ts.passed++;
        results.push({ tier: p.tier, id: test.id, name: test.name, status: 'pass', durationMs: ms });
        if (!opts.json) {
          console.log(`  PASS ${test.id} (${ms}ms) — ${test.name}`);
        }
      } catch (err) {
        const ms = Date.now() - t0;
        failed++;
        ts.failed++;
        const message = err?.message || String(err);
        const stack = err?.stack || message;
        results.push({ tier: p.tier, id: test.id, name: test.name, status: 'fail', durationMs: ms, error: message, stack });
        if (!opts.json) {
          console.error(`  FAIL ${test.id} (${ms}ms) — ${test.name}`);
          console.error(`       ${message.replace(/\n/g, '\n       ')}`);
        }
        if (opts.failFast) {
          stopEarly = true;
        }
      }
    }
  }

  const durationMs = Date.now() - startedAt;
  const ok = totalMatched > 0 && failed === 0 && skipped === 0 && passed === totalMatched;

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok,
          tier: opts.tier,
          filter: opts.filter || null,
          totalMatched,
          passed,
          failed,
          skipped,
          durationMs,
          perTier: Object.fromEntries(tierStats),
          results,
        },
        null,
        2
      )
    );
  } else {
    console.log('\n================ E2E RUN SUMMARY ================');
    for (const [tier, s] of [...tierStats.entries()].sort((a, b) => a[0] - b[0])) {
      console.log(`  Tier ${tier}: ${s.passed}/${s.total} passed, ${s.failed} failed`);
    }
    console.log(`  GRAND TOTAL: ${passed}/${totalMatched} passed, ${failed} failed, ${skipped} skipped (${durationMs}ms)`);
    console.log(`  STATUS: ${ok ? 'PASS' : 'FAIL'}`);
    console.log('=================================================');
  }

  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err?.stack || err);
  process.exit(1);
});
