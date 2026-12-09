#!/usr/bin/env node
/*
 * territory-check.mjs: measures the five colour territories (heal, arcane, defence, offence,
 * signal) of every theme block in src/styles/tokens.css and exits non-zero when a threshold fails.
 * Plain Node, no dependencies. The colour maths (WCAG contrast, CIEDE2000, the Machado 2009
 * colour-vision simulation) is palette-check.mjs's, imported unchanged.
 *
 *   node scripts/design/territory-check.mjs            every theme
 *   node scripts/design/territory-check.mjs dark       one theme (paper, dark, grimoire)
 *   node scripts/design/territory-check.mjs --quiet    only the failures and the verdict
 *
 * What a territory has (see the head of tokens.css): a solid (a fill on the stock that carries
 * type), -ink (small text on the stock), -hot (small text on a slab), -lit (a fill on a slab that
 * carries type) and on- (the type printed on the solid and on the lit fill).
 *
 * Enforced
 *   type on a fill 4.5:1    on-X on X and on X-lit                          (WCAG 1.4.3)
 *   text on stock 4.5:1     X-ink on --paper and on --paper-2
 *   text on slab 4.5:1      X-hot on --slab and on --slab-2
 *   neutral type 4.5:1      --ink-2, --ink-3 on the stock; --cream-2, -3, -4 on the slab;
 *                           --on-plate, --on-plate-2 on --plate
 *   night stage 4.5:1       the same inks as text on the stage while it is at night
 *   a fill is seen 3:1      X against the stock, X-lit against the slab       (WCAG 1.4.11)
 *                           The signal ink is exempt on a light stock: no ochre reaches 3:1 on
 *                           paper and still carries charcoal type, so a signal plate there is
 *                           always edged or carries dark type (it is never a bare fill).
 *   solids apart 15         CIEDE2000 between any two solids, normal vision. Two flat patches
 *                           this far apart get different colour names.
 *
 * Reported, not enforced
 *   solids under protanopia, deuteranopia and tritanopia (wants 12). Five inks that all carry
 *   cream type sit in a narrow band of lightness, and no blue and violet stay 12 apart for a
 *   protanope there; red and green are close for the same eyes. That is why a territory never
 *   rests on its ink: it also has its own mark and its own screen (docs/design/COLOR.md).
 *   A value under 12 is printed with ~.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VISIONS, contrast, deltaE00, hexToLinear, lstar, simulate, toLab } from './palette-check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const TERRITORIES = ['heal', 'arcane', 'defence', 'offence', 'signal'];
const T = { text: 4.5, fill: 3, apart: 15, apartCvd: 12 };

/* ---------- read the theme blocks ---------- */

