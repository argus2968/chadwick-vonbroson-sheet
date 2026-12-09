/**
 * Breaking-the-Frame Hades-Style Graphic-Novel NPC Dialogue Bust Generator.
 * Produces rich, multi-layered 260×300 SVG portraits with:
 *   - Breaking-the-frame crown / shoulder silhouettes extending above the frame top
 *   - Rotated 45° Ben-Day halftone chiaroscuro + directional ink hatching
 *   - Mood-driven rim lighting, expression, and arcane/elemental aura (`calm|tense|hostile|amused|wounded|arcane`)
 *   - Species & role differentiation (`dwarf`, `elf`, `tiefling`, `goblin`, `orc`, `dragonborn`, `human`)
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
  eye: string;
}

const MOOD_PALETTES: Record<NpcBustMood, MoodPalette> = {
  calm: {
    bgTop: '#1c333b',
    bgBot: '#091217',
    rim: '#e8c468',
    accent: '#5ee8c4',
    halo: '#f4d98c',
    eye: '#ffe8a8',
  },
  tense: {
    bgTop: '#26304a',
    bgBot: '#0a0e1a',
    rim: '#f09c38',
    accent: '#38d8f0',
    halo: '#f5b858',
    eye: '#a6f0ff',
  },
  hostile: {
    bgTop: '#561218',
    bgBot: '#100508',
    rim: '#ff3428',
    accent: '#ff9628',
    halo: '#e81e24',
    eye: '#ffcf48',
  },
  amused: {
    bgTop: '#3e294f',
    bgBot: '#120b1a',
    rim: '#f5cc4c',
    accent: '#54e8a4',
    halo: '#ffe078',
    eye: '#ffe99c',
  },
  wounded: {
    bgTop: '#45141a',
    bgBot: '#12070a',
    rim: '#d42228',
    accent: '#9a7070',
    halo: '#99181c',
    eye: '#f0b8a8',
  },
  arcane: {
    bgTop: '#2b1954',
    bgBot: '#0b071a',
    rim: '#a654ff',
    accent: '#38f0e2',
    halo: '#c98aff',
    eye: '#5efaff',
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

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SKIN_TONES = ['#e2b894', '#c9966e', '#9c6848', '#f0cfb2', '#734832', '#d4a684'] as const;
const HAIR_TONES = ['#241914', '#6b2c1a', '#b87634', '#d8d2c8', '#141724', '#8f3024'] as const;

let bustUid = 0;

export function generateNpcBustSvg(input: NpcBustInput): string {
  const mood = normalizeNpcMood(input.mood);
  const pal = MOOD_PALETTES[mood];
  const uid = `nb${++bustUid}`;
  const h = hashSeed(`${input.seed ?? input.id}:${input.name}:${input.species ?? ''}`);
  const ink = '#06070c';

  const sp = (input.species ?? '').toLowerCase();
  const role = (input.role ?? '').toLowerCase();
  const isDwarf = /dwarf/.test(sp);
  const isElf = /elf/.test(sp);
  const isTiefling = /tiefling|fiend/.test(sp);
  const isGoblin = /goblin|orc/.test(sp);
  const isCorsair = /corsair|pirate|captain|smuggler/.test(role) || /vane/.test(input.name.toLowerCase());
  const isInnkeeper = /innkeeper|barkeep|tavern/.test(role) || /brenna/.test(input.name.toLowerCase());
  const isMagistrate = /magistrate|noble|patron|broker/.test(role) || /corvus/.test(input.name.toLowerCase());
  const isMage = /mage|wizard|hexer|warlock|sorcerer|arcane/.test(role);

  const skin = isGoblin ? '#6db36c' : isTiefling ? '#b8464e' : SKIN_TONES[h % SKIN_TONES.length]!;
  const hair = isDwarf ? '#9c3e1f' : HAIR_TONES[(h >>> 4) % HAIR_TONES.length]!;
  const coat = isCorsair ? '#7a1c20' : isInnkeeper ? '#2c4f44' : isMagistrate ? '#2c1e44' : isMage ? '#20325a' : '#2a2c38';
  const collar = isCorsair ? '#d43829' : isInnkeeper ? '#d8a648' : isMagistrate ? '#a88438' : '#7486a8';

  const headW = isDwarf ? 40 : isElf ? 30 : 34;
  const shoulderW = isDwarf ? 86 : 74;

  // Expression geometry per mood
  let browL = 'M105 112 L123 115';
  let browR = 'M155 112 L137 115';
  let mouth = 'M119 148 Q130 152 141 148';
  if (mood === 'hostile') {
    browL = 'M103 108 L124 120';
    browR = 'M157 108 L136 120';
    mouth = 'M117 152 Q130 144 143 152';
  } else if (mood === 'tense') {
    browL = 'M104 110 L124 117';
    browR = 'M156 113 L136 117';
    mouth = 'M118 150 L142 149';
  } else if (mood === 'amused') {
    browL = 'M105 110 Q114 103 123 111';
    browR = 'M137 114 L155 111';
    mouth = 'M117 146 Q131 157 146 144';
  } else if (mood === 'wounded') {
    browL = 'M104 117 L123 109';
    browR = 'M156 117 L137 109';
    mouth = 'M118 152 Q130 146 142 153';
  } else if (mood === 'arcane') {
    browL = 'M104 111 L123 113';
    browR = 'M156 111 L137 113';
    mouth = 'M121 149 Q130 151 139 149';
  }

  // Species extras
  let speciesExtras = '';
  if (isElf || isGoblin) {
    const earLen = isGoblin ? 32 : 24;
    speciesExtras += `
      <polygon points="${130 - headW + 2},118 ${130 - headW - earLen},102 ${130 - headW + 4},132" fill="${skin}" stroke="${ink}" stroke-width="2.6"/>
      <polygon points="${130 + headW - 2},118 ${130 + headW + earLen},102 ${130 + headW - 4},132" fill="${skin}" stroke="${ink}" stroke-width="2.6"/>
    `;
  }
  if (isTiefling) {
    speciesExtras += `
      <path d="M104 82 Q78 46 92 20 Q96 48 114 72 Z" fill="#2c141c" stroke="${ink}" stroke-width="2.6"/>
      <path d="M156 82 Q182 46 168 20 Q164 48 146 72 Z" fill="#2c141c" stroke="${ink}" stroke-width="2.6"/>
    `;
  }
  if (isDwarf) {
    speciesExtras += `
      <path d="M96 136 Q130 186 164 136 L154 188 L130 198 L106 188 Z" fill="${hair}" stroke="${ink}" stroke-width="3"/>
      <path d="M114 158 L118 190 M130 162 L130 194 M146 158 L142 190" stroke="${ink}" stroke-width="2.2"/>
    `;
  }

  // Role headgear breaking top frame!
  let crownGear = '';
  if (isCorsair) {
    crownGear = `
      <path d="M62 72 Q130 18 198 68 L174 88 Q130 74 86 88 Z" fill="#17141c" stroke="${ink}" stroke-width="3.2"/>
      <path d="M84 74 Q130 42 176 74" fill="none" stroke="${pal.rim}" stroke-width="3"/>
      <path d="M168 56 Q192 24 206 44 Q188 64 168 56 Z" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
    `;
  } else if (isMagistrate || isMage) {
    crownGear = `
      <path d="M74 96 Q130 10 186 96 L168 82 Q130 44 92 82 Z" fill="${coat}" stroke="${ink}" stroke-width="3"/>
      <polygon points="130,22 140,42 130,54 120,42" fill="${pal.accent}" stroke="${ink}" stroke-width="2"/>
    `;
  } else {
    crownGear = `
      <path d="M88 86 Q130 44 172 86 Q168 56 130 50 Q92 56 88 86 Z" fill="${hair}" stroke="${ink}" stroke-width="3"/>
    `;
  }

  // Mood FX layer
  let moodLayer = '';
  if (mood === 'hostile') {
    moodLayer = `
      <polygon points="18,170 54,100 64,126" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
      <polygon points="242,170 206,100 196,126" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
    `;
  } else if (mood === 'arcane') {
    moodLayer = `
      <polygon points="130,12 198,52 198,132 130,172 62,132 62,52" fill="none" stroke="${pal.accent}" stroke-width="2" stroke-dasharray="7 4"/>
      <circle cx="52" cy="76" r="5" fill="${pal.accent}" stroke="${ink}" stroke-width="1.6"/>
      <circle cx="208" cy="76" r="5" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
    `;
  } else if (mood === 'wounded') {
    moodLayer = `
      <path d="M98 112 L116 144" stroke="#d81e24" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M24 218 L236 112" stroke="#c8181e" stroke-width="4" opacity="0.68"/>
    `;
  } else if (mood === 'tense') {
    moodLayer = `
      <path d="M26 78 L58 64 M26 94 L52 84 M234 78 L202 64 M234 94 L208 84" stroke="${pal.rim}" stroke-width="3" stroke-linecap="round"/>
    `;
  } else if (mood === 'amused') {
    moodLayer = `
      <polygon points="48,66 53,76 63,80 53,84 48,94 43,84 33,80 43,76" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
      <polygon points="212,56 216,64 224,68 216,72 212,80 208,72 200,68 208,64" fill="${pal.accent}" stroke="${ink}" stroke-width="1.4"/>
    `;
  } else {
    moodLayer = `
      <circle cx="54" cy="84" r="4" fill="${pal.accent}" opacity="0.85"/>
      <circle cx="206" cy="96" r="3.2" fill="${pal.rim}" opacity="0.85"/>
    `;
  }

  return `<svg class="hades-bust" data-testid="hades-dialogue-bust" data-npc-id="${input.id}" data-speaker-mood="${mood}" viewBox="0 0 260 300" width="260" height="300" role="img" aria-label="${input.name.replace(/"/g, '&quot;')} portrait (${mood})">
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
      <circle cx="4.5" cy="4.5" r="2.2" fill="${pal.rim}" fill-opacity="0.22"/>
    </pattern>
    <pattern id="${uid}-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
      <line x1="0" y1="0" x2="0" y2="7" stroke="${ink}" stroke-width="1.8"/>
    </pattern>
    <filter id="${uid}-sh" x="-12%" y="-12%" width="128%" height="128%">
      <feDropShadow dx="4" dy="5" stdDeviation="0" flood-color="#04050a" flood-opacity="0.92"/>
    </filter>
  </defs>

  <g class="bust__plate">
    <path d="M18 48 L242 26 L248 286 L12 286 Z" fill="url(#${uid}-bg)" stroke="${ink}" stroke-width="4.5"/>
    <polygon points="154,34 242,26 248,286 92,286" fill="${ink}" opacity="0.34"/>
    <path d="M18 48 L242 26 L248 286 L12 286 Z" fill="url(#${uid}-dots)"/>
    <polygon points="12,188 94,286 12,286" fill="url(#${uid}-hatch)" opacity="0.6"/>
    <circle cx="130" cy="112" r="78" fill="none" stroke="url(#${uid}-rim)" stroke-width="2.4" opacity="0.68"/>
    <line x1="204" y1="30" x2="122" y2="286" stroke="${pal.rim}" stroke-width="2.4" opacity="0.72"/>
  </g>

  <g class="bust__mood">
    ${moodLayer}
  </g>

  <g class="bust__character" filter="url(#${uid}-sh)">
    <path d="M${130 - shoulderW} 288 L${130 - shoulderW + 18} 192 L106 168 H154 L${130 + shoulderW - 18} 192 L${130 + shoulderW} 288 Z" fill="${coat}" stroke="${ink}" stroke-width="3.6"/>
    <path d="M84 180 L130 242 L176 180 L162 288 H98 Z" fill="${collar}" stroke="${ink}" stroke-width="2.8"/>
    <rect x="114" y="150" width="32" height="32" rx="6" fill="${skin}" stroke="${ink}" stroke-width="2.8"/>
    ${speciesExtras}
    <path d="M${130 - headW} 88 Q130 68 ${130 + headW} 88 L${130 + headW - 4} 140 Q130 164 ${130 - headW + 4} 140 Z" fill="${skin}" stroke="${ink}" stroke-width="3.4"/>
    <path d="M130 78 Q${130 + headW} 84 ${130 + headW - 4} 140 Q130 162 128 158 L134 114 Z" fill="${ink}" opacity="0.22"/>
    <path d="${browL}" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>
    <path d="${browR}" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>
    <ellipse cx="115" cy="123" rx="6" ry="4" fill="#ffffff" stroke="${ink}" stroke-width="1.8"/>
    <ellipse cx="145" cy="123" rx="6" ry="4" fill="#ffffff" stroke="${ink}" stroke-width="1.8"/>
    <circle cx="115" cy="123" r="2.6" fill="${pal.eye}"/>
    <circle cx="145" cy="123" r="2.6" fill="${pal.eye}"/>
    <path d="M130 122 L126 138 L134 140" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${mouth}" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
    ${crownGear}
  </g>

  <g class="bust__rim">
    <path d="M18 48 L242 26 L248 286 L12 286 Z" fill="none" stroke="url(#${uid}-rim)" stroke-width="2.2" opacity="0.78"/>
    <rect x="34" y="268" width="192" height="24" rx="3" fill="${ink}" stroke="${pal.rim}" stroke-width="2"/>
    <text x="130" y="284" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="11" letter-spacing="1.8" fill="${pal.halo}">${input.name
      .toUpperCase()
      .slice(0, 22)
      .replace(/[<>&"]/g, '')}</text>
  </g>
</svg>`;
}
