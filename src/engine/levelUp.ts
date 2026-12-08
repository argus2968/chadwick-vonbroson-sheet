/**
 * Universal 5e Guided Level-Up Engine.
 *
 * Works for ANY Character (Chadwick, forged characters, multiclass builds, or imported
 * D&D Beyond / Foundry sheets). Computes exact class milestones (Subclass unlock, ASI/Feat,
 * Fighting Style, Pact Boon, Invocations, Metamagic, Spell Slot progression, Hit Die & HP gain,
 * Proficiency Bonus bump, and new spell access) and applies them cleanly in one undoable command.
 */
import type { Draft } from 'immer';
import { abilityMod, proficiencyBonus } from '../model/catalog/rules';
import { classRecord } from '../model/catalog/classes';
import { computeSpellSlots } from '../model/catalog/srd5e';
import { EXPANDED_SPELLS, FEAT_CATALOG, SUBCLASS_CATALOG } from '../model/catalog/expanded5e';
import {
  ARTIFICER_INFUSIONS,
  CLASS_BUILD_RULES,
  ELDRITCH_INVOCATIONS,
  FIGHTING_STYLES,
  METAMAGIC_OPTIONS,
  PACT_BOONS,
  checkMulticlassPrereqs,
  choiceOptionToFeature,
  classRuleFor,
  xpForLevel,
} from '../model/catalog/builder5e';
import type {
  AbilityKey,
  Character,
  CharacterClass,
  Feature,
  HitDieSize,
  ResourcePool,
  SkillKey,
} from '../model/types';
import { defineCommand } from '../store/commands';
import { refuse } from './commands/support';

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

export type LevelUpHpMode = 'average' | 'max' | 'rolled';

export interface LevelUpChoice {
  /** Official or custom class name to advance (existing class or new multiclass). */
  className: string;
  /** Subclass name if unlocking a subclass at this class level. */
  subclass?: string;
  /** HP gain mode: fixed PHB average, max house rule, or custom rolled die result. */
  hpMode: LevelUpHpMode;
  /** Raw hit die roll (1..hitDie) when hpMode === 'rolled'. */
  hpRoll?: number;
  /** ASI or Feat choice when hitting an ASI milestone level. */
  asiChoice?:
    | { kind: 'none' }
    | { kind: 'asi'; bonuses: Partial<Record<AbilityKey, number>> }
    | { kind: 'feat'; featId: string };
  /** Optional class choices unlocked at this level. */
  fightingStyleId?: string;
  pactBoonId?: string;
  invocationIds?: string[];
  metamagicIds?: string[];
  infusionIds?: string[];
  expertiseSkills?: SkillKey[];
  /** Newly learned/prepared spell ids from EXPANDED_SPELLS. */
  newSpellIds?: string[];
}

export interface LevelUpInspection {
  canLevelUp: boolean;
  fromLevel: number;
  toLevel: number;
  pbFrom: number;
  pbTo: number;
  className: string;
  isNewClass: boolean;
  fromClassLevel: number;
  toClassLevel: number;
  hitDie: number;
  conMod: number;
  hpGainAverage: number;
  hpGainMax: number;
  hpGainRolled: number;
  hpGainSelected: number;
  bonusHpPerLevel: number;
  retroConHp: number;
  needsSubclass: boolean;
  subclassTitle: string;
  subclassOptions: readonly { name: string; book: string; brief: string }[];
  hasAsi: boolean;
  grantsFightingStyle: boolean;
  grantsPactBoon: boolean;
  grantsInvocations: boolean;
  grantsMetamagic: boolean;
  grantsInfusions: boolean;
  grantsExpertise: boolean;
  multiclassWarnings: string[];
  slotsBefore: Record<number, number>;
  slotsAfter: Record<number, number>;
  pactBefore: { slots: number; level: number } | null;
  pactAfter: { slots: number; level: number } | null;
  maxCastableSpellLevel: number;
  milestoneFeatures: { name: string; brief: string }[];
}

