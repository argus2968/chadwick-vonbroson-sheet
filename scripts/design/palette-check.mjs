#!/usr/bin/env node
/*
 * palette-check.mjs: measures the four-ink semantic palette (HARM, FAVOUR, MAGIC, TOUCH) in both
 * themes and exits non-zero when a threshold fails. Plain Node, no dependencies.
 *
 *   node scripts/design/palette-check.mjs                    check the live values in src/styles/tokens.css
 *   node scripts/design/palette-check.mjs final              check the values settled in docs/design/COLOR.md
 *   node scripts/design/palette-check.mjs current teal       check built-in palettes: current, teal, recommended, final
 *   node scripts/design/palette-check.mjs my.json            check a palette file (same shape as a PALETTES entry)
 *   node scripts/design/palette-check.mjs --screen=0.4 ...   force one screen coverage on every ink and theme
 *   node scripts/design/palette-check.mjs --touch-screen=0.45  force the TOUCH screen coverage only
 *   node scripts/design/palette-check.mjs --vienot ...       protan and deutan by Vienot 1999 instead of Machado 2009
 *   node scripts/design/palette-check.mjs --search teal      nearest passing values around a palette, per theme
 *                                        (add --headroom=1.1 to stay 10 percent clear of the thresholds)
 *   node scripts/design/palette-check.mjs --selftest         verify the colour maths against published values
 *
 * Colour maths
 *   Contrast        WCAG 2.2 relative luminance and contrast ratio.
 *   Distance        CIEDE2000 (Sharma, Wu, Dalal 2005) on CIELAB, D65 white.
 *   Colour vision   Machado, Oliveira, Fernandes 2009, severity 1.0 (dichromacy), applied in linear
 *                   sRGB. Its tritan matrix is the least exact of the three. --vienot swaps protan and
 *                   deutan for Vienot, Brettel, Mollon 1999 as a cross-check.
 *   Greyscale       CIE L* of the luminance (what a printer driver's grey conversion keeps).
 *   Screen          A halftone: ink dots over the stock, averaged in linear light, which is what the
 *                   eye sees of a fine screen. Coverage is 0.4 unless the theme sets "screen" to a
 *                   number (all inks) or to a map such as { text: 0.7, TOUCH: 0.45 }, where "text"
 *                   covers HARM, FAVOUR and MAGIC. CSS opacity mixes in gamma space and reads a little
 *                   darker.
 *   Hue and chroma  OKLCH (Ottosson 2020), used for reporting and for the search windows.
 *
 * Thresholds and why
 *   text 4.5:1      WCAG 1.4.3 AA. HARM, FAVOUR and MAGIC are numerals and labels on the stock and on
 *                   the printed field, and solid fills under stock-coloured text. Soft and faint ink
 *                   are checked the same way when the palette lists them.
 *   rule 3:1        WCAG 1.4.11 for non-text marks: a 2 px rule, an outline, a meter edge.
 *   TOUCH           COLOR.md rule 8 makes it a field under dark text, never text or a rule, so only
 *                   "dark text on TOUCH" (4.5:1) is enforced. Its own contrast on the stock is printed
 *                   for information: no colour reaches 3:1 on the paper stock and still gives the
 *                   charcoal on it 4.5:1, so a TOUCH field cannot mark an edge or a focus by itself.
 *   solid 20 / 12   CIEDE2000 between any two inks, each ink and charcoal, each ink and the stock.
 *                   1 is a just-noticeable step for large touching patches; thin strokes and
 *                   separated marks need several times that, and two inks should also get different
 *                   colour names: 20 for normal vision. 12 under each simulated dichromacy, because
 *                   there the form of the mark (COLOR.md rule 3) carries half the job.
 *   screen 12 / 8   Ink screen against ink screen, and each screen against its own solid ("temporary"
 *                   against "true now"). Screens are area fills, not strokes, so a smaller step than
 *                   for solids is enough: 12 normal, 8 dichromat.
 *   stock 8         Each screen against the bare stock, every vision. It only has to be seen as a
 *                   tint, not named. (A 40 percent charcoal screen on the paper stock measures 10.9.)
 *   ink on TOUCH    Contrast of HARM, FAVOUR and MAGIC type on a TOUCH field is printed but not
 *                   enforced (COLOR.md rule 8 puts only dark text there); ~ marks a value under 4.5:1.
 *   charcoal screen Each ink screen against a charcoal screen of the same coverage is printed but not
 *                   enforced (marked ~ when under 12 / 8). On the paper stock no set of inks reaches it
 *                   below about 75 percent coverage; at 40 percent the best found is a third of the
 *                   threshold even with chroma let up to 0.3. A charcoal preview therefore needs a
 *                   form of its own (an outline, a hatch), not a screen like the inks'.
 *   grey 8 L*       Adjacent lightness gap between charcoal, the four inks and the stock. Two patches
 *                   that each drift 3 L* the wrong way (ISO 12647-7 average proof tolerance) still
 *                   differ by 2 L*, a visible step between touching flat fills. This is a side-by-side
 *                   threshold. No gap that fits under 4.5:1 lets a lone numeral be identified by its
 *                   grey, so black-and-white print still depends on form.
 *   lifted sheet    When the theme lists "lift" (tooltips, pickers, dragged cards): primary, soft and
 *                   faint type 4.5:1 on it; HARM, FAVOUR and MAGIC 3:1, because COLOR.md rule 2 keeps
 *                   spot ink off small type, so there an ink only carries a mark or a large numeral.
 *   TOUCH wash      The TOUCH screen is the hover wash, the one screen that carries type and that lies
 *                   on the printed field and the lifted sheet as well as on the stock. The theme's type
 *                   colour 4.5:1 on it, each text ink 3:1 on it (a mark on a hovered row), and the wash
 *                   8 (CIEDE2000, every vision) from the field and from the lifted sheet.
 *
 * Screen coverage is part of a palette. For tokens.css it is read from --screen (HARM, FAVOUR, MAGIC)
 * and --screen-control (TOUCH) in each theme block; where a block does not set them, the coverage of
 * the "final" palette below is used. The --search mode does not apply the lifted-sheet and wash checks.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const THRESHOLDS = { text: 4.5, rule: 3, solid: 20, solidCvd: 12, screen: 12, screenCvd: 8, stock: 8, grey: 8 };
export const DEFAULT_SCREEN = 0.4;
export const INKS = ['HARM', 'FAVOUR', 'MAGIC', 'TOUCH'];
const TEXT_INKS = ['HARM', 'FAVOUR', 'MAGIC'];

/*
 * Each theme: paper (stock), field (printed field), ink (charcoal, or cream type in the dark theme),
 * the four inks, and optionally soft and faint (secondary type) and screen (halftone coverage:
 * a number, or { text, TOUCH } or one entry per ink).
 */
