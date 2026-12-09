/**
 * Breaking-the-Frame Mignola × Persona 5 × Hades II Graphic-Novel NPC Dialogue Bust Generator.
 * Produces rich, multi-layered 260×300 SVG portraits with:
 *   - Dynamic 3/4 asymmetrical portraits breaking above the skewed plate top
 *   - Heavy `#06070c` chiaroscuro ink cuts + razor-sharp angular eye-slits (zero `<circle>` dot-eyes)
 *   - `-12deg` Persona backdrop wedges, rotated 45° Ben-Day halftone, directional ink hatching & 2.5px rim-light contours
 *   - Mood-driven rim lighting, expression, and geometric aura (`calm|tense|hostile|amused|wounded|arcane`)
 *   - Species & role differentiation (`dwarf`, `elf`, `half-elf`, `tiefling`, `goblin`, `orc`, `dragonborn`, `human`)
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
    halo: '#ff5248',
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
    accent: '#b87e7e',
    halo: '#eb6c6c',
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
const HAIR_TONES = ['#241914', '#7a2f1a', '#b87634', '#d8d2c8', '#141724', '#9e3824'] as const;

let bustUid = 0;

export function generateNpcBustSvg(input: NpcBustInput): string {
  const mood = normalizeNpcMood(input.mood);
  const pal = MOOD_PALETTES[mood];
  const uid = `nb${++bustUid}`;
  const h = hashSeed(`${input.seed ?? input.id}:${input.name}:${input.species ?? ''}`);
  const ink = '#06070c';

  const sp = (input.species ?? '').toLowerCase();
  const role = (input.role ?? '').toLowerCase();
  const lowerName = input.name.toLowerCase();

  const isDwarf = /dwarf/.test(sp);
  const isElf = /elf/.test(sp);
  const isTiefling = /tiefling|fiend/.test(sp);
  const isGoblin = /goblin|orc/.test(sp);
  const isDragonborn = /dragon/.test(sp);
  const isBrenna = /brenna/.test(lowerName);
  const isCorsair = /corsair|pirate|captain|smuggler/.test(role) || /vane/.test(lowerName);
  const isInnkeeper = /innkeeper|barkeep|tavern/.test(role) || isBrenna;
  const isMagistrate = /magistrate|noble|patron|broker/.test(role) || /corvus/.test(lowerName);
  const isMage = /mage|wizard|hexer|warlock|sorcerer|arcane/.test(role);

  const skin = isGoblin
    ? '#6db36c'
    : isTiefling
      ? '#b8464e'
      : isDragonborn
        ? '#b8442a'
        : SKIN_TONES[h % SKIN_TONES.length]!;
  const hair = isDwarf ? '#a43e1c' : isMagistrate ? '#191a24' : HAIR_TONES[(h >>> 4) % HAIR_TONES.length]!;
  const coat = isCorsair
    ? '#7a1c20'
    : isInnkeeper
      ? '#27473e'
      : isMagistrate
        ? '#26183d'
        : isMage
          ? '#1e2f56'
          : '#262834';
  const collar = isCorsair ? '#d43829' : isInnkeeper ? '#c98838' : isMagistrate ? '#a88438' : '#647696';

  // 3/4 head proportions (turned slightly right toward dialogue slab)
  const jawW = isDwarf ? 42 : isElf ? 31 : 35;
  const shoulderW = isDwarf ? 92 : 78;

  // Mood-driven angular brow & eye-slit geometry (ZERO <circle>/<ellipse> dot-eyes)
  let browL = 'M100 105 L126 109 L123 114 L102 111 Z';
  let browR = 'M140 110 L161 104 L158 110 L141 114 Z';
  let eyeL = 'M103 116 L124 119 L119 124 L105 122 Z';
  let eyeR = 'M141 119 L158 115 L155 121 L142 123 Z';
  let irisL = '111,117 118,118 116,123 110,122';
  let irisR = '146,118 153,116 151,121 145,122';
  let mouth = 'M116 149 L136 148 L145 145';

  if (mood === 'hostile') {
    browL = 'M99 100 L127 113 L123 118 L100 108 Z';
    browR = 'M139 113 L163 100 L160 108 L140 118 Z';
    eyeL = 'M103 114 L125 120 L118 124 L104 120 Z';
    eyeR = 'M140 120 L158 114 L154 120 L141 124 Z';
    mouth = 'M114 152 L127 146 L146 151';
  } else if (mood === 'tense') {
    browL = 'M100 103 L126 112 L122 116 L101 110 Z';
    browR = 'M140 112 L160 107 L157 112 L141 116 Z';
    eyeL = 'M104 116 L124 119 L119 123 L105 121 Z';
    eyeR = 'M141 119 L157 116 L154 121 L142 122 Z';
    mouth = 'M116 150 L132 149 L145 151';
  } else if (mood === 'amused') {
    browL = 'M100 104 L114 97 L125 106 L113 103 Z';
    browR = 'M140 108 L159 103 L157 109 L141 112 Z';
    eyeL = 'M103 115 L124 117 L119 123 L105 121 Z';
    eyeR = 'M141 118 L158 114 L155 120 L142 122 Z';
    mouth = 'M115 147 L133 153 L148 143';
  } else if (mood === 'wounded') {
    browL = 'M100 112 L124 102 L125 108 L102 117 Z';
    browR = 'M140 102 L160 111 L157 116 L140 108 Z';
    eyeL = 'M104 118 L123 119 L118 124 L105 123 Z';
    eyeR = 'M141 119 L156 117 L153 122 L142 123 Z';
    mouth = 'M115 153 L130 147 L145 154';
  } else if (mood === 'arcane') {
    browL = 'M100 103 L126 107 L124 112 L101 109 Z';
    browR = 'M140 107 L161 103 L159 109 L141 112 Z';
    eyeL = 'M102 115 L125 118 L118 125 L104 122 Z';
    eyeR = 'M140 118 L159 115 L155 122 L141 124 Z';
    mouth = 'M118 149 L133 150 L144 148';
  }

  // Species silhouette extras (3/4 asymmetry)
  let speciesExtras = '';
  if (isElf || isGoblin) {
    const earLen = isGoblin ? 38 : 28;
    const earBaseX = 128 - jawW;
    speciesExtras += `
      <polygon points="${earBaseX + 4},114 ${earBaseX - earLen},94 ${earBaseX - 8},122 ${earBaseX + 6},128" fill="${skin}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <polygon points="${earBaseX + 4},114 ${earBaseX - earLen},94 ${earBaseX - 16},114" fill="none" stroke="${pal.rim}" stroke-width="2" stroke-linecap="round"/>
      <polygon points="${132 + jawW - 6},112 ${132 + jawW + earLen * 0.72},96 ${132 + jawW - 2},126" fill="${ink}" stroke="${pal.rim}" stroke-width="1.6" stroke-linejoin="round"/>
    `;
  }
  if (isTiefling) {
    // Bold ridged horns breaking far above frame top
    speciesExtras += `
      <path d="M98 84 Q70 40 88 8 Q98 42 114 70 Z" fill="#2a1118" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M88 8 Q70 40 98 84" fill="none" stroke="${pal.rim}" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M156 80 Q186 38 170 6 Q158 42 142 68 Z" fill="${ink}" stroke="${pal.rim}" stroke-width="2" stroke-linejoin="round"/>
    `;
  }
  if (isDwarf && !isBrenna) {
    // Sculpted angular dwarven beard carved with chiaroscuro half-shadow
    speciesExtras += `
      <polygon points="90,136 112,196 134,206 164,186 166,134 134,158" fill="${hair}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="134,158 166,134 164,186 134,206" fill="${ink}" opacity="0.82"/>
      <path d="M104 156 L114 190 M120 162 L126 196" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>
    `;
  } else if (isBrenna || isInnkeeper) {
    // Braided copper dwarven locks framing the jaw + iron clasps
    speciesExtras += `
      <polygon points="78,96 96,92 92,164 78,176 70,152" fill="${hair}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <polygon points="75,134 93,132 92,141 74,143" fill="${pal.rim}" stroke="${ink}" stroke-width="1.8"/>
      <polygon points="164,98 178,116 172,166 156,158" fill="${ink}" stroke="${pal.rim}" stroke-width="1.8" stroke-linejoin="round"/>
    `;
  }

  // Breaking-the-frame headgear / hair / high collar silhouette (extends above y=26..48!)
  let crownGear = '';
  if (isCorsair) {
    crownGear = `
      <!-- Jagged corsair tricorn breaking top frame + plume feather -->
      <path d="M52 72 L122 14 L208 58 L174 86 L128 70 L78 86 Z" fill="#17141e" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M122 14 L208 58 L174 86 L128 70 Z" fill="${ink}"/>
      <path d="M170 46 Q198 10 218 32 Q196 58 170 46 Z" fill="${pal.rim}" stroke="${ink}" stroke-width="2.4"/>
      <path d="M56 72 L122 16 L198 56" fill="none" stroke="${pal.rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (isMagistrate || isMage) {
    crownGear = `
      <!-- High-peaked velvet mantle collar + severe swept angular hair breaking top frame -->
      <polygon points="62,178 72,38 104,76 92,182" fill="${coat}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="184,182 198,26 160,74 166,184" fill="${ink}" stroke="${pal.rim}" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M84 88 L112 40 L168 58 L176 96 L152 74 L104 78 Z" fill="${hair}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M72 38 L104 76 M84 88 L112 40" fill="none" stroke="${pal.rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else {
    // Swept angular hair/braid crest breaking the upper frame line
    crownGear = `
      <path d="M78 102 L86 46 L128 24 L172 48 L176 102 L156 74 L112 72 Z" fill="${hair}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M128 24 L172 48 L176 102 L156 74 L132 68 Z" fill="${ink}" opacity="0.72"/>
      <path d="M86 46 L128 24 L158 40" fill="none" stroke="${pal.rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  }

  // Torso / collar / apron breaking shoulder line
  let torsoExtras = '';
  if (isInnkeeper) {
    // Heavy leather tavern apron straps + brass buckle + rugged folded collar
    torsoExtras = `
      <polygon points="64,192 86,164 114,218 82,288 64,288" fill="${collar}" stroke="${ink}" stroke-width="2.6"/>
      <polygon points="172,174 196,192 184,288 152,288 144,218" fill="${ink}" stroke="${pal.rim}" stroke-width="1.8"/>
      <polygon points="94,202 152,202 162,288 86,288" fill="#5e3422" stroke="${ink}" stroke-width="2.6"/>
      <polygon points="128,202 152,202 162,288 128,288" fill="${ink}" opacity="0.72"/>
      <polygon points="88,206 104,206 104,222 88,222" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
    `;
  } else if (isCorsair) {
    // Upturned corsair collar + diagonal crimson baldric & gold clasp
    torsoExtras = `
      <polygon points="62,190 80,148 108,186 78,204" fill="${collar}" stroke="${ink}" stroke-width="2.8"/>
      <polygon points="164,186 186,144 198,188 172,204" fill="${ink}" stroke="${pal.rim}" stroke-width="2"/>
      <polygon points="68,196 178,264 166,288 58,218" fill="${collar}" stroke="${ink}" stroke-width="2.6"/>
      <polygon points="118,220 138,220 132,240 112,240" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
    `;
  } else {
    // High dramatic cape/lapel fold + metallic brooch
    torsoExtras = `
      <polygon points="74,184 128,242 182,184 168,288 88,288" fill="${collar}" stroke="${ink}" stroke-width="2.8"/>
      <polygon points="128,242 182,184 168,288 128,288" fill="${ink}" opacity="0.78"/>
      <polygon points="128,210 138,224 128,238 118,224" fill="${pal.accent}" stroke="${ink}" stroke-width="2"/>
    `;
  }

  // Mood FX layer (pure sharp geometric wedges, slashes, diamond shards — zero <circle>)
  let moodLayer = '';
  if (mood === 'hostile') {
    moodLayer = `
      <polygon points="14,174 58,88 68,122" fill="${pal.rim}" stroke="${ink}" stroke-width="2.2"/>
      <polygon points="246,168 202,84 192,118" fill="${pal.rim}" stroke="${ink}" stroke-width="2.2"/>
      <polygon points="36,42 74,78 52,86" fill="${pal.accent}" stroke="${ink}" stroke-width="1.8"/>
    `;
  } else if (mood === 'arcane') {
    moodLayer = `
      <polygon points="130,10 204,54 204,138 130,182 56,138 56,54" fill="none" stroke="${pal.accent}" stroke-width="2.2" stroke-dasharray="9 5"/>
      <polygon points="48,66 56,78 48,90 40,78" fill="${pal.accent}" stroke="${ink}" stroke-width="1.8"/>
      <polygon points="212,62 220,74 212,86 204,74" fill="${pal.rim}" stroke="${ink}" stroke-width="1.8"/>
    `;
  } else if (mood === 'wounded') {
    moodLayer = `
      <polygon points="20,224 242,102 246,112 24,234" fill="#d81e24" opacity="0.78"/>
      <polygon points="14,186 92,148 96,154 18,192" fill="#ff483a" opacity="0.82"/>
    `;
  } else if (mood === 'tense') {
    moodLayer = `
      <polygon points="20,74 62,56 58,66 22,82" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
      <polygon points="20,96 54,82 52,90 22,102" fill="${pal.accent}" stroke="${ink}" stroke-width="1.6"/>
      <polygon points="240,68 198,52 202,62 238,76" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
    `;
  } else if (mood === 'amused') {
    moodLayer = `
      <polygon points="46,62 51,74 63,79 51,84 46,96 41,84 29,79 41,74" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
      <polygon points="214,52 218,62 228,66 218,70 214,80 210,70 200,66 210,62" fill="${pal.accent}" stroke="${ink}" stroke-width="1.6"/>
    `;
  } else {
    moodLayer = `
      <polygon points="48,74 56,84 48,94 40,84" fill="${pal.accent}" stroke="${ink}" stroke-width="1.5"/>
      <polygon points="212,84 218,92 212,100 206,92" fill="${pal.rim}" stroke="${ink}" stroke-width="1.5"/>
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
    <clipPath id="${uid}-plate-clip">
      <path d="M18 48 L242 26 L248 286 L12 286 Z"/>
    </clipPath>
    <filter id="${uid}-sh" x="-12%" y="-12%" width="128%" height="128%">
      <feDropShadow dx="4" dy="5" stdDeviation="0" flood-color="#04050a" flood-opacity="0.94"/>
    </filter>
  </defs>

  <g class="bust__plate" clip-path="url(#${uid}-plate-clip)">
    <rect x="0" y="0" width="260" height="300" fill="url(#${uid}-bg)"/>
    <!-- Persona 5 -12deg skewed backdrop wedge -->
    <g transform="translate(130 150) skewX(-12) translate(-130 -150)">
      <polygon points="154,14 268,14 268,296 96,296" fill="${ink}" opacity="0.46"/>
      <polygon points="172,14 198,14 136,296 110,296" fill="${pal.rim}" opacity="0.22"/>
      <line x1="172" y1="14" x2="110" y2="296" stroke="${pal.rim}" stroke-width="2.4" opacity="0.82"/>
    </g>
    <rect x="0" y="0" width="260" height="300" fill="url(#${uid}-dots)"/>
    <polygon points="12,186 102,286 12,286" fill="url(#${uid}-hatch)" opacity="0.64"/>
    <!-- Angular Hades octagonal halo crest behind head (zero circles) -->
    <polygon points="130,34 188,58 210,114 186,170 130,192 74,170 50,114 72,58" fill="none" stroke="url(#${uid}-rim)" stroke-width="2.2" opacity="0.68"/>
  </g>
  <path d="M18 48 L242 26 L248 286 L12 286 Z" fill="none" stroke="${ink}" stroke-width="4.5"/>

  <g class="bust__mood">
    ${moodLayer}
  </g>

  <g class="bust__character" filter="url(#${uid}-sh)">
    <!-- Broad asymmetrical 3/4 shoulders + heavy chiaroscuro half-shadow -->
    <path d="M${130 - shoulderW} 288 L${130 - shoulderW + 14} 192 L102 164 L158 164 L${130 + shoulderW - 14} 192 L${130 + shoulderW} 288 Z" fill="${coat}" stroke="${ink}" stroke-width="3.6" stroke-linejoin="round"/>
    <path d="M132 164 L158 164 L${130 + shoulderW - 14} 192 L${130 + shoulderW} 288 L126 288 Z" fill="${ink}"/>
    <!-- Directional ink hatching strokes on lit coat shoulder -->
    <path d="M68 216 L92 224 M64 228 L88 236 M62 240 L84 248" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>
    ${torsoExtras}

    <!-- Sculpted 3/4 neck + chin shadow cut -->
    <polygon points="110,148 148,148 146,184 112,184" fill="${skin}" stroke="${ink}" stroke-width="2.8"/>
    <polygon points="112,148 148,148 146,184 128,176" fill="${ink}"/>

    ${speciesExtras}

    <!-- 3/4 Angular Head Silhouette: lit left/front plane vs deep #06070c chiaroscuro right half -->
    <path d="M${128 - jawW} 86 L128 62 L${132 + jawW - 2} 84 L${132 + jawW - 6} 138 L130 162 L${128 - jawW + 10} 146 Z" fill="${skin}" stroke="${ink}" stroke-width="3.4" stroke-linejoin="round"/>
    <!-- Heavy #06070c chiaroscuro ink cut carving far cheek, temple, cheekbone hollow & under-jaw -->
    <path d="M128 62 L${132 + jawW - 2} 84 L${132 + jawW - 6} 138 L130 162 L124 148 L136 132 L126 116 L138 98 L124 78 Z" fill="${ink}"/>
    <polygon points="${128 - jawW + 6},128 ${128 - jawW + 20},138 ${128 - jawW + 14},148" fill="${ink}" opacity="0.28"/>

    <!-- Strong angular brow ink plates + razor-sharp eye-slits (zero dot-circles) -->
    <path d="${browL}" fill="${ink}"/>
    <path d="${browR}" fill="${ink}"/>
    <path d="${eyeL}" fill="#f7f2e8" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="${eyeR}" fill="#f7f2e8" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="${irisL}" fill="${pal.eye}" stroke="${ink}" stroke-width="1.2"/>
    <polygon points="${irisR}" fill="${pal.eye}" stroke="${ink}" stroke-width="1.2"/>

    <!-- Sharp angular nose bridge + shadow cut -->
    <path d="M128 112 L134 134 L123 137" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- Expressive mouth cut -->
    <path d="${mouth}" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    ${mood === 'wounded' ? '<path d="M104 114 L118 142" stroke="#d81e24" stroke-width="2.8" stroke-linecap="round"/>' : ''}
    ${isCorsair ? '<path d="M98 124 L114 146" stroke="#9e1a1e" stroke-width="2.4" stroke-linecap="round"/>' : ''}

    ${crownGear}

    <!-- 2.5px bright mood rim-light tracing lit shoulder, jaw & cheekbone -->
    <path d="M${130 - shoulderW + 14} 192 L102 164 M${128 - jawW} 86 L${128 - jawW + 10} 146 L130 162" fill="none" stroke="${pal.rim}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  </g>

  <g class="bust__rim">
    <path d="M18 48 L242 26 L248 286 L12 286 Z" fill="none" stroke="url(#${uid}-rim)" stroke-width="2.4" opacity="0.82"/>
    <polygon points="30,268 232,265 226,292 26,292" fill="${ink}" stroke="${pal.rim}" stroke-width="2"/>
    <text x="130" y="283" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="11" letter-spacing="1.8" fill="${pal.halo}">${input.name
      .toUpperCase()
      .slice(0, 22)
      .replace(/[<>&"]/g, '')}</text>
  </g>
</svg>`;
}
