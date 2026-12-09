/**
 * CardArtwork: Bold Hand-Inked Chiaroscuro Graphic-Novel Card Plates (`Mignola × Persona 5 × Spider-Verse`).
 * Covers all 25 universal 5e motifs as full-bleed 160×92 comic/tarot SVG compositions:
 *   - Multi-layered `<g>` composition (skewed -12deg chiaroscuro plate + Ben-Day 45° halftone + directional burin hatching + focal silhouette)
 *   - Motif-specific high-contrast palettes (crimson/steel offence, cobalt/gold defence, emerald/amber heal, indigo/violet arcane, amber/shadow tempo)
 *   - ZERO plain clipart icons or generic flat symbols; crisp contrast on both dark/grimoire and paper/vellum themes
 *   - Unique per-SVG gradient/pattern IDs (`ca-g-*`, `ca-h-*`, `ca-m-*`, `ca-d-*`, `ca-x-*`, `ca-s-*`)
 */
import type { GpuSpellSignature } from '../gpu/fxBus';

export const CARD_ARTWORK_MOTIFS = [
  'blade',
  'thunder',
  'fire',
  'psychic',
  'ward',
  'absorb',
  'dodge',
  'tempo',
  'aim',
  'heal',
  'ranged',
  'potion',
  'arcane',
  'opportunity',
  'skill-stealth',
  'skill-perception',
  'skill-investigation',
  'skill-tools',
  'skill-athletics',
  'skill-persuasion',
  'skill-deception',
  'skill-insight',
  'skill-intimidation',
  'skill-performance',
  'skill-knowledge',
] as const;

export type CrestMotif = (typeof CARD_ARTWORK_MOTIFS)[number];

export interface CardArtInput {
  name: string;
  kicker?: string;
  group?: string;
  lane?: string;
  territory?: string | null;
  level?: number | null;
  attack?: unknown;
  options?: readonly unknown[];
  art?: {
    second?: string;
    glyph?: string;
    mark?: { group?: string; id?: string };
  };
}

export function crestMotifOf(card: CardArtInput): CrestMotif {
  const name = (card.name ?? '').toLowerCase();
  const kicker = (card.kicker ?? '').toLowerCase();
  const text = `${name} ${kicker}`;
  const dmg = (card.art?.second ?? card.art?.mark?.id ?? '').toLowerCase();

  // Tempo / tactical movement takes precedence over generic skill fallback (never fall back to a book for Tactical Step)
  if (
    card.territory === 'tempo' ||
    card.art?.glyph === 'tempo' ||
    /tactical|cunning|dash|disengage|step|misty/.test(name)
  ) {
    return 'tempo';
  }

  if (card.group === 'check') {
    if (/stealth|sneak|hide/.test(text)) return 'skill-stealth';
    if (/perception|spot|watch|survival/.test(text)) return 'skill-perception';
    if (/investigation|search|sleight/.test(text)) return 'skill-investigation';
    if (/tool|thieves|lock|trap|kit|disguise|forgery/.test(text)) return 'skill-tools';
    if (/acrobatics|athletics|climb|jump|swim/.test(text)) return 'skill-athletics';
    if (/persuasion|diplom|parley|animal/.test(text)) return 'skill-persuasion';
    if (/deception|bluff|lie|guise/.test(text)) return 'skill-deception';
    if (/insight|sense|motive|medicine/.test(text)) return 'skill-insight';
    if (/intimidation|threat/.test(text)) return 'skill-intimidation';
    if (/performance|music|entertain/.test(text)) return 'skill-performance';
    return 'skill-knowledge';
  }

  if (card.lane === 'reaction' && card.attack) return 'opportunity';
  if (/absorb elements|protection from energy|warding/.test(name)) return 'absorb';
  if (/uncanny dodge|evasion|deflect|parry/.test(name)) return 'dodge';
  if (card.territory === 'defence' || card.art?.mark?.id === 'abjuration' || /\bshield\b/.test(name)) {
    return 'ward';
  }

  if (dmg === 'thunder' || dmg === 'lightning' || /thunder|booming|lightning|shatter|witch bolt/.test(name)) {
    return 'thunder';
  }
  if (dmg === 'fire' || /flame|fire|burn|scorch|hellish/.test(name)) return 'fire';
  if (dmg === 'psychic' || /psychic|sliver|mind|dissonant|phantasm|synaptic/.test(name)) return 'psychic';

  if (card.territory === 'heal' || card.art?.glyph === 'heal' || /heal|cure|second wind|restoration/.test(name)) {
    return card.art?.glyph === 'flask' ? 'potion' : 'heal';
  }
  if (card.art?.glyph === 'flask' || card.group === 'use') return 'potion';
  if (card.art?.mark?.id === 'ranged' || /aim|bow|crossbow|dart|bolt|sharpshoot/.test(text)) {
    return /aim/.test(text) ? 'aim' : 'ranged';
  }
  if (card.attack) return 'blade';
  if ((card.options?.length ?? 0) > 0) return 'tempo';
  if (card.level !== null && card.level !== undefined) return 'arcane';
  if (card.territory === 'arcane') return 'arcane';
  return 'blade';
}

export function spellSignatureOf(card: CardArtInput): GpuSpellSignature {
  const m = crestMotifOf(card);
  switch (m) {
    case 'thunder':
      return 'thunder';
    case 'fire':
      return 'fire';
    case 'psychic':
      return 'psychic';
    case 'ward':
    case 'absorb':
      return 'shield';
    case 'heal':
    case 'potion':
      return 'heal';
    case 'tempo':
    case 'dodge':
    case 'skill-stealth':
      return 'stealth';
    case 'arcane':
    case 'skill-knowledge':
      return 'arcane';
    default:
      return 'melee';
  }
}