function blocks(css) {
  const out = {};
  const grab = (name, re) => {
    const m = css.match(re);
    if (!m) throw new Error(`no ${name} block in tokens.css`);
    const body = css.slice(m.index + m[0].length, css.indexOf('\n}', m.index));
    const vars = {};
    for (const d of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) vars[d[1]] = d[2].trim();
    out[name] = vars;
  };
  grab('paper', /^:root,\s*\n\[data-theme='paper'\]\s*\{/m);
  grab('dark', /^\[data-theme='dark'\]\s*\{/m);
  grab('grimoire', /^\[data-theme='grimoire'\]\s*\{/m);
  grab('vellum', /^\[data-theme='vellum'\]\s*\{/m);
  grab('semantic', /^\.sheet\[data-unseen='true'\] (?:\.stage|:is\([^)]+\)),\s*\n:root\s*\{/m);
  grab('night', /^\.sheet\[data-unseen='true'\] (?:\.stage|:is\([^)]+\))\s*\{/m);
  return out;
}

/** A theme's variables with every var() followed. `over` is laid on top (the night stage). */
function resolveTheme(b, name, over = {}) {
  const raw = { ...b.paper, ...(name === 'paper' ? {} : b[name]), ...b.semantic, ...over };
  const seen = new Set();
  const value = (k) => {
    let v = raw[k];
    if (v === undefined) return undefined;
    if (seen.has(k)) throw new Error(`${k} refers to itself`);
    seen.add(k);
    v = v.replace(/var\((--[a-z0-9-]+)(?:,\s*([^)]+))?\)/g, (_, ref, dflt) => value(ref) ?? dflt ?? '');
    seen.delete(k);
    return v;
  };
  return new Proxy({}, { get: (_, k) => value(String(k)) });
}

const HEX = /^#[0-9a-f]{6}$/i;
const lin = (hex, what) => {
  if (!HEX.test(hex ?? '')) throw new Error(`${what} is not a 6-digit hex colour: ${hex}`);
  return hexToLinear(hex);
};

/* ---------- the check ---------- */

function checkTheme(name, v, quiet) {
  const fails = [];
  const lines = [];
  const say = (s) => lines.push(s);
  const c = (a, b, wa, wb) => contrast(lin(a, wa), lin(b, wb));
  const want = (ratio, min, label) => {
    const ok = ratio >= min;
    if (!ok) fails.push(`${label} ${ratio.toFixed(2)} < ${min}`);
    return `${ratio.toFixed(2)}${ok ? '' : '*'}`;
  };
  const light = lstar(lin(v['--paper'], '--paper')) > 50;

  say(`\n== ${name} ==   stock ${v['--paper']} / ${v['--paper-2']}   slab ${v['--slab']} / ${v['--slab-2']}   plate ${v['--plate']}`);
  say('  territory  solid    L*    type on it   seen on stock | ink      on stock  on field | hot      on slab  on slab-2 | lit      type on it  seen on slab');
  for (const t of TERRITORIES) {
    const solid = v[`--${t}`], ink = v[`--${t}-ink`], hot = v[`--${t}-hot`], lit = v[`--${t}-lit`], on = v[`--on-${t}`];
    const seen = c(solid, v['--paper'], `--${t}`, '--paper');
    const seenCell = t === 'signal' && light ? `${seen.toFixed(2)}~` : want(seen, T.fill, `${t} solid against the stock`);
    say(
      `  ${t.padEnd(9)}  ${solid}  ${lstar(lin(solid, `--${t}`)).toFixed(1).padStart(4)}  ${want(c(on, solid, `--on-${t}`, `--${t}`), T.text, `type on the ${t} solid`).padStart(9)}  ${seenCell.padStart(13)}  | `
        + `${ink}  ${want(c(ink, v['--paper'], `--${t}-ink`, '--paper'), T.text, `${t}-ink on the stock`).padStart(7)}  ${want(c(ink, v['--paper-2'], `--${t}-ink`, '--paper-2'), T.text, `${t}-ink on the field`).padStart(7)}  | `
        + `${hot}  ${want(c(hot, v['--slab'], `--${t}-hot`, '--slab'), T.text, `${t}-hot on the slab`).padStart(6)}  ${want(c(hot, v['--slab-2'], `--${t}-hot`, '--slab-2'), T.text, `${t}-hot on slab-2`).padStart(8)}  | `
        + `${lit}  ${want(c(on, lit, `--on-${t}`, `--${t}-lit`), T.text, `type on the ${t} lit fill`).padStart(9)}  ${want(c(lit, v['--slab'], `--${t}-lit`, '--slab'), T.fill, `${t} lit fill against the slab`).padStart(11)}`,
    );
  }
  const neutral = [
    ['--ink-2', '--paper'], ['--ink-2', '--paper-2'], ['--ink-3', '--paper'], ['--ink-3', '--paper-2'],
    ['--cream-2', '--slab'], ['--cream-3', '--slab'], ['--cream-3', '--slab-2'], ['--cream-4', '--slab-2'],
    ['--on-plate', '--plate'], ['--on-plate-2', '--plate'],
  ];
  say(`  neutral type: ${neutral.map(([a, b]) => `${a.slice(2)} on ${b.slice(2)} ${want(c(v[a], v[b], a, b), T.text, `${a} on ${b}`)}`).join(', ')}`);

  say('  solids apart (CIEDE2000)      normal deutan protan tritan');
  for (let i = 0; i < TERRITORIES.length; i++)
    for (let j = i + 1; j < TERRITORIES.length; j++) {
      const a = lin(v[`--${TERRITORIES[i]}`]), b = lin(v[`--${TERRITORIES[j]}`]);
      const d = VISIONS.map((vis) => deltaE00(toLab(simulate(a, vis)), toLab(simulate(b, vis))));
      if (d[0] < T.apart) fails.push(`${TERRITORIES[i]}-${TERRITORIES[j]} solids ${d[0].toFixed(1)} < ${T.apart}`);
      say(`  ${`${TERRITORIES[i]}-${TERRITORIES[j]}`.padEnd(28)} ${d.map((x, k) => (x.toFixed(1) + (k === 0 ? (x < T.apart ? '*' : '') : x < T.apartCvd ? '~' : '')).padStart(7)).join('')}`);
    }
  if (!quiet) console.log(lines.join('\n'));
  else console.log(`== ${name} ==`);
  console.log(fails.length ? `  FAIL (${fails.length}):\n    ${fails.join('\n    ')}` : '  PASS');
  return fails.length;
}

/** The stage at night: the stock and the text inks are redefined; text on it must still read. */
function checkNight(name, b, quiet) {
  const v = resolveTheme(b, name, b.night);
  const fails = [];
  const cells = [];
  for (const k of ['--ink', '--ink-2', '--ink-3', ...TERRITORIES.map((t) => `--${t}-ink`)]) {
    for (const bg of ['--paper', '--paper-2']) {
      const r = contrast(lin(v[k], k), lin(v[bg], bg));
      if (r < T.text) fails.push(`night: ${k} on ${bg} ${r.toFixed(2)} < ${T.text}`);
      cells.push(`${k.slice(2)}/${bg.slice(2)} ${r.toFixed(2)}${r < T.text ? '*' : ''}`);
    }
  }
  if (!quiet) console.log(`  night stage (${v['--paper']}): ${cells.join(', ')}`);
  if (fails.length) console.log(`  FAIL (${fails.length}):\n    ${fails.join('\n    ')}`);
  return fails.length;
}

const args = process.argv.slice(2);
const quiet = args.includes('--quiet');
const only = args.filter((a) => !a.startsWith('--'));
try {
  const b = blocks(readFileSync(resolve(here, '../../apps/web/src/styles/tokens.css'), 'utf8'));
  console.log(`thresholds: text ${T.text}:1, a fill against its ground ${T.fill}:1, solids ${T.apart} apart (CIEDE2000, normal vision). * fails. ~ is reported, not enforced.`);
  let failed = 0;
  for (const name of ['paper', 'dark', 'grimoire', 'vellum']) {
    if (only.length && !only.includes(name)) continue;
    failed += checkTheme(name, resolveTheme(b, name), quiet);
    failed += checkNight(name, b, quiet);
  }
  console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
  process.exitCode = failed ? 1 : 0;
} catch (err) {
  console.error(`territory-check: ${err.message}`);
  process.exitCode = 2;
}
