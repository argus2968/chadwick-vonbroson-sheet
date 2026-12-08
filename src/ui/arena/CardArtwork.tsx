/**
 * CardArtwork: Artisanal engraved multi-layer vector crests for collectible ArenaCards.
 * Every motif follows the same disciplined fine-line filigree, metallic shading, and
 * museum-grade pigment language across Paper, Dark, Grimoire, and Vellum — zero candy neon,
 * zero cartoon clipart, and strictly driven by universal 5e mechanics (zero character hardcoding).
 */
import { useId } from 'react';
import type { TableCard } from '../table/hand';

export type CrestMotif =
  | 'blade'
  | 'thunder'
  | 'fire'
  | 'psychic'
  | 'ward'
  | 'absorb'
  | 'dodge'
  | 'tempo'
  | 'aim'
  | 'heal'
  | 'ranged'
  | 'potion'
  | 'arcane'
  | 'opportunity'
  | 'skill-stealth'
  | 'skill-perception'
  | 'skill-investigation'
  | 'skill-tools'
  | 'skill-athletics'
  | 'skill-persuasion'
  | 'skill-deception'
  | 'skill-insight'
  | 'skill-intimidation'
  | 'skill-performance'
  | 'skill-knowledge';

/** Determine universal 5e motif strictly by mechanical priority (never accidental body-text regex collisions). */
export function crestMotifOf(card: TableCard): CrestMotif {
  const name = card.name.toLowerCase();
  const kicker = card.kicker.toLowerCase();
  const dmg = (card.art.second ?? card.art.mark?.id ?? '').toLowerCase();

  // 0. Exploration & Social Skill Check Emblems (universal 5e skills)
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

  // 1. Reaction attacks & defensive reactions take strict precedence over secondary rider damage types
  if (card.lane === 'reaction' && card.attack) return 'opportunity';
  if (/absorb elements|protection from energy|warding/.test(name)) return 'absorb';
  if (/uncanny dodge|evasion|deflect|parry/.test(name)) return 'dodge';
  if (card.territory === 'defence' || card.art.mark?.id === 'abjuration' || /\bshield\b/.test(name)) {
    return 'ward';
  }

  // 2. Elemental attacks & cantrips (strictly from damage tags or card title — never tooltip body!)
  if (dmg === 'thunder' || dmg === 'lightning' || /thunder|booming|lightning|shatter|witch bolt/.test(name)) {
    return 'thunder';
  }
  if (dmg === 'fire' || /flame|fire|burn|scorch|hellish/.test(name)) return 'fire';
  if (dmg === 'psychic' || /psychic|sliver|mind|dissonant|phantasm|synaptic/.test(name)) return 'psychic';

  // 3. Healing, potions, ranged, weapons, mobility, arcane
  if (card.territory === 'heal' || card.art.glyph === 'heal' || /heal|cure|second wind|restoration/.test(name)) {
    return card.art.glyph === 'flask' ? 'potion' : 'heal';
  }
  if (card.art.glyph === 'flask' || card.group === 'use') return 'potion';
  if (card.art.mark?.id === 'ranged' || /aim|bow|crossbow|dart|bolt|sharpshoot/.test(`${name} ${kicker}`)) {
    return 'aim';
  }
  if (card.attack) return 'blade';
  if (card.art.glyph === 'tempo' || card.options.length > 0 || /cunning|dash|disengage|hide|step|misty/.test(name)) {
    return 'tempo';
  }
  if (card.level !== null || card.territory === 'arcane') return 'arcane';
  return 'blade';
}