interface MotifPalette {
  plateBg: string;
  plateLo: string;
  hi: string;
  mid: string;
  lo: string;
  rim: string;
  metalHi: string;
  metalLo: string;
  dot: string;
}

const MOTIF_PALETTES: Record<CrestMotif, MotifPalette> = {
  blade: {
    plateBg: '#16080b',
    plateLo: '#681218',
    hi: '#fff5df',
    mid: '#df3c28',
    lo: '#6e1116',
    rim: '#ff9632',
    metalHi: '#f4f8ff',
    metalLo: '#4f627d',
    dot: '#ff4b36',
  },
  opportunity: {
    plateBg: '#18080a',
    plateLo: '#701419',
    hi: '#ffe9a8',
    mid: '#e64227',
    lo: '#7a1216',
    rim: '#ffc947',
    metalHi: '#f2f7ff',
    metalLo: '#53647a',
    dot: '#ff6438',
  },
  thunder: {
    plateBg: '#090e24',
    plateLo: '#1a2e6e',
    hi: '#e6fcff',
    mid: '#38c8ff',
    lo: '#1842a8',
    rim: '#ffe14d',
    metalHi: '#e8f5ff',
    metalLo: '#385282',
    dot: '#38e8ff',
  },
  fire: {
    plateBg: '#180705',
    plateLo: '#731b0b',
    hi: '#fff2a6',
    mid: '#ff6b1f',
    lo: '#9e1d0d',
    rim: '#ffd24a',
    metalHi: '#f7f1e6',
    metalLo: '#5e3d32',
    dot: '#ff7b29',
  },
  psychic: {
    plateBg: '#130721',
    plateLo: '#561b7a',
    hi: '#ffe6fa',
    mid: '#d442b8',
    lo: '#5f1e96',
    rim: '#5efaff',
    metalHi: '#f3e6ff',
    metalLo: '#583882',
    dot: '#e85cff',
  },
  ward: {
    plateBg: '#071024',
    plateLo: '#173e8c',
    hi: '#e8f7ff',
    mid: '#3b88f5',
    lo: '#183f94',
    rim: '#f5cd58',
    metalHi: '#eef6ff',
    metalLo: '#3e5985',
    dot: '#4ec2ff',
  },
  absorb: {
    plateBg: '#081426',
    plateLo: '#15476e',
    hi: '#e2fff8',
    mid: '#2dc8d6',
    lo: '#184e82',
    rim: '#ffaa3b',
    metalHi: '#e6fbff',
    metalLo: '#3b647d',
    dot: '#38e8d6',
  },
  dodge: {
    plateBg: '#0c101d',
    plateLo: '#22345e',
    hi: '#e6f8ff',
    mid: '#4da6e8',
    lo: '#1c3b73',
    rim: '#38e8d6',
    metalHi: '#e9f2fc',
    metalLo: '#435573',
    dot: '#5ec8ff',
  },
  tempo: {
    plateBg: '#14100b',
    plateLo: '#4a2b10',
    hi: '#fff2b8',
    mid: '#f29e2e',
    lo: '#8c3f14',
    rim: '#38e8d6',
    metalHi: '#f2f6fc',
    metalLo: '#465266',
    dot: '#f5b83d',
  },
  aim: {
    plateBg: '#160b0c',
    plateLo: '#5c181d',
    hi: '#ffe9b8',
    mid: '#e64d2e',
    lo: '#7a1919',
    rim: '#38e8d6',
    metalHi: '#f0f5fc',
    metalLo: '#4c5b70',
    dot: '#ff643b',
  },
  ranged: {
    plateBg: '#140c0a',
    plateLo: '#591e14',
    hi: '#ffefc2',
    mid: '#db5828',
    lo: '#6e1f14',
    rim: '#ffd04d',
    metalHi: '#f4f7fc',
    metalLo: '#4e5b6e',
    dot: '#f58438',
  },
  heal: {
    plateBg: '#061a14',
    plateLo: '#115941',
    hi: '#f2ffe0',
    mid: '#3ce08e',
    lo: '#116e4b',
    rim: '#ffd14d',
    metalHi: '#fff5cf',
    metalLo: '#4a7052',
    dot: '#4cf5a4',
  },
  potion: {
    plateBg: '#071b18',
    plateLo: '#12544a',
    hi: '#e8fff5',
    mid: '#34d896',
    lo: '#146958',
    rim: '#ffbe44',
    metalHi: '#f5f2e6',
    metalLo: '#4d665c',
    dot: '#4ae8b0',
  },
  arcane: {
    plateBg: '#100924',
    plateLo: '#3e1b7a',
    hi: '#f0e2ff',
    mid: '#9f54ff',
    lo: '#4b2096',
    rim: '#38f0e2',
    metalHi: '#f3ebff',
    metalLo: '#4d3a7a',
    dot: '#b568ff',
  },
  'skill-stealth': {
    plateBg: '#0b0c16',
    plateLo: '#262147',
    hi: '#d8e8ff',
    mid: '#5a63a8',
    lo: '#22264d',
    rim: '#38e8d6',
    metalHi: '#e8effa',
    metalLo: '#3e4766',
    dot: '#6e7ee8',
  },
  'skill-perception': {
    plateBg: '#141108',
    plateLo: '#573e12',
    hi: '#fff5bf',
    mid: '#e6a82e',
    lo: '#784e10',
    rim: '#38e8d6',
    metalHi: '#fff6d8',
    metalLo: '#5e4b26',
    dot: '#f5c442',
  },
  'skill-investigation': {
    plateBg: '#0b1422',
    plateLo: '#1a3b66',
    hi: '#e6f6ff',
    mid: '#42a4e8',
    lo: '#1a4982',
    rim: '#f5c442',
    metalHi: '#f5e4b8',
    metalLo: '#4f5d75',
    dot: '#52c2ff',
  },
  'skill-tools': {
    plateBg: '#14110e',
    plateLo: '#4d331d',
    hi: '#ffecc7',
    mid: '#d48636',
    lo: '#6b3b18',
    rim: '#38e8d6',
    metalHi: '#eef3fa',
    metalLo: '#4c5463',
    dot: '#eba244',
  },
  'skill-athletics': {
    plateBg: '#180909',
    plateLo: '#661a14',
    hi: '#ffe9bd',
    mid: '#e04f26',
    lo: '#7a1d14',
    rim: '#ffd04d',
    metalHi: '#f7eee2',
    metalLo: '#5e3c32',
    dot: '#ff6e38',
  },
  'skill-persuasion': {
    plateBg: '#18100a',
    plateLo: '#5e3b14',
    hi: '#fff5c8',
    mid: '#e6b138',
    lo: '#7a4914',
    rim: '#ff6438',
    metalHi: '#fff4cf',
    metalLo: '#664a22',
    dot: '#f5c74c',
  },
  'skill-deception': {
    plateBg: '#16091c',
    plateLo: '#521863',
    hi: '#ffe6f2',
    mid: '#cc3b82',
    lo: '#5e1a4a',
    rim: '#38f0e2',
    metalHi: '#f7ecf2',
    metalLo: '#56395c',
    dot: '#e852a4',
  },
  'skill-insight': {
    plateBg: '#09141d',
    plateLo: '#1a4a5e',
    hi: '#e6fbff',
    mid: '#3ac4d4',
    lo: '#19576b',
    rim: '#f5c74c',
    metalHi: '#f2f7fa',
    metalLo: '#476170',
    dot: '#48dce8',
  },
  'skill-intimidation': {
    plateBg: '#180608',
    plateLo: '#6b0f18',
    hi: '#ffe4b8',
    mid: '#d92828',
    lo: '#6e0d14',
    rim: '#ff9c32',
    metalHi: '#f5ebe6',
    metalLo: '#5c2d2d',
    dot: '#ff3838',
  },
  'skill-performance': {
    plateBg: '#180c1c',
    plateLo: '#591e6e',
    hi: '#fff0c8',
    mid: '#e69d38',
    lo: '#733b18',
    rim: '#ff52a8',
    metalHi: '#fff4d8',
    metalLo: '#5e4359',
    dot: '#f5b342',
  },
  'skill-knowledge': {
    plateBg: '#0c0b22',
    plateLo: '#2b2266',
    hi: '#e8e6ff',
    mid: '#7664f0',
    lo: '#332482',
    rim: '#38f0e2',
    metalHi: '#f2e8cf',
    metalLo: '#454873',
    dot: '#8f7cff',
  },
};

