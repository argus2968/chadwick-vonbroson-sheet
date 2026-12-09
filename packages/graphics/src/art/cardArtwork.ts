/**
 * CardArtwork: Bold Hand-Inked + Painterly Graphic-Novel Poster Plates for Collectible ArenaCards.
 * Covers all 25 universal 5e motifs in Mignola/Hades/Arcane style:
 *   - Multi-layered `<g>` composition (architectural color-block plate + registration filigree + focal hero emblem)
 *   - Pitch-black ink contours, hard offset cast shadows, 2-stop cel gradients, rotated 45° Ben-Day dots,
 *     directional burin hatching, and acidic rim highlights
 *   - Strictly >= 6 SVG primitives, >= 3 `<g>` layers, >= 3 distinct fills/gradients per motif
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
  const dmg = (card.art?.second ?? card.art?.mark?.id ?? '').toLowerCase();

  if (card.group === 'check') {
    if (/stealth|sneak|hide/.test(name)) return 'skill-stealth';
    if (/perception|spot|watch|survival/.test(name)) return 'skill-perception';
    if (/investigation|search|sleight/.test(name)) return 'skill-investigation';
    if (/tool|thieves|lock|trap|kit|disguise|forgery/.test(name)) return 'skill-tools';
    if (/acrobatics|athletics|climb|jump|swim/.test(name)) return 'skill-athletics';
    if (/persuasion|diplom|parley|animal/.test(name)) return 'skill-persuasion';
    if (/deception|bluff|lie|guise/.test(name)) return 'skill-deception';
    if (/insight|sense|motive|medicine/.test(name)) return 'skill-insight';
    if (/intimidation|threat/.test(name)) return 'skill-intimidation';
    if (/performance|music|entertain/.test(name)) return 'skill-performance';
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
  if (card.art?.mark?.id === 'ranged' || /aim|bow|crossbow|dart|bolt|sharpshoot/.test(`${name} ${kicker}`)) {
    return /aim/.test(`${name} ${kicker}`) ? 'aim' : 'ranged';
  }
  if (card.attack) return 'blade';
  if (card.art?.glyph === 'tempo' || (card.options?.length ?? 0) > 0 || /cunning|dash|disengage|hide|step|misty/.test(name)) {
    return 'tempo';
  }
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

interface Ids {
  grad: string;
  hi: string;
  metal: string;
  dots: string;
  hatch: string;
  shadow: string;
}

function motifLayerMarkup(motif: CrestMotif, ids: Ids): string {
  const g = `url(#${ids.grad})`;
  const h = `url(#${ids.hi})`;
  const m = `url(#${ids.metal})`;
  const ink = '#06070c';

  switch (motif) {
    case 'blade':
      return `<g class="acrest__main">
        <path d="M32 69 Q78 22 128 14" fill="none" stroke="${h}" stroke-width="3.2" stroke-linecap="round" opacity="0.88"/>
        <path d="M126 12 L55 66 L48 59 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M126 12 L55 66 L48 59 Z" fill="${g}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M124 14 L53 62" stroke="#fff9ea" stroke-width="1.5" opacity="0.9"/>
        <path d="M44 51 Q57 53 66 71" fill="none" stroke="${ink}" stroke-width="5.2" stroke-linecap="round"/>
        <path d="M44 51 Q57 53 66 71" fill="none" stroke="${m}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M41 54 L61 74" stroke="${ink}" stroke-width="4.2" stroke-linecap="round"/>
        <path d="M41 54 L61 74" stroke="${h}" stroke-width="2" stroke-linecap="round"/>
        <path d="M51 64 L38 76" stroke="${ink}" stroke-width="6.2" stroke-linecap="round"/>
        <path d="M51 64 L38 76" stroke="${m}" stroke-width="3.4" stroke-linecap="round"/>
        <circle cx="37" cy="77" r="4.6" fill="${m}" stroke="${ink}" stroke-width="2"/>
        <polygon points="126,6 128,12 134,14 128,16 126,22 124,16 118,14 124,12" fill="#fff8e0" stroke="${ink}" stroke-width="1"/>
      </g>`;

    case 'thunder':
      return `<g class="acrest__main">
        <path d="M40 19 A35 35 0 0 0 40 73" fill="none" stroke="${g}" stroke-width="2.4" opacity="0.78"/>
        <path d="M120 19 A35 35 0 0 1 120 73" fill="none" stroke="${g}" stroke-width="2.4" opacity="0.78"/>
        <path d="M50 27 A24 24 0 0 0 50 65" fill="none" stroke="${h}" stroke-width="2" stroke-dasharray="6 3" opacity="0.88"/>
        <path d="M110 27 A24 24 0 0 1 110 65" fill="none" stroke="${h}" stroke-width="2" stroke-dasharray="6 3" opacity="0.88"/>
        <path d="M80 10 L86 58 H74 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M80 10 L86 58 H74 Z" fill="${m}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M64 57 H96 L91 62 H69 Z" fill="${m}" stroke="${ink}" stroke-width="2"/>
        <rect x="77" y="62" width="6" height="12" rx="1.5" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="80,73 85,78 80,83 75,78" fill="${g}" stroke="${ink}" stroke-width="1.8"/>
        <path d="M65 23 L83 32 L71 42 L93 50" fill="none" stroke="${ink}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M65 23 L83 32 L71 42 L93 50" fill="none" stroke="${h}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </g>`;

    case 'fire':
      return `<g class="acrest__main">
        <path d="M80 9 C95 23 105 36 101 53 C98 67 90 76 80 80 C70 76 62 67 59 53 C55 36 65 23 80 9 Z" fill="${g}" stroke="${ink}" stroke-width="2.4"/>
        <path d="M80 21 C89 32 94 42 91 55 C89 64 85 70 80 73 C75 70 71 64 69 55 C66 42 71 32 80 21 Z" fill="${h}" stroke="${ink}" stroke-width="1.8"/>
        <path d="M114 15 L60 68 L54 62 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M114 15 L60 68 L54 62 Z" fill="${m}" stroke="${ink}" stroke-width="2.2"/>
        <path d="M112 17 L58 64" stroke="#fff8e2" stroke-width="1.4" opacity="0.9"/>
        <path d="M48 56 L66 74" stroke="${ink}" stroke-width="4.8" stroke-linecap="round"/>
        <path d="M48 56 L66 74" stroke="${m}" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="46" cy="76" r="4" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="48,22 52,28 48,34 44,28" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="114,54 118,60 114,66 110,60" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'psychic':
      return `<g class="acrest__main">
        <polygon points="80,7 120,46 80,85 40,46" fill="none" stroke="${h}" stroke-width="1.8" opacity="0.72"/>
        <polygon points="80,14 109,46 80,78 51,46" fill="${g}" fill-opacity="0.30" stroke="${ink}" stroke-width="2.4"/>
        <path d="M34 46 H55 M105 46 H126 M80 11 V28 M80 64 V81" stroke="${h}" stroke-width="1.8" opacity="0.82"/>
        <polygon points="80,21 94,46 80,71 66,46" fill="${ink}" transform="translate(3 3)"/>
        <polygon points="79,21 79,71 65,46" fill="${g}" stroke="${ink}" stroke-width="2"/>
        <polygon points="82,21 96,46 82,71" fill="${h}" stroke="${ink}" stroke-width="2"/>
        <polygon points="80,35 87,46 80,57 73,46" fill="#fff6eb" stroke="${ink}" stroke-width="1.5"/>
      </g>`;

    case 'ward':
      return `<g class="acrest__main">
        <polygon points="80,6 115,26 115,66 80,86 45,66 45,26" fill="none" stroke="${h}" stroke-width="1.8" stroke-dasharray="6 3" opacity="0.82"/>
        <path d="M80 13 L109 24 V46 C109 64 95 75 80 82 C65 75 51 64 51 46 V24 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M80 13 L109 24 V46 C109 64 95 75 80 82 C65 75 51 64 51 46 V24 Z" fill="${g}" stroke="${ink}" stroke-width="2.5"/>
        <path d="M62 34 L80 25 L98 34 V46 C98 58 89 67 80 73 C71 67 62 58 62 46 Z" fill="${m}" fill-opacity="0.24" stroke="#fff8ea" stroke-width="1.4"/>
        <path d="M80 18 V76" stroke="#fff8ea" stroke-width="1.3" opacity="0.68"/>
        <polygon points="80,35 89,46 80,57 71,46" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'absorb':
      return `<g class="acrest__main">
        <polygon points="80,7 114,27 114,65 80,85 46,65 46,27" fill="${g}" fill-opacity="0.22" stroke="${ink}" stroke-width="2.4"/>
        <circle cx="80" cy="46" r="22" fill="none" stroke="${h}" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.82"/>
        <polygon points="80,13 86,28 74,28" fill="${g}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="80,79 86,64 74,64" fill="${g}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="47,46 62,40 62,52" fill="${h}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="113,46 98,40 98,52" fill="${h}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="80,30 96,46 80,62 64,46" fill="${m}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="80,38 88,46 80,54 72,46" fill="${g}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'dodge':
      return `<g class="acrest__main">
        <path d="M34 22 L76 46 L46 72" fill="none" stroke="${h}" stroke-width="2.2" stroke-dasharray="5 3" opacity="0.82"/>
        <path d="M60 15 C86 24 97 40 94 59 C92 69 85 77 75 81 C82 68 83 54 78 42 C74 31 67 23 60 15 Z" fill="${g}" stroke="${ink}" stroke-width="2.2"/>
        <path d="M82 13 C108 24 116 42 111 61 C108 71 100 78 90 81 C97 68 98 54 94 42 C90 29 86 21 82 13 Z" fill="${m}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="75,40 82,46 75,52 68,46" fill="#fff6e0" stroke="${ink}" stroke-width="1.6"/>
        <circle cx="52" cy="46" r="3.2" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'tempo':
      return `<g class="acrest__main">
        <path d="M24 24 H54 M18 46 H42 M24 68 H54" stroke="${h}" stroke-width="2" stroke-linecap="round" opacity="0.72"/>
        <path d="M51 17 L73 17 L95 46 L73 75 L51 75 L73 46 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M84 17 L106 17 L128 46 L106 75 L84 75 L106 46 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M51 17 L73 17 L95 46 L73 75 L51 75 L73 46 Z" fill="${g}" stroke="${ink}" stroke-width="2.2"/>
        <path d="M84 17 L106 17 L128 46 L106 75 L84 75 L106 46 Z" fill="${h}" stroke="${ink}" stroke-width="2.2"/>
        <path d="M98 24 L118 46 L98 68" fill="none" stroke="#fff8e0" stroke-width="1.6" opacity="0.88"/>
      </g>`;

    case 'aim':
      return `<g class="acrest__main">
        <circle cx="80" cy="46" r="27" fill="${g}" fill-opacity="0.18" stroke="${ink}" stroke-width="4.8"/>
        <circle cx="80" cy="46" r="27" fill="none" stroke="${g}" stroke-width="2.6"/>
        <circle cx="80" cy="46" r="16" fill="none" stroke="${h}" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="M80 7 V28 M80 64 V85 M41 46 H62 M98 46 H119" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
        <path d="M80 7 V28 M80 64 V85 M41 46 H62 M98 46 H119" stroke="${m}" stroke-width="2.6" stroke-linecap="round"/>
        <polygon points="80,35 91,46 80,57 69,46" fill="${g}" stroke="${ink}" stroke-width="2"/>
        <circle cx="80" cy="46" r="3.4" fill="#fff8e0" stroke="${ink}" stroke-width="1.2"/>
      </g>`;

    case 'opportunity':
      return `<g class="acrest__main">
        <polygon points="80,10 116,46 80,82 44,46" fill="${g}" fill-opacity="0.22" stroke="${ink}" stroke-width="2.2"/>
        <path d="M45 75 L115 17 M115 75 L45 17" stroke="${ink}" stroke-width="7.4" stroke-linecap="round"/>
        <path d="M45 75 L115 17" stroke="${m}" stroke-width="4.2" stroke-linecap="round"/>
        <path d="M115 75 L45 17" stroke="${g}" stroke-width="4.2" stroke-linecap="round"/>
        <path d="M51 56 L64 69 M109 56 L96 69" stroke="${m}" stroke-width="3" stroke-linecap="round"/>
        <polygon points="80,35 89,46 80,57 71,46" fill="#fff6e0" stroke="${ink}" stroke-width="2"/>
      </g>`;

    case 'heal':
      return `<g class="acrest__main">
        <polygon points="80,8 85,28 80,24 75,28" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="80,84 85,64 80,68 75,64" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="42,46 62,41 58,46 62,51" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="118,46 98,41 102,46 98,51" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <path d="M72 19 H88 V38 H107 V54 H88 V73 H72 V54 H53 V38 H72 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M72 19 H88 V38 H107 V54 H88 V73 H72 V54 H53 V38 H72 Z" fill="${g}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="80,35 89,46 80,57 71,46" fill="#fff8e6" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'potion':
      return `<g class="acrest__main">
        <path d="M70 13 H90 V21 H85 V33 L104 61 C107 67 103 77 94 77 H66 C57 77 53 67 56 61 L75 33 V21 H70 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M70 13 H90 V21 H85 V33 L104 61 C107 67 103 77 94 77 H66 C57 77 53 67 56 61 L75 33 V21 H70 Z" fill="${m}" fill-opacity="0.22" stroke="${ink}" stroke-width="2.6"/>
        <path d="M63 54 H97 L101 62 C103 67 100 73 93 73 H67 C60 73 57 67 59 62 Z" fill="${g}" stroke="${ink}" stroke-width="1.8"/>
        <rect x="73" y="10" width="14" height="5" rx="1.5" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
        <circle cx="74" cy="63" r="3" fill="#fff8e6" stroke="${ink}" stroke-width="1.2"/>
        <circle cx="86" cy="59" r="2.2" fill="#fff8e6" stroke="${ink}" stroke-width="1"/>
        <path d="M77 20 V35 L64 56" fill="none" stroke="#fff8e6" stroke-width="1.5" opacity="0.82"/>
      </g>`;

    case 'arcane':
      return `<g class="acrest__main">
        <circle cx="80" cy="46" r="31" fill="${g}" fill-opacity="0.18" stroke="${ink}" stroke-width="2.6"/>
        <polygon points="80,13 109,63 51,63" fill="none" stroke="${m}" stroke-width="2.2"/>
        <polygon points="80,79 109,29 51,29" fill="none" stroke="${h}" stroke-width="2.2"/>
        <path d="M80 17 L87 39 L109 46 L87 53 L80 75 L73 53 L51 46 L73 39 Z" fill="${g}" stroke="${ink}" stroke-width="2.2"/>
        <circle cx="80" cy="46" r="5" fill="#fff6e0" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'ranged':
      return `<g class="acrest__main">
        <path d="M51 15 Q98 46 51 77" fill="none" stroke="${ink}" stroke-width="5.8" stroke-linecap="round"/>
        <path d="M51 15 Q98 46 51 77" fill="none" stroke="${m}" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="51" y1="16" x2="51" y2="76" stroke="#fff6e0" stroke-width="1.4" opacity="0.82"/>
        <line x1="40" y1="46" x2="116" y2="46" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>
        <line x1="40" y1="46" x2="116" y2="46" stroke="${g}" stroke-width="2.6" stroke-linecap="round"/>
        <polygon points="124,46 107,38 111,46 107,54" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="44,46 34,40 38,46 34,52" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'skill-stealth':
      return `<g class="acrest__main">
        <path d="M99 15 A29 29 0 1 0 99 77 A21 21 0 1 1 99 15 Z" fill="${h}" stroke="${ink}" stroke-width="2"/>
        <path d="M80 13 L109 69 Q94 77 80 77 Q66 77 51 69 Z" fill="${g}" stroke="${ink}" stroke-width="2.4"/>
        <path d="M80 26 L94 63 Q80 69 66 63 Z" fill="#100d17" stroke="${ink}" stroke-width="1.6"/>
        <path d="M71 47 L77 45 M89 47 L83 45" stroke="#fff6df" stroke-width="2.2" stroke-linecap="round"/>
        <polygon points="113,22 115,28 121,30 115,32 113,38 111,32 105,30 111,28" fill="${h}" stroke="${ink}" stroke-width="1.2"/>
      </g>`;

    case 'skill-perception':
      return `<g class="acrest__main">
        <path d="M80 10 V19 M80 73 V82 M42 23 L51 30 M118 23 L109 30 M42 69 L51 62 M118 69 L109 62" stroke="${h}" stroke-width="2" stroke-linecap="round"/>
        <path d="M35 46 Q80 13 125 46 Q80 79 35 46 Z" fill="${m}" stroke="${ink}" stroke-width="2.6"/>
        <circle cx="80" cy="46" r="14.5" fill="${g}" stroke="${ink}" stroke-width="2.2"/>
        <polygon points="80,35 86,46 80,57 74,46" fill="#0d0a0c"/>
        <circle cx="84.5" cy="41.5" r="2.8" fill="#fff8e6"/>
      </g>`;

    case 'skill-investigation':
      return `<g class="acrest__main">
        <circle cx="74" cy="40" r="21" fill="${g}" fill-opacity="0.28" stroke="${ink}" stroke-width="5.2"/>
        <circle cx="74" cy="40" r="21" fill="none" stroke="${m}" stroke-width="2.6"/>
        <circle cx="74" cy="40" r="15" fill="none" stroke="${h}" stroke-width="1.4" stroke-dasharray="4 2.5"/>
        <path d="M89 55 L111 77" stroke="${ink}" stroke-width="8" stroke-linecap="round"/>
        <path d="M89 55 L111 77" stroke="${m}" stroke-width="4.8" stroke-linecap="round"/>
        <polygon points="74,33 79,40 74,47 69,40" fill="${h}" stroke="${ink}" stroke-width="1.6"/>
      </g>`;

    case 'skill-tools':
      return `<g class="acrest__main">
        <circle cx="80" cy="40" r="17" fill="${g}" fill-opacity="0.22" stroke="${ink}" stroke-width="2"/>
        <path d="M47 75 L107 19 L115 24 L110 31" fill="none" stroke="${ink}" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M47 75 L107 19 L115 24 L110 31" fill="none" stroke="${m}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M113 75 L53 19 L47 25 L53 31" fill="none" stroke="${ink}" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M113 75 L53 19 L47 25 L53 31" fill="none" stroke="${g}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="80" cy="44" r="6.5" fill="${m}" stroke="${ink}" stroke-width="2"/>
        <path d="M77 48 L74 63 H86 L83 48 Z" fill="${m}" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'skill-athletics':
      return `<g class="acrest__main">
        <path d="M39 63 C54 33 80 19 117 17 C102 32 94 42 111 42 C92 50 82 58 99 60 C78 69 58 73 39 63 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M39 63 C54 33 80 19 117 17 C102 32 94 42 111 42 C92 50 82 58 99 60 C78 69 58 73 39 63 Z" fill="${g}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <path d="M48 60 Q76 38 110 22" fill="none" stroke="#fff8e6" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M34 73 H72 M26 52 H44" stroke="${h}" stroke-width="2" stroke-linecap="round"/>
        <polygon points="116,16 124,14 120,21" fill="${h}" stroke="${ink}" stroke-width="1.2"/>
      </g>`;

    case 'skill-persuasion':
      return `<g class="acrest__main">
        <path d="M47 64 L54 31 L70 46 L80 21 L90 46 L106 31 L113 64 Z" fill="${g}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>
        <rect x="47" y="64" width="66" height="9" rx="2" fill="${m}" stroke="${ink}" stroke-width="2.2"/>
        <circle cx="80" cy="18" r="3.6" fill="#fff6df" stroke="${ink}" stroke-width="1.6"/>
        <circle cx="53" cy="28" r="2.8" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <circle cx="107" cy="28" r="2.8" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="80,45 87,54 80,61 73,54" fill="#fff6df" stroke="${ink}" stroke-width="1.5"/>
      </g>`;

    case 'skill-deception':
      return `<g class="acrest__main">
        <path d="M45 28 Q64 19 79 28 L77 59 Q62 73 47 59 Z" fill="${g}" stroke="${ink}" stroke-width="2.4"/>
        <path d="M81 23 Q98 17 115 26 L113 59 Q96 75 81 59 Z" fill="${m}" stroke="${ink}" stroke-width="2.4"/>
        <path d="M90 40 L95 38 M104 40 L99 38 M90 54 Q97 60 105 54" fill="none" stroke="${ink}" stroke-width="2.1" stroke-linecap="round"/>
        <path d="M55 41 L60 43 M69 41 L64 43 M56 56 Q62 51 68 56" fill="none" stroke="${ink}" stroke-width="1.9" stroke-linecap="round"/>
        <polygon points="80,12 84,18 80,24 76,18" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'skill-insight':
      return `<g class="acrest__main">
        <line x1="80" y1="15" x2="80" y2="75" stroke="${ink}" stroke-width="5.2" stroke-linecap="round"/>
        <line x1="80" y1="15" x2="80" y2="75" stroke="${m}" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="45" y1="28" x2="115" y2="28" stroke="${ink}" stroke-width="4.8" stroke-linecap="round"/>
        <line x1="45" y1="28" x2="115" y2="28" stroke="${m}" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M61 75 H99" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M50 28 L41 50 H59 Z M110 28 L101 50 H119 Z" fill="${h}" fill-opacity="0.24" stroke="${ink}" stroke-width="1.8"/>
        <path d="M39 50 Q50 59 61 50 Z M99 50 Q110 59 121 50 Z" fill="${g}" stroke="${ink}" stroke-width="1.8"/>
        <polygon points="80,21 87,28 80,35 73,28" fill="#fff6df" stroke="${ink}" stroke-width="1.6"/>
      </g>`;

    case 'skill-intimidation':
      return `<g class="acrest__main">
        <path d="M80 11 L107 38 L95 75 L80 62 L65 75 L53 38 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M80 11 L107 38 L95 75 L80 62 L65 75 L53 38 Z" fill="${g}" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M65 42 L76 46 M95 42 L84 46" stroke="#fff6e0" stroke-width="2.4" stroke-linecap="round"/>
        <polygon points="80,23 86,38 80,51 74,38" fill="#fff6e0" stroke="${ink}" stroke-width="1.6"/>
        <polygon points="50,24 58,30 50,36" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
        <polygon points="110,24 102,30 110,36" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;

    case 'skill-performance':
      return `<g class="acrest__main">
        <path d="M53 21 C43 46 57 69 80 73 C103 69 117 46 107 21" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>
        <path d="M53 21 C43 46 57 69 80 73 C103 69 117 46 107 21" fill="none" stroke="${m}" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="55" y1="25" x2="105" y2="25" stroke="${ink}" stroke-width="4.8"/>
        <line x1="55" y1="25" x2="105" y2="25" stroke="${m}" stroke-width="2.4"/>
        <path d="M69 26 V68 M80 26 V70 M91 26 V68" stroke="${h}" stroke-width="1.6"/>
        <rect x="67" y="68" width="26" height="7" rx="2" fill="${g}" stroke="${ink}" stroke-width="1.8"/>
      </g>`;

    case 'skill-knowledge':
      return `<g class="acrest__main">
        <path d="M39 26 Q60 19 80 30 Q100 19 121 26 V69 Q100 62 80 73 Q60 62 39 69 Z" fill="${ink}" transform="translate(3 3)"/>
        <path d="M39 26 Q60 19 80 30 Q100 19 121 26 V69 Q100 62 80 73 Q60 62 39 69 Z" fill="${g}" stroke="${ink}" stroke-width="2.4"/>
        <line x1="80" y1="30" x2="80" y2="73" stroke="${ink}" stroke-width="2.4"/>
        <path d="M48 38 Q62 34 73 40 M48 48 Q62 44 73 50 M87 40 Q98 34 112 38 M87 50 Q98 44 112 48" fill="none" stroke="#fff6e0" stroke-width="1.5"/>
        <polygon points="80,9 83,17 91,19 83,21 80,29 77,21 69,19 77,17" fill="${h}" stroke="${ink}" stroke-width="1.4"/>
      </g>`;
  }
}

let artworkUidCounter = 0;

export function renderCardArtworkSvg(
  cardOrMotif: CardArtInput | CrestMotif,
  opts: { uid?: string; className?: string } = {},
): string {
  const motif: CrestMotif = typeof cardOrMotif === 'string' ? cardOrMotif : crestMotifOf(cardOrMotif);
  const uid = (opts.uid ?? `ca${++artworkUidCounter}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const ids: Ids = {
    grad: `ca-g-${uid}`,
    hi: `ca-h-${uid}`,
    metal: `ca-m-${uid}`,
    dots: `ca-d-${uid}`,
    hatch: `ca-x-${uid}`,
    shadow: `ca-s-${uid}`,
  };
  const cls = opts.className ? `acard__crest-svg ${opts.className}` : 'acard__crest-svg';

  return `<svg class="${cls}" data-testid="card-artwork" data-motif="${motif}" viewBox="0 0 160 92" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${ids.grad}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="var(--crest-hi, #fff4d4)"/>
      <stop offset="48%" stop-color="var(--crest-mid, #d4a135)"/>
      <stop offset="52%" stop-color="var(--crest-lo, #8f1d1b)"/>
      <stop offset="100%" stop-color="var(--crest-lo, #6c1414)"/>
    </linearGradient>
    <linearGradient id="${ids.hi}" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="var(--crest-mid, #d4a135)"/>
      <stop offset="55%" stop-color="var(--crest-hi, #fff8e2)"/>
      <stop offset="100%" stop-color="var(--rim-acid, #38e8d6)"/>
    </linearGradient>
    <linearGradient id="${ids.metal}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fffbf0"/>
      <stop offset="49%" stop-color="var(--crest-hi, #f2d896)"/>
      <stop offset="51%" stop-color="var(--crest-mid, #c28e2c)"/>
      <stop offset="100%" stop-color="#3a2816"/>
    </linearGradient>
    <pattern id="${ids.dots}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <circle cx="4" cy="4" r="2.1" fill="var(--dot-ink, currentColor)"/>
    </pattern>
    <pattern id="${ids.hatch}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
      <line x1="0" y1="0" x2="0" y2="6" stroke="#06070c" stroke-width="1.6"/>
    </pattern>
    <filter id="${ids.shadow}" x="-15%" y="-15%" width="135%" height="135%">
      <feDropShadow dx="3.2" dy="3.6" stdDeviation="0" flood-color="#05060b" flood-opacity="0.92"/>
    </filter>
  </defs>
  <g class="acrest__plate">
    <polygon points="0,0 160,0 160,92 0,92" fill="var(--crest-plate-bg, #14121b)"/>
    <polygon points="0,0 118,0 74,92 0,92" fill="var(--crest-lo, #6c1414)" opacity="0.34"/>
    <polygon points="104,0 160,0 160,92 64,92" fill="url(#${ids.dots})" opacity="0.46"/>
    <polygon points="0,48 54,92 0,92" fill="url(#${ids.hatch})" opacity="0.52"/>
    <polygon points="122,0 144,0 100,92 78,92" fill="var(--crest-mid, #d4a135)" opacity="0.28"/>
    <line x1="122" y1="0" x2="78" y2="92" stroke="var(--rim-acid, #38e8d6)" stroke-width="1.6" opacity="0.65"/>
  </g>
  <g class="acrest__bg" fill="none" stroke="currentColor">
    <path d="M7 14 L14 7 H146 L153 14 V78 L146 85 H14 L7 78 Z" stroke-width="1.3" opacity="0.46"/>
    <circle cx="80" cy="46" r="32" stroke-width="1.2" opacity="0.38"/>
    <path d="M12 46 H38 M122 46 H148" stroke-width="1.2" opacity="0.42"/>
    <polygon points="38,46 42,43 46,46 42,49" fill="var(--crest-hi, #f2d896)" stroke="none" opacity="0.65"/>
    <polygon points="114,46 118,43 122,46 118,49" fill="var(--crest-hi, #f2d896)" stroke="none" opacity="0.65"/>
  </g>
  <g class="acrest__hero" filter="url(#${ids.shadow})">
    ${motifLayerMarkup(motif, ids)}
  </g>
</svg>`;
}