/** Normalized active classes list for any Character (deriving fallback if older save lacked `classes`). */
export function resolveCharacterClasses(c: Character): CharacterClass[] {
  if (c.classes && c.classes.length > 0) {
    return c.classes.map((x) => ({ ...x }));
  }
  // Fallback parse from classLabel ("Rogue 5 / Fighter 1")
  const parts = (c.identity.classLabel || '')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  const parsed: CharacterClass[] = [];
  for (const part of parts) {
    const m = part.match(/^(.+?)\s+(\d+)$/);
    if (!m) continue;
    const rawName = m[1]!.trim();
    const lv = Math.max(1, Math.min(20, Number(m[2]) || 1));
    parsed.push(classRecord(rawName, lv));
  }
  if (parsed.length > 0) return parsed;
  return [classRecord('Fighter', Math.max(1, Math.min(20, c.level || 1)))];
}

/** Core 5e milestone features automatically granted when a class reaches a given class level. */
function milestoneFeaturesFor(classId: string, classLevel: number): { name: string; brief: string }[] {
  const out: { name: string; brief: string }[] = [];
  const add = (name: string, brief: string) => out.push({ name, brief });

  switch (classId) {
    case 'fighter':
      if (classLevel === 1) add('Second Wind', 'Bonus action (1/short rest): regain 1d10 + Fighter level HP.');
      if (classLevel === 2) add('Action Surge', 'Take one additional full Action on your turn (1/short rest; 2 at Lv 17).');
      if (classLevel === 5) add('Extra Attack', 'Attack twice whenever you take the Attack action on your turn.');
      if (classLevel === 9) add('Indomitable', 'Reroll a failed saving throw (1/long rest; 2 at Lv 13, 3 at Lv 17).');
      if (classLevel === 11) add('Extra Attack (2)', 'Attack three times whenever you take the Attack action.');
      break;
    case 'rogue':
      if (classLevel === 1) add('Sneak Attack', `Deal +${Math.ceil(classLevel / 2)}d6 extra damage once per turn with finesse/ranged weapons.`);
      if (classLevel === 2) add('Cunning Action', 'Bonus action to Dash, Disengage, or Hide every turn.');
      if (classLevel === 5) add('Uncanny Dodge', 'Reaction: halve the damage of an attack that hits you from an attacker you can see.');
      if (classLevel === 7) add('Evasion', 'Take 0 damage on successful DEX saves for half, and half damage on failed saves.');
      if (classLevel === 11) add('Reliable Talent', 'Treat any d20 roll of 9 or lower as a 10 on proficient ability checks.');
      if (classLevel === 15) add('Slippery Mind', 'Gain proficiency in Wisdom saving throws.');
      break;
    case 'paladin':
      if (classLevel === 1) add('Lay on Hands', 'Healing pool equal to 5 × Paladin level HP.');
      if (classLevel === 2) add('Divine Smite', 'Spend a spell slot on a melee hit for +2d8 radiant (+1d8 per slot above 1st, +1d8 vs undead/fiends).');
      if (classLevel === 5) add('Extra Attack', 'Attack twice whenever you take the Attack action.');
      if (classLevel === 6) add('Aura of Protection', 'You and allies within 10 ft add your CHA modifier to all saving throws.');
      if (classLevel === 10) add('Aura of Courage', 'You and allies within 10 ft cannot be frightened while you are conscious.');
      if (classLevel === 11) add('Improved Divine Smite', 'All melee weapon strikes deal an extra 1d8 radiant damage.');
      break;
    case 'barbarian':
      if (classLevel === 1) add('Rage', 'Bonus action: resistance to bludgeoning, piercing, slashing damage + bonus Rage melee damage.');
      if (classLevel === 2) add('Reckless Attack & Danger Sense', 'Gain advantage on STR melee attacks this turn; advantage on DEX saves vs seen effects.');
      if (classLevel === 5) add('Extra Attack & Fast Movement', 'Attack twice per Attack action; +10 ft walking speed while not in heavy armor.');
      if (classLevel === 7) add('Feral Instinct', 'Advantage on Initiative rolls; can act normally on first turn if surprised by raging.');
      if (classLevel === 9) add('Brutal Critical', 'Roll one additional weapon damage die on critical hits.');
      break;
    case 'monk':
      if (classLevel === 2) add('Ki & Unarmored Movement', 'Spend Ki for Flurry of Blows, Patient Defense, or Step of the Wind; +10 ft speed.');
      if (classLevel === 3) add('Deflect Missiles', 'Reaction: reduce ranged weapon damage by 1d10 + DEX + Monk level.');
      if (classLevel === 5) add('Extra Attack & Stunning Strike', 'Attack twice; spend 1 Ki on melee hit to force CON save or Stunned.');
      if (classLevel === 7) add('Evasion & Stillness of Mind', 'Take 0 damage on passed DEX saves; action to end charmed or frightened.');
      if (classLevel === 14) add('Diamond Soul', 'Gain proficiency in ALL saving throws; spend 1 Ki to reroll a failed save.');
      break;
    case 'ranger':
      if (classLevel === 2) add('Spellcasting', 'Channel primal Ranger spells using Wisdom.');
      if (classLevel === 5) add('Extra Attack', 'Attack twice whenever you take the Attack action.');
      break;
    case 'bard':
      if (classLevel === 2) add('Jack of All Trades & Song of Rest', 'Add half your Proficiency Bonus to non-proficient ability checks.');
      if (classLevel === 5) add('Font of Inspiration', 'Bardic Inspiration now recharges on a Short Rest (d8 die).');
      if (classLevel === 10) add('Magical Secrets', 'Learn two spells of your choice from ANY class spell list.');
      break;
    case 'cleric':
      if (classLevel === 2) add('Channel Divinity', 'Turn Undead or invoke your Divine Domain power (recharges on Short Rest).');
      if (classLevel === 5) add('Destroy Undead', 'Low-CR undead failing Turn Undead are instantly destroyed.');
      break;
    case 'druid':
      if (classLevel === 2) add('Wild Shape', 'Transform into a beast form you have seen (2/short rest).');
      break;
    case 'sorcerer':
      if (classLevel === 2) add('Font of Magic', 'Sorcery Points pool equal to Sorcerer level; convert between slots and points.');
      if (classLevel === 3) add('Metamagic', 'Twist your spells with chosen Metamagic techniques.');
      break;
    case 'warlock':
      if (classLevel === 2) add('Eldritch Invocations', 'Channel eldritch lore to permanently enhance your magic and senses.');
      if (classLevel === 3) add('Pact Boon', 'Receive an otherworldly gift from your patron.');
      if (classLevel === 11) add('Mystic Arcanum (6th)', 'Cast one chosen 6th-level Warlock spell once per long rest without a slot.');
      break;
    case 'wizard':
      if (classLevel === 1) add('Arcane Recovery', 'Once per day on a short rest, recover spell slots with combined level ≤ ceil(Wizard/2).');
      if (classLevel === 18) add('Spell Mastery', 'Cast one 1st-level and one 2nd-level Wizard spell at will without slots.');
      break;
    case 'artificer':
      if (classLevel === 2) add('Infuse Item', 'Imbue mundane gear with magical Artificer Infusions after each long rest.');
      if (classLevel === 6) add('Tool Expertise', 'Double proficiency bonus on all checks made with proficient tools.');
      if (classLevel === 7) add('Flash of Genius', 'Reaction (INT/long): add INT modifier to an ability check or saving throw within 30 ft.');
      break;
  }
  return out;
}