interface Ids {
  grad: string;
  hi: string;
  metal: string;
  dots: string;
  hatch: string;
  clip: string;
  shadow: string;
}

function motifLayerMarkup(motif: CrestMotif, ids: Ids, pal: MotifPalette): string {
  const g = `url(#${ids.grad})`;
  const h = `url(#${ids.hi})`;
  const m = `url(#${ids.metal})`;
  const ink = '#06070c';

  switch (motif) {
    case 'blade':
      // Full-bleed chiaroscuro broadsword slashing diagonally from top-right with crimson slash arc & ember shards
      return `<g class="acrest__main">
        <!-- Wide crimson & amber slash trail sweeping full frame -->
        <path d="M14 78 Q58 20 152 10 L144 26 Q66 36 32 84 Z" fill="${g}" stroke="${ink}" stroke-width="2.2"/>
        <path d="M22 68 Q68 26 146 14" fill="none" stroke="${pal.rim}" stroke-width="2.6" stroke-linecap="round"/>
        <!-- Heavy faceted broadsword blade split down fuller in lit steel vs #06070c ink shadow -->
        <polygon points="154,6 64,66 54,54" fill="${pal.metalHi}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="154,6 64,66 60,60" fill="${ink}"/>
        <line x1="150" y1="8" x2="62" y2="57" stroke="#ffffff" stroke-width="1.6"/>
        <!-- Jagged winged crossguard & heavy octagonal pommel -->
        <polygon points="40,46 66,74 58,78 36,52" fill="${m}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="52,61 32,80 38,86 58,67" fill="${ink}" stroke="${pal.rim}" stroke-width="1.8"/>
        <polygon points="28,84 36,76 42,84 34,90" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
        <!-- Impact spark shards -->
        <polygon points="122,38 148,28 130,44" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="96,12 104,20 92,24" fill="${pal.hi}" stroke="${ink}" stroke-width="1.2"/>
      </g>`;

    case 'tempo':
      // Dynamic dashing shadow-cloak & striding rogue silhouette at -12deg with stiletto dagger & speed-lines!
      return `<g class="acrest__main">
        <!-- High-velocity diagonal speed streaks across full plate -->
        <polygon points="4,22 66,18 54,25 4,28" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="0,44 58,38 48,45 0,50" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="6,66 64,60 52,68 4,72" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
        <!-- Swept shadow-cloak striding silhouette leaning aggressively right -->
        <path d="M18 76 L54 44 L70 16 L108 18 L98 42 L134 34 L104 54 L126 84 L92 84 L80 62 L52 84 Z" fill="${ink}" stroke="${pal.rim}" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Lit cloak ridge + hood plane in amber-gold chiaroscuro -->
        <polygon points="70,16 108,18 96,38 74,34" fill="${g}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="82,24 98,25 93,30" fill="${pal.rim}"/>
        <polygon points="54,44 82,36 74,60 44,68" fill="${g}" stroke="${ink}" stroke-width="2"/>
        <!-- Drawn forward stiletto blade cutting right edge -->
        <polygon points="104,48 154,24 112,56" fill="${pal.metalHi}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="106" y1="50" x2="152" y2="25" stroke="${pal.rim}" stroke-width="2"/>
        <!-- Forward speed chevron -->
        <polygon points="122,56 148,70 122,84 134,70" fill="${pal.mid}" stroke="${ink}" stroke-width="2"/>
      </g>`;

    case 'heal':
      // Swirling phoenix-wing & overflowing golden chalice vitality burst (zero flat medical cross)
      return `<g class="acrest__main">
        <!-- Sweeping asymmetrical phoenix wings carved in ink & emerald-gold -->
        <path d="M76 58 Q38 44 12 12 Q46 18 72 40 Z" fill="${g}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M84 58 Q122 44 148 12 Q114 18 88 40 Z" fill="${ink}" stroke="${pal.rim}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M22 26 L56 42 M30 38 L58 50" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>
        <!-- Swirling emerald & amber energy ribbons -->
        <path d="M30 84 Q56 42 80 10 Q104 42 130 84" fill="none" stroke="${pal.rim}" stroke-width="3" stroke-linecap="round"/>
        <!-- Sculpted chalice / heart-flame core breaking bottom to top -->
        <polygon points="80,14 98,42 80,68 62,42" fill="${h}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="80,14 98,42 80,68" fill="${ink}" opacity="0.32"/>
        <polygon points="60,64 100,64 90,82 70,82" fill="${m}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="80,26 88,42 80,56 72,42" fill="#fffdf0" stroke="${ink}" stroke-width="1.6"/>
        <!-- Rising vitality sparks -->
        <polygon points="44,64 49,72 44,80 39,72" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="116,60 121,68 116,76 111,68" fill="${pal.hi}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'ward':
      // Towering 3/4 faceted Aegis shield crest with winged emblem & radiating barrier shards
      return `<g class="acrest__main">
        <!-- Radiating hexagonal energy ward shards -->
        <polygon points="80,4 134,26 134,68 80,88 26,68 26,26" fill="${g}" fill-opacity="0.22" stroke="${pal.rim}" stroke-width="1.8" stroke-dasharray="10 4"/>
        <polygon points="14,34 40,22 36,44" fill="${pal.rim}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="146,34 120,22 124,44" fill="${pal.mid}" stroke="${ink}" stroke-width="1.8"/>
        <!-- Faceted 3/4 Heater Shield split down center ridge -->
        <path d="M80 10 L122 22 L118 56 L80 84 L42 56 L38 22 Z" fill="${g}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
        <path d="M80 10 L122 22 L118 56 L80 84 Z" fill="${ink}" opacity="0.72"/>
        <!-- Winged Aegis crest carved across shield face -->
        <polygon points="48,32 76,42 74,56 54,48" fill="${m}" stroke="${ink}" stroke-width="2"/>
        <polygon points="112,32 84,42 86,56 106,48" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
        <polygon points="80,26 90,44 80,64 70,44" fill="${pal.hi}" stroke="${ink}" stroke-width="2"/>
        <!-- 2.5px bright rim highlight on lit left edge -->
        <path d="M38 22 L80 10 M38 22 L42 56" fill="none" stroke="${pal.rim}" stroke-width="2.5" stroke-linecap="round"/>
      </g>`;

    case 'thunder':
      // Jagged lightning bolt tearing across storm clouds & heavy faceted spearhead
      return `<g class="acrest__main">
        <polygon points="24,18 60,12 48,34 18,32" fill="${ink}" stroke="${pal.mid}" stroke-width="1.8"/>
        <polygon points="102,14 140,10 144,32 110,30" fill="${ink}" stroke="${pal.mid}" stroke-width="1.8"/>
        <!-- Heavy faceted greatsword/spear spine -->
        <polygon points="80,6 92,58 68,58" fill="${pal.metalHi}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="80,6 92,58 80,58" fill="${ink}"/>
        <polygon points="58,56 102,56 94,64 66,64" fill="${m}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="75,64 85,64 83,84 77,84" fill="${ink}" stroke="${pal.rim}" stroke-width="1.8"/>
        <!-- Roaring jagged lightning bolt cutting across foreground -->
        <polygon points="44,14 90,26 70,42 124,52 68,78 82,50 48,42" fill="${pal.rim}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="56,20 82,28 66,42 104,50 76,66" fill="#fffce0"/>
      </g>`;

    case 'fire':
      // Sweeping curved flame-blade cutting through roaring Mignola infernal blaze
      return `<g class="acrest__main">
        <!-- Roaring multi-tongue chiaroscuro inferno -->
        <path d="M36 86 Q28 46 58 24 Q52 46 68 38 Q72 14 96 6 Q94 34 114 26 Q134 46 122 86 Z" fill="${g}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M84 86 Q88 52 108 32 Q126 52 118 86 Z" fill="${ink}" opacity="0.72"/>
        <path d="M54 84 Q56 54 78 26 Q90 52 84 84 Z" fill="${pal.rim}" stroke="${ink}" stroke-width="1.8"/>
        <!-- Diagonal blazing scimitar cutting across fire -->
        <path d="M138 10 Q100 44 42 74 L34 64 Q88 34 138 10 Z" fill="${pal.metalHi}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M30 56 L50 78" stroke="${pal.rim}" stroke-width="3.6" stroke-linecap="round"/>
        <polygon points="24,78 36,68 42,76 30,86" fill="${m}" stroke="${ink}" stroke-width="2"/>
        <polygon points="32,20 38,28 32,36 26,28" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'psychic':
      // Fractured third-eye & shattered telekinetic prism radiating jagged shock-planes
      return `<g class="acrest__main">
        <polygon points="12,46 52,18 62,32 32,46 62,60 52,74" fill="${g}" stroke="${ink}" stroke-width="2"/>
        <polygon points="148,46 108,18 98,32 128,46 98,60 108,74" fill="${ink}" stroke="${pal.rim}" stroke-width="2"/>
        <!-- Split crystalline mind-prism -->
        <polygon points="80,8 104,46 80,84 56,46" fill="${h}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <polygon points="80,8 104,46 80,84" fill="${ink}" opacity="0.78"/>
        <!-- Piercing eldritch eye-slit -->
        <path d="M54 46 Q80 26 106 46 Q80 66 54 46 Z" fill="${pal.hi}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="80,31 86,46 80,61 74,46" fill="${ink}"/>
        <polygon points="80,37 83,46 80,55 77,46" fill="${pal.rim}"/>
      </g>`;

    case 'absorb':
      // Interlocking elemental prism deflecting incoming directional energy spears
      return `<g class="acrest__main">
        <polygon points="80,6 128,28 118,72 80,88 42,72 32,28" fill="${g}" fill-opacity="0.34" stroke="${ink}" stroke-width="2.6"/>
        <!-- Four incoming elemental bolts -->
        <polygon points="10,16 54,36 44,42" fill="#ff542e" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="150,16 106,36 116,42" fill="#38e8ff" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="10,76 54,56 44,50" fill="#ffe14d" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="150,76 106,56 116,50" fill="#c968ff" stroke="${ink}" stroke-width="1.8"/>
        <!-- Central faceted ward core -->
        <polygon points="80,20 104,46 80,72 56,46" fill="${m}" stroke="${ink}" stroke-width="2.4"/>
        <polygon points="80,20 104,46 80,72" fill="${ink}" opacity="0.68"/>
        <polygon points="80,32 92,46 80,60 68,46" fill="${pal.rim}" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'dodge':
      // Twin twisting afterimage cloak silhouettes evading a diagonal blade slash
      return `<g class="acrest__main">
        <!-- Incoming enemy blade-slash streak -->
        <polygon points="12,18 148,74 142,80 6,24" fill="#ff4838" stroke="${ink}" stroke-width="2"/>
        <!-- Ghost afterimage cloak -->
        <path d="M40 82 L56 34 L82 14 L70 46 L86 78 Z" fill="${g}" fill-opacity="0.52" stroke="${pal.rim}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Main evading silhouette arched cleanly past slash -->
        <path d="M74 84 L88 32 L114 10 L108 42 L134 62 L106 84 Z" fill="${ink}" stroke="${pal.rim}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="94,26 112,14 108,34" fill="${h}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="88,44 108,42 122,60 96,68" fill="${g}" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'aim':
      // 3/4 hooded sniper visor & broadhead arrow locked inside an angular precision reticle
      return `<g class="acrest__main">
        <!-- Angular precision target brackets (zero circles) -->
        <polygon points="80,6 122,46 80,86 38,46" fill="${g}" fill-opacity="0.22" stroke="${pal.rim}" stroke-width="2"/>
        <path d="M22 24 H42 M22 24 V44 M138 24 H118 M138 24 V44 M22 68 H42 M22 68 V48 M138 68 H118 M138 68 V48" fill="none" stroke="${pal.rim}" stroke-width="2.4"/>
        <!-- Heavy crosshairs + arrow piercing dead center -->
        <polygon points="16,44 128,44 128,48 16,48" fill="${ink}" stroke="${pal.hi}" stroke-width="1.4"/>
        <polygon points="146,46 118,34 125,46 118,58" fill="${pal.metalHi}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="80,32 94,46 80,60 66,46" fill="${pal.mid}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="80,40 86,46 80,52 74,46" fill="#fffce8"/>
      </g>`;

    case 'ranged':
      // Heavy drawn warbow in 3/4 tension with steel broadhead arrow & speed arcs
      return `<g class="acrest__main">
        <path d="M40 12 Q94 46 40 80 L54 82 Q112 46 54 10 Z" fill="${m}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M44 14 Q96 46 44 78" fill="none" stroke="${pal.rim}" stroke-width="2.2"/>
        <line x1="42" y1="14" x2="26" y2="48" stroke="${pal.hi}" stroke-width="1.6"/>
        <line x1="42" y1="78" x2="26" y2="48" stroke="${pal.hi}" stroke-width="1.6"/>
        <!-- Drawn arrow angled upward-right -->
        <polygon points="24,52 132,26 134,32 26,58" fill="${pal.metalHi}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="148,25 120,20 127,30 124,42" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
        <polygon points="22,56 12,48 20,58 14,68" fill="${pal.mid}" stroke="${ink}" stroke-width="1.6"/>
      </g>`;

    case 'opportunity':
      // Crossed razor blades clashing at high speed with roaring parry-spark burst
      return `<g class="acrest__main">
        <polygon points="18,78 134,10 144,18 28,86" fill="${pal.metalHi}" stroke="${ink}" stroke-width="2.4"/>
        <polygon points="142,78 26,10 16,18 132,86" fill="${g}" stroke="${ink}" stroke-width="2.4"/>
        <polygon points="80,14 88,38 112,46 88,54 80,78 72,54 48,46 72,38" fill="${pal.rim}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="80,28 85,42 98,46 85,50 80,64 75,50 62,46 75,42" fill="#fffce8"/>
        <polygon points="38,54 54,70 48,74 34,58" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="122,54 106,70 112,74 126,58" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'potion':
      // Angled faceted alchemical flask with swirling luminous wave & arcane vapor shards
      return `<g class="acrest__main">
        <polygon points="26,20 56,34 40,42" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
        <polygon points="134,24 104,36 120,46" fill="${pal.hi}" stroke="${ink}" stroke-width="1.6"/>
        <g transform="translate(80 48) rotate(-14) translate(-80 -48)">
          <polygon points="68,10 92,10 88,20 88,34 112,64 102,82 58,82 48,64 72,34 72,20" fill="${ink}" stroke="${pal.rim}" stroke-width="2.2" stroke-linejoin="round"/>
          <polygon points="56,56 104,50 106,64 98,78 62,78 52,64" fill="${g}" stroke="${ink}" stroke-width="2"/>
          <polygon points="74,4 86,4 88,12 72,12" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
          <polygon points="72,38 62,62 68,66 76,42" fill="#fffce8"/>
          <polygon points="80,58 88,66 80,74 72,66" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
        </g>
      </g>`;

    case 'arcane':
      // Layered geometric eldritch sigil bursting with mana shards & chiaroscuro star
      return `<g class="acrest__main">
        <polygon points="80,4 124,26 124,66 80,88 36,66 36,26" fill="${g}" fill-opacity="0.28" stroke="${pal.rim}" stroke-width="2"/>
        <polygon points="80,8 118,68 42,68" fill="none" stroke="${m}" stroke-width="2.4"/>
        <polygon points="80,84 118,24 42,24" fill="none" stroke="${pal.rim}" stroke-width="2.4"/>
        <polygon points="80,10 89,37 118,46 89,55 80,82 71,55 42,46 71,37" fill="${g}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="80,10 89,37 118,46 89,55 80,82" fill="${ink}" opacity="0.45"/>
        <polygon points="80,32 90,46 80,60 70,46" fill="#fffce8" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'skill-stealth':
      // Hooded shadow-assassin silhouette beneath jagged crescent moon with glowing eye-slits
      return `<g class="acrest__main">
        <path d="M108 10 A34 34 0 1 0 108 82 A24 24 0 1 1 108 10 Z" fill="${pal.rim}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="44,86 64,34 86,12 108,34 126,86" fill="${ink}" stroke="${pal.rim}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="64,34 86,12 84,56 54,68" fill="${g}" stroke="${ink}" stroke-width="2"/>
        <polygon points="70,44 82,47 78,51 70,49" fill="${pal.rim}"/>
        <polygon points="90,47 102,44 100,49 92,51" fill="${pal.rim}"/>
        <polygon points="116,16 122,26 132,28 122,32 116,42 112,32 102,28 112,26" fill="${pal.hi}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'skill-perception':
      // Blazing hawk-eye slit piercing jagged sun-rays
      return `<g class="acrest__main">
        <polygon points="80,4 86,24 74,24" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="80,88 86,68 74,68" fill="${pal.rim}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="24,14 48,30 38,38" fill="${h}" stroke="${ink}" stroke-width="1.6"/>
        <polygon points="136,14 112,30 122,38" fill="${h}" stroke="${ink}" stroke-width="1.6"/>
        <path d="M24 46 Q80 10 136 46 Q80 82 24 46 Z" fill="${m}" stroke="${ink}" stroke-width="2.6"/>
        <polygon points="80,22 102,46 80,70 58,46" fill="${g}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="80,28 87,46 80,64 73,46" fill="${ink}"/>
        <polygon points="85,36 90,41 85,46 80,41" fill="#fffce8"/>
      </g>`;

    case 'skill-investigation':
      // Faceted brass spyglass lens revealing glowing arcane cipher runes over dark ink
      return `<g class="acrest__main">
        <polygon points="36,18 68,8 60,40" fill="${pal.rim}" opacity="0.45"/>
        <polygon points="44,40 74,10 104,40 74,70" fill="${g}" fill-opacity="0.34" stroke="${ink}" stroke-width="4.4"/>
        <polygon points="44,40 74,10 104,40 74,70" fill="none" stroke="${m}" stroke-width="2.4"/>
        <polygon points="94,54 128,82 120,88 86,62" fill="${m}" stroke="${ink}" stroke-width="2.4"/>
        <polygon points="74,24 88,40 74,56 60,40" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
        <polygon points="74,33 80,40 74,47 68,40" fill="#fffce8"/>
      </g>`;

    case 'skill-tools':
      // Crossed jagged thieves' pick & heavy wrench over faceted tumbler lock
      return `<g class="acrest__main">
        <polygon points="80,14 106,30 106,58 80,74 54,58 54,30" fill="${g}" fill-opacity="0.35" stroke="${ink}" stroke-width="2.6"/>
        <polygon points="36,78 112,14 122,22 46,86" fill="${m}" stroke="${ink}" stroke-width="2.4"/>
        <polygon points="124,78 48,14 38,22 114,86" fill="${g}" stroke="${ink}" stroke-width="2.4"/>
        <polygon points="80,32 90,42 80,52 70,42" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
        <polygon points="75,50 85,50 88,68 72,68" fill="${ink}" stroke="${pal.rim}" stroke-width="1.6"/>
      </g>`;

    case 'skill-athletics':
      // Surging armored gauntlet smashing jagged kinetic shockwave shards
      return `<g class="acrest__main">
        <polygon points="14,72 44,24 126,12 104,34 124,38 96,54 114,60 72,78 32,78" fill="${g}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <polygon points="82,22 126,12 104,34 124,38 96,54 114,60 72,78" fill="${ink}" opacity="0.58"/>
        <polygon points="118,10 144,6 128,26" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
        <polygon points="124,42 150,40 130,56" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
        <path d="M40 66 L86 28" stroke="${pal.hi}" stroke-width="2.2" stroke-linecap="round"/>
      </g>`;

    case 'skill-persuasion':
      // Winged sovereign crown crest breaking top-to-bottom in gold & chiaroscuro
      return `<g class="acrest__main">
        <polygon points="24,52 54,34 52,58" fill="${pal.rim}" stroke="${ink}" stroke-width="2"/>
        <polygon points="136,52 106,34 108,58" fill="${ink}" stroke="${pal.rim}" stroke-width="2"/>
        <polygon points="38,64 46,24 68,44 80,12 92,44 114,24 122,64" fill="${g}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <polygon points="80,12 92,44 114,24 122,64 80,64" fill="${ink}" opacity="0.56"/>
        <rect x="38" y="64" width="84" height="12" fill="${m}" stroke="${ink}" stroke-width="2.4"/>
        <polygon points="80,40 88,52 80,62 72,52" fill="#fffce8" stroke="${ink}" stroke-width="1.6"/>
      </g>`;

    case 'skill-deception':
      // Split chiaroscuro two-faced persona masks with hidden dagger silhouette
      return `<g class="acrest__main">
        <polygon points="74,8 86,8 80,86" fill="${pal.metalHi}" stroke="${ink}" stroke-width="2"/>
        <path d="M34 22 L66 14 L76 26 L72 64 L52 76 L34 58 Z" fill="${g}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M84 22 L116 14 L126 32 L122 62 L100 78 L84 62 Z" fill="${ink}" stroke="${pal.rim}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="44,36 56,40 52,44 44,42" fill="${ink}"/>
        <polygon points="94,38 106,34 104,40 94,42" fill="${pal.rim}"/>
        <path d="M46 58 L56 53 L66 58" fill="none" stroke="${ink}" stroke-width="2.2"/>
        <path d="M94 54 L104 60 L114 52" fill="none" stroke="${pal.rim}" stroke-width="2.2"/>
      </g>`;

    case 'skill-insight':
      // Tilted obsidian-and-gold scales pierced by a radiant truth-beam
      return `<g class="acrest__main">
        <polygon points="80,6 88,24 72,24" fill="${pal.rim}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="76,16 84,16 86,82 74,82" fill="${ink}" stroke="${pal.rim}" stroke-width="1.8"/>
        <polygon points="30,28 130,22 130,28 30,34" fill="${m}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="42,32 28,58 56,58" fill="${g}" stroke="${ink}" stroke-width="2"/>
        <polygon points="118,26 104,52 132,52" fill="${ink}" stroke="${pal.rim}" stroke-width="2"/>
        <polygon points="80,20 90,30 80,40 70,30" fill="#fffce8" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'skill-intimidation':
      // Roaring armored oni/demon mask with jagged horns & glowing ember eye-slits
      return `<g class="acrest__main">
        <path d="M48 28 L30 6 L58 18 Z" fill="${pal.rim}" stroke="${ink}" stroke-width="2.2"/>
        <path d="M112 28 L130 6 L102 18 Z" fill="${ink}" stroke="${pal.rim}" stroke-width="2.2"/>
        <polygon points="80,12 118,36 104,80 80,66 56,80 42,36" fill="${g}" stroke="${ink}" stroke-width="2.8" stroke-linejoin="round"/>
        <polygon points="80,12 118,36 104,80 80,66" fill="${ink}" opacity="0.72"/>
        <polygon points="54,36 74,44 68,50 54,44" fill="${pal.rim}"/>
        <polygon points="106,36 86,44 92,50 106,44" fill="${pal.rim}"/>
        <polygon points="66,58 72,50 78,60 84,50 90,58" fill="#fffce8" stroke="${ink}" stroke-width="1.6"/>
      </g>`;

    case 'skill-performance':
      // Swept golden war-lyre radiating sharp crimson-magenta sonic shockwaves
      return `<g class="acrest__main">
        <polygon points="14,34 38,24 32,46" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
        <polygon points="146,34 122,24 128,46" fill="${pal.rim}" stroke="${ink}" stroke-width="1.6"/>
        <path d="M48 16 Q30 50 80 78 Q130 50 112 16 L100 22 Q112 48 80 64 Q48 48 60 22 Z" fill="${m}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <polygon points="48,18 112,18 108,26 52,26" fill="${ink}" stroke="${pal.rim}" stroke-width="1.8"/>
        <line x1="66" y1="26" x2="66" y2="66" stroke="${pal.hi}" stroke-width="1.8"/>
        <line x1="80" y1="26" x2="80" y2="70" stroke="${pal.rim}" stroke-width="2"/>
        <line x1="94" y1="26" x2="94" y2="66" stroke="${pal.hi}" stroke-width="1.8"/>
      </g>`;

    case 'skill-knowledge':
      // Dark chiaroscuro iron-bound arcane grimoire cracking open with a blazing astral sigil (NOT a flat yellow book!)
      return `<g class="acrest__main">
        <!-- Radiating eldritch sigil burst erupting above open tome -->
        <polygon points="80,4 90,26 114,22 94,38 106,58 80,44 54,58 66,38 46,22 70,26" fill="${pal.rim}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
        <!-- Heavy dark iron-bound grimoire wings -->
        <polygon points="22,42 78,52 78,84 22,74" fill="${g}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
        <polygon points="138,42 82,52 82,84 138,74" fill="${ink}" stroke="${pal.rim}" stroke-width="2.2" stroke-linejoin="round"/>
        <!-- Glowing rune lines & crystal clasp -->
        <path d="M34 54 L66 60 M34 64 L66 70" stroke="${pal.hi}" stroke-width="2" stroke-linecap="round"/>
        <path d="M94 60 L126 54 M94 70 L126 64" stroke="${pal.rim}" stroke-width="2" stroke-linecap="round"/>
        <polygon points="80,20 88,34 80,48 72,34" fill="#fffce8" stroke="${ink}" stroke-width="1.8"/>
      </g>`;
  }
}