export const PALETTES = {
  /* tokens.css as of 2026-12-06 */
  current: {
    paper: { paper: '#f6efdf', field: '#ece2cb', ink: '#2b2926', soft: '#5e5850', faint: '#746c5f', HARM: '#c43b15', FAVOUR: '#2f6f52', MAGIC: '#4c4496', TOUCH: '#e4ae2f' },
    dark: { paper: '#262320', field: '#1d1b19', ink: '#eee5d2', soft: '#b9b0a0', faint: '#968e80', HARM: '#e5603a', FAVOUR: '#79b592', MAGIC: '#a99ee6', TOUCH: '#e4b13a' },
  },
  /* the designer's petrol-teal FAVOUR; the dark value is the current dark green turned to the same hue */
  teal: {
    paper: { paper: '#f6efdf', field: '#ece2cb', ink: '#2b2926', soft: '#5e5850', faint: '#746c5f', HARM: '#c43b15', FAVOUR: '#1f6f78', MAGIC: '#4c4496', TOUCH: '#e4ae2f' },
    dark: { paper: '#262320', field: '#1d1b19', ink: '#eee5d2', soft: '#b9b0a0', faint: '#968e80', HARM: '#e5603a', FAVOUR: '#6bb6c0', MAGIC: '#a99ee6', TOUCH: '#e4b13a' },
  },
  /*
   * From --search --headroom=1.1 --screen=0.7 --touch-screen=0.45 teal (2026-12-06), with the dark
   * TOUCH taken from the headroom 1.0 run because it is less saturated. Passes every check in both
   * themes under both simulations. Paper screens are 70 percent for the three text inks and 45
   * percent for TOUCH: no set of muted inks passes with 40 percent screens on the paper stock.
   * Faint ink is darkened so it reaches 4.5:1 on the printed field.
   * It predates the TOUCH wash checks and fails them in both themes: its Paper wash (45 percent) is
   * under 8 from the printed field, and its dark wash (40 percent) cannot carry type. "final"
   * replaces it.
   */
  recommended: {
    paper: { paper: '#f6efdf', field: '#ece2cb', ink: '#2b2926', soft: '#5e5850', faint: '#6b6458', HARM: '#b73903', FAVOUR: '#0c5a63', MAGIC: '#422f87', TOUCH: '#e4ae2f', screen: { text: 0.7, TOUCH: 0.45 } },
    dark: { paper: '#262320', field: '#1d1b19', ink: '#eee5d2', soft: '#b9b0a0', faint: '#968e80', HARM: '#e5603a', FAVOUR: '#7cc0c9', MAGIC: '#9e95e8', TOUCH: '#fac345' },
  },
  /*
   * The values settled in docs/design/COLOR.md (2026-12-06). "recommended" with four changes:
   * Paper HARM is the reddest, strongest vermilion that still passes (#bc3301); dark FAVOUR is the
   * greener petrol #7cc0c2, which sits further from dark MAGIC for deuteranopes (15.2 against 13.3);
   * dark faint ink reaches 4.5:1 on the lifted sheet; and the TOUCH screen is the hover wash, light
   * enough to carry type (Paper 55 percent, dark 4.5 percent) and 8 or more from field and lift.
   * tokens.css falls back to these coverages where it does not set --screen and --screen-control.
   */
  final: {
    paper: { paper: '#f6efdf', field: '#ece2cb', lift: '#fbf6ea', ink: '#2b2926', soft: '#5e5850', faint: '#6b6458', HARM: '#bc3301', FAVOUR: '#0c5a63', MAGIC: '#422f87', TOUCH: '#e4ae2f', screen: { text: 0.7, TOUCH: 0.55 } },
    dark: { paper: '#262320', field: '#1d1b19', lift: '#302c28', ink: '#eee5d2', soft: '#b9b0a0', faint: '#9c9486', HARM: '#e5603a', FAVOUR: '#7cc0c2', MAGIC: '#9e95e8', TOUCH: '#fac345', screen: { text: 0.4, TOUCH: 0.045 } },
  },
};

