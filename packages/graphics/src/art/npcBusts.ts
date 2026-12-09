/**
 * Breaking-the-Frame Heraldic NPC Dialogue Sigil & Faction Plate Generator (`Mignola × Hades II × Persona 5`).
 * Zero crude cubist/cartoon faces — renders dramatic, breaking-the-frame heraldic faction medallions,
 * role emblems (forged tavern tankard & hearth flame for innkeepers, crossed corsair sabres & tricorn for
 * pirates, arcane astrolabe for mages, waxed magistrate signet for nobles), and crisp monogrammed crests
 * with mood-reactive rim lighting, Persona `-12deg` chiaroscuro wedges, and 45° Ben-Day halftones.
 */
import type { DialogueMood } from '@chadwick/core';
import type { ThemeId } from '../types';

export type NpcBustMood = 'calm' | 'tense' | 'hostile' | 'amused' | 'wounded' | 'arcane';

export interface NpcBustInput {
  id: string;
  name: string;
  species?: string;
  role?: string;
  mood: NpcBustMood | DialogueMood | string;
  theme?: ThemeId;
  seed?: string;
}

interface MoodPalette {
  bgTop: string;
  bgBot: string;
  rim: string;
  accent: string;
  halo: string;
  coat: string;
}

const MOOD_PALETTES: Record<NpcBustMood, MoodPalette> = {
  calm: {
    bgTop: '#1c333b',
    bgBot: '#081016',
    rim: '#e8c468',
    accent: '#5ee8c4',
    halo: '#f7e09e',
    coat: '#1e353d',
  },
  tense: {
    bgTop: '#24304c',
    bgBot: '#090d19',
    rim: '#f09c38',
    accent: '#38d8f0',
    halo: '#f7c16c',
    coat: '#1c2640',
  },
  hostile: {
    bgTop: '#561218',
    bgBot: '#0e0407',
    rim: '#ff3428',
    accent: '#ff9628',
    halo: '#ff7066',
    coat: '#3d1015',
  },
  amused: {
    bgTop: '#3e294f',
    bgBot: '#100918',
    rim: '#f5cc4c',
    accent: '#54e8a4',
    halo: '#ffe48a',
    coat: '#2e1d3d',
  },
  wounded: {
    bgTop: '#45141a',
    bgBot: '#110609',
    rim: '#d42228',
    accent: '#e0897e',
    halo: '#f08282',
    coat: '#2f1014',
  },
  arcane: {
    bgTop: '#2b1954',
    bgBot: '#090617',
    rim: '#a654ff',
    accent: '#38f0e2',
    halo: '#d49eff',
    coat: '#221445',
  },
};

export function normalizeNpcMood(mood: string): NpcBustMood {
  const m = mood.trim().toLowerCase();
  if (m === 'calm' || m === 'friendly' || m === 'neutral') return 'calm';
  if (m === 'tense' || m === 'alarmed' || m === 'suspicious') return 'tense';
  if (m === 'hostile' || m === 'menacing') return 'hostile';
  if (m === 'amused' || m === 'triumphant') return 'amused';
  if (m === 'wounded' || m === 'sorrowful') return 'wounded';
  if (m === 'arcane' || m === 'mysterious') return 'arcane';
  return 'calm';
}

let bustUid = 0;

function monogramOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'NP';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[words.length - 1]![0] ?? ''}`.toUpperCase();
}

export function generateNpcBustSvg(input: NpcBustInput): string {
  const mood = normalizeNpcMood(input.mood);
  const pal = MOOD_PALETTES[mood];
  const uid = `nb${++bustUid}`;
  const ink = '#06070c';

  const role = (input.role ?? '').toLowerCase();
  const lowerName = input.name.toLowerCase();
  const isBrenna = /brenna/.test(lowerName);
  const isCorsair = /corsair|pirate|captain|smuggler|cutthroat/.test(role) || /vane/.test(lowerName);
  const isInnkeeper = /innkeeper|barkeep|tavern/.test(role) || isBrenna;
  const isMagistrate = /magistrate|noble|patron|broker/.test(role) || /corvus/.test(lowerName);
  const isMage = /mage|wizard|hexer|warlock|sorcerer|arcane/.test(role);
  const monogram = monogramOf(input.name);
  const roleLabel = (
    input.role ||
    (isInnkeeper ? 'TAVERN KEEPER' : isCorsair ? 'CORSAIR' : isMagistrate ? 'MAGISTRATE' : isMage ? 'ARCANIST' : 'NPC')
  )
    .toUpperCase()
    .slice(0, 18)
    .replace(/[<>&"]/g, '');

  // Breaking-the-frame heraldic emblem rising proudly above y=26..48 plate top!
  let emblem = '';
  if (isInnkeeper) {
    // Forged Copper Hearth Tankard + Hammered Anvil Crown + Rising Hearth Flame breaking top frame
    emblem = `
      <!-- Breaking-the-frame hearth flame plume -->
      <path d="M130 6 C152 30 166 56 158 88 L130 74 L102 88 C94 56 108 30 130 6 Z" fill="${pal.rim}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M130 22 C143 38 150 56 144 76 L130 66 L116 76 C110 56 117 38 130 22 Z" fill="${pal.halo}"/>
      <!-- Sculpted octagonal tavern shield -->
      <polygon points="130,52 192,82 204,154 176,222 130,248 84,222 56,154 68,82" fill="${pal.coat}" stroke="${ink}" stroke-width="4"/>
      <polygon points="130,52 192,82 204,154 176,222 130,248" fill="${ink}" opacity="0.52"/>
      <polygon points="130,64 182,88 192,152 168,212 130,234 92,212 68,152 78,88" fill="none" stroke="${pal.rim}" stroke-width="2" opacity="0.82"/>
      <!-- Heavy copper tankard silhouette & crossed oak ladle/keys -->
      <path d="M96 108 H156 L162 194 H90 Z" fill="#b86b2b" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M128 108 H156 L162 194 H128 Z" fill="${ink}" opacity="0.54"/>
      <path d="M158 124 H178 V176 H160" fill="none" stroke="${pal.rim}" stroke-width="6.5" stroke-linejoin="round"/>
      <rect x="88" y="102" width="76" height="12" fill="${pal.rim}" stroke="${ink}" stroke-width="2.4"/>
      <rect x="86" y="186" width="80" height="12" fill="${pal.rim}" stroke="${ink}" stroke-width="2.4"/>
      <!-- Monogram diamond seal -->
      <polygon points="126,128 148,150 126,172 104,150" fill="${ink}" stroke="${pal.rim}" stroke-width="2.2"/>
      <text x="126" y="156" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="18" letter-spacing="1" fill="${pal.halo}">${monogram}</text>
    `;
  } else if (isCorsair) {
    // Breaking-the-frame Jagged Tricorn & Crossed Sabres + Anchor Crest
    emblem = `
      <path d="M46 66 L130 8 L214 66 L178 90 L130 72 L82 90 Z" fill="#17131e" stroke="${ink}" stroke-width="3.6" stroke-linejoin="round"/>
      <path d="M130 8 L214 66 L178 90 L130 72 Z" fill="${ink}"/>
      <path d="M52 64 L130 12 L204 64" fill="none" stroke="${pal.rim}" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M130 68 L194 94 V162 C194 202 166 232 130 248 C94 232 66 202 66 162 V94 Z" fill="${pal.coat}" stroke="${ink}" stroke-width="4"/>
      <path d="M130 68 L194 94 V162 C194 202 166 232 130 248 Z" fill="${ink}" opacity="0.58"/>
      <polygon points="44,218 206,82 216,94 54,230" fill="#e6edf5" stroke="${ink}" stroke-width="2.8"/>
      <polygon points="216,218 54,82 44,94 206,230" fill="#e6edf5" stroke="${ink}" stroke-width="2.8"/>
      <polygon points="130,118 164,154 130,190 96,154" fill="${ink}" stroke="${pal.rim}" stroke-width="2.6"/>
      <text x="130" y="161" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="20" letter-spacing="1" fill="${pal.halo}">${monogram}</text>
    `;
  } else if (isMage || mood === 'arcane') {
    // Breaking-the-frame Arcane Astrolabe Spire & Geometric Star Seal
    emblem = `
      <polygon points="130,8 148,54 196,68 156,102 166,150 130,126 94,150 104,102 64,68 112,54" fill="${pal.rim}" stroke="${ink}" stroke-width="3"/>
      <polygon points="130,52 198,92 198,196 130,242 62,196 62,92" fill="${pal.coat}" stroke="${ink}" stroke-width="4"/>
      <polygon points="130,52 198,92 198,196 130,242" fill="${ink}" opacity="0.54"/>
      <polygon points="130,68 184,100 184,186 130,224 76,186 76,100" fill="none" stroke="${pal.accent}" stroke-width="2.2" stroke-dasharray="10 5"/>
      <polygon points="130,104 168,144 130,184 92,144" fill="${ink}" stroke="${pal.accent}" stroke-width="2.6"/>
      <text x="130" y="151" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="20" letter-spacing="1" fill="${pal.halo}">${monogram}</text>
    `;
  } else if (isMagistrate) {
    // Breaking-the-frame Crowned Noble Signet & Balance Scales
    emblem = `
      <path d="M72 68 L84 18 L112 44 L130 8 L148 44 L176 18 L188 68 Z" fill="${pal.rim}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M130 68 L194 90 V164 C194 204 166 232 130 248 C94 232 66 204 66 164 V90 Z" fill="${pal.coat}" stroke="${ink}" stroke-width="4"/>
      <path d="M130 68 L194 90 V164 C194 204 166 232 130 248 Z" fill="${ink}" opacity="0.54"/>
      <polygon points="130,114 166,152 130,190 94,152" fill="${ink}" stroke="${pal.rim}" stroke-width="2.6"/>
      <text x="130" y="159" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="20" letter-spacing="1" fill="${pal.halo}">${monogram}</text>
    `;
  } else {
    // Universal Heraldic Guild Escutcheon breaking top frame with gilded fleur spire
    emblem = `
      <polygon points="130,8 148,46 130,68 112,46" fill="${pal.rim}" stroke="${ink}" stroke-width="3"/>
      <path d="M130 52 L194 84 V162 C194 202 166 232 130 248 C94 232 66 202 66 162 V84 Z" fill="${pal.coat}" stroke="${ink}" stroke-width="4"/>
      <path d="M130 52 L194 84 V162 C194 202 166 232 130 248 Z" fill="${ink}" opacity="0.54"/>
      <path d="M130 64 L182 90 V160 C182 192 158 218 130 232 C102 218 78 192 78 160 V90 Z" fill="none" stroke="${pal.rim}" stroke-width="2" opacity="0.82"/>
      <polygon points="130,112 166,148 130,184 94,148" fill="${ink}" stroke="${pal.rim}" stroke-width="2.6"/>
      <text x="130" y="155" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="20" letter-spacing="1" fill="${pal.halo}">${monogram}</text>
    `;
  }

  let moodLayer = '';
  if (mood === 'hostile') {
    moodLayer = `
      <polygon points="12,174 56,88 66,122" fill="${pal.rim}" stroke="${ink}" stroke-width="2.2"/>
      <polygon points="248,168 204,84 194,118" fill="${pal.rim}" stroke="${ink}" stroke-width="2.2"/>
    `;
  } else if (mood === 'arcane') {
    moodLayer = `
      <polygon points="44,66 52,78 44,90 36,78" fill="${pal.accent}" stroke="${ink}" stroke-width="1.8"/>
      <polygon points="216,62 224,74 216,86 208,74" fill="${pal.rim}" stroke="${ink}" stroke-width="1.8"/>
    `;
  } else if (mood === 'wounded') {
    moodLayer = `
      <polygon points="18,224 242,102 246,112 22,234" fill="#d81e24" opacity="0.78"/>
    `;
  } else if (mood === 'tense') {
    moodLayer = `
      <polygon points="18,74 60,56 56,66 20,82" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
      <polygon points="242,68 200,52 204,62 240,76" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
    `;
  } else if (mood === 'amused') {
    moodLayer = `
      <polygon points="44,62 49,74 61,79 49,84 44,96 39,84 27,79 39,74" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
    `;
  } else {
    moodLayer = `
      <polygon points="46,74 54,84 46,94 38,84" fill="${pal.accent}" stroke="${ink}" stroke-width="1.5"/>
      <polygon points="214,84 220,92 214,100 208,92" fill="${pal.rim}" stroke="${ink}" stroke-width="1.5"/>
    `;
  }

  return `<svg class="hades-bust" data-testid="hades-dialogue-bust" data-npc-id="${input.id}" data-speaker-mood="${mood}" viewBox="0 0 260 300" width="260" height="300" role="img" aria-label="${input.name.replace(/"/g, '&quot;')} heraldic crest (${mood})">
  <defs>
    <linearGradient id="${uid}-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.bgTop}"/>
      <stop offset="100%" stop-color="${pal.bgBot}"/>
    </linearGradient>
    <linearGradient id="${uid}-rim" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${pal.rim}"/>
      <stop offset="100%" stop-color="${pal.accent}"/>
    </linearGradient>
    <pattern id="${uid}-dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <circle cx="4.5" cy="4.5" r="2" fill="${pal.rim}" fill-opacity="0.22"/>
    </pattern>
    <pattern id="${uid}-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
      <line x1="0" y1="0" x2="0" y2="7" stroke="${ink}" stroke-width="1.8"/>
    </pattern>
    <clipPath id="${uid}-plate-clip">
      <path d="M18 48 L242 26 L248 286 L12 286 Z"/>
    </clipPath>
    <filter id="${uid}-sh" x="-12%" y="-12%" width="128%" height="128%">
      <feDropShadow dx="4" dy="5" stdDeviation="0" flood-color="#04050a" flood-opacity="0.94"/>
    </filter>
  </defs>

  <g class="bust__plate" clip-path="url(#${uid}-plate-clip)">
    <rect x="0" y="0" width="260" height="300" fill="url(#${uid}-bg)"/>
    <g transform="translate(130 150) skewX(-12) translate(-130 -150)">
      <polygon points="154,14 268,14 268,296 96,296" fill="${ink}" opacity="0.46"/>
      <polygon points="172,14 198,14 136,296 110,296" fill="${pal.rim}" opacity="0.22"/>
      <line x1="172" y1="14" x2="110" y2="296" stroke="${pal.rim}" stroke-width="2.5" opacity="0.82"/>
    </g>
    <rect x="0" y="0" width="260" height="300" fill="url(#${uid}-dots)"/>
    <polygon points="12,186 102,286 12,286" fill="url(#${uid}-hatch)" opacity="0.64"/>
    <polygon points="130,36 190,62 212,120 188,176 130,200 72,176 48,120 70,62" fill="none" stroke="url(#${uid}-rim)" stroke-width="2" opacity="0.62"/>
  </g>
  <path d="M18 48 L242 26 L248 286 L12 286 Z" fill="none" stroke="${ink}" stroke-width="4.5"/>

  <g class="bust__mood">
    ${moodLayer}
  </g>

  <g class="bust__character" filter="url(#${uid}-sh)">
    ${emblem}
  </g>

  <g class="bust__rim">
    <path d="M18 48 L242 26 L248 286 L12 286 Z" fill="none" stroke="url(#${uid}-rim)" stroke-width="2.4" opacity="0.82"/>
    <polygon points="24,254 236,251 230,292 20,292" fill="${ink}" stroke="${pal.rim}" stroke-width="2"/>
    <text x="130" y="271" text-anchor="middle" font-family="Georgia,serif" font-weight="800" font-size="11.5" letter-spacing="1.6" fill="${pal.halo}">${input.name
      .toUpperCase()
      .slice(0, 22)
      .replace(/[<>&"]/g, '')}</text>
    <text x="130" y="285" text-anchor="middle" font-family="monospace" font-weight="700" font-size="8.5" letter-spacing="1.4" fill="${pal.accent}">${roleLabel}</text>
  </g>
</svg>`;
}
