/**
 * Bold Hand-Inked Chiaroscuro Graphic-Novel Enemy Standee Art (`Mignola × Persona 5 × Spider-Verse`).
 * Pure vector silhouette plates with:
 *   - Dynamic 3/4 & profile asymmetrical postures (zero front-on snowman heads, zero cartoon <circle> dot-eyes)
 *   - Deep `#06070c` chiaroscuro ink cuts carving face/torso planes
 *   - Skewed `-12deg` Persona backdrop wedges, 45° Ben-Day halftone, directional ink hatching & 2.5px rim-light contours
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
    { bg1: string; bg2: string; primary: string; dark: string; rim: string; accent: string; skinLit: string }
  > = {
    'captain-marlowe-vane': {
      bg1: '#5e1419',
      bg2: '#11060a',
      primary: '#b82528',
      dark: '#1c151d',
      rim: '#f2c14e',
      accent: '#fff0a6',
      skinLit: '#ddb188',
    },
    'red-sash-cutthroat': {
      bg1: '#4d1513',
      bg2: '#100709',
      primary: '#b82822',
      dark: '#1b1417',
      rim: '#f08234',
      accent: '#ffe094',
      skinLit: '#cf9e76',
    },
    'dockside-goblin-hexer': {
      bg1: '#143d2c',
      bg2: '#07120f',
      primary: '#2d8a56',
      dark: '#13211b',
      rim: '#ff9632',
      accent: '#8cf7b4',
      skinLit: '#6ec274',
    },
    'shadowed-balcony-lookout': {
      bg1: '#14203d',
      bg2: '#060912',
      primary: '#2b4273',
      dark: '#101628',
      rim: '#38e8d6',
      accent: '#b4ecff',
      skinLit: '#b6c4dc',
    },
    undead: {
      bg1: '#1a2c30',
      bg2: '#070b0d',
      primary: '#466f69',
      dark: '#121b1d',
      rim: '#8cf5c8',
      accent: '#e2fff2',
      skinLit: '#b4c9be',
    },
    beast: {
      bg1: '#4a2a12',
      bg2: '#120a05',
      primary: '#9c5628',
      dark: '#1e120b',
      rim: '#f5ad42',
      accent: '#ffe5a8',
      skinLit: '#c97e48',
    },
    fiend: {
      bg1: '#5a0e1b',
      bg2: '#110407',
      primary: '#b51d2e',
      dark: '#1f0b11',
      rim: '#ff6428',
      accent: '#ffdb78',
      skinLit: '#c9383e',
    },
    dragon: {
      bg1: '#521b12',
      bg2: '#120605',
      primary: '#c43e22',
      dark: '#220e0a',
      rim: '#ffd147',
      accent: '#fff2b2',
      skinLit: '#d85630',
    },
    construct: {
      bg1: '#2a3342',
      bg2: '#0b0e15',
      primary: '#66758f',
      dark: '#171c26',
      rim: '#4ee8f5',
      accent: '#d8eeff',
      skinLit: '#8d9cb5',
    },
    aberration: {
      bg1: '#3b1858',
      bg2: '#0c0616',
      primary: '#7a3ab5',
      dark: '#190d28',
      rim: '#e46eff',
      accent: '#f7c2ff',
      skinLit: '#a666d9',
    },
    humanoid: {
      bg1: '#3f2319',
      bg2: '#100907',
      primary: '#8f432c',
      dark: '#1d1412',
      rim: '#e8b348',
      accent: '#fae6be',
      skinLit: '#cfa07a',
    },
  };

  const p = palettes[arch] ?? palettes.humanoid!;
  const rim = opts.bloodied ? '#ff2e2e' : p.rim;

  let figureSvg = '';
  if (arch === 'captain-marlowe-vane') {
    // 3/4 commanding corsair: jagged tilted tricorn over half-inked scarred face, flared coat, raised rapier + flintlock muzzle burst
    figureSvg = `
      <!-- Flared corsair coat + high turned collar -->
      <path d="M26 184 L42 108 L68 88 L114 92 L144 114 L154 184 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <!-- Coat shadow half + directional ink hatching -->
      <path d="M92 90 L114 92 L144 114 L154 184 L86 184 Z" fill="${ink}"/>
      <path d="M46 184 L62 114 L92 108 L88 184 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <path d="M52 128 L70 136 M50 140 L68 148 M48 152 L66 160" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>
      <!-- Scarlet diagonal sash & gold baldric buckle -->
      <path d="M44 114 L84 184 L64 184 L36 128 Z" fill="#df3426" stroke="${ink}" stroke-width="2.2"/>
      <polygon points="58,128 70,124 73,134 61,138" fill="${rim}" stroke="${ink}" stroke-width="1.8"/>
      <!-- High notched lapel breaking shoulder -->
      <polygon points="48,104 68,86 76,108 56,116" fill="${p.primary}" stroke="${ink}" stroke-width="2.2"/>
      <polygon points="108,88 128,96 118,116 102,108" fill="${ink}" stroke="${rim}" stroke-width="1.4"/>
      <!-- Neck + 3/4 angular head (lit left plane vs #06070c chiaroscuro right half) -->
      <polygon points="74,88 98,88 94,108 74,104" fill="${ink}"/>
      <path d="M68 54 L94 48 L114 58 L110 88 L88 102 L70 92 Z" fill="${p.skinLit}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M90 50 L114 58 L110 88 L88 102 L86 82 L94 74 L88 64 Z" fill="${ink}"/>
      <!-- Crimson cheek scar + angular jaw mouth slash -->
      <path d="M72 72 L83 92" stroke="#9e191d" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M76 89 L88 87" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>
      <!-- Angular brow cut + glowing razor eye-slit -->
      <polygon points="71,65 86,68 83,72 72,70" fill="${ink}"/>
      <polygon points="73,70 83,71 80,74" fill="${p.accent}"/>
      <polygon points="94,70 105,67 102,73" fill="${rim}"/>
      <!-- Jagged tipped tricorn hat tilted low over brow -->
      <path d="M28 52 L84 22 L148 40 L126 62 L88 54 L46 64 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M84 22 L148 40 L126 62 L88 54 Z" fill="${ink}"/>
      <path d="M36 52 L84 28 L138 42" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
      <!-- Raised swept rapier with 2.5px gold rim-light -->
      <polygon points="128,144 170,20 174,24 136,148" fill="#eef4fa" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
      <line x1="129" y1="142" x2="170" y2="21" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M118 134 L142 146 L132 154 L116 142 Z" fill="${rim}" stroke="${ink}" stroke-width="2"/>
      <!-- Flintlock barrel + jagged muzzle flash star-burst (zero circles) -->
      <polygon points="32,118 62,112 64,124 34,128" fill="#2d3444" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="28,123 10,104 22,116 4,124 20,130 10,146 28,133 38,144 36,129 48,122 35,118 36,104" fill="#ff7622" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
      <polygon points="26,123 16,115 23,122 14,127 24,129 20,137 28,130 34,132 31,124 35,117" fill="#fff4b8"/>
      <!-- 2.5px bright rim-light on lit shoulder & cheek -->
      <path d="M42 108 L68 88 M68 58 L70 90" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (arch === 'red-sash-cutthroat') {
    // Diagonal lunging cutthroat in crimson sash & dual curved kukris
    figureSvg = `
      <g transform="translate(90 104) rotate(-9) translate(-90 -104)">
        <!-- Lunging dark jerkin torso + deep ink shadow -->
        <path d="M36 184 L48 112 L76 92 L114 96 L142 122 L152 184 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
        <path d="M90 94 L114 96 L142 122 L152 184 L82 184 Z" fill="${ink}"/>
        <!-- Bold crimson sash cutting diagonally across torso -->
        <polygon points="48,118 134,154 128,174 42,138" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
        <path d="M56 128 L72 135 M66 142 L84 150 M102 152 L118 159" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>
        <!-- Flowing sash tail behind -->
        <polygon points="126,154 158,140 148,168 124,170" fill="${p.primary}" stroke="${ink}" stroke-width="2.2"/>
        <!-- 3/4 tilted head: half lit, half carved in #06070c -->
        <path d="M68 54 L94 46 L114 58 L108 94 L84 102 L68 88 Z" fill="${p.skinLit}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M90 48 L114 58 L108 94 L84 102 L85 78 L92 68 Z" fill="${ink}"/>
        <!-- Crimson bandana + whipping tails -->
        <path d="M64 56 L92 40 L118 54 L126 66 L106 62 L70 64 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <polygon points="116,52 152,42 138,58 154,66 118,64" fill="${p.primary}" stroke="${ink}" stroke-width="2.2"/>
        <!-- Razor eye-slits + snarling teeth -->
        <polygon points="71,68 85,72 81,76 72,74" fill="${ink}"/>
        <polygon points="73,71 83,73 79,75" fill="${p.accent}"/>
        <polygon points="94,71 105,68 101,74" fill="${rim}"/>
        <polygon points="74,86 90,84 86,91 76,91" fill="#f2eadc" stroke="${ink}" stroke-width="1.6"/>
        <!-- Forward slashing kukri (left) -->
        <path d="M22 146 Q18 92 48 52 L58 62 Q36 98 34 148 Z" fill="#e6edf5" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M22 146 Q18 92 48 52" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
        <!-- Trailing backhand kukri (right) -->
        <path d="M158 156 Q164 104 134 72 L124 82 Q146 112 144 156 Z" fill="#cfd8e3" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M158 156 Q164 104 134 72" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
        <!-- 2.5px rim highlight along lead shoulder & bandana crown -->
        <path d="M64 56 L92 40 M48 112 L76 92" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
      </g>
    `;
  } else if (arch === 'dockside-goblin-hexer') {
    // Hunched goblin hexer with sweeping pointed ears, tattered collar & blazing faceted hex-orb
    figureSvg = `
      <!-- Hunched tattered cloak & collar -->
      <path d="M28 184 L40 116 L68 96 L108 98 L138 124 L148 184 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M44 184 L58 120 L84 136 L112 118 L122 184 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <path d="M88 100 L108 98 L138 124 L148 184 L84 184 Z" fill="${ink}" opacity="0.88"/>
      <!-- Jagged high collar spikes -->
      <polygon points="50,108 40,78 68,94" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="108,104 124,78 100,90" fill="${ink}" stroke="${rim}" stroke-width="1.8"/>
      <!-- Sweeping jagged pointed goblin ears -->
      <polygon points="62,72 16,46 38,70 24,78 58,84" fill="${p.skinLit}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
      <polygon points="104,70 156,42 132,68 144,76 106,82" fill="${ink}" stroke="${rim}" stroke-width="2" stroke-linejoin="round"/>
      <!-- Bony 3/4 goblin head carved in chiaroscuro -->
      <path d="M60 58 L86 44 L108 58 L104 94 L80 104 L58 88 Z" fill="${p.skinLit}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M84 46 L108 58 L104 94 L80 104 L78 78 L88 68 Z" fill="${ink}"/>
      <!-- Crooked pointed witch-cap -->
      <path d="M52 58 L86 20 L118 54 L94 48 L60 62 Z" fill="${p.dark}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
      <!-- Blazing amber angular eye-slits + jagged fang grin -->
      <polygon points="63,68 77,73 72,78 63,75" fill="${ink}"/>
      <polygon points="64,70 75,74 70,77" fill="#ffba38"/>
      <polygon points="88,72 99,67 96,75" fill="#ffba38"/>
      <polygon points="68,88 74,83 80,89 86,84 92,90 78,94" fill="#f7eed8" stroke="${ink}" stroke-width="1.6"/>
      <!-- Ink hatch lines on cheek & cloak -->
      <path d="M56 138 L72 144 M54 150 L70 156" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>
      <!-- Blazing faceted arcane hex-orb (jagged polygons, zero circles) -->
      <polygon points="138,60 146,80 168,82 152,98 160,120 138,108 118,120 124,98 108,82 130,80" fill="#ff681f" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
      <polygon points="138,70 144,84 158,86 146,96 150,110 138,102 126,110 130,96 118,86 132,84" fill="#ffe670"/>
      <polygon points="138,80 146,90 138,100 130,90" fill="${p.accent}"/>
      <!-- 2.5px rim light from hex-orb onto ear, cap & shoulder -->
      <path d="M156 42 L132 68 M86 20 L118 54 M40 116 L68 96" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (arch === 'shadowed-balcony-lookout') {
    // Hooded sniper perched on a diagonal balcony beam with crossbow & turquoise scope glint
    figureSvg = `
      <!-- Diagonal timber balcony beam -->
      <polygon points="0,152 180,126 180,154 0,182" fill="#2c221b" stroke="${ink}" stroke-width="3"/>
      <line x1="8" y1="164" x2="172" y2="138" stroke="${ink}" stroke-width="1.8" stroke-dasharray="14 6"/>
      <!-- Perched sniper cloak silhouette -->
      <path d="M28 164 L44 102 L78 86 L118 92 L144 128 L138 156 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M84 88 L118 92 L144 128 L138 156 L78 160 Z" fill="${ink}"/>
      <!-- Swept pointed assassin cowl plunging face in #06070c void -->
      <path d="M54 54 L94 22 L126 48 L122 98 L82 104 L58 92 Z" fill="${p.primary}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M64 58 L92 40 L112 58 L106 96 L80 100 L64 90 Z" fill="${ink}"/>
      <!-- Razor jaw highlight + glowing turquoise scope glint & eye-slit -->
      <polygon points="66,84 80,96 74,98 64,90" fill="${p.skinLit}"/>
      <polygon points="70,69 83,71 78,75 68,74" fill="#38e8d6"/>
      <polygon points="90,62 93,70 101,72 93,74 90,82 87,74 79,72 87,70" fill="#a8ffff"/>
      <!-- Heavy crossbow braced diagonally left-to-right -->
      <polygon points="20,118 148,104 150,116 22,130" fill="#182238" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M120 84 Q158 108 124 140" fill="none" stroke="${rim}" stroke-width="4" stroke-linecap="round"/>
      <line x1="120" y1="84" x2="72" y2="118" stroke="${p.accent}" stroke-width="1.5"/>
      <line x1="124" y1="140" x2="72" y2="118" stroke="${p.accent}" stroke-width="1.5"/>
      <!-- Glowing turquoise bolt head -->
      <polygon points="164,107 142,100 147,108 143,117" fill="#38e8d6" stroke="${ink}" stroke-width="1.8"/>
      <!-- 2.5px cyan rim contour along hood spine & crossbow rail -->
      <path d="M54 54 L94 22 L126 48 M20 118 L148 104" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (arch === 'fiend' || arch === 'dragon') {
    // Horned 3/4 fiend/dragon profile with jagged maw, swept horns & glowing eye-slit
    figureSvg = `
      <path d="M24 184 L44 112 L76 92 L116 96 L146 122 L156 184 Z" fill="${p.primary}" stroke="${ink}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M88 94 L116 96 L146 122 L156 184 L80 184 Z" fill="${ink}"/>
      <!-- Swept jagged horns -->
      <path d="M68 62 Q38 30 48 12 Q64 34 80 54 Z" fill="${p.dark}" stroke="${ink}" stroke-width="2.6"/>
      <path d="M102 58 Q134 26 144 10 Q130 40 112 64 Z" fill="${ink}" stroke="${rim}" stroke-width="2.2"/>
      <!-- Angular 3/4 head & snout -->
      <path d="M56 62 L88 46 L116 58 L112 94 L82 104 L52 88 Z" fill="${p.skinLit}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M86 48 L116 58 L112 94 L82 104 L82 78 L92 68 Z" fill="${ink}"/>
      <!-- Fangs + fierce eye-slits -->
      <polygon points="62,68 78,74 72,79 62,75" fill="${ink}"/>
      <polygon points="64,70 76,75 70,78" fill="${p.accent}"/>
      <polygon points="92,72 104,67 100,75" fill="${rim}"/>
      <polygon points="62,88 68,82 73,90 79,83 84,91 66,94" fill="#fff2d6" stroke="${ink}" stroke-width="1.6"/>
      <!-- 2.5px rim light -->
      <path d="M48 12 Q64 34 80 54 M44 112 L76 92" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (arch === 'undead') {
    // Gaunt 3/4 skull-jawed revenant in ragged shroud with spectral eye-slits
    figureSvg = `
      <path d="M26 184 L42 110 L74 90 L114 94 L144 120 L152 184 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.2"/>
      <path d="M88 92 L114 94 L144 120 L152 184 L82 184 Z" fill="${ink}"/>
      <path d="M58 54 L90 36 L118 54 L112 96 L84 106 L60 92 Z" fill="${p.skinLit}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M88 38 L118 54 L112 96 L84 106 L82 78 L92 68 Z" fill="${ink}"/>
      <!-- Hollow ink eye sockets + glowing spectral slits -->
      <polygon points="64,66 80,68 76,79 65,77" fill="${ink}"/>
      <polygon points="66,70 78,71 73,75" fill="${rim}"/>
      <polygon points="92,69 104,67 100,76" fill="${rim}"/>
      <!-- Exposed teeth ridges -->
      <path d="M72 88 L72 97 M78 89 L78 98 M84 89 L84 98 M68 92 L90 92" stroke="${ink}" stroke-width="2"/>
      <!-- Notched grave-blade + rim-light -->
      <polygon points="130,148 164,34 170,40 138,154" fill="#c7d8d0" stroke="${ink}" stroke-width="2.4"/>
      <path d="M42 110 L74 90 M58 54 L90 36" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (arch === 'beast') {
    // Low prowling 3/4 predator with jagged ruff spikes & slashing claw
    figureSvg = `
      <path d="M22 184 L38 114 L68 88 L116 90 L146 118 L158 184 Z" fill="${p.primary}" stroke="${ink}" stroke-width="3.2"/>
      <path d="M88 90 L116 90 L146 118 L158 184 L80 184 Z" fill="${ink}"/>
      <!-- Jagged mane spikes -->
      <polygon points="54,70 36,52 62,56 58,34 80,48 92,28 104,48 124,38 114,66" fill="${p.dark}" stroke="${ink}" stroke-width="2.6"/>
      <path d="M56 62 L88 48 L112 62 L104 94 L76 102 L50 86 Z" fill="${p.skinLit}" stroke="${ink}" stroke-width="3"/>
      <path d="M86 50 L112 62 L104 94 L76 102 L80 76 Z" fill="${ink}"/>
      <polygon points="60,68 76,74 70,79 60,75" fill="${ink}"/>
      <polygon points="62,70 74,74 68,77" fill="${p.accent}"/>
      <polygon points="56,88 64,82 70,91 77,83 84,91" fill="#fff0d2" stroke="${ink}" stroke-width="1.8"/>
      <path d="M38 114 L68 88 M36 52 L62 56" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (arch === 'construct') {
    // Faceted iron golem bust with asymmetric pauldrons & cyan visor slit
    figureSvg = `
      <polygon points="24,184 38,108 72,88 112,88 144,110 156,184" fill="${p.primary}" stroke="${ink}" stroke-width="3.2"/>
      <polygon points="90,88 112,88 144,110 156,184 86,184" fill="${ink}"/>
      <polygon points="62,50 90,36 118,50 114,92 86,102 64,90" fill="${p.skinLit}" stroke="${ink}" stroke-width="3"/>
      <polygon points="90,36 118,50 114,92 86,102" fill="${ink}"/>
      <polygon points="66,68 108,65 104,74 68,76" fill="${ink}"/>
      <polygon points="70,70 103,68 100,72 71,73" fill="${rim}"/>
      <path d="M44 126 L68 134 M42 138 L64 146" stroke="${ink}" stroke-width="2.2"/>
      <path d="M38 108 L72 88 M62 50 L90 36" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (arch === 'aberration') {
    // Eldritch 3/4 tentacled figure with vertical glowing eye-slit mask
    figureSvg = `
      <path d="M32 184 L46 112 L78 92 L114 96 L142 122 L152 184 Z" fill="${p.dark}" stroke="${ink}" stroke-width="3.2"/>
      <path d="M42 140 Q18 114 26 84 Q38 108 56 126 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <path d="M136 138 Q164 112 156 80 Q142 106 124 124 Z" fill="${p.primary}" stroke="${ink}" stroke-width="2.4"/>
      <polygon points="64,50 90,32 116,52 110,94 86,104 64,90" fill="${p.skinLit}" stroke="${ink}" stroke-width="3"/>
      <polygon points="90,32 116,52 110,94 86,104" fill="${ink}"/>
      <polygon points="88,48 94,68 88,88 82,68" fill="${rim}" stroke="${ink}" stroke-width="1.8"/>
      <path d="M64 50 L90 32 M46 112 L78 92" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else {
    // Universal 3/4 cloaked/armored humanoid
    figureSvg = `
      <path d="M26 184 L44 110 L74 92 L114 94 L144 118 L154 184 Z" fill="${p.primary}" stroke="${ink}" stroke-width="3.2"/>
      <path d="M90 92 L114 94 L144 118 L154 184 L84 184 Z" fill="${ink}"/>
      <polygon points="50,118 128,154 120,170 44,134" fill="${p.dark}" stroke="${ink}" stroke-width="2.4"/>
      <path d="M66 54 L92 44 L114 56 L110 92 L86 102 L66 88 Z" fill="${p.skinLit}" stroke="${ink}" stroke-width="3"/>
      <path d="M90 46 L114 56 L110 92 L86 102 L86 78 L94 68 Z" fill="${ink}"/>
      <path d="M60 56 L92 34 L122 54 L104 52 L64 62 Z" fill="${p.dark}" stroke="${ink}" stroke-width="2.6"/>
      <polygon points="70,68 84,72 80,76 70,74" fill="${ink}"/>
      <polygon points="72,70 82,73 78,75" fill="${p.accent}"/>
      <polygon points="94,71 104,68 100,74" fill="${rim}"/>
      <polygon points="128,146 162,48 168,52 136,152" fill="#e2ebf4" stroke="${ink}" stroke-width="2.4"/>
      <path d="M44 110 L74 92 M60 56 L92 34" fill="none" stroke="${rim}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  }

  const bloodiedOverlay = opts.bloodied
    ? `<g class="standee__bloodied">
        <polygon points="12,142 168,22 174,30 18,150" fill="#d8181e" opacity="0.78"/>
        <polygon points="24,162 154,64 158,70 28,168" fill="#ff3e32" opacity="0.86"/>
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
    <clipPath id="${uid}-clip">
      <rect width="180" height="184" rx="10"/>
    </clipPath>
    <filter id="${uid}-sh" x="-10%" y="-10%" width="125%" height="125%">
      <feDropShadow dx="3.5" dy="4" stdDeviation="0" flood-color="#04050a" flood-opacity="0.94"/>
    </filter>
  </defs>
  <g class="standee__backdrop" clip-path="url(#${uid}-clip)">
    <rect width="180" height="184" rx="10" fill="url(#${uid}-bg)"/>
    <!-- Persona 5 -12deg skewed chiaroscuro backdrop wedge -->
    <g transform="translate(90 92) skewX(-12) translate(-90 -92)">
      <polygon points="${104 + slantOffset},-12 198,-12 198,196 ${64 + slantOffset},196" fill="${ink}" opacity="0.46"/>
      <polygon points="${116 + slantOffset},-12 ${142 + slantOffset},-12 ${98 + slantOffset},196 ${72 + slantOffset},196" fill="${rim}" opacity="0.24"/>
      <line x1="${116 + slantOffset}" y1="-12" x2="${72 + slantOffset}" y2="196" stroke="${rim}" stroke-width="2.2" opacity="0.88"/>
    </g>
    <polygon points="0,0 180,0 180,184 0,184" fill="url(#${uid}-dots)"/>
    <polygon points="0,104 72,184 0,184" fill="url(#${uid}-hatch)" opacity="0.62"/>
    <!-- Graphic diamond crest behind head (zero circles) -->
    <polygon points="90,18 148,76 90,134 32,76" fill="none" stroke="${rim}" stroke-width="1.6" stroke-dasharray="8 4" opacity="0.58"/>
  </g>
  <g class="standee__figure" filter="url(#${uid}-sh)"${opts.down ? ' opacity="0.48"' : ''}>
    ${figureSvg}
  </g>
  ${bloodiedOverlay}
  <g class="standee__frame">
    <rect x="3" y="3" width="174" height="178" rx="8" fill="none" stroke="${ink}" stroke-width="4.5"/>
    <rect x="5" y="5" width="170" height="174" rx="6" fill="none" stroke="${rim}" stroke-width="1.5" opacity="0.76"/>
  </g>
</svg>`;
}
