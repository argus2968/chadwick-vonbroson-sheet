// Presentation data keyed by the engine's own ids. Anything not listed here
// still works: it falls back to a generic card or an ink figure.
import type { Cost, Tab, DamageType } from './types';

export const FIGURE_ART: Record<string, { art: string; short: string }> = {
  'chadwick': { art: 'hero', short: 'Chadwick' },
  'hero-garrick': { art: 'garrick', short: 'Garrick' },
  'hero-margo': { art: 'melanie', short: 'Melanie' },
  'foe-cutthroat-1': { art: 'cutthroat', short: 'Red-Sash' },
};
export function figureArt(id: string, name: string): { art: string; short: string } {
  if (FIGURE_ART[id]) return FIGURE_ART[id];
  if (id.startsWith('captain-harker-brass')) return { art: 'harker', short: 'Brass' };
  if (id.startsWith('dockside-goblin-hexer')) return { art: 'goblin', short: 'Hexer' };
  return { art: 'ink', short: name.split(' ')[0] };
}

export interface CardDef {
  name: string; art: string; tabs: Tab[]; cost: Cost; tags: string[];
  note?: string; detail?: string[]; hotkey?: string; school?: string;
}

// attack rows from derive(hero).attacks
export const ATTACK_CARDS: Record<string, CardDef> = {
  'atk-rapier': { name: '+1 Rapier', art: 'rapier', tabs: ['ready', 'attacks'], cost: 'action', tags: ['piercing', 'melee', 'finesse', 'magical'], hotkey: 'Q' },
  'atk-bb': { name: 'Booming Blade', art: 'booming', tabs: ['ready', 'attacks', 'spells'], cost: 'action', tags: ['piercing', 'thunder', 'melee', 'evocation', 'cantrip'], hotkey: 'W', school: 'evocation', detail: ['If he moves on his own before your next turn: + 2d8 thunder'] },
  'atk-gfb': { name: 'Green-Flame Blade', art: 'greenflame', tabs: ['ready', 'attacks', 'spells'], cost: 'action', tags: ['piercing', 'fire', 'melee', 'evocation', 'cantrip'], hotkey: 'E', school: 'evocation', detail: ['Green fire leaps to a second foe within 5 ft: 1d8 + 3 fire'] },
  'atk-ms': { name: 'Mind Sliver', art: 'mindsliver', tabs: ['ready', 'attacks', 'spells'], cost: 'action', tags: ['psychic', 'save', 'enchantment', 'cantrip'], hotkey: 'R', school: 'enchantment', detail: ['On a failed save: −1d4 on its next saving throw'] },
  'atk-bow': { name: 'Longbow', art: 'longbow', tabs: ['attacks'], cost: 'action', tags: ['piercing', 'ranged', 'silvered', 'two-handed'] },
  'atk-dag': { name: 'Silvered Dagger', art: 'dagger', tabs: ['attacks'], cost: 'action', tags: ['piercing', 'ranged', 'thrown', 'silvered'] },
  'atk-dag-melee': { name: 'Dagger (melee)', art: 'dagger', tabs: ['attacks'], cost: 'action', tags: ['piercing', 'melee', 'silvered'] },
  'atk-oa': { name: 'Opportunity Attack', art: 'opportunity', tabs: ['reactions'], cost: 'reaction', tags: ['piercing', 'thunder', 'melee', 'evocation'], school: 'evocation', note: 'When a foe leaves your reach', detail: ['War Caster: Booming Blade as the attack'] },
};

export const SPELL_SCHOOL: Record<string, string> = {
  'booming-blade': 'evocation', 'green-flame-blade': 'evocation', 'mind-sliver': 'enchantment', 'guidance': 'divination',
  'shield': 'abjuration', 'absorb-elements': 'abjuration', 'bless': 'enchantment', 'fire-bolt': 'evocation', 'scorching-ray': 'evocation', 'web': 'conjuration',
};

export const DAMAGE_WORD: Record<DamageType, string> = {
  slashing: 'slashing', piercing: 'piercing', bludgeoning: 'bludgeoning', fire: 'fire', cold: 'cold', lightning: 'lightning', thunder: 'thunder',
  acid: 'acid', poison: 'poison', necrotic: 'necrotic', radiant: 'radiant', psychic: 'psychic', force: 'force',
};

export const ZONE_NAMES: Record<string, { name: string; note: string }> = {
  'zone-tavern-floor': { name: 'Tavern floor', note: 'Tables, stools, the long bar' },
  'zone-upper-balcony': { name: 'Balcony', note: '15 ft up · half cover behind the rail' },
  'zone-smugglers-cellar': { name: 'Cellar', note: 'Under a locked trapdoor' },
};

const pick = <T,>(arr: T[], rng: () => number): T => arr[Math.floor(rng() * arr.length)];

// One-line narration, built only from what the engine reported.
export function narrate(kind: string, v: Record<string, string>, rng: () => number): string {
  const lib: Record<string, string[]> = {
    'miss.melee': [
      `{A}'s {w} cuts empty air.`,
      `{T} leans out of the way of {A}'s {w}.`,
      `{A}'s {w} skids off {T}'s guard.`,
      `{T} turns {A}'s {w} aside.`,
    ],
    'miss.ranged': [`{A}'s {w} hisses past {T}.`, `{A}'s {w} bursts against a beam.`, `{T} ducks {A}'s {w}.`],
    'hit.melee': [`{A}'s {w} bites into {T}.`, `{A}'s {w} gets through {T}'s guard.`, `{A} lands the {w} on {T}.`],
    'hit.ranged': [`{A}'s {w} catches {T}.`, `{A}'s {w} slams into {T}.`],
    'crit': [`{A}'s {w} finds the gap. A perfect strike on {T}.`, `{A} could not have placed the {w} better.`],
    'nat1': [`{A}'s {w} goes badly wide.`, `{A} fumbles the {w}.`],
    'kill': [`{T} goes down and does not get up.`, `That is the end of {T}.`, `{T} crumples.`],
    'you.turn': [`Your move.`, `The floor is yours.`, `You have the opening.`],
    'save.pass': [`{T} shakes it off.`, `{T} holds firm.`],
    'save.fail': [`{T} staggers.`, `It takes hold of {T}.`],
    'shield': [`A sheet of force snaps up in front of {T}.`],
    'parry': [`{T} beats the blade aside at the last instant.`],
    'uncanny': [`{T} rolls with the blow.`],
    'web.break': [`{A} rips free of the webbing.`],
    'web.hold': [`{A} strains against the webbing. It holds.`],
    'reveal': [`There. Up on the balcony: {T}.`],
    'victory': [`The Gilded Anchor falls quiet.`],
  };
  const arr = lib[kind] ?? [`{A} acts.`];
  return pick(arr, rng).replace(/\{(\w)\}/g, (_, k) => v[k] ?? '');
}

export const possessive = (name: string, isHero: boolean) => (isHero ? 'your' : `${name}'s`);
