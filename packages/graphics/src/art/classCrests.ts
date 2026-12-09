/**
 * Hand-Inked Heraldic Class Medallions for all 13 D&D 5e classes (+ Adventurer compass fallback).
 * Pure-TS SVG emitter with double-inked rim, Ben-Day halftone backing, and class accent tokens.
 */

export interface ClassCrestDef {
  id: string;
  label: string;
  accent: string;
  shadow: string;
  svgInner: string;
}

export const CLASS_CREST_IDS = [
  'artificer',
  'barbarian',
  'bard',
  'cleric',
  'druid',
  'fighter',
  'monk',
  'paladin',
  'ranger',
  'rogue',
  'sorcerer',
  'warlock',
  'wizard',
] as const;

export type ClassCrestId = (typeof CLASS_CREST_IDS)[number];

export const CLASS_CRESTS: Record<string, ClassCrestDef> = {
  artificer: {
    id: 'artificer',
    label: 'Artificer',
    accent: '#d99642',
    shadow: '#3e240c',
    svgInner: `
      <circle cx="48" cy="48" r="20" fill="currentColor" fill-opacity="0.18" stroke="#07080d" stroke-width="4.5"/>
      <circle cx="48" cy="48" r="16" fill="none" stroke="currentColor" stroke-width="2.6"/>
      <path d="M48 20v9M48 67v9M20 48h9M67 48h9M28.2 28.2l6.2 6.2M61.6 61.6l6.2 6.2M67.8 28.2l-6.2 6.2M34.4 61.6l-6.2 6.2" stroke="#07080d" stroke-width="5.2" stroke-linecap="square"/>
      <path d="M48 20v9M48 67v9M20 48h9M67 48h9M28.2 28.2l6.2 6.2M61.6 61.6l6.2 6.2M67.8 28.2l-6.2 6.2M34.4 61.6l-6.2 6.2" stroke="currentColor" stroke-width="3" stroke-linecap="square"/>
      <circle cx="48" cy="48" r="7.5" fill="#46e8f2" stroke="#07080d" stroke-width="2.4"/>
      <polygon points="48,15 53,22 43,22" fill="currentColor" stroke="#07080d" stroke-width="1.6"/>
      <polygon points="48,81 53,74 43,74" fill="currentColor" stroke="#07080d" stroke-width="1.6"/>
    `,
  },
  barbarian: {
    id: 'barbarian',
    label: 'Barbarian',
    accent: '#d64c31',
    shadow: '#380d08',
    svgInner: `
      <path d="M48 28c11-7 22-6 26 7-5 12-16 15-26 8m0-15c-11-7-22-6-26 7 5 12 16 15 26 8" fill="currentColor" stroke="#07080d" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M48 28c11-7 22-6 26 7-5 12-16 15-26 8" fill="#fff4df" fill-opacity="0.22"/>
      <path d="M48 18v60" stroke="#07080d" stroke-width="6.4" stroke-linecap="round"/>
      <path d="M48 18v60" stroke="#e8dcc8" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M41 72h14M44 19h8" stroke="#07080d" stroke-width="3.2" stroke-linecap="round"/>
    `,
  },
  bard: {
    id: 'bard',
    label: 'Bard',
    accent: '#c860a8',
    shadow: '#360c29',
    svgInner: `
      <path d="M52 20v38c0 9-7 15-15 15s-13-5-13-12 6-12 13-12c4 0 7 1 10 3V25l19-6v11l-14 4" fill="currentColor" stroke="#07080d" stroke-width="3" stroke-linejoin="round"/>
      <path d="M27 31c5-4 10-4 14-2M64 46c4 8 2 18-6 25" fill="none" stroke="#fff3d6" stroke-width="2" stroke-linecap="round" opacity="0.8"/>
      <circle cx="37" cy="61" r="4.5" fill="#f7d778" stroke="#07080d" stroke-width="1.8"/>
    `,
  },
  cleric: {
    id: 'cleric',
    label: 'Cleric',
    accent: '#e2b24c',
    shadow: '#3b2808',
    svgInner: `
      <path d="M48 16v13M48 67v13M16 48h13M67 48h13M25.5 25.5l9 9M61.5 61.5l9 9M70.5 25.5l-9 9M34.5 61.5l-9 9" stroke="#07080d" stroke-width="5" stroke-linecap="round"/>
      <path d="M48 16v13M48 67v13M16 48h13M67 48h13M25.5 25.5l9 9M61.5 61.5l9 9M70.5 25.5l-9 9M34.5 61.5l-9 9" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="48" cy="48" r="15" fill="currentColor" stroke="#07080d" stroke-width="3"/>
      <path d="M48 37l3.5 7.5L59 48l-7.5 3.5L48 59l-3.5-7.5L37 48l7.5-3.5Z" fill="#fff7e2" stroke="#07080d" stroke-width="1.8"/>
    `,
  },
  druid: {
    id: 'druid',
    label: 'Druid',
    accent: '#4cb078',
    shadow: '#0c2e1c',
    svgInner: `
      <path d="M56 22a25 25 0 1 0 0 52 19 19 0 1 1 0-52Z" fill="#f5e3b0" stroke="#07080d" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M48 70c0-16 9-28 22-34-2 15-10 26-22 34Z" fill="currentColor" stroke="#07080d" stroke-width="2.6"/>
      <path d="M48 70V34" stroke="#07080d" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="38" cy="34" r="3" fill="currentColor" stroke="#07080d" stroke-width="1.4"/>
    `,
  },
  fighter: {
    id: 'fighter',
    label: 'Fighter',
    accent: '#a9b8c8',
    shadow: '#1a2029',
    svgInner: `
      <path d="M24 24l48 48M72 24L24 72" stroke="#07080d" stroke-width="6" stroke-linecap="round"/>
      <path d="M24 24l48 48M72 24L24 72" stroke="#eef3f8" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M48 22l18 8v16c0 13-8 23-18 28-10-5-18-15-18-28V30l18-8Z" fill="currentColor" stroke="#07080d" stroke-width="3" stroke-linejoin="round"/>
      <path d="M48 28v38M36 45h24" stroke="#07080d" stroke-width="2.6" stroke-linecap="round"/>
      <polygon points="48,38 54,45 48,52 42,45" fill="#d4a135" stroke="#07080d" stroke-width="1.6"/>
    `,
  },
  monk: {
    id: 'monk',
    label: 'Monk',
    accent: '#4cb2be',
    shadow: '#0c292e',
    svgInner: `
      <circle cx="48" cy="48" r="24" fill="#f3ebd8" stroke="#07080d" stroke-width="3.2"/>
      <path d="M48 24a12 12 0 0 1 0 24 12 12 0 0 0 0 24 24 24 0 0 0 0-48Z" fill="currentColor" stroke="#07080d" stroke-width="2.2"/>
      <circle cx="48" cy="36" r="3.8" fill="#07080d"/>
      <circle cx="48" cy="60" r="3.8" fill="#f3ebd8" stroke="#07080d" stroke-width="2"/>
    `,
  },
  paladin: {
    id: 'paladin',
    label: 'Paladin',
    accent: '#ebc048',
    shadow: '#382908',
    svgInner: `
      <path d="M48 28c-12-7-24-4-29 7 9 3 16 8 20 15M48 28c12-7 24-4 29 7-9 3-16 8-20 15" fill="currentColor" stroke="#07080d" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M48 16v62M35 58h26" stroke="#07080d" stroke-width="6.2" stroke-linecap="round"/>
      <path d="M48 16v62M35 58h26" stroke="#fff4d2" stroke-width="3" stroke-linecap="round"/>
      <polygon points="48,15 53,24 48,31 43,24" fill="currentColor" stroke="#07080d" stroke-width="2"/>
    `,
  },
  ranger: {
    id: 'ranger',
    label: 'Ranger',
    accent: '#5fb064',
    shadow: '#0d2912',
    svgInner: `
      <path d="M34 20c20 12 20 44 0 56" fill="none" stroke="#07080d" stroke-width="6" stroke-linecap="round"/>
      <path d="M34 20c20 12 20 44 0 56" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
      <path d="M34 21v54" stroke="#f5eedc" stroke-width="1.6"/>
      <path d="M22 48h50M62 40l11 8-11 8" fill="none" stroke="#07080d" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M22 48h50M62 40l11 8-11 8" fill="none" stroke="#f2cf74" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M22 43l7 5-7 5" fill="currentColor" stroke="#07080d" stroke-width="1.5"/>
    `,
  },
  rogue: {
    id: 'rogue',
    label: 'Rogue',
    accent: '#d44444',
    shadow: '#36090c',
    svgInner: `
      <path d="M26 70L68 22M70 70L28 22" stroke="#07080d" stroke-width="6" stroke-linecap="round"/>
      <path d="M26 70L68 22M70 70L28 22" stroke="#eef2f6" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M22 58l14 14M74 58L60 72" stroke="#d4a135" stroke-width="3.2" stroke-linecap="round"/>
      <polygon points="48,30 60,48 48,66 36,48" fill="currentColor" stroke="#07080d" stroke-width="2.6"/>
      <polygon points="48,39 53,48 48,57 43,48" fill="#07080d"/>
    `,
  },
  sorcerer: {
    id: 'sorcerer',
    label: 'Sorcerer',
    accent: '#ea6c32',
    shadow: '#381006',
    svgInner: `
      <path d="M48 16c10 13 22 22 22 37a22 22 0 1 1-44 0c0-11 8-19 13-25 0 9 4 13 9 16 0-11 0-19 0-28Z" fill="currentColor" stroke="#07080d" stroke-width="3" stroke-linejoin="round"/>
      <path d="M48 42c6 7 9 12 9 17a9 9 0 1 1-18 0c0-5 3-10 9-17Z" fill="#ffe778" stroke="#07080d" stroke-width="2"/>
    `,
  },
  warlock: {
    id: 'warlock',
    label: 'Warlock',
    accent: '#a864e0',
    shadow: '#230b38',
    svgInner: `
      <path d="M16 48c9-14 20-21 32-21s23 7 32 21c-9 14-20 21-32 21S25 62 16 48Z" fill="currentColor" stroke="#07080d" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="48" cy="48" r="11" fill="#46e8a4" stroke="#07080d" stroke-width="2.4"/>
      <path d="M48 37c3.5 5 3.5 17 0 22-3.5-5-3.5-17 0-22Z" fill="#07080d"/>
      <path d="M48 16v7M30 21l4 6M66 21l-4 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    `,
  },
  wizard: {
    id: 'wizard',
    label: 'Wizard',
    accent: '#4d90e8',
    shadow: '#0c1c38',
    svgInner: `
      <circle cx="48" cy="48" r="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="5 3"/>
      <polygon points="48,16 55,40 79,48 55,56 48,80 41,56 17,48 41,40" fill="currentColor" stroke="#07080d" stroke-width="2.8" stroke-linejoin="round"/>
      <polygon points="48,28 52,43 67,48 52,53 48,68 44,53 29,48 44,43" fill="#ffe89c" stroke="#07080d" stroke-width="1.6"/>
      <circle cx="48" cy="48" r="4.5" fill="#07080d"/>
    `,
  },
};

