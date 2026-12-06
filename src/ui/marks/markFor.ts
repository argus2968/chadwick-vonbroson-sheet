/**
 * The registry: one lookup from a universal 5e tag to its mark, its VFX motif and its inks.
 * The sheet asks `markFor('damage', 'thunder')` and never hardcodes a character.
 */
import { GLYPHS, UNKNOWN, type Glyph } from './glyphs';
import { INK, inkOf, type Ink } from './inks';
import { resolveTag, TAGS, type MarkKind, type Motif } from './tags';

export interface MarkInfo {
  kind: MarkKind;
  tag: string;
  /** Plain name for a tooltip or a label. */
  name: string;
  /** False when nobody drew this tag: the mark is the broken ring. */
  known: boolean;
  glyph: Glyph;
  /** The cut this tag makes when it lands: pass it to <Slash motif>. */
  motif: Motif;
  /** The tag's signature inks as CSS values. Override per tag with --mark-<kind>-<tag>-key / -spot. */
  ink: { key: string; spot: string };
}

type Row = [name: string, motif: Motif, key: Ink, spot: Ink];
const T: Record<MarkKind, Record<string, Row>> = {
  action: {
    action: ['Action', 'burst', 'vermilion', 'ink'],
    bonus: ['Bonus action', 'arc', 'ochre', 'ink'],
    reaction: ['Reaction', 'ring', 'cobalt', 'ink'],
    free: ['Free', 'needle', 'ink', 'ochre'],
  },
  pool: {
    d20: ['1d20', 'ring', 'ink', 'ochre'],
    advantage: ['2d20, keep highest (advantage)', 'rays', 'ochre', 'ink'],
    'elven-accuracy': ['3d20, keep highest (Elven Accuracy)', 'rays', 'ochre', 'ink'],
    disadvantage: ['2d20, keep lowest (disadvantage)', 'drip', 'vermilion', 'ink'],
  },
  valence: {
    better: ['Better', 'rays', 'cobalt', 'ochre'],
    worse: ['Worse', 'drip', 'vermilion', 'ink'],
  },
  damage: {
    acid: ['Acid', 'run', 'green', 'ochre'],
    bludgeoning: ['Bludgeoning', 'burst', 'ink', 'ochre'],
    cold: ['Cold', 'shard', 'cyan', 'cobalt'],
    fire: ['Fire', 'flame', 'vermilion', 'ochre'],
    force: ['Force', 'ring', 'cobalt', 'vermilion'],
    lightning: ['Lightning', 'fork', 'ochre', 'cobalt'],
    necrotic: ['Necrotic', 'drip', 'ink', 'violet'],
    piercing: ['Piercing', 'needle', 'ink', 'cobalt'],
    poison: ['Poison', 'bubbles', 'violet', 'green'],
    psychic: ['Psychic', 'spiral', 'magenta', 'cobalt'],
    radiant: ['Radiant', 'rays', 'ochre', 'vermilion'],
    slashing: ['Slashing', 'arc', 'vermilion', 'ink'],
    thunder: ['Thunder', 'zigzag', 'cobalt', 'ochre'],
  },
  school: {
    abjuration: ['Abjuration', 'ring', 'cobalt', 'ochre'],
    conjuration: ['Conjuration', 'ring', 'ochre', 'cobalt'],
    divination: ['Divination', 'rays', 'cobalt', 'cyan'],
    enchantment: ['Enchantment', 'spiral', 'magenta', 'ochre'],
    evocation: ['Evocation', 'burst', 'vermilion', 'ochre'],
    illusion: ['Illusion', 'shard', 'violet', 'cyan'],
    necromancy: ['Necromancy', 'drip', 'ink', 'green'],
    transmutation: ['Transmutation', 'bubbles', 'ochre', 'vermilion'],
  },
  condition: {
    blinded: ['Blinded', 'drip', 'vermilion', 'ink'],
    charmed: ['Charmed', 'spiral', 'magenta', 'ink'],
    deafened: ['Deafened', 'zigzag', 'vermilion', 'ink'],
    frightened: ['Frightened', 'shard', 'vermilion', 'ink'],
    grappled: ['Grappled', 'ring', 'vermilion', 'ink'],
    incapacitated: ['Incapacitated', 'ring', 'vermilion', 'ink'],
    invisible: ['Invisible', 'ring', 'cobalt', 'ochre'],
    paralyzed: ['Paralyzed', 'fork', 'vermilion', 'ochre'],
    petrified: ['Petrified', 'shard', 'ink', 'vermilion'],
    poisoned: ['Poisoned', 'bubbles', 'violet', 'green'],
    prone: ['Prone', 'arc', 'vermilion', 'ink'],
    restrained: ['Restrained', 'ring', 'vermilion', 'ink'],
    stunned: ['Stunned', 'burst', 'vermilion', 'ochre'],
    surprised: ['Surprised', 'burst', 'vermilion', 'ochre'],
    unconscious: ['Unconscious', 'drip', 'ink', 'vermilion'],
    exhaustion: ['Exhaustion', 'drip', 'vermilion', 'ink'],
  },
  movement: {
    walk: ['Walk', 'arc', 'ink', 'ochre'],
    fly: ['Fly', 'arc', 'ink', 'cobalt'],
    hover: ['Hover', 'ring', 'ink', 'cobalt'],
    swim: ['Swim', 'run', 'ink', 'cyan'],
    climb: ['Climb', 'needle', 'ink', 'ochre'],
    burrow: ['Burrow', 'burst', 'ink', 'ochre'],
  },
  delivery: {
    melee: ['Melee', 'arc', 'ink', 'vermilion'],
    ranged: ['Ranged', 'needle', 'ink', 'vermilion'],
    thrown: ['Thrown', 'needle', 'ink', 'vermilion'],
    spell: ['Spell', 'rays', 'ink', 'cobalt'],
  },
  situation: {
    unseen: ['Unseen', 'drip', 'ink', 'cobalt'],
    aim: ['Aiming', 'needle', 'ink', 'vermilion'],
    dodge: ['Dodging', 'arc', 'ink', 'cobalt'],
    obscured: ['Lightly obscured', 'ring', 'ink', 'cobalt'],
    'darkness-near': ['Darkness within reach', 'drip', 'ink', 'violet'],
    'darkness-far': ['Darkness beyond reach', 'drip', 'ink', 'violet'],
    mounted: ['Mounted', 'ring', 'ink', 'ochre'],
    squeeze: ['Squeezing', 'ring', 'ink', 'vermilion'],
    silence: ['Silence', 'ring', 'ink', 'cobalt'],
    underwater: ['Underwater', 'run', 'ink', 'cyan'],
    freedom: ['Freedom of movement', 'ring', 'ink', 'ochre'],
    target: ['Target grants advantage', 'needle', 'ink', 'ochre'],
    'prone-far': ['Prone at range', 'arc', 'ink', 'vermilion'],
    ally: ['Ally beside the target', 'ring', 'ink', 'ochre'],
    crowd: ['Crowded', 'ring', 'ink', 'vermilion'],
    'long-range': ['Long range', 'needle', 'ink', 'vermilion'],
    inspiration: ['Inspiration', 'rays', 'ink', 'ochre'],
    cover: ['Cover', 'ring', 'ink', 'cobalt'],
    concentration: ['Concentration', 'ring', 'ink', 'cobalt'],
    advantage: ['Advantage', 'rays', 'ink', 'ochre'],
    disadvantage: ['Disadvantage', 'drip', 'ink', 'vermilion'],
    once: ['Once per turn', 'ring', 'ink', 'ochre'],
  },
};

