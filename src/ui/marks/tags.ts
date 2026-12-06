/**
 * The universal 5e tags that drive every mark, VFX motif and reactive state. Nothing here names a
 * character: any 5e sheet can be described with these lists.
 */
export const ACTION_KINDS = ['action', 'bonus', 'reaction', 'free'] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

export const DAMAGE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export const SCHOOLS = ['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation'] as const;
export type School = (typeof SCHOOLS)[number];

/** The fifteen conditions a sheet tracks as on / off. Exhaustion is a level, listed separately. */
export const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'surprised',
  'unconscious',
] as const;
export const EXHAUSTION = 'exhaustion' as const;
export const CONDITION_TAGS = [...CONDITIONS, EXHAUSTION] as const;
export type Condition = (typeof CONDITION_TAGS)[number];

export const MOVEMENTS = ['walk', 'fly', 'hover', 'swim', 'climb', 'burrow'] as const;
export type Movement = (typeof MOVEMENTS)[number];

export const ROLL_POOLS = ['d20', 'advantage', 'elven-accuracy', 'disadvantage'] as const;
export type RollPool = (typeof ROLL_POOLS)[number];

export const VALENCES = ['better', 'worse'] as const;
export type Valence = (typeof VALENCES)[number];

/** How an attack is delivered. */
export const DELIVERIES = ['melee', 'ranged', 'thrown', 'spell'] as const;
export type Delivery = (typeof DELIVERIES)[number];

/** Positions and circumstances that change a roll: yours and the target's. */
export const SITUATIONS = [
  'unseen',
  'aim',
  'dodge',
  'obscured',
  'darkness-near',
  'darkness-far',
  'mounted',
  'squeeze',
  'silence',
  'underwater',
  'freedom',
  'target',
  'prone-far',
  'ally',
  'crowd',
  'long-range',
  'inspiration',
  'cover',
  'concentration',
  'advantage',
  'disadvantage',
  'once',
] as const;
export type Situation = (typeof SITUATIONS)[number];

/** The cut each tag makes when it lands (fx/Slash draws one shape per motif). */
export const MOTIFS = ['zigzag', 'flame', 'shard', 'fork', 'spiral', 'drip', 'rays', 'ring', 'run', 'bubbles', 'needle', 'arc', 'burst'] as const;
export type Motif = (typeof MOTIFS)[number];

export const MARK_KINDS = ['action', 'pool', 'valence', 'damage', 'school', 'condition', 'movement', 'delivery', 'situation'] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

export const TAGS: { readonly [K in MarkKind]: readonly string[] } = {
  action: ACTION_KINDS,
  pool: ROLL_POOLS,
  valence: VALENCES,
  damage: DAMAGE_TYPES,
  school: SCHOOLS,
  condition: CONDITION_TAGS,
  movement: MOVEMENTS,
  delivery: DELIVERIES,
  situation: SITUATIONS,
};

export const KIND_TITLES: Record<MarkKind, string> = {
  action: 'Action kind',
  pool: 'Roll pool',
  valence: 'Valence',
  damage: 'Damage type',
  school: 'School of magic',
  condition: 'Condition',
  movement: 'Movement',
  delivery: 'Delivery',
  situation: 'Situation',
};

/** Other spellings the sheet may use for a kind or a tag. */
const KIND_ALIAS: Record<string, MarkKind> = { move: 'movement', speed: 'movement', conditions: 'condition', roll: 'pool' };
const TAG_ALIAS: Record<string, string> = {
  'pool:adv2': 'advantage',
  'pool:adv': 'advantage',
  'pool:adv3': 'elven-accuracy',
  'pool:dis2': 'disadvantage',
  'pool:dis': 'disadvantage',
  'pool:normal': 'd20',
  'valence:favour': 'better',
  'valence:favor': 'better',
  'valence:harm': 'worse',
  'action:bonus-action': 'bonus',
  'action:none': 'free',
};

export function resolveTag(kind: string, tag: string | undefined | null): { kind: MarkKind; tag: string } {
  const k = (KIND_ALIAS[kind] ?? kind) as MarkKind;
  const t = String(tag ?? '').toLowerCase();
  // "once per turn" was first filed under action kinds
  if (k === 'action' && t === 'once') return { kind: 'situation', tag: 'once' };
  return { kind: k, tag: TAG_ALIAS[`${k}:${t}`] ?? t };
}