/* ---------- colour maths ---------- */

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToLinear(hex) {
  const h = String(hex).trim().replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`not a 6-digit hex colour: ${hex}`);
  return [0, 2, 4].map((i) => toLinear(parseInt(h.slice(i, i + 2), 16) / 255));
}
export const linearToHex = (rgb) =>
  '#' + rgb.map((c) => Math.round(clamp01(toGamma(clamp01(c))) * 255).toString(16).padStart(2, '0')).join('');

const mul = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
function inverse3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

export const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export function contrast(a, b) {
  const ya = luminance(a), yb = luminance(b);
  return (Math.max(ya, yb) + 0.05) / (Math.min(ya, yb) + 0.05);
}
export const lstar = (rgb) => {
  const y = luminance(rgb);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
};

const RGB_TO_XYZ = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.072175],
  [0.0193339, 0.119192, 0.9503041],
];
const WHITE = [0.95047, 1, 1.08883];
export function toLab(rgb) {
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const [x, y, z] = mul(RGB_TO_XYZ, rgb).map((v, i) => f(v / WHITE[i]));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function deltaE00([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180;
  const pow7 = (x) => x ** 7;
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(pow7(cBar) / (pow7(cBar) + pow7(25))));
  const a1p = (1 + g) * a1, a2p = (1 + g) * a2;
  const c1 = Math.hypot(a1p, b1), c2 = Math.hypot(a2p, b2);
  const hue = (b, a) => (b === 0 && a === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const h1 = hue(b1, a1p), h2 = hue(b2, a2p);
  const dL = L2 - L1, dC = c2 - c1;
  let dh = 0;
  if (c1 * c2 !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh * rad) / 2);
  const lBar = (L1 + L2) / 2, cBarP = (c1 + c2) / 2;
  let hBar = h1 + h2;
  if (c1 * c2 !== 0) {
    if (Math.abs(h1 - h2) <= 180) hBar = (h1 + h2) / 2;
    else hBar = h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  }
  const t = 1 - 0.17 * Math.cos((hBar - 30) * rad) + 0.24 * Math.cos(2 * hBar * rad)
    + 0.32 * Math.cos((3 * hBar + 6) * rad) - 0.2 * Math.cos((4 * hBar - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hBar - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt(pow7(cBarP) / (pow7(cBarP) + pow7(25)));
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
  const sc = 1 + 0.045 * cBarP;
  const sh = 1 + 0.015 * cBarP * t;
  const rt = -Math.sin(2 * dTheta * rad) * rc;
  return Math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh));
}

export function toOklch([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}
export function oklchToLinear([L, C, H]) {
  const A = C * Math.cos((H * Math.PI) / 180), B = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/* Machado, Oliveira, Fernandes 2009, severity 1.0 */
const MACHADO = {
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
/* Vienot, Brettel, Mollon 1999: RGB to LMS, then the missing cone is rebuilt from the other two */
const VIENOT_LMS = [[17.8824, 43.5161, 4.11935], [3.45565, 27.1554, 3.86714], [0.0299566, 0.184309, 1.46709]];
const VIENOT_RGB = inverse3(VIENOT_LMS);
const VIENOT = {
  protan: ([, m, s]) => [2.02344 * m - 2.52581 * s, m, s],
  deutan: ([l, , s]) => [l, 0.494207 * l + 1.24827 * s, s],
};
export const VISIONS = ['normal', 'deutan', 'protan', 'tritan'];
let useVienot = false;
export function simulate(rgb, vision, vienot = useVienot) {
  if (vision === 'normal') return rgb;
  if (vienot && VIENOT[vision]) return mul(VIENOT_RGB, VIENOT[vision](mul(VIENOT_LMS, rgb))).map(clamp01);
  return mul(MACHADO[vision], rgb).map(clamp01);
}

export const mix = (top, under, coverage) => top.map((c, i) => coverage * c + (1 - coverage) * under[i]);

/* ---------- the check ---------- */

/* per-ink screen coverage: theme.screen as a number or a map, then the command-line overrides */
export function coverageOf(theme, override = {}) {
  const s = theme.screen;
  const base = typeof s === 'number' ? s : DEFAULT_SCREEN;
  const map = s && typeof s === 'object' ? s : {};
  const out = {};
  for (const k of INKS) out[k] = map[k] ?? (k === 'TOUCH' ? undefined : map.text) ?? base;
  if (override.all) for (const k of INKS) out[k] = override.all;
  if (override.touch) out.TOUCH = override.touch;
  return out;
}
const pct = (x) => `${+(x * 100).toFixed(1)}%`;
const coverageLabel = (cov) => (cov.TOUCH === cov.HARM ? pct(cov.HARM) : `${pct(cov.HARM)}, TOUCH ${pct(cov.TOUCH)}`);

/* Lab under each vision */
const labs = (rgb) => VISIONS.map((v) => toLab(simulate(rgb, v)));
const distances = (a, b) => a.map((lab, i) => deltaE00(lab, b[i]));

export function checkTheme(theme, t = THRESHOLDS, override = {}) {
  const cov = coverageOf(theme, override);
  const lin = {};
  for (const k of ['paper', 'field', 'lift', 'ink', 'soft', 'faint', ...INKS]) if (theme[k]) lin[k] = hexToLinear(theme[k]);
  const fails = [];
  const mark = (ok, label) => {
    if (!ok) fails.push(label);
    return ok;
  };
  const darkText = luminance(lin.ink) < luminance(lin.paper) ? lin.ink : lin.paper;

  const row = (name) => {
    const rgb = lin[name];
    const [, C, H] = toOklch(rgb);
    return { name, hex: theme[name], lstar: lstar(rgb), okC: C, okH: H, onPaper: contrast(rgb, lin.paper), onField: contrast(rgb, lin.field) };
  };
  const inks = INKS.map((name) => {
    const r = row(name);
    r.isText = TEXT_INKS.includes(name);
    r.screenHex = linearToHex(mix(lin[name], lin.paper, cov[name]));
    r.onTouch = contrast(lin[name], lin.TOUCH);
    r.paperTextOnFill = contrast(lin.paper, lin[name]);
    r.darkTextOnFill = contrast(darkText, lin[name]);
    if (r.isText) {
      r.textPaper = mark(r.onPaper >= t.text, `${name} text on paper ${r.onPaper.toFixed(2)} < ${t.text}`);
      r.textField = mark(r.onField >= t.text, `${name} text on field ${r.onField.toFixed(2)} < ${t.text}`);
      r.rulePaper = mark(r.onPaper >= t.rule, `${name} 2 px rule on paper ${r.onPaper.toFixed(2)} < ${t.rule}`);
      r.ruleField = mark(r.onField >= t.rule, `${name} 2 px rule on field ${r.onField.toFixed(2)} < ${t.rule}`);
      r.fillOk = mark(r.paperTextOnFill >= t.text, `paper text on ${name} fill ${r.paperTextOnFill.toFixed(2)} < ${t.text}`);
    } else {
      r.fillOk = mark(r.darkTextOnFill >= t.text, `dark text on ${name} field ${r.darkTextOnFill.toFixed(2)} < ${t.text}`);
    }
    return r;
  });
  const type = ['soft', 'faint'].filter((k) => lin[k]).map((name) => {
    const r = row(name);
    r.textPaper = mark(r.onPaper >= t.text, `${name} ink text on paper ${r.onPaper.toFixed(2)} < ${t.text}`);
    r.textField = mark(r.onField >= t.text, `${name} ink text on field ${r.onField.toFixed(2)} < ${t.text}`);
    return r;
  });
  /* a sheet lying on the stock: type must read on it; an ink only carries a mark or a large numeral there */
  const lift = lin.lift
    ? ['ink', 'soft', 'faint', ...TEXT_INKS].filter((k) => lin[k]).map((k) => {
        const name = k === 'ink' ? 'type' : k, lim = TEXT_INKS.includes(k) ? t.rule : t.text, v = contrast(lin[k], lin.lift);
        return { name, v, ok: mark(v >= lim, `${name} on the lifted sheet ${v.toFixed(2)} < ${lim}`) };
      })
    : null;

  const solid = Object.fromEntries(['ink', 'paper', ...INKS].map((k) => [k, labs(lin[k])]));
  const screen = Object.fromEntries(INKS.map((k) => [k, labs(mix(lin[k], lin.paper, cov[k]))]));
  const judge = (d, label, lim, limCvd) =>
    d.map((v, i) => mark(v >= (i === 0 ? lim : limCvd), `${label} ${VISIONS[i]} dE00 ${v.toFixed(1)} < ${i === 0 ? lim : limCvd}`));

  /* the TOUCH screen is the hover wash: it carries type and marks, and lies on the field and the lifted sheet too */
  const washRgb = mix(lin.TOUCH, lin.paper, cov.TOUCH);
  const wash = { hex: linearToHex(washRgb), type: contrast(lin.ink, washRgb) };
  wash.typeOk = mark(wash.type >= t.text, `type on the TOUCH wash ${wash.type.toFixed(2)} < ${t.text}`);
  wash.inks = TEXT_INKS.map((name) => {
    const v = contrast(lin[name], washRgb);
    return { name, v, ok: mark(v >= t.rule, `${name} mark on the TOUCH wash ${v.toFixed(2)} < ${t.rule}`) };
  });
  wash.from = ['field', 'lift'].filter((k) => lin[k]).map((k) => {
    const d = distances(labs(washRgb), labs(lin[k]));
    return { name: k, d, ok: judge(d, `TOUCH wash against the ${k}`, t.stock, t.stock) };
  });
  const pairs = [];
  /* ink against ink: solid and screen, both enforced */
  INKS.forEach((a, i) => INKS.slice(i + 1).forEach((b) => {
    const s = distances(solid[a], solid[b]), h = distances(screen[a], screen[b]);
    pairs.push({ label: `${a}-${b}`, solid: s, solidOk: judge(s, `${a}-${b} solid`, t.solid, t.solidCvd), screen: h, screenOk: judge(h, `${a}-${b} screen`, t.screen, t.screenCvd) });
  }));
  /* ink against charcoal: solid enforced; screen against a charcoal screen is information only */
  INKS.forEach((a) => {
    const s = distances(solid[a], solid.ink), h = distances(screen[a], labs(mix(lin.ink, lin.paper, cov[a])));
    pairs.push({ label: `${a}-charcoal`, solid: s, solidOk: judge(s, `${a}-charcoal solid`, t.solid, t.solidCvd), screen: h, screenInfo: h.map((v, i) => v >= (i === 0 ? t.screen : t.screenCvd)) });
  });
  /* ink against the stock: solid enforced; its screen must be visible on the stock */
  INKS.forEach((a) => {
    const s = distances(solid[a], solid.paper), h = distances(screen[a], solid.paper);
    pairs.push({ label: `${a}-paper`, solid: s, solidOk: judge(s, `${a}-paper solid`, t.solid, t.solidCvd), screen: h, screenOk: judge(h, `${a} screen on paper`, t.stock, t.stock) });
  });
  /* each screen against its own solid */
  INKS.forEach((a) => {
    const h = distances(screen[a], solid[a]);
    pairs.push({ label: `${a} screen-solid`, screen: h, screenOk: judge(h, `${a} screen against its solid`, t.screen, t.screenCvd) });
  });

  const ladder = ['ink', 'paper', ...INKS]
    .map((k) => ({ name: k === 'ink' ? 'charcoal' : k, L: lstar(lin[k]) }))
    .sort((a, b) => a.L - b.L);
  ladder.forEach((step, i) => {
    if (i === 0) return;
    step.gap = step.L - ladder[i - 1].L;
    step.ok = mark(step.gap >= t.grey, `grey: ${ladder[i - 1].name} to ${step.name} gap ${step.gap.toFixed(1)} L* < ${t.grey}`);
  });
  const screenLadder = ['ink', ...INKS]
    .map((k) => ({ name: k === 'ink' ? 'charcoal' : k, L: lstar(mix(lin[k], lin.paper, cov[k] ?? cov.HARM)) }))
    .sort((a, b) => a.L - b.L);

  return { theme, cov, inks, type, lift, wash, pairs, ladder, screenLadder, paperL: lstar(lin.paper), fails };
}

/* ---------- report ---------- */

const pad = (s, n) => String(s).padEnd(n);
const cell = (v, flag) => (v.toFixed(1) + flag).padStart(7);

function printTheme(title, r) {
  const th = r.theme;
  console.log(`\n${title}   paper ${th.paper}  field ${th.field}  charcoal ${th.ink}  screen ${coverageLabel(r.cov)}`);
  console.log('  ink     hex      L*    okC    okH  on paper on field  text   rule   fill + paper text  fill + dark text  screen as a flat colour');
  const line = (k, text, rule, a, b) =>
    console.log(
      `  ${pad(k.name, 7)} ${k.hex}  ${k.lstar.toFixed(1).padStart(4)}  ${k.okC.toFixed(3)}  ${k.okH.toFixed(0).padStart(3)}  `
        + `${k.onPaper.toFixed(2).padStart(7)}  ${k.onField.toFixed(2).padStart(7)}  ${pad(text, 6)} ${pad(rule, 6)} ${pad(a, 18)} ${pad(b, 17)} ${k.screenHex ?? ''}`,
    );
  for (const k of r.inks) {
    if (k.isText)
      line(k, k.textPaper && k.textField ? 'ok' : 'FAIL', k.rulePaper && k.ruleField ? 'ok' : 'FAIL', `${k.paperTextOnFill.toFixed(2)} ${k.fillOk ? 'ok' : 'FAIL'}`, `${k.darkTextOnFill.toFixed(2)} info`);
    else line(k, 'n/a', 'n/a', `${k.paperTextOnFill.toFixed(2)} n/a`, `${k.darkTextOnFill.toFixed(2)} ${k.fillOk ? 'ok' : 'FAIL'}`);
  }
  for (const k of r.type) line(k, k.textPaper && k.textField ? 'ok' : 'FAIL', 'ok', '', '');
  const onTouch = r.inks.filter((k) => k.isText).map((k) => `${k.name} ${k.onTouch.toFixed(2)}${k.onTouch >= THRESHOLDS.text ? '' : '~'}`);
  console.log(`  ink type on a TOUCH field (info, wants ${THRESHOLDS.text}): ${onTouch.join(', ')}`);
  const flag = (ok) => (ok ? '' : '*');
  if (r.lift)
    console.log(`  on the lifted sheet ${th.lift} (type wants ${THRESHOLDS.text}, an ink ${THRESHOLDS.rule}): ${r.lift.map((k) => `${k.name} ${k.v.toFixed(2)}${flag(k.ok)}`).join(', ')}`);
  console.log(
    `  TOUCH wash ${r.wash.hex} (type wants ${THRESHOLDS.text}, an ink ${THRESHOLDS.rule}): type ${r.wash.type.toFixed(2)}${flag(r.wash.typeOk)}, `
      + r.wash.inks.map((k) => `${k.name} ${k.v.toFixed(2)}${flag(k.ok)}`).join(', '),
  );
  for (const f of r.wash.from)
    console.log(`  TOUCH wash against the ${pad(f.name, 5)} (dE00, wants ${THRESHOLDS.stock}): normal deutan protan tritan ${f.d.map((v, i) => cell(v, flag(f.ok[i]))).join('')}`);
  console.log('  pair (dE00)          solid: normal deutan protan tritan       screen: normal deutan protan tritan');
  for (const p of r.pairs) {
    const s = p.solid ? p.solid.map((v, i) => cell(v, p.solidOk[i] ? '' : '*')).join('') : '      -      -      -      -';
    const h = p.screen.map((v, i) => cell(v, p.screenOk ? (p.screenOk[i] ? '' : '*') : p.screenInfo[i] ? '' : '~')).join('');
    console.log(`  ${pad(p.label, 20)}       ${s}               ${h}`);
  }
  const steps = r.ladder.map((s, i) => (i === 0 ? '' : ` -${s.gap.toFixed(1)}${s.ok ? '' : '*'}- `) + `${s.name} ${s.L.toFixed(1)}`).join('');
  console.log(`  grey L*:  ${steps}`);
  console.log(`  screen L* (info): ${r.screenLadder.map((s) => `${s.name} ${s.L.toFixed(1)}`).join(', ')}, paper ${r.paperL.toFixed(1)}`);
  console.log(r.fails.length ? `  FAIL (${r.fails.length}):\n    ${r.fails.join('\n    ')}` : '  PASS');
}

function printThresholds() {
  const t = THRESHOLDS;
  console.log(
    `thresholds: text ${t.text}:1 (WCAG 1.4.3), 2 px rule ${t.rule}:1 (WCAG 1.4.11), CIEDE2000 solid ${t.solid} normal / ${t.solidCvd} dichromat, `
      + `screen ${t.screen} / ${t.screenCvd}, screen on stock ${t.stock}, grey gap ${t.grey} L*.`,
  );
  console.log(
    `simulation: ${useVienot ? 'Vienot, Brettel, Mollon 1999 (protan, deutan); Machado 2009 (tritan)' : 'Machado, Oliveira, Fernandes 2009, severity 1.0'}. `
      + '* fails. ~ is under its threshold but not enforced (see the header of palette-check.mjs).\n'
      + 'TOUCH is a field under dark text (COLOR.md rule 8), so its text and rule columns are not enforced.',
  );
}

/* ---------- inputs ---------- */

const here = dirname(fileURLToPath(import.meta.url));

function fromTokens(path = resolve(here, '../../src/styles/tokens.css')) {
  const css = readFileSync(path, 'utf8');
  const cut = css.search(/\[data-theme=['"]dark['"]\]\s*\{/);
  if (cut < 0) throw new Error(`no [data-theme='dark'] block in ${path}`);
  const map = { paper: 'paper', field: 'paper-deep', lift: 'paper-lift', ink: 'ink', soft: 'ink-soft', faint: 'ink-faint', HARM: 'spot-danger', FAVOUR: 'spot-buff', MAGIC: 'spot-magic', TOUCH: 'spot-control' };
  /* screen coverage: --screen and --screen-control (a number from 0 to 1), or the settled coverage for that theme */
  const coverage = (block, which) => {
    const num = (prop) => {
      const m = block.match(new RegExp(`--${prop}:\\s*(0?\\.\\d+)\\s*;`));
      return m ? Number(m[1]) : undefined;
    };
    const settled = PALETTES.final[which].screen;
    return { text: num('screen') ?? settled.text, TOUCH: num('screen-control') ?? settled.TOUCH };
  };
  const read = (block, which) => ({
    ...Object.fromEntries(
      Object.entries(map).map(([k, prop]) => {
        const m = block.match(new RegExp(`--${prop}:\\s*(#[0-9a-fA-F]{6})\\b`));
        if (!m) throw new Error(`--${prop} (a 6-digit hex) not found in the ${which} block of ${path}`);
        return [k, m[1].toLowerCase()];
      }),
    ),
    screen: coverage(block, which),
  });
  return { paper: read(css.slice(0, cut), 'paper'), dark: read(css.slice(cut), 'dark') };
}

function load(arg) {
  if (arg === 'tokens') return fromTokens();
  if (PALETTES[arg]) return PALETTES[arg];
  const p = JSON.parse(readFileSync(resolve(process.cwd(), arg), 'utf8'));
  for (const th of ['paper', 'dark'])
    for (const k of ['paper', 'field', 'ink', ...INKS]) if (!p[th]?.[k]) throw new Error(`${arg}: missing ${th}.${k}`);
  return p;
}

/* ---------- self test ---------- */

function selftest() {
  /* CIEDE2000 pairs from Sharma, Wu, Dalal 2005, table 1 */
  const cases = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
    [[50, 2.5, 0], [61, -5, 29], 22.8977],
    [[50, 2.5, 0], [56, -27, -3], 31.903],
    [[50, 2.5, 0], [58, 24, 15], 19.4535],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
  ];
  let bad = 0;
  const near = (a, b, eps, what) => { if (Math.abs(a - b) > eps) { bad++; console.log(`${what}: ${a} != ${b}`); } };
  for (const [a, b, want] of cases) near(deltaE00(a, b), want, 0.0002, 'dE00');
  near(contrast(hexToLinear('#ffffff'), hexToLinear('#000000')), 21, 1e-9, 'contrast white/black');
  near(contrast(hexToLinear('#767676'), hexToLinear('#ffffff')), 4.54, 0.01, 'contrast #767676/white');
  near(toLab(hexToLinear('#ffffff'))[0], 100, 1e-3, 'L* white');
  near(lstar(hexToLinear('#777777')), 50.03, 0.05, 'L* #777777');
  const red = toOklch(hexToLinear('#ff0000'));
  near(red[0], 0.628, 0.001, 'OKLCH L red'); near(red[1], 0.2577, 0.001, 'OKLCH C red'); near(red[2], 29.23, 0.05, 'OKLCH h red');
  for (const hex of ['#c43b15', '#1f6f78', '#4c4496', '#e4ae2f', '#f6efdf'])
    if (linearToHex(oklchToLinear(toOklch(hexToLinear(hex)))) !== hex) { bad++; console.log(`OKLCH round trip ${hex}`); }
  for (const v of ['deutan', 'protan', 'tritan']) {
    mul(MACHADO[v], [1, 1, 1]).forEach((c) => near(c, 1, 2e-6, `Machado ${v} keeps white`));
    if (VIENOT[v]) mul(VIENOT_RGB, VIENOT[v](mul(VIENOT_LMS, [1, 1, 1]))).forEach((c) => near(c, 1, 1e-3, `Vienot ${v} keeps white`));
  }
  console.log(bad ? `selftest: ${bad} FAILED` : 'selftest: all published values reproduced');
  return bad ? 1 : 0;
}

/* ---------- search ---------- */

/*
 * Nearest passing values around a palette. Candidates come from an OKLCH grid inside each ink's hue
 * family, with chroma capped near today's values so nothing turns neon (uncoated-stock inks: up to
 * 0.19 for vermilion, about 0.16 elsewhere), and no further than RADIUS (CIEDE2000) from the starting
 * ink. HARM gets a small radius because it is the poster's vermilion. The result is the passing set
 * with the smallest summed distance from the start, found by branch and bound. If nothing passes at
 * the theme's screen coverage the coverage is raised in steps of 0.05 until something does.
 * A set has to pass under both simulations (Machado and Vienot), and --headroom=1.1 asks every
 * colour-difference threshold for 10 percent more, so the result does not sit on a threshold.
 */
const WINDOWS = {
  HARM: { h: [26, 48], c: [0.13, 0.19] },
  FAVOUR_green: { h: [145, 180], c: [0.05, 0.11] },
  FAVOUR_teal: { h: [188, 232], c: [0.05, 0.105] },
  MAGIC: { h: [270, 310], c: [0.08, 0.155] },
  TOUCH: { h: [70, 98], c: [0.1, 0.165] },
};
const RADIUS = { HARM: 8, FAVOUR: 18, MAGIC: 18, TOUCH: 18 };

const bothLabs = (rgb) => [...VISIONS.map((v) => toLab(simulate(rgb, v, false))), toLab(simulate(rgb, 'deutan', true)), toLab(simulate(rgb, 'protan', true))];

function nearestPassing(base, cov, headroom) {
  const t = { ...THRESHOLDS };
  for (const k of ['solid', 'solidCvd', 'screen', 'screenCvd', 'stock']) t[k] *= headroom;
  const lin = { paper: hexToLinear(base.paper), field: hexToLinear(base.field), ink: hexToLinear(base.ink) };
  const darkText = luminance(lin.ink) < luminance(lin.paper) ? lin.ink : lin.paper;
  const make = (name, hex) => {
    const rgb = hexToLinear(hex);
    return { name, hex, rgb, solid: bothLabs(rgb), screen: bothLabs(mix(rgb, lin.paper, cov[name] ?? cov.HARM)), L: lstar(rgb) };
  };
  const charcoal = make('ink', base.ink), stock = make('paper', base.paper);
  const far = (a, b, lim, limCvd) => a.every((lab, i) => deltaE00(lab, b[i]) >= (i === 0 ? lim : limCvd));
  const alone = (c) =>
    (c.name === 'TOUCH' ? contrast(darkText, c.rgb) >= t.text : contrast(c.rgb, lin.paper) >= t.text && contrast(c.rgb, lin.field) >= t.text)
    && far(c.solid, charcoal.solid, t.solid, t.solidCvd) && far(c.solid, stock.solid, t.solid, t.solidCvd)
    && far(c.screen, stock.solid, t.stock, t.stock) && far(c.screen, c.solid, t.screen, t.screenCvd)
    && Math.abs(c.L - charcoal.L) >= t.grey && Math.abs(c.L - stock.L) >= t.grey;
  const together = (a, b) =>
    Math.abs(a.L - b.L) >= t.grey && far(a.solid, b.solid, t.solid, t.solidCvd) && far(a.screen, b.screen, t.screen, t.screenCvd);

  const family = toOklch(hexToLinear(base.FAVOUR))[2] >= 184 ? 'teal' : 'green';
  const lists = INKS.map((name) => {
    const win = WINDOWS[name === 'FAVOUR' ? `FAVOUR_${family}` : name];
    const startLab = toLab(hexToLinear(base[name]));
    const seen = new Set(), out = [];
    const offer = (hex) => {
      if (seen.has(hex)) return;
      seen.add(hex);
      const c = make(name, hex);
      c.d = deltaE00(c.solid[0], startLab);
      if (c.d <= RADIUS[name] && alone(c)) out.push(c);
    };
    offer(base[name].toLowerCase());
    for (let L = 0.25; L <= 0.951; L += 0.005)
      for (let C = win.c[0]; C <= win.c[1] + 1e-9; C += 0.01)
        for (let H = win.h[0]; H <= win.h[1] + 1e-9; H += 2) {
          const raw = oklchToLinear([L, C, H]);
          if (raw.every((v) => v >= -0.0005 && v <= 1.0005)) offer(linearToHex(raw));
        }
    out.sort((a, b) => a.d - b.d).forEach((c, i) => { c.i = i; });
    return out;
  });
  if (lists.some((l) => l.length === 0)) return null;

  const cache = new Map();
  const fits = (a, ai, b, bi) => {
    let tab = cache.get(ai * 4 + bi);
    if (!tab) cache.set(ai * 4 + bi, (tab = new Int8Array(lists[ai].length * lists[bi].length)));
    const at = a.i * lists[bi].length + b.i;
    if (tab[at] === 0) tab[at] = together(a, b) ? 1 : -1;
    return tab[at] === 1;
  };
  const cheapestRest = lists.map((_, i) => lists.slice(i + 1).reduce((s, l) => s + l[0].d, 0));
  let best = null, bestD = Infinity, nodes = 0;
  const pick = [];
  const walk = (i, sum) => {
    if (i === INKS.length) { best = pick.slice(); bestD = sum; return; }
    for (const c of lists[i]) {
      if (sum + c.d + cheapestRest[i] >= bestD || ++nodes > 3e8) return;
      if (pick.every((p, k) => fits(p, k, c, i))) { pick[i] = c; walk(i + 1, sum + c.d); pick.length = i; }
    }
  };
  walk(0, 0);
  return best && { set: Object.fromEntries(best.map((c) => [c.name, c.hex])), moved: bestD, each: best.map((c) => `${c.name} ${c.d.toFixed(1)}`).join(', ') };
}

function search(args, headroom, override) {
  for (const arg of args.length ? args : ['tokens']) {
    const p = load(arg);
    console.log(`search around "${arg}", headroom x${headroom}: the passing set nearest to the starting inks (sum of dE00), per theme.`);
    for (const th of ['paper', 'dark']) {
      /* TOUCH keeps its coverage; the three text inks are raised together until a set passes */
      const cov = coverageOf(p[th], override);
      let found = null;
      const tried = [];
      for (; cov.HARM <= 0.801; TEXT_INKS.forEach((k) => { cov[k] += 0.05; })) {
        found = nearestPassing(p[th], cov, headroom);
        if (found) break;
        tried.push(coverageLabel(cov));
      }
      if (tried.length) console.log(`  ${pad(th, 5)} nothing passes with screen ${tried.join(' | ')}`);
      if (found) console.log(`  ${pad(th, 5)} screen ${coverageLabel(cov)}: ${INKS.map((k) => `${k} ${found.set[k]}`).join('  ')}   moved ${found.moved.toFixed(1)} (${found.each})`);
      else console.log(`  ${pad(th, 5)} nothing passes up to an 80% screen`);
    }
  }
}

/* ---------- main ---------- */

function main(argv) {
  const flags = argv.filter((a) => a.startsWith('--'));
  const args = argv.filter((a) => !a.startsWith('--'));
  useVienot = flags.includes('--vienot');
  if (flags.includes('--selftest')) return selftest();
  const coverageFlag = (name) => {
    const f = flags.find((x) => x.startsWith(`--${name}=`));
    if (!f) return undefined;
    const v = Number(f.split('=')[1]);
    if (!(v > 0 && v < 1)) throw new Error(`--${name} takes a coverage between 0 and 1, for example --${name}=0.4`);
    return v;
  };
  const override = { all: coverageFlag('screen'), touch: coverageFlag('touch-screen') };
  if (flags.includes('--search')) {
    const h = flags.find((f) => f.startsWith('--headroom='));
    search(args, h ? Number(h.split('=')[1]) : 1, override);
    return 0;
  }
  printThresholds();
  let failed = 0;
  for (const arg of args.length ? args : ['tokens']) {
    const p = load(arg);
    for (const th of ['paper', 'dark']) {
      const r = checkTheme(p[th], THRESHOLDS, override);
      printTheme(`== ${arg} / ${th} ==`, r);
      failed += r.fails.length;
    }
  }
  console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`palette-check: ${err.message}`);
    process.exitCode = 2;
  }
}