let artworkUidCounter = 0;

export function renderCardArtworkSvg(
  cardOrMotif: CardArtInput | CrestMotif,
  opts: { uid?: string; className?: string } = {},
): string {
  const motif: CrestMotif = typeof cardOrMotif === 'string' ? cardOrMotif : crestMotifOf(cardOrMotif);
  const pal = MOTIF_PALETTES[motif];
  const uid = (opts.uid ?? `ca${++artworkUidCounter}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const ids: Ids = {
    grad: `ca-g-${uid}`,
    hi: `ca-h-${uid}`,
    metal: `ca-m-${uid}`,
    dots: `ca-d-${uid}`,
    hatch: `ca-x-${uid}`,
    clip: `ca-c-${uid}`,
    shadow: `ca-s-${uid}`,
  };
  const cls = opts.className ? `acard__crest-svg ${opts.className}` : 'acard__crest-svg';

  return `<svg class="${cls}" data-testid="card-artwork" data-motif="${motif}" viewBox="0 0 160 92" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${ids.grad}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.hi}"/>
      <stop offset="48%" stop-color="${pal.mid}"/>
      <stop offset="52%" stop-color="${pal.lo}"/>
      <stop offset="100%" stop-color="${pal.plateBg}"/>
    </linearGradient>
    <linearGradient id="${ids.hi}" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${pal.mid}"/>
      <stop offset="55%" stop-color="${pal.hi}"/>
      <stop offset="100%" stop-color="${pal.rim}"/>
    </linearGradient>
    <linearGradient id="${ids.metal}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.metalHi}"/>
      <stop offset="50%" stop-color="${pal.rim}"/>
      <stop offset="100%" stop-color="${pal.metalLo}"/>
    </linearGradient>
    <pattern id="${ids.dots}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <circle cx="3.5" cy="3.5" r="1.9" fill="${pal.dot}"/>
    </pattern>
    <pattern id="${ids.hatch}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
      <line x1="0" y1="0" x2="0" y2="6" stroke="#06070c" stroke-width="1.8"/>
    </pattern>
    <clipPath id="${ids.clip}">
      <rect width="160" height="92"/>
    </clipPath>
    <filter id="${ids.shadow}" x="-15%" y="-15%" width="135%" height="135%">
      <feDropShadow dx="3.2" dy="3.6" stdDeviation="0" flood-color="#04050a" flood-opacity="0.94"/>
    </filter>
  </defs>
  <g class="acrest__plate" clip-path="url(#${ids.clip})">
    <rect width="160" height="92" fill="${pal.plateBg}"/>
    <!-- Chiaroscuro color-block split + Persona -12deg diagonal wedge -->
    <polygon points="0,0 118,0 74,92 0,92" fill="${pal.plateLo}" opacity="0.62"/>
    <g transform="translate(80 46) skewX(-12) translate(-80 -46)">
      <polygon points="96,-10 176,-10 176,102 64,102" fill="#06070c" opacity="0.58"/>
      <polygon points="110,-10 132,-10 92,102 70,102" fill="${pal.rim}" opacity="0.26"/>
      <line x1="110" y1="-10" x2="70" y2="102" stroke="${pal.rim}" stroke-width="2" opacity="0.85"/>
    </g>
    <polygon points="96,0 160,0 160,92 58,92" fill="url(#${ids.dots})" opacity="0.46"/>
    <polygon points="0,42 62,92 0,92" fill="url(#${ids.hatch})" opacity="0.62"/>
  </g>
  <g class="acrest__bg" fill="none" stroke="${pal.rim}">
    <path d="M5 12 L12 5 H148 L155 12 V80 L148 87 H12 L5 80 Z" stroke-width="1.4" opacity="0.58"/>
    <polygon points="80,8 118,46 80,84 42,46" stroke-width="1.2" opacity="0.32"/>
    <polygon points="22,46 27,42 32,46 27,50" fill="${pal.rim}" stroke="none" opacity="0.72"/>
    <polygon points="128,46 133,42 138,46 133,50" fill="${pal.rim}" stroke="none" opacity="0.72"/>
  </g>
  <g class="acrest__hero" filter="url(#${ids.shadow})">
    ${motifLayerMarkup(motif, ids, pal)}
  </g>
</svg>`;
}
