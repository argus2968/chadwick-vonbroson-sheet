/**
 * Curated Illustrated Archetype Portrait Gallery (Zero External Dependencies).
 *
 * 12 hand-authored graphic-novel SVG medallions with crisp ink linework, subtle halftone dots,
 * and vibrant jewel-tone palettes matching the Chadwick VonBroson visual language across all 4 themes.
 * Each entry encodes cleanly as a compact `data:image/svg+xml;utf8,...` URI for instant preview,
 * localStorage persistence, and portable HTML bundling.
 */

export interface CuratedPortrait {
  id: string;
  label: string;
  archetype: string;
  dataUrl: string;
}

function makeMedallionSvg(opts: {
  bg1: string;
  bg2: string;
  ring: string;
  accent: string;
  ink: string;
  motif: string;
  glyph: string;
}): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">
  <defs>
    <radialGradient id="g" cx="38%" cy="30%" r="72%">
      <stop offset="0%" stop-color="${opts.bg1}"/>
      <stop offset="100%" stop-color="${opts.bg2}"/>
    </radialGradient>
    <pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.1" fill="${opts.ink}" fill-opacity="0.14"/>
    </pattern>
  </defs>
  <rect width="160" height="160" fill="url(#g)"/>
  <rect width="160" height="160" fill="url(#dots)"/>
  <circle cx="80" cy="80" r="68" fill="none" stroke="${opts.ring}" stroke-width="4"/>
  <circle cx="80" cy="80" r="61" fill="none" stroke="${opts.ink}" stroke-width="2" stroke-dasharray="4 4" stroke-opacity="0.45"/>
  <path d="M12 134 Q80 112 148 134 L160 160 L0 160 Z" fill="${opts.ink}" fill-opacity="0.32"/>
  <g stroke="${opts.ink}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round">${opts.motif}</g>
  <rect x="46" y="128" width="68" height="20" rx="4" fill="${opts.ink}" stroke="${opts.ring}" stroke-width="2"/>
  <text x="80" y="142" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="10" letter-spacing="1.6" fill="${opts.accent}">${opts.glyph}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const CURATED_PORTRAITS: readonly CuratedPortrait[] = [
  {
    id: 'swashbuckler',
    label: 'Dashing Duelist',
    archetype: 'Rogue',
    dataUrl: makeMedallionSvg({
      bg1: '#a6343e',
      bg2: '#2d0f17',
      ring: '#e6b85c',
      accent: '#f7d98c',
      ink: '#150a0d',
      glyph: 'ROGUE',
      motif: `
        <path d="M40 112 L116 36 L124 44 L48 120 Z" fill="#f2ede1"/>
        <path d="M36 92 Q56 102 68 124 L58 128 Q46 108 30 100 Z" fill="#e6b85c"/>
        <circle cx="40" cy="118" r="8" fill="#e6b85c"/>
        <path d="M92 42 Q122 24 130 56 Q110 62 92 42 Z" fill="#f7d98c"/>`,
    }),
  },
  {
    id: 'arcanist',
    label: 'Starlight Scholar',
    archetype: 'Wizard',
    dataUrl: makeMedallionSvg({
      bg1: '#284a8e',
      bg2: '#0f1832',
      ring: '#69c2ff',
      accent: '#bfe6ff',
      ink: '#090e1c',
      glyph: 'WIZARD',
      motif: `
        <polygon points="80,26 92,62 130,62 99,84 110,120 80,98 50,120 61,84 30,62 68,62" fill="#69c2ff"/>
        <circle cx="80" cy="76" r="18" fill="#172a54"/>
        <circle cx="80" cy="76" r="7" fill="#f7d98c"/>`,
    }),
  },
  {
    id: 'paladin',
    label: 'Sunbound Sentinel',
    archetype: 'Paladin',
    dataUrl: makeMedallionSvg({
      bg1: '#c69332',
      bg2: '#3f280c',
      ring: '#fff1c1',
      accent: '#fff1c1',
      ink: '#1c1205',
      glyph: 'PALADIN',
      motif: `
        <path d="M44 40 L80 28 L116 40 L112 88 Q80 120 48 88 Z" fill="#f5ecd6"/>
        <path d="M80 34 L80 108 M56 64 L104 64" stroke="#c69332" stroke-width="8"/>
        <path d="M80 34 L80 108 M56 64 L104 64" stroke="#1c1205" stroke-width="2.5"/>`,
    }),
  },
  {
    id: 'warlock',
    label: 'Eldritch Pactbound',
    archetype: 'Warlock',
    dataUrl: makeMedallionSvg({
      bg1: '#652d85',
      bg2: '#1b0b28',
      ring: '#5ee8a7',
      accent: '#9cf7ca',
      ink: '#0e0615',
      glyph: 'WARLOCK',
      motif: `
        <path d="M28 76 Q80 32 132 76 Q80 120 28 76 Z" fill="#5ee8a7"/>
        <circle cx="80" cy="76" r="22" fill="#2c1140"/>
        <ellipse cx="80" cy="76" rx="7" ry="18" fill="#5ee8a7"/>
        <path d="M80 24 L80 36 M44 36 L52 46 M116 36 L108 46" stroke="#9cf7ca" stroke-width="3"/>`,
    }),
  },
  {
    id: 'barbarian',
    label: 'Stormbreaker',
    archetype: 'Barbarian',
    dataUrl: makeMedallionSvg({
      bg1: '#b83c2a',
      bg2: '#2e0d0a',
      ring: '#f2a452',
      accent: '#ffd39c',
      ink: '#160705',
      glyph: 'BARBARIAN',
      motif: `
        <rect x="74" y="26" width="12" height="96" rx="3" fill="#b38252"/>
        <path d="M74 42 Q40 28 34 62 Q40 96 74 82 Z" fill="#d9dfe6"/>
        <path d="M86 42 Q120 28 126 62 Q120 96 86 82 Z" fill="#d9dfe6"/>
        <circle cx="80" cy="62" r="9" fill="#f2a452"/>`,
    }),
  },
  {
    id: 'cleric',
    label: 'Twilight Aegis',
    archetype: 'Cleric',
    dataUrl: makeMedallionSvg({
      bg1: '#3c4a7d',
      bg2: '#12172b',
      ring: '#e8d8a6',
      accent: '#fff5d1',
      ink: '#090b16',
      glyph: 'CLERIC',
      motif: `
        <path d="M96 34 A40 40 0 1 0 96 114 A30 30 0 1 1 96 34 Z" fill="#fff5d1"/>
        <polygon points="104,54 109,66 122,68 112,77 115,90 104,83 93,90 96,77 86,68 99,66" fill="#69c2ff"/>`,
    }),
  },
  {
    id: 'druid',
    label: 'Wildgrove Warden',
    archetype: 'Druid',
    dataUrl: makeMedallionSvg({
      bg1: '#2d754f',
      bg2: '#0f261b',
      ring: '#b8e079',
      accent: '#d8f5a2',
      ink: '#08150f',
      glyph: 'DRUID',
      motif: `
        <path d="M80 116 C52 96 42 64 56 36 C70 50 76 62 80 76 C84 62 90 50 104 36 C118 64 108 96 80 116 Z" fill="#b8e079"/>
        <path d="M80 30 L80 116" stroke="#08150f" stroke-width="3.5"/>
        <circle cx="80" cy="48" r="10" fill="#f7d98c"/>`,
    }),
  },
  {
    id: 'fighter',
    label: 'Vanguard Champion',
    archetype: 'Fighter',
    dataUrl: makeMedallionSvg({
      bg1: '#697587',
      bg2: '#1f242c',
      ring: '#e6b85c',
      accent: '#f7d98c',
      ink: '#101318',
      glyph: 'FIGHTER',
      motif: `
        <path d="M72 28 L88 28 L92 94 L80 118 L68 94 Z" fill="#e8edf2"/>
        <rect x="46" y="84" width="68" height="12" rx="4" fill="#e6b85c"/>
        <circle cx="80" cy="112" r="9" fill="#c94a3f"/>`,
    }),
  },
  {
    id: 'ranger',
    label: 'Gloom Stalker',
    archetype: 'Ranger',
    dataUrl: makeMedallionSvg({
      bg1: '#2a5a4a',
      bg2: '#0d1f1a',
      ring: '#d4a96a',
      accent: '#f2d39b',
      ink: '#081410',
      glyph: 'RANGER',
      motif: `
        <path d="M54 32 Q112 76 54 120" fill="none" stroke="#d4a96a" stroke-width="8"/>
        <line x1="54" y1="34" x2="54" y2="118" stroke="#f2ede1" stroke-width="2.5"/>
        <line x1="36" y1="76" x2="118" y2="76" stroke="#f2d39b" stroke-width="4.5"/>
        <polygon points="124,76 106,66 110,76 106,86" fill="#e8edf2"/>`,
    }),
  },
  {
    id: 'monk',
    label: 'Lotus Striker',
    archetype: 'Monk',
    dataUrl: makeMedallionSvg({
      bg1: '#8c3b50',
      bg2: '#240f17',
      ring: '#f0b86e',
      accent: '#ffe0b3',
      ink: '#12070c',
      glyph: 'MONK',
      motif: `
        <circle cx="80" cy="74" r="34" fill="none" stroke="#f0b86e" stroke-width="6"/>
        <path d="M80 38 Q98 62 80 108 Q62 62 80 38 Z" fill="#ffe0b3"/>
        <path d="M48 76 Q72 64 80 108 Q54 100 48 76 Z" fill="#f0b86e"/>
        <path d="M112 76 Q88 64 80 108 Q106 100 112 76 Z" fill="#f0b86e"/>`,
    }),
  },
  {
    id: 'bard',
    label: 'Gilded Virtuoso',
    archetype: 'Bard',
    dataUrl: makeMedallionSvg({
      bg1: '#7e3066',
      bg2: '#240c1f',
      ring: '#f5cc6c',
      accent: '#ffebb3',
      ink: '#140611',
      glyph: 'BARD',
      motif: `
        <ellipse cx="74" cy="90" rx="28" ry="26" fill="#e69a55"/>
        <rect x="86" y="34" width="10" height="44" transform="rotate(28 86 34)" fill="#f5cc6c"/>
        <circle cx="74" cy="90" r="9" fill="#240c1f"/>
        <path d="M40 48 Q54 34 64 46" fill="none" stroke="#ffebb3" stroke-width="4"/>`,
    }),
  },
  {
    id: 'artificer',
    label: 'Runesmith',
    archetype: 'Artificer',
    dataUrl: makeMedallionSvg({
      bg1: '#236973',
      bg2: '#0d2226',
      ring: '#e69f55',
      accent: '#ffd39c',
      ink: '#071417',
      glyph: 'ARTIFICER',
      motif: `
        <circle cx="80" cy="74" r="30" fill="#e69f55"/>
        <circle cx="80" cy="74" r="14" fill="#0d2226"/>
        <circle cx="80" cy="74" r="6" fill="#69e6f5"/>
        <path d="M80 32 L80 42 M80 106 L80 116 M38 74 L48 74 M112 74 L122 74 M50 44 L58 52 M102 96 L110 104 M110 44 L102 52 M58 96 L50 104" stroke="#e69f55" stroke-width="8"/>`,
    }),
  },
  {
    id: 'sorcerer',
    label: 'Draconic Flame',
    archetype: 'Sorcerer',
    dataUrl: makeMedallionSvg({
      bg1: '#c44225',
      bg2: '#330e0c',
      ring: '#ffd059',
      accent: '#fff0ad',
      ink: '#1a0605',
      glyph: 'SORCERER',
      motif: `
        <path d="M80 26 C106 54 118 74 108 102 C100 118 60 118 52 102 C42 74 58 56 80 26 Z" fill="#ff8933"/>
        <path d="M80 50 C96 70 98 86 90 102 C84 110 76 110 70 102 C62 86 66 70 80 50 Z" fill="#fff0ad"/>`,
    }),
  },
];

export function defaultPortraitForClass(className: string): string {
  const low = className.trim().toLowerCase();
  const match = CURATED_PORTRAITS.find((p) => p.archetype.toLowerCase() === low || p.id === low);
  return match?.dataUrl ?? CURATED_PORTRAITS[0]!.dataUrl;
}
