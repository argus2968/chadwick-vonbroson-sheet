import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  defineSuite,
  fileExists,
  REPO_ROOT,
  runExecFile,
  withLiveServer,
} from '../../../scripts/e2e/harness.mjs';
import {
  GRIMOIRE_ASSETS,
  LEGACY_INDEX_EXPECTED_BYTES,
  LEGACY_INDEX_EXPECTED_SHA256,
  PROTECTED_REFERENCE_SCREENSHOTS,
} from '../fixtures.mjs';

async function collectFiles(dir, predicate) {
  const results = [];
  if (!(await fileExists(dir))) return results;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectFiles(full, predicate)));
    } else if (entry.isFile() && predicate(full)) {
      results.push(full);
    }
  }
  return results;
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

export default defineSuite(
  {
    id: 'tier1-01-static-platform',
    tier: 1,
    area: 'A',
    title: 'Area A — Platform Toolchain, CSS Craft, Tokens & Delivery Hygiene',
  },
  [
    {
      id: 'T1-A1',
      name: 'territory-check.mjs passes 4/4 themes (paper/dark/grimoire/vellum) and targets apps/web/src/styles/tokens.css',
      features: [1, 24],
      fn: async () => {
        const scriptPath = path.join(REPO_ROOT, 'scripts/design/territory-check.mjs');
        assert.equal(await fileExists(scriptPath), true, 'scripts/design/territory-check.mjs missing');

        // ALWAYS invoke with ZERO positional path args (positional args are parsed as theme filters!)
        const res = await runExecFile(process.execPath, [scriptPath, '--quiet']);
        assert.equal(
          res.exitCode,
          0,
          `territory-check.mjs exited ${res.exitCode}.\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`
        );
        for (const theme of ['paper', 'dark', 'grimoire', 'vellum']) {
          const headerRe = new RegExp(`==\\s*${theme}\\s*==[\\s\\S]*?PASS`, 'i');
          assert.match(res.stdout, headerRe, `territory-check.mjs missing PASS block for theme "${theme}":\n${res.stdout}`);
        }
        assert.match(res.stdout, /All checks passed\./, `Missing "All checks passed." summary:\n${res.stdout}`);

        const scriptSrc = await readFile(scriptPath, 'utf8');
        assert.match(
          scriptSrc,
          /apps\/web\/src\/styles\/tokens\.css/,
          'Post-M4 scripts/design/territory-check.mjs MUST resolve apps/web/src/styles/tokens.css (not deleted v1 src/styles/tokens.css)'
        );
      },
    },
    {
      id: 'T1-A2',
      name: 'Global CSS under apps/web/src/styles/ is < 1,000 lines with required tokens, --sys-angle: -12deg, self-hosted fonts & 6 grimoire assets',
      features: [24],
      fn: async () => {
        const stylesDir = path.join(REPO_ROOT, 'apps/web/src/styles');
        const cssFiles = await collectFiles(stylesDir, (f) => f.endsWith('.css'));
        assert.ok(cssFiles.length >= 2, `Expected CSS files under apps/web/src/styles/, found ${cssFiles.length}`);

        let totalLines = 0;
        for (const file of cssFiles) {
          const content = await readFile(file, 'utf8');
          totalLines += content.split('\n').length;
        }
        assert.ok(totalLines > 0 && totalLines < 1000, `Global CSS line count=${totalLines} must be strictly > 0 and < 1,000`);

        const tokensPath = path.join(stylesDir, 'tokens.css');
        assert.equal(await fileExists(tokensPath), true, 'apps/web/src/styles/tokens.css missing');
        const tokens = await readFile(tokensPath, 'utf8');

        const requiredBlocks = [
          /^:root,\s*\n\[data-theme='paper'\]\s*\{/m,
          /^\[data-theme='dark'\]\s*\{/m,
          /^\[data-theme='grimoire'\]\s*\{/m,
          /^\[data-theme='vellum'\]\s*\{/m,
          /^\.sheet\[data-unseen='true'\] (?:\.stage|:is\([^)]+\)),\s*\n:root\s*\{/m,
          /^\.sheet\[data-unseen='true'\] (?:\.stage|:is\([^)]+\))\s*\{/m,
        ];
        for (const re of requiredBlocks) {
          assert.match(tokens, re, `tokens.css missing territory-check compatible selector block: ${re}`);
        }
        assert.match(tokens, /--sys-angle\s*:\s*-12deg\b/, 'tokens.css missing --sys-angle: -12deg');
        assert.match(tokens, /--sys-angle-ortho\s*:\s*78deg\b/, 'tokens.css missing --sys-angle-ortho: 78deg');
        for (const v of ['--ink-hard', '--shadow-hard-sm', '--shadow-hard-md', '--shadow-hard-lg', '--halftone-bg', '--halftone-sm']) {
          assert.ok(tokens.includes(v), `tokens.css missing graphic primitive var ${v}`);
        }

        const fontsPath = path.join(stylesDir, 'fonts.css');
        assert.equal(await fileExists(fontsPath), true, 'apps/web/src/styles/fonts.css missing');
        const fonts = await readFile(fontsPath, 'utf8');
        for (const pkg of [
          '@fontsource-variable/archivo',
          '@fontsource-variable/eb-garamond',
          '@fontsource-variable/fraunces',
          '@fontsource/ibm-plex-mono',
        ]) {
          assert.ok(fonts.includes(pkg), `fonts.css missing self-hosted package specifier ${pkg}`);
        }
        assert.equal(/node_modules|fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(fonts), false, 'fonts.css must not use relative node_modules paths or external CDN URLs');

        const grimoireDir = path.join(REPO_ROOT, 'apps/web/src/assets/grimoire');
        for (const asset of GRIMOIRE_ASSETS) {
          assert.equal(
            await fileExists(path.join(grimoireDir, asset)),
            true,
            `Missing grimoire asset apps/web/src/assets/grimoire/${asset}`
          );
        }
      },
    },
    {
      id: 'T1-A3',
      name: 'Svelte 5 runes:true enforced, zero Svelte 4/React/Zustand syntax, zero transition:background|all, and TypeScript pinned to ^5.x',
      features: [1, 24],
      fn: async () => {
        const svelteCfg = await readFile(path.join(REPO_ROOT, 'apps/web/svelte.config.js'), 'utf8');
        assert.match(svelteCfg, /runes\s*:\s*true/, 'apps/web/svelte.config.js must enforce runes: true');

        const rootPkg = JSON.parse(await readFile(path.join(REPO_ROOT, 'package.json'), 'utf8'));
        const tsVer = rootPkg.devDependencies?.typescript ?? rootPkg.dependencies?.typescript ?? '';
        assert.match(tsVer, /^\^?5\./, `Root package.json must pin typescript ^5.x (got "${tsVer}")`);

        const webSrc = path.join(REPO_ROOT, 'apps/web/src');
        const codeFiles = await collectFiles(webSrc, (f) => /\.(svelte|ts|js|css)$/.test(f));
        assert.ok(codeFiles.length >= 2, 'Expected source files under apps/web/src');

        const violations = [];
        for (const file of codeFiles) {
          const rel = path.relative(REPO_ROOT, file);
          const content = await readFile(file, 'utf8');

          if (file.endsWith('.svelte')) {
            const scripts = [...content.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n');
            if (/\bexport\s+let\s+/.test(scripts)) violations.push(`${rel}: Svelte 4 "export let" found`);
            if (/^\s*\$:\s*/m.test(scripts)) violations.push(`${rel}: Svelte 4 reactive "$:" found`);
            if (/<slot\b/i.test(content)) violations.push(`${rel}: Svelte 4 "<slot" found`);
            if (/\bon:[a-z]+\s*=/i.test(content)) violations.push(`${rel}: Svelte 4 "on:event=" directive found`);

            const styles = [...content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
            const cleanCss = stripCssComments(styles);
            if (/transition(?:-property)?\s*:[^;{}]*\b(?:all|background(?:-color)?)\b/i.test(cleanCss)) {
              violations.push(`${rel}: forbidden transition: background|all in <style>`);
            }
          }

          if (file.endsWith('.css')) {
            const cleanCss = stripCssComments(content);
            if (/transition(?:-property)?\s*:[^;{}]*\b(?:all|background(?:-color)?)\b/i.test(cleanCss)) {
              violations.push(`${rel}: forbidden transition: background|all in CSS`);
            }
          }

          if (/\.(svelte|ts|js)$/.test(file)) {
            if (/from\s+['"]svelte\/store['"]/.test(content)) violations.push(`${rel}: forbidden svelte/store import`);
            if (/from\s+['"](?:react|react-dom|zustand)['"]/.test(content)) violations.push(`${rel}: forbidden React/Zustand import`);
          }
        }

        assert.equal(violations.length, 0, `Static hygiene violations:\n${violations.join('\n')}`);
      },
    },
    {
      id: 'T1-A4',
      name: 'Protected assets (legacy/index.html exact SHA-256, V2 spec, 7 reference screenshots, SYNTHESIS.md) intact, v1 dead weight deleted, and Feature #36 delivery/git hygiene verified',
      features: [26, 36],
      fn: async () => {
        const legacyPath = path.join(REPO_ROOT, 'legacy/index.html');
        assert.equal(await fileExists(legacyPath), true, 'Protected legacy/index.html is missing!');
        const legacyStat = await stat(legacyPath);
        assert.equal(
          legacyStat.size,
          LEGACY_INDEX_EXPECTED_BYTES,
          `legacy/index.html byte size mutated: ${legacyStat.size} !== ${LEGACY_INDEX_EXPECTED_BYTES}`
        );
        const legacyBuf = await readFile(legacyPath);
        const sha = createHash('sha256').update(legacyBuf).digest('hex');
        assert.equal(sha, LEGACY_INDEX_EXPECTED_SHA256, `legacy/index.html SHA-256 mismatch: ${sha}`);

        assert.equal(
          await fileExists(path.join(REPO_ROOT, 'docs/V2_MASTER_BUILD_SPEC.md')),
          true,
          'Protected docs/V2_MASTER_BUILD_SPEC.md missing'
        );
        for (const shot of PROTECTED_REFERENCE_SCREENSHOTS) {
          assert.equal(
            await fileExists(path.join(REPO_ROOT, 'docs/reference/screenshots', shot)),
            true,
            `Protected reference screenshot missing: docs/reference/screenshots/${shot}`
          );
        }
        assert.equal(
          await fileExists(path.join(REPO_ROOT, 'docs/reference/SYNTHESIS.md')),
          true,
          'Preserved docs/reference/SYNTHESIS.md missing (must be copied before deleting docs/design/)'
        );

        const deletedV1Targets = [
          'src/App.tsx',
          'edit-lab.html',
          'fx-lab.html',
          'panels-lab.html',
          'docs/design',
        ];
        for (const deadPath of deletedV1Targets) {
          assert.equal(
            await fileExists(path.join(REPO_ROOT, deadPath)),
            false,
            `Obsolete v1 dead weight still present on branch v2: ${deadPath}`
          );
        }

        // Feature #36 Delivery Hygiene — (1) Zero leftover scratch probe scripts in repo root or scripts/
        const scratchRe = /(^|\/)(probe|zz-mr-probe|tmp-)/i;
        const rootEntries = (await readdir(REPO_ROOT, { withFileTypes: true }))
          .filter((e) => e.isFile())
          .map((e) => e.name);
        const scriptFiles = (await collectFiles(path.join(REPO_ROOT, 'scripts'), () => true)).map((f) =>
          path.relative(REPO_ROOT, f)
        );
        const leftoverProbes = [...rootEntries, ...scriptFiles].filter((p) => scratchRe.test(p));
        assert.deepEqual(
          leftoverProbes,
          [],
          `Feature #36 violation: leftover scratch/probe scripts found in repo: ${JSON.stringify(leftoverProbes)}`
        );

        // Feature #36 Delivery Hygiene — (2) Read-only git log rebuild..HEAD authorship & zero AI attribution
        const rebuildRef = await runExecFile('git', ['rev-parse', '--short', 'rebuild']);
        assert.equal(rebuildRef.exitCode, 0, `git rev-parse rebuild failed: ${rebuildRef.stderr}`);
        assert.equal(rebuildRef.stdout.trim(), '7241e2e', `Protected branch rebuild moved from 7241e2e: ${rebuildRef.stdout.trim()}`);

        const gitLog = await runExecFile('git', ['log', 'rebuild..HEAD', '--format=%H%x1f%an <%ae>%x1f%B%x1e']);
        assert.equal(gitLog.exitCode, 0, `git log rebuild..HEAD failed: ${gitLog.stderr}`);
        const commits = gitLog.stdout
          .split('\x1e')
          .map((s) => s.trim())
          .filter(Boolean);
        assert.ok(commits.length >= 1, 'Expected >= 1 commit on branch v2 ahead of rebuild');

        const expectedAuthor = 'argus2968 <argus2968@users.noreply.github.com>';
        const gitViolations = [];
        for (const rec of commits) {
          const [hash, author, body = ''] = rec.split('\x1f');
          const shortHash = (hash || '').slice(0, 8);
          if (author !== expectedAuthor) {
            gitViolations.push(`${shortHash}: author="${author}" !== "${expectedAuthor}"`);
          }
          if (/Co-Authored-By\s*:/i.test(body)) {
            gitViolations.push(`${shortHash}: forbidden Co-Authored-By attribution found in commit message`);
          }
        }
        assert.deepEqual(gitViolations, [], `Feature #36 git authorship violations:\n${gitViolations.join('\n')}`);
      },
    },
    {
      id: 'T1-A5',
      name: 'Live server GET /api/health returns 200 { ok: true, sqliteWal: true, version, cloudflaredAvailable }',
      features: [1],
      fn: async () => {
        await withLiveServer(async (server) => {
          const res = await server.request('/api/health');
          assert.equal(res.status, 200, `Expected 200 on /api/health, got ${res.status}: ${res.text}`);
          assert.equal(res.json?.ok, true, `Expected ok:true, got ${res.text}`);
          assert.equal(res.json?.sqliteWal, true, `Expected sqliteWal:true, got ${res.text}`);
          assert.equal(typeof res.json?.version, 'string', `Expected version string, got ${res.text}`);
          assert.equal(typeof res.json?.cloudflaredAvailable, 'boolean', `Expected boolean cloudflaredAvailable, got ${res.text}`);
        });
      },
    },
    {
      id: 'T1-A6',
      name: 'Live server serves valid PWA /manifest.webmanifest and offline HTML index with zero external Google Fonts links',
      features: [1],
      fn: async () => {
        await withLiveServer(async (server) => {
          const manifestRes = await server.request('/manifest.webmanifest');
          assert.equal(manifestRes.status, 200, `GET /manifest.webmanifest failed (${manifestRes.status}): ${manifestRes.text}`);
          assert.ok(manifestRes.json && typeof manifestRes.json.name === 'string' && manifestRes.json.name.length > 0, 'manifest missing name');
          assert.ok(typeof manifestRes.json.display === 'string', 'manifest missing display');
          assert.ok(Array.isArray(manifestRes.json.icons), 'manifest missing icons array');

          const htmlRes = await server.request('/');
          assert.equal(htmlRes.status, 200, `GET / failed (${htmlRes.status})`);
          assert.match(htmlRes.text, /<!doctype html>|<html/i, 'GET / did not return HTML');
          assert.equal(
            /fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr|unpkg\.com/i.test(htmlRes.text),
            false,
            'Served index.html must NOT reference external font/CDN URLs'
          );
        });
      },
    },
    {
      id: 'T1-A7',
      name: 'Wave 7 documentation (MCP_SETUP_GUIDE.md, PACK_FORMAT.md, README.md, CLAUDE.md) exists and documents all 4 AI clients',
      features: [33],
      fn: async () => {
        const requiredDocs = [
          'docs/MCP_SETUP_GUIDE.md',
          'docs/PACK_FORMAT.md',
          'README.md',
          'CLAUDE.md',
        ];
        for (const docPath of requiredDocs) {
          const full = path.join(REPO_ROOT, docPath);
          assert.equal(await fileExists(full), true, `Required Wave 7 doc missing: ${docPath}`);
          const content = await readFile(full, 'utf8');
          assert.ok(content.trim().length > 200, `Doc ${docPath} appears empty or stubbed (${content.length} chars)`);
        }

        const mcpGuide = await readFile(path.join(REPO_ROOT, 'docs/MCP_SETUP_GUIDE.md'), 'utf8');
        for (const clientPattern of [/claude desktop/i, /claude code/i, /chatgpt|codex/i, /antigravity/i]) {
          assert.match(mcpGuide, clientPattern, `docs/MCP_SETUP_GUIDE.md missing setup instructions matching ${clientPattern}`);
        }
      },
    },
  ]
);
