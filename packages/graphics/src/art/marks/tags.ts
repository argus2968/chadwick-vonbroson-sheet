/**
 * Universal 5e tags driving every mark, VFX motif, and reactive state.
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

export const SCHOOLS = [
  'abjuration',
  'conjuration',
  'divination',
  'enchantment',
  'evocation',
  'illusion',
  'necromancy',
  'transmutation',
] as const;
export type School = (typeof SCHOOLS)[number];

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

export const DELIVERIES = ['melee', 'ranged', 'thrown', 'spell'] as const;
export type Delivery = (typeof DELIVERIES)[number];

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

export const MOTIFS = [
  'zigzag',
  'flame',
  'shard',
  'fork',
  'spiral',
  'drip',
  'rays',
  'ring',
  'run',
  'bubbles',
  'needle',
  'arc',
  'burst',
] as const;
export type Motif = (typeof MOTIFS)[number];

export const MARK_KINDS = [
  'action',
  'pool',
  'valence',
  'damage',
  'school',
  'condition',
  'movement',
  'delivery',
  'situation',
] as const;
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

const KIND_ALIAS: Record<string, MarkKind> = {
  move: 'movement',
  speed: 'movement',
  conditions: 'condition',
  roll: 'pool',
};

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
  if (k === 'action' && t === 'once') return { kind: 'situation', tag: 'once' };
  return { kind: k, tag: TAG_ALIAS[`${k}:${t}`] ?? t };
}
