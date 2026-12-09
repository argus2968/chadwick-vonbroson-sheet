/**
 * Bold Hand-Inked + Painterly Graphic-Novel Enemy Standee Art (`Mignola × Hades × Arcane`).
 * Dedicated multi-layered poster plates for Tavern Ambush foes plus universal 5e creature archetypes.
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

  const palettes: Record<string, { bg1: string; bg2: string; primary: string; rim: string; accent: string }> = {
    'captain-marlowe-vane': { bg1: '#521518', bg2: '#14080c', primary: '#b82528', rim: '#f2c14e', accent: '#f7e199' },
    'red-sash-cutthroat': { bg1: '#421614', bg2: '#12090a', primary: '#9e2620', rim: '#e87a38', accent: '#f4d38a' },
    'dockside-goblin-hexer': { bg1: '#15382a', bg2: '#091412', primary: '#2d8a56', rim: '#ff9632', accent: '#78f5a8' },
    'shadowed-balcony-lookout': { bg1: '#141e38', bg2: '#070a14', primary: '#2b3f6b', rim: '#38e8d6', accent: '#a8d4ff' },
    undead: { bg1: '#1c2b2e', bg2: '#080d0f', primary: '#4f7a74', rim: '#8cf5c8', accent: '#d8f2e4' },
    beast: { bg1: '#422814', bg2: '#140c06', primary: '#9c5a2c', rim: '#f2aa4c', accent: '#ffe1a8' },
    fiend: { bg1: '#52101c', bg2: '#120508', primary: '#b51d2e', rim: '#ff6428', accent: '#ffd068' },
    dragon: { bg1: '#4a1b14', bg2: '#120706', primary: '#c43e22', rim: '#ffd147', accent: '#fff0a8' },
    construct: { bg1: '#2d3442', bg2: '#0d1017', primary: '#6e7c94', rim: '#4ee8f5', accent: '#d2e4f8' },
    aberration: { bg1: '#381952', bg2: '#0f071a', primary: '#7a3ab5', rim: '#e46eff', accent: '#f5b8ff' },
    humanoid: { bg1: '#3b241c', bg2: '#120b09', primary: '#8f4730', rim: '#e6b24c', accent: '#f5e2ba' },
  };

  const p = palettes[arch] ?? palettes.humanoid!;
  const rim = opts.bloodied ? '#ff2b2b' : p.rim;

  let figureSvg = '';
  if (arch === 'captain-marlowe-vane') {
    figureSvg = `
      <path d="M22 184 L38 112 L68 96 L112 96 L142 112 L158 184 Z" fill="#1d1822" stroke="${ink}" stroke-width="3.5"/>
      <path d="M46 184 L62 118 L118 118 L134 184 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.6"/>
      <path d="M40 120 L74 176 L58 184 L30 128 Z" fill="#d93829" stroke="${ink}" stroke-width="2.2"/>
      <polygon points="36,108 58,98 66,114 42,122" fill="${p.rim}" stroke="${ink}" stroke-width="2"/>
      <polygon points="144,108 122,98 114,114 138,122" fill="${p.rim}" stroke="${ink}" stroke-width="2"/>
      <path d="M68 58 Q90 48 112 58 L110 92 Q90 106 70 92 Z" fill="#d8b08c" stroke="${ink}" stroke-width="3"/>
      <path d="M70 76 L92 98 L108 82" fill="none" stroke="#851c1c" stroke-width="2.2"/>
      <path d="M75 72 L85 74 M105 72 L95 74" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="80" cy="76" r="2.2" fill="#ffe680"/>
      <circle cx="100" cy="76" r="2.2" fill="#ffe680"/>
      <path d="M36 52 Q90 24 146 48 L128 62 Q90 54 52 62 Z" fill="#16141d" stroke="${ink}" stroke-width="3"/>
      <path d="M56 54 Q90 34 124 54" fill="none" stroke="${p.rim}" stroke-width="2.6"/>
      <path d="M132 142 L168 38 L173 42 L140 148 Z" fill="#eef4fa" stroke="${ink}" stroke-width="2.4"/>
      <path d="M124 136 Q138 134 146 148" fill="none" stroke="${p.rim}" stroke-width="4" stroke-linecap="round"/>
      <circle cx="28" cy="126" r="11" fill="#ff7828" stroke="${ink}" stroke-width="2.2"/>
      <circle cx="28" cy="126" r="5" fill="#fff4b8"/>
    `;
  } else if (arch === 'red-sash-cutthroat') {
    figureSvg = `
      <path d="M26 184 L44 114 L72 98 L108 98 L136 114 L154 184 Z" fill="#221b1b" stroke="${ink}" stroke-width="3.5"/>
      <path d="M54 120 L126 156 L120 172 L48 136 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <path d="M70 58 Q90 50 110 58 L108 94 Q90 106 72 94 Z" fill="#cca27c" stroke="${ink}" stroke-width="3"/>
      <path d="M64 56 Q90 42 118 56 L126 68 L112 68 Q90 58 68 68 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.6"/>
      <path d="M76 74 L86 76 M104 74 L94 76" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M72 86 Q90 94 108 86" fill="none" stroke="#181212" stroke-width="2.4"/>
      <path d="M18 148 Q26 92 52 64 L58 72 Q36 100 30 150 Z" fill="#dde4ec" stroke="${ink}" stroke-width="2.4"/>
      <path d="M162 148 Q154 92 128 64 L122 72 Q144 100 150 150 Z" fill="#dde4ec" stroke="${ink}" stroke-width="2.4"/>
    `;
  } else if (arch === 'dockside-goblin-hexer') {
    figureSvg = `
      <path d="M32 184 L48 118 L74 104 L106 104 L132 118 L148 184 Z" fill="#182a24" stroke="${ink}" stroke-width="3.4"/>
      <path d="M56 116 L90 138 L124 116 L118 184 L62 184 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="68,68 34,54 58,82" fill="#5aa864" stroke="${ink}" stroke-width="2.6"/>
      <polygon points="112,68 146,54 122,82" fill="#5aa864" stroke="${ink}" stroke-width="2.6"/>
      <path d="M68 58 Q90 46 112 58 L110 94 Q90 106 70 94 Z" fill="#64b86e" stroke="${ink}" stroke-width="3"/>
      <path d="M58 56 L90 28 L122 56 Q90 48 58 56 Z" fill="#1d2229" stroke="${ink}" stroke-width="2.8"/>
      <circle cx="80" cy="75" r="4.2" fill="#ffae34" stroke="${ink}" stroke-width="1.5"/>
      <circle cx="100" cy="75" r="4.2" fill="#ffae34" stroke="${ink}" stroke-width="1.5"/>
      <path d="M78 89 L84 85 L90 90 L96 85 L102 89" fill="none" stroke="${ink}" stroke-width="2.2"/>
      <circle cx="136" cy="96" r="15" fill="#ff6a1f" stroke="${ink}" stroke-width="2.4"/>
      <circle cx="136" cy="96" r="8" fill="#ffe670"/>
    `;
  } else if (arch === 'shadowed-balcony-lookout') {
    figureSvg = `
      <path d="M24 184 L40 112 L72 96 L108 96 L140 112 L156 184 Z" fill="#12182b" stroke="${ink}" stroke-width="3.5"/>
      <path d="M58 60 Q90 22 122 60 L126 106 Q90 116 54 106 Z" fill="#1a2442" stroke="${ink}" stroke-width="3"/>
      <path d="M68 62 Q90 48 112 62 L108 96 Q90 106 72 96 Z" fill="#080b16"/>
      <polygon points="75,75 85,73 82,78" fill="#38e8d6"/>
      <polygon points="105,75 95,73 98,78" fill="#38e8d6"/>
      <path d="M36 128 H148" stroke="${ink}" stroke-width="6.5" stroke-linecap="round"/>
      <path d="M36 128 H148" stroke="#8aa2c8" stroke-width="3" stroke-linecap="round"/>
      <path d="M126 104 Q152 128 126 152" fill="none" stroke="${p.rim}" stroke-width="4" stroke-linecap="round"/>
      <polygon points="158,128 140,120 144,128 140,136" fill="#38e8d6" stroke="${ink}" stroke-width="1.6"/>
    `;
  } else {
    const horns = arch === 'fiend' || arch === 'dragon';
    figureSvg = `
      <path d="M26 184 L44 114 L72 98 L108 98 L136 114 L154 184 Z" fill="${p.primary}" stroke="${ink}" stroke-width="3.5"/>
      <path d="M58 106 L90 148 L122 106" fill="none" stroke="${p.rim}" stroke-width="3"/>
      ${
        horns
          ? `<path d="M68 58 Q46 32 52 16 Q66 36 76 52 Z" fill="${p.rim}" stroke="${ink}" stroke-width="2.4"/>
             <path d="M112 58 Q134 32 128 16 Q114 36 104 52 Z" fill="${p.rim}" stroke="${ink}" stroke-width="2.4"/>`
          : ''
      }
      <path d="M68 56 Q90 42 112 56 L110 96 Q90 108 70 96 Z" fill="${arch === 'undead' ? '#a8bdb4' : '#3a2b28'}" stroke="${ink}" stroke-width="3"/>
      <circle cx="80" cy="75" r="3.6" fill="${p.rim}"/>
      <circle cx="100" cy="75" r="3.6" fill="${p.rim}"/>
      <polygon points="90,26 95,40 90,46 85,40" fill="${p.accent}" stroke="${ink}" stroke-width="1.5"/>
    `;
  }

  const bloodiedOverlay = opts.bloodied
    ? `<g class="standee__bloodied">
        <path d="M18 140 L162 28" stroke="#c8161a" stroke-width="5" stroke-linecap="round" opacity="0.72"/>
        <path d="M28 158 L152 62" stroke="#ff382e" stroke-width="2.6" stroke-linecap="round" opacity="0.85"/>
        <polygon points="0,148 180,148 180,184 0,184" fill="#7a0a0e" opacity="0.34"/>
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
      <circle cx="4" cy="4" r="2" fill="${rim}" fill-opacity="0.22"/>
    </pattern>
    <pattern id="${uid}-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
      <line x1="0" y1="0" x2="0" y2="6" stroke="${ink}" stroke-width="1.6"/>
    </pattern>
    <filter id="${uid}-sh" x="-10%" y="-10%" width="125%" height="125%">
      <feDropShadow dx="3.5" dy="4" stdDeviation="0" flood-color="#04050a" flood-opacity="0.92"/>
    </filter>
  </defs>
  <g class="standee__backdrop">
    <rect width="180" height="184" rx="10" fill="url(#${uid}-bg)"/>
    <polygon points="${106 + slantOffset},0 180,0 180,184 ${58 + slantOffset},184" fill="${ink}" opacity="0.38"/>
    <polygon points="0,0 180,0 180,184 0,184" fill="url(#${uid}-dots)"/>
    <polygon points="0,104 68,184 0,184" fill="url(#${uid}-hatch)" opacity="0.55"/>
    <polygon points="${122 + slantOffset},0 ${146 + slantOffset},0 ${96 + slantOffset},184 ${72 + slantOffset},184" fill="${rim}" opacity="0.22"/>
    <line x1="${122 + slantOffset}" y1="0" x2="${72 + slantOffset}" y2="184" stroke="${rim}" stroke-width="2" opacity="0.82"/>
    <circle cx="90" cy="78" r="54" fill="none" stroke="${rim}" stroke-width="1.6" stroke-dasharray="6 4" opacity="0.58"/>
  </g>
  <g class="standee__figure" filter="url(#${uid}-sh)"${opts.down ? ' opacity="0.48"' : ''}>
    ${figureSvg}
  </g>
  ${bloodiedOverlay}
  <g class="standee__frame">
    <rect x="3" y="3" width="174" height="178" rx="8" fill="none" stroke="${ink}" stroke-width="4.5"/>
    <rect x="5" y="5" width="170" height="174" rx="6" fill="none" stroke="${rim}" stroke-width="1.5" opacity="0.72"/>
  </g>
</svg>`;
}