export const FALLBACK_CLASS_CREST: ClassCrestDef = {
  id: 'adventurer',
  label: 'Adventurer',
  accent: '#c89b44',
  shadow: '#2b200a',
  svgInner: `
    <circle cx="48" cy="48" r="22" fill="currentColor" fill-opacity="0.18" stroke="#07080d" stroke-width="3"/>
    <polygon points="48,18 55,41 78,48 55,55 48,78 41,55 18,48 41,41" fill="currentColor" stroke="#07080d" stroke-width="2.6"/>
    <circle cx="48" cy="48" r="5" fill="#fff4d2" stroke="#07080d" stroke-width="1.8"/>
  `,
};

let crestUid = 0;

export function getClassCrest(classId?: string): ClassCrestDef {
  const key = (classId ?? '').trim().toLowerCase();
  return CLASS_CRESTS[key] ?? FALLBACK_CLASS_CREST;
}

export function renderClassCrestSvg(opts: {
  classId?: string;
  monogram?: string;
  size?: number;
  className?: string;
}): string {
  const entry = getClassCrest(opts.classId);
  const size = opts.size ?? 84;
  const uid = `cc-${++crestUid}`;
  const cls = opts.className ? `class-crest ${opts.className}` : 'class-crest';
  const monogramTag = opts.monogram
    ? `<text x="48" y="91" text-anchor="middle" font-size="7.5" font-weight="800" letter-spacing="1.6" fill="currentColor" opacity="0.82">${opts.monogram
        .slice(0, 3)
        .toUpperCase()
        .replace(/[<>&"]/g, '')}</text>`
    : '';
  return `<svg class="${cls}" data-class-crest="${entry.id}" viewBox="0 0 96 96" width="${size}" height="${size}" style="--crest-accent:${entry.accent}" aria-hidden="true" focusable="false">
  <defs>
    <pattern id="${uid}-dots" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <circle cx="3.5" cy="3.5" r="1.4" fill="#07080d" fill-opacity="0.22"/>
    </pattern>
  </defs>
  <g class="class-crest__plate">
    <circle cx="48" cy="48" r="44" fill="${entry.shadow}" fill-opacity="0.24" stroke="#07080d" stroke-width="2.8"/>
    <circle cx="48" cy="48" r="41" fill="url(#${uid}-dots)"/>
    <circle cx="48" cy="48" r="38" fill="none" stroke="${entry.accent}" stroke-width="1.4" stroke-dasharray="3 3" opacity="0.72"/>
    <path d="M48 3v7M48 86v7M3 48h7M86 48h7" stroke="${entry.accent}" stroke-width="2" opacity="0.78"/>
  </g>
  <g class="class-crest__emblem" color="${entry.accent}">${entry.svgInner}</g>
  ${monogramTag}
</svg>`;
}