/** Determine the matching GPU combat VFX signature for a card cast. */
export function spellSignatureOf(card: TableCard):
  | 'melee'
  | 'thunder'
  | 'fire'
  | 'psychic'
  | 'shield'
  | 'heal'
  | 'arcane'
  | 'stealth' {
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

export function CardArtwork({ card }: { card: TableCard }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const motif = crestMotifOf(card);
  const gradId = `ca-g-${uid}`;
  const hiId = `ca-h-${uid}`;
  const metalId = `ca-m-${uid}`;
  const dotsId = `ca-d-${uid}`;
  const hatchId = `ca-x-${uid}`;
  const shadowId = `ca-s-${uid}`;

  return (
    <svg
      className="acard__crest-svg"
      data-motif={motif}
      viewBox="0 0 160 92"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* High-contrast 2-stop cel print fill (no muddy metallic gradients!) */}
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--crest-hi, #fff4d4)" />
          <stop offset="48%" stopColor="var(--crest-mid, #d4a135)" />
          <stop offset="52%" stopColor="var(--crest-lo, #8f1d1b)" />
          <stop offset="100%" stopColor="var(--crest-lo, #6c1414)" />
        </linearGradient>
        <linearGradient id={hiId} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--crest-mid, #d4a135)" />
          <stop offset="55%" stopColor="var(--crest-hi, #fff8e2)" />
          <stop offset="100%" stopColor="var(--rim-acid, #38e8d6)" />
        </linearGradient>
        <linearGradient id={metalId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fffbf0" />
          <stop offset="49%" stopColor="var(--crest-hi, #f2d896)" />
          <stop offset="51%" stopColor="var(--crest-mid, #c28e2c)" />
          <stop offset="100%" stopColor="#3a2816" />
        </linearGradient>
        {/* Visible rotated 45-degree Ben-Day halftone print dots */}
        <pattern id={dotsId} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <circle cx="4" cy="4" r="2.1" fill="var(--dot-ink, currentColor)" />
        </pattern>
        {/* Directional pen/burin ink hatching for shadow planes */}
        <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#06070c" strokeWidth="1.6" />
        </pattern>
        {/* Hard zero-blur Spider-Punk / Mignola solid offset cast shadow */}
        <filter id={shadowId} x="-15%" y="-15%" width="135%" height="135%">
          <feDropShadow dx="3.2" dy="3.6" stdDeviation="0" floodColor="#05060b" floodOpacity="0.92" />
        </filter>
      </defs>

      {/* Layer 1: Flat Architectural Diagonal Color-Blocks + Visible Ben-Day Dots + Ink Hatching */}
      <g className="acrest__plate">
        {/* Bold oblique light/shadow architectural planes */}
        <polygon points="0,0 160,0 160,92 0,92" fill="var(--crest-plate-bg, rgba(0,0,0,0.22))" />
        <polygon points="0,0 118,0 74,92 0,92" fill="var(--crest-lo, #6c1414)" opacity="0.24" />
        <polygon points="104,0 160,0 160,92 64,92" fill={`url(#${dotsId})`} opacity="0.42" />
        <polygon points="0,48 54,92 0,92" fill={`url(#${hatchId})`} opacity="0.48" />
        {/* Sharp diagonal Constructivist / Persona accent slash cutting behind emblem */}
        <polygon points="122,0 144,0 100,92 78,92" fill="var(--crest-mid, #d4a135)" opacity="0.22" />
        <line x1="122" y1="0" x2="78" y2="92" stroke="var(--rim-acid, var(--crest-hi))" strokeWidth="1.5" opacity="0.58" />
      </g>

      <g className="acrest__bg" fill="none" stroke="currentColor">
        {/* Sculpted notched inner print border & registration corner marks */}
        <path d="M7 14 L14 7 H146 L153 14 V78 L146 85 H14 L7 78 Z" strokeWidth="1.15" opacity="0.42" />
        <circle cx="80" cy="46" r="32" strokeWidth="1.15" opacity="0.34" />
        <path d="M12 46 H38 M122 46 H148" strokeWidth="1.1" opacity="0.38" />
        <polygon points="38,46 42,43 46,46 42,49" fill="currentColor" stroke="none" opacity="0.55" />
        <polygon points="114,46 118,43 122,46 118,49" fill="currentColor" stroke="none" opacity="0.55" />
      </g>

      {/* Main focal emblem wrapped in hard Mignola cast-shadow filter */}
      <g className="acrest__hero" filter={`url(#${shadowId})`}>

      {/* MELEE BLADE: Fine engraved swept-hilt dueling rapier */}
      {motif === 'blade' && (
        <g className="acrest__main">
          <path d="M36 68 Q78 24 126 16" fill="none" stroke={`url(#${hiId})`} strokeWidth="2.4" strokeLinecap="round" opacity="0.82" />
          <g transform="translate(2.5 2.5)" opacity="0.34" fill="#000">
            <path d="M124 14 L56 64 L50 58 Z" />
            <path d="M44 54 L62 72 L58 75 L40 57 Z" />
            <circle cx="43" cy="70" r="4" />
          </g>
          <path d="M124 14 L56 64 L50 58 Z" fill={`url(#${gradId})`} />
          <path d="M124 14 L53 61" stroke="#fff8e6" strokeWidth="1.2" opacity="0.82" />
          <path d="M44 52 Q56 54 64 70" fill="none" stroke={`url(#${metalId})`} strokeWidth="3.1" strokeLinecap="round" />
          <path d="M42 54 L60 72" stroke={`url(#${hiId})`} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M51 63 L39 74" stroke={`url(#${metalId})`} strokeWidth="4" strokeLinecap="round" />
          <circle cx="38" cy="75" r="4" fill={`url(#${metalId})`} stroke="#fff6e0" strokeWidth="0.7" />
          <path d="M124 7 L125.4 12.6 L131 14 L125.4 15.4 L124 21 L122.6 15.4 L117 14 L122.6 12.6 Z" fill="#fff6dc" opacity="0.9" />
        </g>
      )}

      {/* THUNDER BLADE (Booming Blade): Forged blade piercing engraved concentric storm resonance rings */}
      {motif === 'thunder' && (
        <g className="acrest__main">
          {/* Fine acoustic shockwave arcs */}
          <path d="M42 20 A34 34 0 0 0 42 72" fill="none" stroke={`url(#${gradId})`} strokeWidth="1.8" opacity="0.68" />
          <path d="M118 20 A34 34 0 0 1 118 72" fill="none" stroke={`url(#${gradId})`} strokeWidth="1.8" opacity="0.68" />
          <path d="M51 28 A23 23 0 0 0 51 64" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.6" strokeDasharray="5 2.5" opacity="0.82" />
          <path d="M109 28 A23 23 0 0 1 109 64" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.6" strokeDasharray="5 2.5" opacity="0.82" />
          {/* Engraved vertical resonant sword */}
          <g transform="translate(2 2)" opacity="0.35" fill="#000">
            <path d="M80 11 L85 57 H75 Z" />
            <rect x="66" y="57" width="28" height="4.5" rx="2" />
            <rect x="77.5" y="61" width="5" height="14" />
          </g>
          <path d="M80 11 L85 57 H75 Z" fill={`url(#${metalId})`} />
          <path d="M80 13 V56" stroke="#fff" strokeWidth="1.1" opacity="0.78" />
          <path d="M66 57 H94 L90 61 H70 Z" fill={`url(#${metalId})`} />
          <rect x="77.8" y="61" width="4.4" height="12" rx="1.5" fill={`url(#${metalId})`} />
          <polygon points="80,73 84.5,77.5 80,82 75.5,77.5" fill={`url(#${gradId})`} stroke="#fff6e2" strokeWidth="0.7" />
          {/* Subtle fine crackling silver-sapphire filament coiled around blade */}
          <path d="M67 24 L82 32 L72 42 L91 49" fill="none" stroke={`url(#${gradId})`} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M67 24 L82 32 L72 42 L91 49" fill="none" stroke="#eef6ff" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
        </g>
      )}

      {/* GREEN-FLAME / FIRE BLADE: Forged sword wreathed in engraved alchemical verdigris-gold filigree flames */}
      {motif === 'fire' && (
        <g className="acrest__main">
          {/* Outer stylized heraldic flame wreath (fine engraved woodcut contour) */}
          <path
            d="M80 10 C93 24 102 36 99 52 C97 65 89 74 80 78 C71 74 63 65 61 52 C58 36 67 24 80 10 Z"
            fill={`url(#${gradId})`}
            fillOpacity="0.28"
            stroke={`url(#${gradId})`}
            strokeWidth="1.9"
          />
          <path
            d="M80 20 C89 31 94 41 91 54 C89 63 85 69 80 72 C75 69 71 63 69 54 C66 41 71 31 80 20 Z"
            fill={`url(#${gradId})`}
            fillOpacity="0.65"
            stroke={`url(#${hiId})`}
            strokeWidth="1.2"
          />
          {/* Forged diagonal blade cutting cleanly through the alchemical flame */}
          <g transform="translate(2 2)" opacity="0.34" fill="#000">
            <path d="M112 16 L60 66 L55 61 Z" />
          </g>
          <path d="M112 16 L60 66 L55 61 Z" fill={`url(#${metalId})`} />
          <path d="M112 16 L58 63" stroke="#fff8e0" strokeWidth="1.2" opacity="0.85" />
          <path d="M49 56 L65 72" stroke={`url(#${metalId})`} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M56 65 L47 74" stroke={`url(#${metalId})`} strokeWidth="3.8" strokeLinecap="round" />
          <circle cx="46" cy="75" r="3.4" fill={`url(#${metalId})`} />
          {/* Alchemical diamond ember stars */}
          <polygon points="50,24 52.5,28 50,32 47.5,28" fill={`url(#${hiId})`} />
          <polygon points="113,56 115.5,60 113,64 110.5,60" fill={`url(#${hiId})`} />
        </g>
      )}

      {/* PSYCHIC (Mind Sliver): Intricate fractured occult prism & radiant geometric astrolabe */}
      {motif === 'psychic' && (
        <g className="acrest__main">
          {/* Outer fractured crystal diamond */}
          <polygon points="80,8 118,46 80,84 42,46" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.2" opacity="0.58" />
          <polygon points="80,15 107,46 80,77 53,46" fill={`url(#${gradId})`} fillOpacity="0.18" stroke={`url(#${gradId})`} strokeWidth="1.7" />
          {/* Diagonal psychic fissure lines */}
          <path d="M36 46 H56 M104 46 H124 M80 12 V28 M80 64 V80" stroke={`url(#${hiId})`} strokeWidth="1.2" opacity="0.65" />
          <path d="M58 24 L69 35 M102 24 L91 35 M58 68 L69 57 M102 68 L91 57" stroke={`url(#${gradId})`} strokeWidth="1.2" opacity="0.72" />
          {/* Faceted inner crystal spire (split down the center like a psychic sliver) */}
          <polygon points="80,22 93,46 80,70 67,46" transform="translate(2 2)" fill="#000" opacity="0.32" />
          <polygon points="79,22 79,70 66,46" fill={`url(#${gradId})`} />
          <polygon points="81.5,22 94.5,46 81.5,70" fill={`url(#${hiId})`} />
          <polygon points="80,35 86,46 80,57 74,46" fill="#fff4e6" opacity="0.88" />
        </g>
      )}

      {/* ABJURATION WARD (Shield): Heraldic kite shield inside engraved hexagonal barrier */}
      {motif === 'ward' && (
        <g className="acrest__main">
          <polygon
            points="80,7 113,26 113,66 80,85 47,66 47,26"
            fill="none"
            stroke={`url(#${hiId})`}
            strokeWidth="1.4"
            strokeDasharray="6 3"
            opacity="0.7"
          />
          <path
            d="M80 14 L108 24 V46 C108 63 95 74 80 81 C65 74 52 63 52 46 V24 Z"
            transform="translate(2.5 2.5)"
            fill="#000"
            opacity="0.36"
          />
          <path
            d="M80 14 L108 24 V46 C108 63 95 74 80 81 C65 74 52 63 52 46 V24 Z"
            fill={`url(#${gradId})`}
            stroke={`url(#${metalId})`}
            strokeWidth="1.6"
          />
          <path d="M80 18 V76" stroke="#fff8ea" strokeWidth="1.05" opacity="0.52" />
          <path d="M62 34 L80 26 L98 34 L98 46 C98 58 89 67 80 72 C71 67 62 58 62 46 Z" fill="none" stroke="#fff8ea" strokeWidth="1.15" opacity="0.62" />
          <polygon points="80,36 88,46 80,56 72,46" fill={`url(#${metalId})`} stroke="#fff" strokeWidth="0.7" />
        </g>
      )}

      {/* ELEMENTAL WARD (Absorb Elements): Four-fold elemental diamond prism inside Abjuration hex */}
      {motif === 'absorb' && (
        <g className="acrest__main">
          <polygon points="80,8 112,27 112,65 80,84 48,65 48,27" fill="none" stroke={`url(#${gradId})`} strokeWidth="1.6" opacity="0.75" />
          <circle cx="80" cy="46" r="21" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.1" strokeDasharray="3 3" opacity="0.65" />
          {/* 4 cardinal elemental arrowheads absorbing inward to center core */}
          <path d="M80 14 L85 28 H75 Z M80 78 L85 64 H75 Z M48 46 L62 41 V51 Z M112 46 L98 41 V51 Z" fill={`url(#${gradId})`} />
          <polygon points="80,31 95,46 80,61 65,46" fill={`url(#${metalId})`} stroke="#fff6e0" strokeWidth="1.1" />
          <polygon points="80,38 88,46 80,54 72,46" fill={`url(#${gradId})`} />
        </g>
      )}

      {/* EVASIVE SIDESTEP (Uncanny Dodge): Twin sweeping shadow-cloak crescents deflecting a strike */}
      {motif === 'dodge' && (
        <g className="acrest__main">
          {/* Incoming strike glancing off a curved cloak veil */}
          <path d="M36 22 L76 46 L48 72" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.6" strokeDasharray="4 3" opacity="0.58" />
          <path d="M62 16 C86 24 96 40 94 58 C92 68 86 76 76 80 C82 68 83 54 78 42 C74 32 68 24 62 16 Z" fill={`url(#${gradId})`} opacity="0.55" />
          <path d="M82 14 C106 24 114 42 110 60 C107 70 100 77 90 80 C97 68 98 54 94 42 C90 30 86 22 82 14 Z" fill={`url(#${metalId})`} stroke="#fff6e0" strokeWidth="0.9" />
          <polygon points="75,42 80,46 75,50 70,46" fill="#fff6e0" opacity="0.9" />
        </g>
      )}

      {/* TEMPO / CUNNING ACTION: Forged twin directional chevrons inside speed-lines */}
      {motif === 'tempo' && (
        <g className="acrest__main">
          <path d="M26 24 H54 M20 46 H42 M26 68 H54" stroke={`url(#${hiId})`} strokeWidth="1.3" strokeLinecap="round" opacity="0.44" />
          <g transform="translate(2.5 2.5)" fill="#000" opacity="0.32">
            <path d="M52 18 L72 18 L94 46 L72 74 L52 74 L74 46 Z" />
            <path d="M84 18 L104 18 L126 46 L104 74 L84 74 L106 46 Z" />
          </g>
          <path d="M52 18 L72 18 L94 46 L72 74 L52 74 L74 46 Z" fill={`url(#${gradId})`} opacity="0.68" />
          <path d="M84 18 L104 18 L126 46 L104 74 L84 74 L106 46 Z" fill={`url(#${gradId})`} stroke="#fff6de" strokeWidth="1" />
          <path d="M98 24 L117 46 L98 68" fill="none" stroke="#fff6de" strokeWidth="1.3" opacity="0.75" />
        </g>
      )}

      {/* STEADY AIM / PRECISION: Engraved brass astrolabe crosshair */}
      {motif === 'aim' && (
        <g className="acrest__main">
          <circle cx="80" cy="46" r="26" fill="none" stroke={`url(#${gradId})`} strokeWidth="3" />
          <circle cx="80" cy="46" r="16" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.15" strokeDasharray="3 3" />
          <path d="M80 8 V28 M80 64 V84 M42 46 H62 M98 46 H118" stroke={`url(#${gradId})`} strokeWidth="3" strokeLinecap="round" />
          <path d="M80 8 V24 M80 68 V84 M42 46 H58 M102 46 H118" stroke="#fff6de" strokeWidth="1.05" opacity="0.72" />
          <polygon points="80,36 90,46 80,56 70,46" fill={`url(#${gradId})`} stroke="#fff6de" strokeWidth="0.95" />
          <circle cx="80" cy="46" r="3" fill="#fff6de" />
        </g>
      )}

      {/* OPPORTUNITY ATTACK: Crossed parrying blades over counter-strike diamond */}
      {motif === 'opportunity' && (
        <g className="acrest__main">
          <polygon points="80,12 114,46 80,80 46,46" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.4" opacity="0.65" />
          <path d="M46 74 L114 18 M114 74 L46 18" stroke="#000" strokeWidth="5.5" strokeLinecap="round" opacity="0.3" transform="translate(2 2)" />
          <path d="M46 74 L114 18" stroke={`url(#${metalId})`} strokeWidth="4.8" strokeLinecap="round" />
          <path d="M114 74 L46 18" stroke={`url(#${gradId})`} strokeWidth="4.8" strokeLinecap="round" />
          <path d="M50 71 L110 21 M110 71 L50 21" stroke="#fff6e0" strokeWidth="1.2" opacity="0.82" />
          <path d="M52 56 L64 68 M108 56 L96 68" stroke={`url(#${metalId})`} strokeWidth="2.6" strokeLinecap="round" />
          <polygon points="80,36 88,46 80,56 72,46" fill="#fff6e0" />
        </g>
      )}

      {/* HEAL / RADIANT */}
      {motif === 'heal' && (
        <g className="acrest__main">
          <path d="M80 10 L84 30 L80 26 L76 30 Z M80 82 L84 62 L80 66 L76 62 Z M44 46 L64 42 L60 46 L64 50 Z M116 46 L96 42 L100 46 L96 50 Z" fill={`url(#${hiId})`} opacity="0.62" />
          <path d="M72 20 H88 V38 H106 V54 H88 V72 H72 V54 H54 V38 H72 Z" transform="translate(2.5 2.5)" fill="#000" opacity="0.3" />
          <path d="M72 20 H88 V38 H106 V54 H88 V72 H72 V54 H54 V38 H72 Z" fill={`url(#${gradId})`} stroke={`url(#${metalId})`} strokeWidth="1.2" />
          <polygon points="80,36 88,46 80,56 72,46" fill="#fff8e6" opacity="0.9" />
        </g>
      )}

      {/* ALCHEMICAL POTION / ITEM */}
      {motif === 'potion' && (
        <g className="acrest__main">
          <path d="M71 14 H89 V21 H85 V33 L103 60 C106 66 102 76 94 76 H66 C58 76 54 66 57 60 L75 33 V21 H71 Z" transform="translate(2.5 2.5)" fill="#000" opacity="0.32" />
          <path d="M71 14 H89 V21 H85 V33 L103 60 C106 66 102 76 94 76 H66 C58 76 54 66 57 60 L75 33 V21 H71 Z" fill="none" stroke={`url(#${metalId})`} strokeWidth="2.3" />
          <path d="M64 54 H96 L100 62 C102 66 99 72 93 72 H67 C61 72 58 66 60 62 Z" fill={`url(#${gradId})`} />
          <circle cx="74" cy="63" r="2.8" fill="#fff8e6" opacity="0.72" />
          <circle cx="85" cy="59" r="1.9" fill="#fff8e6" opacity="0.65" />
          <path d="M77 20 V35 L64 56" fill="none" stroke="#fff8e6" strokeWidth="1.15" opacity="0.68" />
        </g>
      )}

      {/* GENERIC ARCANE SIGIL */}
      {motif === 'arcane' && (
        <g className="acrest__main">
          <circle cx="80" cy="46" r="30" fill="none" stroke={`url(#${gradId})`} strokeWidth="1.5" opacity="0.75" />
          <polygon points="80,14 108,62 52,62" fill="none" stroke={`url(#${metalId})`} strokeWidth="1.4" opacity="0.76" />
          <polygon points="80,78 108,30 52,30" fill="none" stroke={`url(#${gradId})`} strokeWidth="1.4" opacity="0.76" />
          <path d="M80 18 L86 40 L108 46 L86 52 L80 74 L74 52 L52 46 L74 40 Z" fill={`url(#${gradId})`} stroke={`url(#${metalId})`} strokeWidth="1" />
          <circle cx="80" cy="46" r="4.5" fill="#fff6e0" />
        </g>
      )}

      {/* RANGED */}
      {motif === 'ranged' && (
        <g className="acrest__main">
          <path d="M52 16 Q96 46 52 76" fill="none" stroke={`url(#${metalId})`} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="52" y1="16" x2="52" y2="76" stroke="#fff6e0" strokeWidth="1" opacity="0.58" />
          <line x1="42" y1="46" x2="116" y2="46" stroke={`url(#${gradId})`} strokeWidth="2.5" strokeLinecap="round" />
          <polygon points="122,46 108,39 111,46 108,53" fill={`url(#${metalId})`} />
        </g>
      )}

      {/* SKILL: STEALTH — Crescent Moon & Cloaked Shadow Hood */}
      {motif === 'skill-stealth' && (
        <g className="acrest__main">
          <path d="M98 16 A28 28 0 1 0 98 76 A21 21 0 1 1 98 16 Z" fill={`url(#${gradId})`} opacity="0.35" />
          <path d="M80 14 L108 68 Q94 76 80 76 Q66 76 52 68 Z" fill={`url(#${gradId})`} stroke={`url(#${metalId})`} strokeWidth="1.5" />
          <path d="M80 26 L94 62 Q80 68 66 62 Z" fill="#120f18" opacity="0.72" />
          <path d="M72 47 L77 45 M88 47 L83 45" stroke="#fff6df" strokeWidth="1.8" strokeLinecap="round" />
          <polygon points="112,24 114,29 119,31 114,33 112,38 110,33 105,31 110,29" fill={`url(#${hiId})`} />
        </g>
      )}

      {/* SKILL: PERCEPTION — Radiant Engraved Astrolabe Eye */}
      {motif === 'skill-perception' && (
        <g className="acrest__main">
          <path d="M80 12 V20 M80 72 V80 M44 24 L52 30 M116 24 L108 30 M44 68 L52 62 M116 68 L108 62" stroke={`url(#${hiId})`} strokeWidth="1.3" strokeLinecap="round" opacity="0.72" />
          <path d="M36 46 Q80 14 124 46 Q80 78 36 46 Z" fill={`url(#${gradId})`} fillOpacity="0.25" stroke={`url(#${metalId})`} strokeWidth="2.1" />
          <circle cx="80" cy="46" r="14" fill={`url(#${gradId})`} stroke={`url(#${metalId})`} strokeWidth="1.3" />
          <polygon points="80,36 85,46 80,56 75,46" fill="#141010" />
          <circle cx="84" cy="42" r="2.5" fill="#fff8e6" />
        </g>
      )}

      {/* SKILL: INVESTIGATION — Brass Magnifying Loupe & Arcane Compass */}
      {motif === 'skill-investigation' && (
        <g className="acrest__main">
          <circle cx="74" cy="40" r="21" fill={`url(#${gradId})`} fillOpacity="0.2" stroke={`url(#${metalId})`} strokeWidth="3.2" />
          <circle cx="74" cy="40" r="15" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.1" strokeDasharray="4 2.5" />
          <path d="M89 55 L110 76" stroke={`url(#${metalId})`} strokeWidth="6" strokeLinecap="round" />
          <path d="M90 56 L109 75" stroke="#fff6e0" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
          <path d="M64 34 Q70 28 78 30" fill="none" stroke="#fff8e6" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
          <polygon points="74,34 78,40 74,46 70,40" fill={`url(#${hiId})`} />
        </g>
      )}

      {/* SKILL: TOOLS — Crossed Engraved Thieves' Lockpicks & Keyhole */}
      {motif === 'skill-tools' && (
        <g className="acrest__main">
          <path d="M80 20 A12 12 0 1 1 68 32 A12 12 0 0 1 80 20 Z" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.4" opacity="0.6" />
          <path d="M48 74 L106 20 L114 24 L109 30" fill="none" stroke={`url(#${metalId})`} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M112 74 L54 20 L48 25 L54 31" fill="none" stroke={`url(#${gradId})`} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="80" cy="44" r="6" fill={`url(#${metalId})`} />
          <path d="M77 48 L75 62 H85 L83 48 Z" fill={`url(#${metalId})`} />
        </g>
      )}

      {/* SKILL: ACROBATICS / ATHLETICS — Sweeping Winged Heraldic Boot / Plume */}
      {motif === 'skill-athletics' && (
        <g className="acrest__main">
          <path d="M40 62 C54 34 80 20 116 18 C102 32 94 42 110 42 C92 50 82 58 98 60 C78 68 58 72 40 62 Z" fill={`url(#${gradId})`} stroke={`url(#${metalId})`} strokeWidth="1.4" />
          <path d="M48 60 Q76 38 110 22" fill="none" stroke="#fff8e6" strokeWidth="1.4" strokeLinecap="round" opacity="0.82" />
          <path d="M36 72 H72 M28 52 H44" stroke={`url(#${hiId})`} strokeWidth="1.3" strokeLinecap="round" opacity="0.55" />
        </g>
      )}

      {/* SKILL: PERSUASION — Royal Wax Signet Crown & Laurel */}
      {motif === 'skill-persuasion' && (
        <g className="acrest__main">
          <path d="M48 64 L54 32 L70 46 L80 22 L90 46 L106 32 L112 64 Z" fill={`url(#${gradId})`} stroke={`url(#${metalId})`} strokeWidth="1.6" strokeLinejoin="round" />
          <rect x="48" y="64" width="64" height="8" rx="2" fill={`url(#${metalId})`} />
          <circle cx="80" cy="19" r="3.2" fill="#fff6df" />
          <circle cx="53" cy="29" r="2.4" fill={`url(#${hiId})`} />
          <circle cx="107" cy="29" r="2.4" fill={`url(#${hiId})`} />
          <polygon points="80,46 86,54 80,60 74,54" fill="#fff6df" opacity="0.88" />
        </g>
      )}

      {/* SKILL: DECEPTION — Twin Engraved Comedy/Tragedy Venetian Masks */}
      {motif === 'skill-deception' && (
        <g className="acrest__main">
          <path d="M46 28 Q64 20 78 28 L76 58 Q62 72 48 58 Z" fill={`url(#${gradId})`} opacity="0.58" stroke={`url(#${metalId})`} strokeWidth="1.4" />
          <path d="M82 24 Q98 18 114 26 L112 58 Q96 74 82 58 Z" fill={`url(#${metalId})`} stroke="#fff6e0" strokeWidth="1.4" />
          <path d="M90 40 L95 38 M104 40 L99 38 M90 54 Q97 60 105 54" fill="none" stroke="#18120e" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M55 41 L60 43 M69 41 L64 43 M56 56 Q62 51 68 56" fill="none" stroke="#18120e" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}

      {/* SKILL: INSIGHT — Engraved Celestial Balance Scales & Inner Eye */}
      {motif === 'skill-insight' && (
        <g className="acrest__main">
          <line x1="80" y1="16" x2="80" y2="74" stroke={`url(#${metalId})`} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="46" y1="28" x2="114" y2="28" stroke={`url(#${metalId})`} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M62 74 H98" stroke={`url(#${metalId})`} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M50 28 L42 50 H58 Z M110 28 L102 50 H118 Z" fill="none" stroke={`url(#${hiId})`} strokeWidth="1.2" />
          <path d="M40 50 Q50 58 60 50 Z M100 50 Q110 58 120 50 Z" fill={`url(#${gradId})`} />
          <polygon points="80,22 86,28 80,34 74,28" fill="#fff6df" />
        </g>
      )}

      {/* SKILL: INTIMIDATION — Engraved Heraldic Crossed Fang / Flame Crest */}
      {motif === 'skill-intimidation' && (
        <g className="acrest__main">
          <path d="M80 12 L106 38 L94 74 L80 62 L66 74 L54 38 Z" fill={`url(#${gradId})`} stroke={`url(#${metalId})`} strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M66 42 L76 46 M94 42 L84 46" stroke="#fff6e0" strokeWidth="2.2" strokeLinecap="round" />
          <polygon points="80,24 85,38 80,50 75,38" fill="#fff6e0" opacity="0.88" />
        </g>
      )}

      {/* SKILL: PERFORMANCE — Engraved Golden Lyre */}
      {motif === 'skill-performance' && (
        <g className="acrest__main">
          <path d="M54 22 C44 46 58 68 80 72 C102 68 116 46 106 22" fill="none" stroke={`url(#${metalId})`} strokeWidth="3.4" strokeLinecap="round" />
          <line x1="56" y1="26" x2="104" y2="26" stroke={`url(#${metalId})`} strokeWidth="2.8" />
          <path d="M70 26 V68 M80 26 V70 M90 26 V68" stroke={`url(#${hiId})`} strokeWidth="1.3" />
          <rect x="68" y="68" width="24" height="6" rx="2" fill={`url(#${gradId})`} />
        </g>
      )}

      {/* SKILL: KNOWLEDGE (Arcana / History / Nature / Religion) — Illuminated Open Codex Tome */}
      {motif === 'skill-knowledge' && (
        <g className="acrest__main">
          <path d="M40 26 Q60 20 80 30 Q100 20 120 26 V68 Q100 62 80 72 Q60 62 40 68 Z" fill={`url(#${gradId})`} fillOpacity="0.34" stroke={`url(#${metalId})`} strokeWidth="2" />
          <line x1="80" y1="30" x2="80" y2="72" stroke={`url(#${metalId})`} strokeWidth="2" />
          <path d="M48 38 Q62 34 73 40 M48 48 Q62 44 73 50 M87 40 Q98 34 112 38 M87 50 Q98 44 112 48" fill="none" stroke="#fff6e0" strokeWidth="1.2" opacity="0.72" />
          <polygon points="80,10 83,18 91,20 83,22 80,30 77,22 69,20 77,18" fill={`url(#${hiId})`} />
        </g>
      )}
      </g>
    </svg>
  );
}