/** Formats class labels concisely ("Divine Soul 1 / Fighter 1 / Swashbuckler 6"). */
export function formatClassLabel(classes: readonly CharacterClass[]): string {
  return classes
    .map((c) =>
      c.subclass
        ? `${c.subclass.replace(/^(Path of the|College of|Oath of the|Oath of|Circle of the|Circle of|Way of the|Way of|School of|The)\s+/i, '')} ${c.level}`
        : `${c.name} ${c.level}`,
    )
    .join(' / ');
}

/** Inspects everything that will unlock and change when applying `choice` to `character`. */
export function inspectLevelUp(character: Character, choice: LevelUpChoice): LevelUpInspection {
  const currentClasses = resolveCharacterClasses(character);
  const fromLevel = character.level;
  const canLevelUp = fromLevel < 20;
  const toLevel = Math.min(20, fromLevel + 1);
  const pbFrom = proficiencyBonus(fromLevel);
  const pbTo = proficiencyBonus(toLevel);

  const targetRule = classRuleFor(choice.className);
  const canonicalName = targetRule?.className ?? (choice.className.trim() || 'Fighter');
  const targetId = targetRule?.id ?? canonicalName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const existing = currentClasses.find((c) => c.id === targetId || c.name.toLowerCase() === canonicalName.toLowerCase());
  const isNewClass = !existing;
  const fromClassLevel = existing?.level ?? 0;
  const toClassLevel = fromClassLevel + 1;
  const rec = classRecord(canonicalName, toClassLevel, choice.subclass ?? existing?.subclass);
  const hitDie = rec.hitDie;

  // Check if ASI modifies CON or Tough feat adds +2 HP/lv
  const nextAbilities = { ...character.abilities };
  if (choice.asiChoice?.kind === 'asi') {
    for (const [k, v] of Object.entries(choice.asiChoice.bonuses)) {
      const key = k as AbilityKey;
      nextAbilities[key] = Math.min(20, (nextAbilities[key] ?? 10) + (v ?? 0));
    }
  } else if (choice.asiChoice?.kind === 'feat') {
    const pickedFeatId = choice.asiChoice.featId;
    const feat = FEAT_CATALOG.find((f) => f.id === pickedFeatId);
    for (const eff of feat?.effects ?? []) {
      if (eff.type === 'ability.increase') {
        nextAbilities[eff.ability] = Math.min(20, (nextAbilities[eff.ability] ?? 10) + eff.value);
      }
    }
    if (pickedFeatId === 'resilient-con') nextAbilities.CON = Math.min(20, nextAbilities.CON + 1);
    if (pickedFeatId === 'resilient-wis') nextAbilities.WIS = Math.min(20, nextAbilities.WIS + 1);
    if (pickedFeatId === 'resilient-dex') nextAbilities.DEX = Math.min(20, nextAbilities.DEX + 1);
  }

  const conBefore = abilityMod(character.abilities.CON);
  const conAfter = abilityMod(nextAbilities.CON);
  const retroConHp = (conAfter - conBefore) * fromLevel;

  // Per-level racial/feat/subclass bonus HP (Hill Dwarf, Draconic Bloodline, Tough)
  let bonusHpPerLevel = 0;
  if (/hill dwarf/i.test(character.identity.race)) bonusHpPerLevel += 1;
  if (canonicalName === 'Sorcerer' && /draconic/i.test(choice.subclass ?? existing?.subclass ?? '')) bonusHpPerLevel += 1;
  const hasTough = character.features.some((f) => f.effects.some((e) => e.type === 'special' && e.key === 'tough') || f.id === 'feat-tough');
  const gainingTough = choice.asiChoice?.kind === 'feat' && choice.asiChoice.featId === 'tough';
  if (hasTough) bonusHpPerLevel += 2;
  const retroToughHp = !hasTough && gainingTough ? 2 * toLevel : 0;

  const avgDie = Math.floor(hitDie / 2) + 1;
  const rolledDie = Math.max(1, Math.min(hitDie, Math.floor(choice.hpRoll ?? avgDie)));
  const hpGainAverage = Math.max(1, avgDie + conAfter) + bonusHpPerLevel + retroConHp + retroToughHp;
  const hpGainMax = Math.max(1, hitDie + conAfter) + bonusHpPerLevel + retroConHp + retroToughHp;
  const hpGainRolled = Math.max(1, rolledDie + conAfter) + bonusHpPerLevel + retroConHp + retroToughHp;
  const hpGainSelected = choice.hpMode === 'max' ? hpGainMax : choice.hpMode === 'rolled' ? hpGainRolled : hpGainAverage;

  const subclassLevel = targetRule?.subclassLevel ?? 3;
  const needsSubclass = toClassLevel >= subclassLevel && !(existing?.subclass && existing.subclass.trim().length > 0);
  const subclassOptions = SUBCLASS_CATALOG[canonicalName] ?? [];
  const hasAsi = (targetRule?.asiLevels ?? [4, 8, 12, 16, 19]).includes(toClassLevel);
  const grantsFightingStyle = targetRule?.fightingStyleAt === toClassLevel;
  const grantsPactBoon = targetRule?.pactBoonAt === toClassLevel;
  const grantsInvocations = targetRule?.invocationsAt === toClassLevel || (targetId === 'warlock' && [5, 7, 9, 12, 15, 18].includes(toClassLevel));
  const grantsMetamagic = targetRule?.metamagicAt === toClassLevel || (targetId === 'sorcerer' && [10, 17].includes(toClassLevel));
  const grantsInfusions = targetRule?.infusionsAt === toClassLevel;
  const grantsExpertise = Boolean(targetRule?.expertiseAt?.includes(toClassLevel));

  // Build simulated next class list for spell slots & multiclass prerequisites
  const nextClasses = currentClasses.map((c) => ({ ...c }));
  if (existing) {
    const idx = nextClasses.findIndex((c) => c.id === existing.id);
    nextClasses[idx] = {
      ...nextClasses[idx]!,
      level: toClassLevel,
      ...(choice.subclass?.trim() ? { subclass: choice.subclass.trim() } : {}),
    };
  } else {
    nextClasses.push(classRecord(canonicalName, 1, choice.subclass?.trim() || undefined));
  }
  for (const nc of nextClasses) {
    if (nc.id === 'fighter' && /eldritch knight/i.test(nc.subclass ?? '')) nc.spellcasting = 'INT';
    if (nc.id === 'rogue' && /arcane trickster/i.test(nc.subclass ?? '')) nc.spellcasting = 'INT';
  }

  const mcCheck = checkMulticlassPrereqs(
    nextClasses.map((c) => ({ className: c.name, level: c.level })),
    character.abilities,
  );

  const beforeCast = computeSpellSlots(currentClasses);
  const afterCast = computeSpellSlots(nextClasses);
  const maxSlotLv = Math.max(0, ...Object.keys(afterCast.slots).map(Number), afterCast.pact?.level ?? 0);

  return {
    canLevelUp,
    fromLevel,
    toLevel,
    pbFrom,
    pbTo,
    className: canonicalName,
    isNewClass,
    fromClassLevel,
    toClassLevel,
    hitDie,
    conMod: conAfter,
    hpGainAverage,
    hpGainMax,
    hpGainRolled,
    hpGainSelected,
    bonusHpPerLevel,
    retroConHp: retroConHp + retroToughHp,
    needsSubclass,
    subclassTitle: targetRule?.subclassTitle ?? 'Subclass',
    subclassOptions,
    hasAsi,
    grantsFightingStyle,
    grantsPactBoon,
    grantsInvocations,
    grantsMetamagic,
    grantsInfusions,
    grantsExpertise,
    multiclassWarnings: isNewClass ? mcCheck.unmet : [],
    slotsBefore: beforeCast.slots,
    slotsAfter: afterCast.slots,
    pactBefore: beforeCast.pact,
    pactAfter: afterCast.pact,
    maxCastableSpellLevel: maxSlotLv,
    milestoneFeatures: milestoneFeaturesFor(targetId, toClassLevel),
  };
}