const cache = new Map<string, MarkInfo>();

/** Everything the sheet needs to print a tag: its mark, its motif, its inks. Unknown tags get the broken ring. */
export function markFor(kind: MarkKind | (string & {}), tag: string | null | undefined): MarkInfo {
  const r = resolveTag(kind, tag);
  const id = `${r.kind}:${r.tag}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const row = T[r.kind]?.[r.tag];
  const glyph = GLYPHS[r.kind]?.[r.tag];
  const info: MarkInfo = {
    kind: r.kind,
    tag: r.tag,
    name: row?.[0] ?? r.tag,
    known: Boolean(row && glyph),
    glyph: glyph ?? UNKNOWN,
    motif: row?.[1] ?? 'burst',
    ink: {
      key: `var(--mark-${r.kind}-${r.tag || 'none'}-key, ${inkOf(row?.[2] ?? 'ink')})`,
      spot: `var(--mark-${r.kind}-${r.tag || 'none'}-spot, ${inkOf(row?.[3] ?? 'vermilion')})`,
    },
  };
  cache.set(id, info);
  return info;
}

/** Every drawn mark, in sheet order. */
export function allMarks(kind?: MarkKind): MarkInfo[] {
  const kinds = kind ? [kind] : (Object.keys(TAGS) as MarkKind[]);
  return kinds.flatMap((k) => TAGS[k].map((t) => markFor(k, t)));
}

export { INK };
