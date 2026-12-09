/**
 * Bold Hand-Inked Heraldic Faction Crests & Graphic-Novel Standee Art (`Mignola × Hades II × Persona 5`).
 * Pure vector heraldic plates — ZERO crude cubist/geometric cartoon faces:
 *   - Iconic weapon/faction silhouettes & sculpted heraldic shields per foe archetype
 *   - Heavy `#06070c` chiaroscuro ink cuts, `-12deg` Persona backdrop wedges, 45° Ben-Day halftones
 *   - Crisp 2.5px rim-light contours, bloodied crimson slash states, and downed dim states
 */
import type { ThemeId } from '../types';

export interface EnemyStandeeArtOptions {
  id: string;
  name: string;
  creatureType?: string;
  role?: string;
  bloodied?: boolean;
  down?: boolean;
  theme?: ThemeId;
}

let standeeUid = 0;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function resolveEnemyArchetype(id: string, name: string, creatureType?: string): string {
  const key = `${id} ${name}`.toLowerCase();
  if (key.includes('vane') || key.includes('captain')) return 'captain-marlowe-vane';
  if (key.includes('cutthroat') || key.includes('red-sash')) return 'red-sash-cutthroat';
  if (key.includes('hexer') || key.includes('goblin')) return 'dockside-goblin-hexer';
  if (key.includes('lookout') || key.includes('balcony') || key.includes('sniper')) return 'shadowed-balcony-lookout';
  const ct = (creatureType ?? '').toLowerCase();
  if (ct.includes('undead')) return 'undead';
  if (ct.includes('beast') || ct.includes('monstrosity')) return 'beast';
  if (ct.includes('fiend') || ct.includes('devil') || ct.includes('demon')) return 'fiend';
  if (ct.includes('dragon')) return 'dragon';
  if (ct.includes('construct')) return 'construct';
  if (ct.includes('aberration') || ct.includes('fey')) return 'aberration';
  return 'humanoid';
}