/** Mutates an Immer draft of Character cleanly to apply a Guided Level-Up step. */
export function applyGuidedLevelUpDraft(c: Draft<Character>, choice: LevelUpChoice): string {
  const snapshot = JSON.parse(JSON.stringify(c)) as Character;
  if (snapshot.level >= 20) refuse('Character is already Level 20.');

  const info = inspectLevelUp(snapshot, choice);
  const classes = resolveCharacterClasses(snapshot);
  const targetId = classRuleFor(info.className)?.id ?? info.className.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const existing = classes.find((x) => x.id === targetId || x.name.toLowerCase() === info.className.toLowerCase());

  if (existing) {
    existing.level = info.toClassLevel;
    if (choice.subclass?.trim()) existing.subclass = choice.subclass.trim();
  } else {
    classes.push(classRecord(info.className, 1, choice.subclass?.trim() || undefined));
  }
  for (const nc of classes) {
    if (nc.id === 'fighter' && /eldritch knight/i.test(nc.subclass ?? '')) nc.spellcasting = 'INT';
    if (nc.id === 'rogue' && /arcane trickster/i.test(nc.subclass ?? '')) nc.spellcasting = 'INT';
  }

  c.classes = classes as Draft<CharacterClass>[];
  c.level = info.toLevel;
  c.identity.classLabel = formatClassLabel(classes);

  // Update XP / Milestone experience label cleanly
  if (/\bxp\b/i.test(c.identity.experienceLabel)) {
    const minXp = xpForLevel(info.toLevel);
    const curMatch = c.identity.experienceLabel.match(/([\d,]+)\s*xp/i);
    const curXp = curMatch ? Number(curMatch[1]!.replace(/,/g, '')) : 0;
    const nextXp = Math.max(curXp, minXp);
    c.identity.experienceLabel = `${nextXp.toLocaleString()} XP · Lv ${info.toLevel}`;
  } else if (/^Milestone/i.test(c.identity.experienceLabel)) {
    c.identity.experienceLabel = `Milestone · Lv ${info.toLevel}`;
  } else {
    c.identity.experienceLabel = c.identity.experienceLabel.replace(/\bLv\s*\d+/i, `Lv ${info.toLevel}`) || `Lv ${info.toLevel}`;
  }

  const spellLabels = classes.filter((cl) => cl.spellcasting).map((cl) => `${cl.name} (${cl.spellcasting})`);
  if (spellLabels.length > 0) c.identity.spellcastingLabel = spellLabels.join(' / ');

  // ASI or Feat
  if (choice.asiChoice?.kind === 'asi') {
    for (const [k, delta] of Object.entries(choice.asiChoice.bonuses)) {
      const key = k as AbilityKey;
      if (delta && delta > 0) {
        c.abilities[key] = Math.min(20, (c.abilities[key] ?? 10) + delta);
      }
    }
  } else if (choice.asiChoice?.kind === 'feat') {
    const pickedFeatId = choice.asiChoice.featId;
    const feat = FEAT_CATALOG.find((f) => f.id === pickedFeatId);
    if (feat && !c.features.some((f) => f.id === `feat-${feat.id}`)) {
      for (const eff of feat.effects ?? []) {
        if (eff.type === 'ability.increase') {
          c.abilities[eff.ability] = Math.min(20, (c.abilities[eff.ability] ?? 10) + eff.value);
        } else if (eff.type === 'proficiency' && eff.category === 'save') {
          const sv = eff.value as AbilityKey;
          if (!c.proficiencies.saves.includes(sv)) c.proficiencies.saves.push(sv);
        }
      }
      if (pickedFeatId === 'resilient-con') c.abilities.CON = Math.min(20, c.abilities.CON + 1);
      if (pickedFeatId === 'resilient-wis') c.abilities.WIS = Math.min(20, c.abilities.WIS + 1);
      if (pickedFeatId === 'resilient-dex') c.abilities.DEX = Math.min(20, c.abilities.DEX + 1);
      if (feat.speedBonus) {
        c.settings.manual.speedBonus = (c.settings.manual.speedBonus ?? 0) + feat.speedBonus;
      }
      c.features.push({
        id: `feat-${feat.id}`,
        name: feat.name,
        source: { kind: 'feat', label: `Feat (${feat.book})`, level: info.toLevel },
        ck: null,
        brief: feat.brief,
        detail: null,
        effects: feat.effects ? JSON.parse(JSON.stringify(feat.effects)) : [],
        origin: 'official',
      } as Draft<Feature>);
    }
  }

  // Max HP, Current HP, and Hit Dice
  c.vitals.maxHp = Math.max(1, c.vitals.maxHp + info.hpGainSelected);
  c.vitals.hp = Math.min(c.vitals.maxHp, Math.max(1, c.vitals.hp + info.hpGainSelected));
  const dieKey: HitDieSize = info.hitDie <= 6 ? 'd6' : info.hitDie <= 8 ? 'd8' : 'd10';
  c.vitals.hitDice[dieKey] = {
    cur: (c.vitals.hitDice[dieKey]?.cur ?? 0) + 1,
    max: (c.vitals.hitDice[dieKey]?.max ?? 0) + 1,
  };

  // Subclass feature
  if (choice.subclass?.trim()) {
    const subEntry = SUBCLASS_CATALOG[info.className]?.find((s) => s.name === choice.subclass);
    const subId = `sub-${targetId}-${choice.subclass.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (!c.features.some((f) => f.id === subId)) {
      c.features.push({
        id: subId,
        name: choice.subclass.trim(),
        source: { kind: 'subclass', label: `${info.className} ${info.toClassLevel}`, level: info.toClassLevel },
        ck: null,
        brief: subEntry?.brief ?? `${info.subclassTitle} for ${info.className}.`,
        detail: null,
        effects: [],
        origin: subEntry ? 'official' : 'homebrew',
      } as Draft<Feature>);
    }
  }

  // Class milestone features
  for (const mf of info.milestoneFeatures) {
    const fid = `lv-${targetId}-${info.toClassLevel}-${mf.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (!c.features.some((f) => f.id === fid || f.name.toLowerCase() === mf.name.toLowerCase())) {
      c.features.push({
        id: fid,
        name: mf.name,
        source: { kind: 'class', label: `${info.className} ${info.toClassLevel}`, level: info.toClassLevel },
        ck: null,
        brief: mf.brief,
        detail: null,
        effects: [],
        origin: 'official',
      } as Draft<Feature>);
    }
  }

  // Class Choices (Fighting Style, Pact Boon, Invocations, Metamagic, Infusions, Expertise)
  if (choice.fightingStyleId) {
    const opt = FIGHTING_STYLES.find((x) => x.id === choice.fightingStyleId);
    if (opt && !c.features.some((f) => f.id === `style-${opt.id}`)) {
      c.features.push(choiceOptionToFeature(opt, 'Fighting Style', 'class', 'style') as Draft<Feature>);
    }
  }
  if (choice.pactBoonId) {
    const opt = PACT_BOONS.find((x) => x.id === choice.pactBoonId);
    if (opt && !c.features.some((f) => f.id === `boon-${opt.id}`)) {
      c.features.push(choiceOptionToFeature(opt, 'Pact Boon', 'class', 'boon') as Draft<Feature>);
    }
  }
  for (const id of choice.invocationIds ?? []) {
    const opt = ELDRITCH_INVOCATIONS.find((x) => x.id === id);
    if (opt && !c.features.some((f) => f.id === `inv-${opt.id}`)) {
      c.features.push(choiceOptionToFeature(opt, 'Eldritch Invocation', 'class', 'inv') as Draft<Feature>);
    }
  }
  for (const id of choice.metamagicIds ?? []) {
    const opt = METAMAGIC_OPTIONS.find((x) => x.id === id);
    if (opt && !c.features.some((f) => f.id === `meta-${opt.id}`)) {
      c.features.push(choiceOptionToFeature(opt, 'Metamagic', 'class', 'meta') as Draft<Feature>);
    }
  }
  for (const id of choice.infusionIds ?? []) {
    const opt = ARTIFICER_INFUSIONS.find((x) => x.id === id);
    if (opt && !c.features.some((f) => f.id === `inf-${opt.id}`)) {
      c.features.push(choiceOptionToFeature(opt, 'Artificer Infusion', 'class', 'inf') as Draft<Feature>);
    }
  }
  for (const sk of choice.expertiseSkills ?? []) {
    if (sk in c.proficiencies.skills) c.proficiencies.skills[sk] = 2;
  }

  // Proficiency-bonus pools sync
  for (const pool of c.resources) {
    if (pool.max === 'pb') pool.cur = Math.max(pool.cur, info.pbTo);
  }

  // Spell Slots & Pact Magic sync (matches both explicit `slotLevel` and legacy `-slots-N` ids!)
  const poolSlotLevel = (r: { id: string; slotLevel?: number }): number | null => {
    if (typeof r.slotLevel === 'number') return r.slotLevel;
    const m = /-slots-(\d+)$/i.exec(r.id);
    return m ? Number(m[1]) : null;
  };
  for (const [lvStr, count] of Object.entries(info.slotsAfter)) {
    const lv = Number(lvStr);
    const existingPool = c.resources.find((r) => poolSlotLevel(r) === lv && !/pact/i.test(r.id));
    if (existingPool) {
      const diff = count - (typeof existingPool.max === 'number' ? existingPool.max : 0);
      existingPool.max = count;
      if (diff > 0) existingPool.cur = Math.min(count, existingPool.cur + diff);
    } else {
      c.resources.push({
        id: `slots-${lv}`,
        name: `${ORDINAL[lv] ?? `${lv}th`}-level Slots`,
        owner: { kind: 'feature', id: targetId },
        max: count,
        cur: count,
        recharge: 'long',
        legacyRest: 'long',
        legacyKey: '',
        ck: null,
        slotLevel: lv,
        territory: 'arcane',
      } as Draft<ResourcePool>);
    }
  }
  if (info.pactAfter && info.pactAfter.slots > 0) {
    const pactPool = c.resources.find((r) => /pact/i.test(r.id));
    if (pactPool) {
      pactPool.name = `Pact Slots (${ORDINAL[info.pactAfter.level] ?? `${info.pactAfter.level}th`})`;
      pactPool.slotLevel = info.pactAfter.level;
      const diff = info.pactAfter.slots - (typeof pactPool.max === 'number' ? pactPool.max : 0);
      pactPool.max = info.pactAfter.slots;
      if (diff > 0) pactPool.cur = Math.min(info.pactAfter.slots, pactPool.cur + diff);
    } else {
      c.resources.push({
        id: 'pact-slots',
        name: `Pact Slots (${ORDINAL[info.pactAfter.level] ?? `${info.pactAfter.level}th`})`,
        owner: { kind: 'feature', id: 'warlock' },
        max: info.pactAfter.slots,
        cur: info.pactAfter.slots,
        recharge: 'short',
        legacyRest: 'short',
        legacyKey: '',
        ck: null,
        slotLevel: info.pactAfter.level,
        territory: 'arcane',
      } as Draft<ResourcePool>);
    }
  }

  // Newly learned spells (+ attack cards if offensive)
  const primarySpellStat = classes.find((cl) => cl.spellcasting)?.spellcasting ?? 'CHA';
  const cantripDice = info.toLevel >= 17 ? 4 : info.toLevel >= 11 ? 3 : info.toLevel >= 5 ? 2 : 1;
  for (const spId of choice.newSpellIds ?? []) {
    if (c.spells.some((s) => s.id === spId)) continue;
    const sp = EXPANDED_SPELLS.find((x) => x.id === spId);
    if (!sp) continue;
    c.spells.push({
      id: sp.id,
      name: sp.name,
      level: sp.level,
      school: sp.school,
      known: true,
      knownVia: `${info.className} ${info.toClassLevel}`,
      castingTime: sp.castingTime,
      concentration: sp.concentration,
      components: { v: true, s: true, m: false, material: null },
      meta: `${sp.level === 0 ? 'Cantrip' : `Level ${sp.level}`} ${sp.school} · ${sp.book}`,
      ck: null,
      brief: sp.brief,
      detail: sp.brief,
      origin: 'official',
    });
    if (sp.attack && !c.attacks.some((a) => a.spell === sp.id)) {
      const dmg = sp.level === 0 ? sp.attack.damage.replace(/^1d/, `${cantripDice}d`) : sp.attack.damage;
      c.attacks.push({
        id: `atk-${sp.id}`,
        name: sp.name,
        kind: sp.attack.kind,
        weapon: null,
        spell: sp.id,
        cost: sp.castingTime === 'bonus' ? 'bonus' : sp.castingTime === 'reaction' ? 'reaction' : 'action',
        builtin: null,
        sneak: false,
        elven: false,
        ck: null,
        note: `${sp.attack.range} · ${sp.book}`,
        custom: {
          stat: sp.attack.kind === 'save' ? 'SAVE' : primarySpellStat,
          bonus: 0,
          damage: dmg,
          proficient: true,
          damageTypes: [sp.attack.damageType],
          range: sp.attack.range,
          ...(sp.attack.saveAbility ? { saveAbility: sp.attack.saveAbility } : {}),
        },
        origin: 'official',
      });
    }
  }

  return `Leveled up to Lv ${info.toLevel} (${info.className} ${info.toClassLevel}): +${info.hpGainSelected} HP (Max ${c.vitals.maxHp}), PB +${info.pbTo}.`;
}

/** First-class undoable Store Command for Guided Level-Up! */
export const guidedLevelUp = defineCommand<LevelUpChoice>('guidedLevelUp', 'level', (draft, choice) =>
  applyGuidedLevelUpDraft(draft, choice),
);

/** Lists all 13 official classes available for advancing or multiclassing. */
export const ALL_LEVELUP_CLASSES = Object.keys(CLASS_BUILD_RULES);