export function renderEnemyStandeeSvg(opts: EnemyStandeeArtOptions): string {
  const uid = `es${++standeeUid}`;
  const arch = resolveEnemyArchetype(opts.id, opts.name, opts.creatureType);
  const h = hashStr(`${opts.id}:${opts.name}`);
  const ink = '#06070c';

  const palettes: Record<
    string,
    { bg1: string; bg2: string; primary: string; dark: string; rim: string; accent: string; metal: string; label: string }
  > = {
    'captain-marlowe-vane': {
      bg1: '#591219',
      bg2: '#0e0509',
      primary: '#c92a2a',
      dark: '#1b131a',
      rim: '#f2c14e',
      accent: '#fff1b3',
      metal: '#e8eff7',
      label: 'CORSAIR CAPTAIN',
    },
    'red-sash-cutthroat': {
      bg1: '#4d1412',
      bg2: '#0f0608',
      primary: '#bf2b24',
      dark: '#1c1215',
      rim: '#f28735',
      accent: '#ffe3a3',
      metal: '#dde5ef',
      label: 'RED-SASH',
    },
    'dockside-goblin-hexer': {
      bg1: '#113a2a',
      bg2: '#06110d',
      primary: '#248c55',
      dark: '#102119',
      rim: '#ff9632',
      accent: '#9cfad0',
      metal: '#d2f5df',
      label: 'HEXCASTER',
    },
    'shadowed-balcony-lookout': {
      bg1: '#12203f',
      bg2: '#050812',
      primary: '#2c4a82',
      dark: '#0e1629',
      rim: '#38e8d6',
      accent: '#c2f6ff',
      metal: '#d6e3f5',
      label: 'SNIPER',
    },
    undead: {
      bg1: '#162d30',
      bg2: '#060b0d',
      primary: '#42736c',
      dark: '#101a1c',
      rim: '#7ef5c6',
      accent: '#e6fff4',
      metal: '#c8ddd5',
      label: 'UNDEAD',
    },
    beast: {
      bg1: '#4a2810',
      bg2: '#110904',
      primary: '#a65722',
      dark: '#1f120a',
      rim: '#f5b041',
      accent: '#ffebc2',
      metal: '#e6d3bd',
      label: 'BEAST',
    },
    fiend: {
      bg1: '#5c0c19',
      bg2: '#100306',
      primary: '#bf1b2e',
      dark: '#200a10',
      rim: '#ff6428',
      accent: '#ffe08a',
      metal: '#f0cad0',
      label: 'FIEND',
    },
    dragon: {
      bg1: '#541a10',
      bg2: '#110504',
      primary: '#cc3d1f',
      dark: '#230d09',
      rim: '#ffd24a',
      accent: '#fff4bd',
      metal: '#f7e5c6',
      label: 'DRAGON',
    },
    construct: {
      bg1: '#263144',
      bg2: '#090d14',
      primary: '#5e708e',
      dark: '#151b26',
      rim: '#4ce8f5',
      accent: '#dcf2ff',
      metal: '#cfdceb',
      label: 'CONSTRUCT',
    },
    aberration: {
      bg1: '#3a1659',
      bg2: '#0b0516',
      primary: '#7d38bc',
      dark: '#190c29',
      rim: '#e56eff',
      accent: '#f9ccff',
      metal: '#e5d4f7',
      label: 'ELDRITCH',
    },
    humanoid: {
      bg1: '#3d2218',
      bg2: '#0f0806',
      primary: '#914228',
      dark: '#1c1310',
      rim: '#eab548',
      accent: '#fce9c5',
      metal: '#e2e9f2',
      label: 'HOSTILE',
    },
  };

  const p = palettes[arch] ?? palettes.humanoid!;
  const rim = opts.bloodied ? '#ff2e2e' : p.rim;

  let emblemSvg = '';
  if (arch === 'captain-marlowe-vane') {
    // Corsair Captain Crest: Sculpted gilt anchor shield + crossed swept-hilt cutlasses + jagged tricorn crown
    emblemSvg = `
      <!-- Heraldic dark kite shield base -->
      <path d="M90 28 L142 46 V100 C142 132 119 154 90 166 C61 154 38 132 38 100 V46 Z" fill="${p.dark}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M90 28 L142 46 V100 C142 132 119 154 90 166 Z" fill="${ink}" opacity="0.64"/>
      <path d="M90 36 L134 52 V98 C134 125 114 144 90 155 C66 144 46 125 46 98 V52 Z" fill="none" stroke="${rim}" stroke-width="1.8" opacity="0.82"/>
      <!-- Crossed corsair sabres breaking shield silhouette -->
      <path d="M22 146 Q62 96 154 32 L162 40 Q88 106 34 156 Z" fill="${p.metal}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M158 146 Q118 96 26 32 L18 40 Q92 106 146 156 Z" fill="${p.metal}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M24 146 Q64 98 154 34" fill="none" stroke="${rim}" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Scarlet corsair sash ribbon slashing across shield -->
      <polygon points="36,104 144,68 144,90 36,126" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <!-- Gilded iron anchor core + diamond compass star -->
      <path d="M90 54 V134 M68 74 H112 M62 114 C68 134 112 134 118 114" fill="none" stroke="${rim}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
      <polygon points="62,114 54,124 68,124" fill="${rim}" stroke="${ink}" stroke-width="1.6"/>
      <polygon points="118,114 126,124 112,124" fill="${rim}" stroke="${ink}" stroke-width="1.6"/>
      <polygon points="90,44 98,54 90,64 82,54" fill="${p.accent}" stroke="${ink}" stroke-width="2"/>
      <!-- Jagged captain tricorn crown at apex -->
      <path d="M46 34 L90 14 L134 34 L118 46 L90 38 L62 46 Z" fill="${p.dark}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M52 34 L90 18 L128 34" fill="none" stroke="${rim}" stroke-width="2.4" stroke-linecap="round"/>
    `;
  } else if (arch === 'red-sash-cutthroat') {
    // Twin curved kukri blades slicing through a jagged crimson banner sash & iron diamond buckler
    emblemSvg = `
      <!-- Jagged crimson pennant banner behind -->
      <polygon points="48,22 132,22 140,126 90,164 40,126" fill="${p.primary}" stroke="${ink}" stroke-width="3.6" stroke-linejoin="round"/>
      <polygon points="90,22 132,22 140,126 90,164" fill="${ink}" opacity="0.48"/>
      <!-- Iron diamond buckler -->
      <polygon points="90,34 136,86 90,138 44,86" fill="${p.dark}" stroke="${ink}" stroke-width="3.4"/>
      <polygon points="90,42 128,86 90,130 52,86" fill="none" stroke="${rim}" stroke-width="1.8" opacity="0.85"/>
      <!-- Twin crossed serrated kukris -->
      <path d="M26 146 Q32 76 92 26 L104 38 Q56 84 46 148 Z" fill="${p.metal}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M154 146 Q148 76 88 26 L76 38 Q124 84 134 148 Z" fill="${p.metal}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M26 146 Q32 76 92 26" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
      <!-- Center crimson knot & slash marks -->
      <polygon points="90,70 106,86 90,102 74,86" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="90,77 99,86 90,95 81,86" fill="${p.accent}"/>
      <path d="M20 58 L54 44 M160 58 L126 44" stroke="${rim}" stroke-width="2.4" stroke-linecap="round"/>
    `;
  } else if (arch === 'dockside-goblin-hexer') {
    // Arcane Hex Sigil: Inverted jagged hexagram + blazing faceted spell-shard + crooked ritual dagger
    emblemSvg = `
      <!-- Outer arcane octagon seal -->
      <polygon points="90,18 134,36 152,80 134,124 90,144 46,124 28,80 46,36" fill="${p.dark}" stroke="${ink}" stroke-width="3.6"/>
      <polygon points="90,26 128,42 144,80 128,118 90,134 52,118 36,80 52,42" fill="none" stroke="${p.primary}" stroke-width="2.2" stroke-dasharray="9 4"/>
      <!-- Interlocking hex triangles -->
      <polygon points="90,24 142,114 38,114" fill="none" stroke="${rim}" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="90,138 142,48 38,48" fill="none" stroke="${p.accent}" stroke-width="2" opacity="0.82" stroke-linejoin="round"/>
      <!-- Crooked ritual staff / kris spine -->
      <polygon points="90,16 97,56 85,78 96,102 86,158 78,100 88,78 78,56" fill="${p.metal}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
      <!-- Blazing emerald-amber faceted hex flame core -->
      <polygon points="90,46 106,70 126,80 106,92 90,118 74,92 54,80 74,70" fill="#ff7324" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
      <polygon points="90,56 100,74 114,80 100,88 90,106 80,88 66,80 80,74" fill="#ffe675"/>
      <polygon points="90,68 99,80 90,92 81,80" fill="${p.accent}"/>
      <!-- Crackling rune shards -->
      <polygon points="32,38 42,44 32,50 22,44" fill="${p.accent}" stroke="${ink}" stroke-width="1.6"/>
      <polygon points="148,112 158,118 148,124 138,118" fill="${rim}" stroke="${ink}" stroke-width="1.6"/>
    `;
  } else if (arch === 'shadowed-balcony-lookout') {
    // Midnight Sniper Crest: Heavy arched arbalest + glowing cyan reticle + feathered bolt splitting dark diamond
    emblemSvg = `
      <!-- Tall midnight assassin diamond shield -->
      <polygon points="90,18 146,84 90,162 34,84" fill="${p.dark}" stroke="${ink}" stroke-width="3.8"/>
      <polygon points="90,18 146,84 90,162" fill="${ink}" opacity="0.56"/>
      <polygon points="90,28 136,84 90,150 44,84" fill="none" stroke="${rim}" stroke-width="1.8" opacity="0.72"/>
      <!-- Heavy steel crossbow prod curving wide -->
      <path d="M22 72 Q90 22 158 72" fill="none" stroke="${p.metal}" stroke-width="7.5" stroke-linecap="round"/>
      <path d="M22 72 Q90 22 158 72" fill="none" stroke="${rim}" stroke-width="2.4" stroke-linecap="round"/>
      <!-- Bowstring drawn taut -->
      <polyline points="24,72 90,118 156,72" fill="none" stroke="${p.accent}" stroke-width="1.8"/>
      <!-- Stock & razor bolt pointing dead center -->
      <polygon points="84,32 96,32 98,144 82,144" fill="#1a2744" stroke="${ink}" stroke-width="2.6"/>
      <polygon points="90,12 103,40 90,34 77,40" fill="${rim}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Glowing turquoise crosshair sight -->
      <polygon points="90,62 110,82 90,102 70,82" fill="none" stroke="${rim}" stroke-width="2.4"/>
      <line x1="60" y1="82" x2="120" y2="82" stroke="${p.accent}" stroke-width="1.6"/>
      <line x1="90" y1="52" x2="90" y2="112" stroke="${p.accent}" stroke-width="1.6"/>
      <polygon points="90,76 96,82 90,88 84,82" fill="${p.accent}"/>
    `;
  } else if (arch === 'dragon' || arch === 'fiend') {
    // Swept obsidian wings + jagged crown horns + vertical draconic ember crest
    emblemSvg = `
      <path d="M90 156 L36 112 L18 46 L58 64 L90 26 L122 64 L162 46 L144 112 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.6" stroke-linejoin="round"/>
      <path d="M90 26 L122 64 L162 46 L144 112 L90 156 Z" fill="${ink}" opacity="0.62"/>
      <path d="M64 62 Q40 28 52 12 Q70 34 82 54 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <path d="M116 62 Q140 28 128 12 Q110 34 98 54 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="90,40 116,88 90,142 64,88" fill="${p.primary}" stroke="${ink}" stroke-width="2.8"/>
      <polygon points="90,56 104,88 90,122 76,88" fill="${rim}"/>
      <polygon points="90,70 96,88 90,106 84,88" fill="${p.accent}"/>
      <path d="M18 46 L58 64 M52 12 Q70 34 82 54" fill="none" stroke="${rim}" stroke-width="2.4" stroke-linecap="round"/>
    `;
  } else if (arch === 'undead') {
    // Spectral Grave Crest: Cracked iron reliquary shield + crossed scythes + pale soul-flame diamond
    emblemSvg = `
      <path d="M90 24 L138 44 V104 L90 158 L42 104 V44 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.6"/>
      <path d="M90 24 L138 44 V104 L90 158 Z" fill="${ink}" opacity="0.6"/>
      <path d="M30 46 Q90 20 150 46 L138 62 Q90 42 42 62 Z" fill="${p.metal}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="86,44 94,44 96,154 84,154" fill="${p.metal}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="90,56 114,88 90,122 66,88" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="90,68 102,88 90,108 78,88" fill="${rim}"/>
      <path d="M42 44 L90 24 L138 44" fill="none" stroke="${rim}" stroke-width="2.4"/>
    `;
  } else if (arch === 'beast') {
    // Predator Fang Crest: Three parallel crimson claw gouges ripping an iron hunting shield
    emblemSvg = `
      <polygon points="90,22 144,54 134,126 90,160 46,126 36,54" fill="${p.dark}" stroke="${ink}" stroke-width="3.6"/>
      <polygon points="44,132 124,36 138,44 58,140" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="62,146 142,50 152,58 72,154" fill="${rim}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="30,114 102,28 114,34 42,120" fill="${p.accent}" stroke="${ink}" stroke-width="2.2"/>
      <polygon points="90,66 106,88 90,110 74,88" fill="${ink}" stroke="${rim}" stroke-width="2.2"/>
    `;
  } else if (arch === 'construct') {
    // Arcane Forge Crest: Layered hexagonal iron plates + glowing cyan core gear
    emblemSvg = `
      <polygon points="90,20 144,50 144,118 90,152 36,118 36,50" fill="${p.dark}" stroke="${ink}" stroke-width="3.8"/>
      <polygon points="90,34 132,58 132,110 90,136 48,110 48,58" fill="${p.primary}" stroke="${ink}" stroke-width="2.6"/>
      <polygon points="90,34 132,58 132,110 90,136" fill="${ink}" opacity="0.54"/>
      <polygon points="90,54 114,84 90,114 66,84" fill="${ink}" stroke="${rim}" stroke-width="2.6"/>
      <polygon points="90,66 104,84 90,102 76,84" fill="${rim}"/>
      <line x1="36" y1="84" x2="144" y2="84" stroke="${p.accent}" stroke-width="2"/>
    `;
  } else if (arch === 'aberration') {
    // Eldritch Star-Eye Crest: Refracted geometric void-prism + split vertical iris
    emblemSvg = `
      <polygon points="90,16 114,62 162,84 114,106 90,156 66,106 18,84 66,62" fill="${p.dark}" stroke="${ink}" stroke-width="3.4"/>
      <polygon points="90,30 140,84 90,138 40,84" fill="${p.primary}" stroke="${ink}" stroke-width="2.8"/>
      <polygon points="90,46 122,84 90,122 58,84" fill="${ink}" stroke="${rim}" stroke-width="2.2"/>
      <polygon points="90,54 98,84 90,114 82,84" fill="${rim}"/>
      <polygon points="90,68 94,84 90,100 86,84" fill="${p.accent}"/>
    `;
  } else {
    // Universal Mercenary / Hostile Heraldry: Split heater shield + crossed broadswords
    emblemSvg = `
      <path d="M90 26 L140 44 V100 C140 130 118 150 90 162 C62 150 40 130 40 100 V44 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.8"/>
      <path d="M90 26 L140 44 V100 C140 130 118 150 90 162 Z" fill="${ink}" opacity="0.6"/>
      <polygon points="32,144 140,34 150,44 42,154" fill="${p.metal}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="148,144 40,34 30,44 138,154" fill="${p.metal}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="90,62 112,86 90,112 68,86" fill="${p.primary}" stroke="${rim}" stroke-width="2.4"/>
      <polygon points="90,74 100,86 90,98 80,86" fill="${p.accent}"/>
    `;
  }

  const bloodiedOverlay = opts.bloodied
    ? `<g class="standee__bloodied">
        <polygon points="10,144 170,22 176,30 16,152" fill="#d8181e" opacity="0.8"/>
        <polygon points="24,162 154,64 158,70 28,168" fill="#ff3e32" opacity="0.88"/>
        <polygon points="0,148 180,148 180,184 0,184" fill="#7a0a0e" opacity="0.36"/>
      </g>`
    : '';

  const slantOffset = (h % 14) - 7;

  return `<svg class="standee-art" data-testid="enemy-standee-art" data-archetype="${arch}" viewBox="0 0 180 184" width="180" height="184" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${uid}-bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${p.bg1}"/>
      <stop offset="100%" stop-color="${p.bg2}"/>
    </linearGradient>
    <pattern id="${uid}-dots" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <circle cx="4" cy="4" r="1.9" fill="${rim}" fill-opacity="0.22"/>
    </pattern>
    <pattern id="${uid}-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
      <line x1="0" y1="0" x2="0" y2="6" stroke="${ink}" stroke-width="1.6"/>
    </pattern>
    <clipPath id="${uid}-clip">
      <rect width="180" height="184" rx="8"/>
    </clipPath>
    <filter id="${uid}-sh" x="-10%" y="-10%" width="125%" height="125%">
      <feDropShadow dx="3.5" dy="4" stdDeviation="0" flood-color="#04050a" flood-opacity="0.95"/>
    </filter>
  </defs>
  <g class="standee__backdrop" clip-path="url(#${uid}-clip)">
    <rect width="180" height="184" rx="8" fill="url(#${uid}-bg)"/>
    <g transform="translate(90 92) skewX(-12) translate(-90 -92)">
      <polygon points="${104 + slantOffset},-12 198,-12 198,196 ${64 + slantOffset},196" fill="${ink}" opacity="0.48"/>
      <polygon points="${116 + slantOffset},-12 ${140 + slantOffset},-12 ${96 + slantOffset},196 ${72 + slantOffset},196" fill="${rim}" opacity="0.24"/>
      <line x1="${116 + slantOffset}" y1="-12" x2="${72 + slantOffset}" y2="196" stroke="${rim}" stroke-width="2.5" opacity="0.88"/>
    </g>
    <rect width="180" height="184" fill="url(#${uid}-dots)"/>
    <polygon points="0,104 72,184 0,184" fill="url(#${uid}-hatch)" opacity="0.62"/>
    <polygon points="90,14 156,80 90,146 24,80" fill="none" stroke="${rim}" stroke-width="1.4" stroke-dasharray="7 4" opacity="0.5"/>
  </g>
  <g class="standee__figure" filter="url(#${uid}-sh)"${opts.down ? ' opacity="0.42"' : ''}>
    ${emblemSvg}
  </g>
  ${bloodiedOverlay}
  <g class="standee__frame">
    <rect x="3" y="3" width="174" height="178" rx="6" fill="none" stroke="${ink}" stroke-width="4.5"/>
    <rect x="5" y="5" width="170" height="174" rx="4" fill="none" stroke="${rim}" stroke-width="1.5" opacity="0.78"/>
    <polygon points="34,158 146,158 142,175 38,175" fill="${ink}" stroke="${rim}" stroke-width="1.4"/>
    <text x="90" y="170" text-anchor="middle" font-family="Georgia,serif" font-weight="800" font-size="9.5" letter-spacing="1.6" fill="${p.accent}">${p.label}</text>
  </g>
</svg>`;
}
