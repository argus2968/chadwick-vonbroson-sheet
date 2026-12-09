/**
 * Cooperative Multi-Player Reaction Scanner & Live Verdict Evaluator.
 * Scans ALL eligible party/ally combatants across ALL 9 canonical 2014–2023 reactions:
 *   shield | uncanny-dodge | absorb-elements | counterspell | silvery-barbs |
 *   cutting-words | sentinel | deflect-missiles | protection
 *
 * Enforces zero false positives (`sentinel-shield` item NEVER matches Sentinel;
 * `Blessing/Aura/Cloak/Ring of Protection` NEVER match Fighting Style: Protection),
 * global & RAW gates (Silence vs Somatic-only vs Ring 0-component bypass), and `allowOverride`.
 * 100% pure ES2023 TypeScript.
 */
import { derive } from '../character/engine/derive';
import { buildFacts, has as hasSpecial } from '../character/engine/derive/facts';
import { CONDITION_RULES } from '../character/engine/derive/registry';
import { signed } from '../character/engine/dice';
import type { Character, DamageType } from '../character/model/types';
import type { RuleWarning } from '../character/store/commands';
import type { Territory } from '../ui-meta/territory';
import { estimateHitOdds } from './auditable';
import {
  effectiveAc,
  detectCharacterReactionAbilities,
} from './combatant';
import type { Combatant, ReactionId } from './combatant';

export type { ReactionId };

export type ReactionTrigger =
  | {
      kind: 'incoming_attack';
      attackerId: string;
      attackerName: string;
      targetId: string;
      targetName: string;
      attackKind: 'melee' | 'ranged' | 'spell';
      attackRoll?: number;
      toHitBonus?: number;
      isCrit?: boolean;
      isMagicMissile?: boolean;
      damageAmount?: number;
      damageType?: DamageType;
      attackerVisible?: boolean;
      /** Distance from attacker to reactor (ft), or per-combatant map. */
      distanceFromAttackerFt?: Record<string, number>;
      /** Distance from target to reactor (ft), or per-combatant map. */
      distanceFromTargetFt?: Record<string, number>;
      /** True if attacker is within 5 ft of reactor (default true if engaged/unspecified for melee). */
      attackerWithin5ftOf?: readonly string[];
      targetWithin5ftOf?: readonly string[];
    }
  | {
      kind: 'incoming_damage';
      sourceId?: string;
      sourceName?: string;
      targetId: string;
      targetName: string;
      damageAmount: number;
      damageType: DamageType;
    }
  | {
      kind: 'spell_cast';
      casterId: string;
      casterName: string;
      spellName: string;
      spellLevel: number;
      casterVisible?: boolean;
      /** False for 0-component Ring / Subtle Spell casts (cannot be Counterspelled per 2014 Sage Advice). */
      hasComponents?: boolean;
      distanceFromCasterFt?: Record<string, number>;
    }
  | {
      kind: 'creature_succeeded';
      actorId: string;
      actorName: string;
      rollKind: 'attack' | 'save' | 'check' | 'damage';
      targetId?: string;
      targetName?: string;
      total?: number;
      targetAc?: number;
      isCrit?: boolean;
      actorVisible?: boolean;
      distanceFromActorFt?: Record<string, number>;
    };

export interface EligibleReaction {
  combatantId: string;
  heroId?: string;
  combatantName: string;
  reactionId: ReactionId;
  reactionName: string;
  eligible: boolean;
  canOverride: boolean;
  verdict: string;
  summary: string;
  tooltipId: string;
  territory: Territory;
  sourceLabel?: string;
  minSlotLevel?: number;
  maxSlotLevel?: number;
  warnings: RuleWarning[];
}

export interface ScanReactionsContext {
  combatants: ReadonlyArray<Combatant>;
  party?: Readonly<Record<string, Character>>;
  trigger: ReactionTrigger;
  /** Optional active AC modifiers per combatant (e.g. from timed effects). */
  extraAcBonusByCombatant?: Readonly<Record<string, number>>;
}

export interface ScanReactionsOptions {
  /** Include blocked candidates with `eligible: false, canOverride: true, warnings: [...]`. */
  allowOverride?: boolean;
  /** Default `'party'` scans all party-side combatants; `'all'` also scans hostiles/neutrals. */
  sides?: 'party' | 'all';
}

const ELEMENTAL_DAMAGE_TYPES: ReadonlySet<DamageType> = new Set([
  'acid',
  'cold',
  'fire',
  'lightning',
  'thunder',
]);

const REACTION_META: Readonly<Record<ReactionId, { name: string; tooltipId: string; territory: Territory }>> = {
  shield: { name: 'Shield', tooltipId: 'shield-spell', territory: 'defence' },
  'uncanny-dodge': { name: 'Uncanny Dodge', tooltipId: 'uncanny-dodge', territory: 'defence' },
  'absorb-elements': { name: 'Absorb Elements', tooltipId: 'absorb-elements', territory: 'defence' },
  counterspell: { name: 'Counterspell', tooltipId: 'reaction-counterspell', territory: 'arcane' },
  'silvery-barbs': { name: 'Silvery Barbs', tooltipId: 'reaction-silvery-barbs', territory: 'arcane' },
  'cutting-words': { name: 'Cutting Words', tooltipId: 'reaction-cutting-words', territory: 'tempo' },
  sentinel: { name: 'Sentinel', tooltipId: 'reaction-sentinel', territory: 'offence' },
  'deflect-missiles': { name: 'Deflect Missiles', tooltipId: 'reaction-deflect-missiles', territory: 'defence' },
  protection: { name: 'Protection', tooltipId: 'reaction-protection', territory: 'defence' },
};

interface SpellAccessInfo {
  hasResource: boolean;
  hasZeroComponentSource: boolean;
  sourceLabel?: string;
  minSlotLevel?: number;
  maxSlotLevel?: number;
}

function inspectSpellAccess(
  combatant: Combatant,
  character: Character | undefined,
  spellId: string,
  minLevel: number,
): SpellAccessInfo {
  let hasResource = false;
  let hasZeroComponentSource = false;
  let sourceLabel: string | undefined;
  let minSlotLevel: number | undefined;
  let maxSlotLevel: number | undefined;

  if (character) {
    const derived = derive(character);
    const castEntry = derived.casting.find((c) => c.spell === spellId);
    if (castEntry) {
      for (const src of castEntry.sources) {
        if (src.available <= 0 || src.blockedBy) continue;
        hasResource = true;
        if (src.components === 'none') {
          hasZeroComponentSource = true;
          sourceLabel = src.label;
        } else if (!sourceLabel) {
          sourceLabel = src.label;
        }
      }
    }
    for (const res of derived.resources) {
      if (res.slotLevel !== undefined && res.slotLevel >= minLevel && res.cur > 0) {
        hasResource = true;
        minSlotLevel = minSlotLevel === undefined ? res.slotLevel : Math.min(minSlotLevel, res.slotLevel);
        maxSlotLevel = maxSlotLevel === undefined ? res.slotLevel : Math.max(maxSlotLevel, res.slotLevel);
        if (!sourceLabel) sourceLabel = `Lv ${minSlotLevel} Slot`;
      }
    }
  }

  // Also inspect Combatant's own spellcasting slots (covers Monsters/NPCs and synced PC slot edits!)
  if (combatant.spellcasting) {
    for (const [lvStr, pool] of Object.entries(combatant.spellcasting.slots)) {
      const lv = Number(lvStr);
      if (lv >= minLevel && pool.cur > 0) {
        hasResource = true;
        minSlotLevel = minSlotLevel === undefined ? lv : Math.min(minSlotLevel, lv);
        maxSlotLevel = maxSlotLevel === undefined ? lv : Math.max(maxSlotLevel, lv);
        if (!sourceLabel) sourceLabel = `Lv ${minSlotLevel} Slot`;
      }
    }
  }

  return {
    hasResource,
    hasZeroComponentSource,
    ...(sourceLabel ? { sourceLabel } : {}),
    ...(minSlotLevel !== undefined ? { minSlotLevel } : {}),
    ...(maxSlotLevel !== undefined ? { maxSlotLevel } : {}),
  };
}

function getGlobalBlockers(c: Combatant): RuleWarning[] {
  const warnings: RuleWarning[] = [];
  if (c.deathSaves.dead || c.hp <= 0) {
    warnings.push({
      code: 'reaction-unconscious-or-dead',
      text: `${c.name} is at 0 HP or dead and cannot take reactions.`,
      severity: 'warning',
    });
  }
  if (c.economy.reactionUsed) {
    warnings.push({
      code: 'reaction-already-spent',
      text: `${c.name} has already spent their Reaction this round.`,
      severity: 'warning',
    });
  }
  const incCond = c.conditions.find((id) => CONDITION_RULES[id]?.incapacitates === true);
  if (incCond) {
    warnings.push({
      code: 'reaction-incapacitated',
      text: `${c.name} is ${incCond} and cannot take reactions.`,
      source: 'PHB p. 290',
      severity: 'warning',
    });
  }
  if (c.conditions.includes('surprised')) {
    warnings.push({
      code: 'reaction-surprised',
      text: `${c.name} is Surprised and cannot take reactions until after their first turn.`,
      source: 'PHB p. 189',
      severity: 'warning',
    });
  }
  return warnings;
}

function hasBlindFighting(c: Combatant, character?: Character): boolean {
  if (character && hasSpecial(buildFacts(character), 'blind-fighting')) return true;
  return c.senses.some((s) => /blindsight/i.test(s.sense) && s.range >= 10);
}

/** Evaluates a crisp mechanical verdict string for one reaction given the trigger and combatant state. */
export function evaluateReactionVerdict(params: {
  reactionId: ReactionId;
  combatant: Combatant;
  character?: Character;
  trigger: ReactionTrigger;
  acWithExtras: number;
  minSlotLevel?: number;
  maxSlotLevel?: number;
  bardDie?: number;
  monkLevel?: number;
}): { verdict: string; summary: string } {
  const { reactionId, combatant, trigger, acWithExtras, minSlotLevel, maxSlotLevel } = params;

  switch (reactionId) {
    case 'shield': {
      if (trigger.kind !== 'incoming_attack') {
        return { verdict: `+5 AC -> ${acWithExtras + 5}`, summary: 'Shield (+5 AC until start of next turn)' };
      }
      if (trigger.isMagicMissile) {
        return {
          verdict: 'BLOCKS MAGIC MISSILE (0 dmg)',
          summary: `Shield negates Magic Missile completely and raises AC ${acWithExtras} -> ${acWithExtras + 5}.`,
        };
      }
      const newAc = acWithExtras + 5;
      if (trigger.isCrit) {
        return {
          verdict: `CRIT STILL HITS · AC ${newAc} vs next attacks`,
          summary: `Natural 20 ignores AC, but Shield holds AC ${newAc} until ${combatant.name}'s next turn.`,
        };
      }
      if (trigger.attackRoll !== undefined) {
        if (trigger.attackRoll < newAc) {
          return {
            verdict: `BLOCKS HIT · AC ${acWithExtras} -> ${newAc} (vs ${trigger.attackRoll})`,
            summary: `Shield raises AC to ${newAc}, turning ${trigger.attackRoll} into a MISS!`,
          };
        }
        return {
          verdict: `STILL HITS · AC ${acWithExtras} -> ${newAc} (vs ${trigger.attackRoll})`,
          summary: `Attack ${trigger.attackRoll} still meets AC ${newAc}, though Shield stays up until next turn.`,
        };
      }
      return {
        verdict: `AC ${acWithExtras} -> ${newAc} until next turn`,
        summary: `Shield raises ${combatant.name}'s AC from ${acWithExtras} to ${newAc}.`,
      };
    }

    case 'uncanny-dodge': {
      if (trigger.kind === 'incoming_attack' && trigger.damageAmount !== undefined) {
        const reduced = Math.floor(trigger.damageAmount / 2);
        return {
          verdict: `HALVES HIT · Take ${reduced} (was ${trigger.damageAmount})`,
          summary: `Uncanny Dodge halves ${trigger.attackerName}'s attack damage from ${trigger.damageAmount} to ${reduced}.`,
        };
      }
      return {
        verdict: 'HALVES ATTACK DAMAGE',
        summary: `Uncanny Dodge halves incoming attack damage against ${combatant.name}.`,
      };
    }

    case 'absorb-elements': {
      const dmg = trigger.kind === 'incoming_attack' || trigger.kind === 'incoming_damage' ? trigger.damageAmount : undefined;
      const dType =
        (trigger.kind === 'incoming_attack' || trigger.kind === 'incoming_damage' ? trigger.damageType : 'fire') ??
        'fire';
      if (dmg !== undefined) {
        const reduced = Math.floor(dmg / 2);
        return {
          verdict: `RESIST ${dType.toUpperCase()} · Take ${reduced} (was ${dmg}) + 1d6 next melee`,
          summary: `Absorb Elements grants ${dType} resistance (${dmg} -> ${reduced}) and +1d6 ${dType} on next melee hit.`,
        };
      }
      return {
        verdict: `RESIST ${dType.toUpperCase()} + 1d6 next melee`,
        summary: `Absorb Elements halves ${dType} damage until next turn and charges next melee hit.`,
      };
    }

    case 'counterspell': {
      if (trigger.kind !== 'spell_cast') {
        return { verdict: 'COUNTER SPELL (60 ft)', summary: 'Interrupts a spell being cast within 60 ft.' };
      }
      const lo = minSlotLevel ?? 3;
      const hi = maxSlotLevel ?? lo;
      const scAb = combatant.spellcasting?.ability ?? 'INT';
      const mod = combatant.abilities[scAb].mod;
      const dc = 10 + trigger.spellLevel;
      if (trigger.spellLevel <= lo) {
        return {
          verdict: `AUTO-COUNTERS Lv ${trigger.spellLevel} ${trigger.spellName}`,
          summary: `Lv ${lo} Counterspell automatically interrupts ${trigger.spellName}.`,
        };
      }
      if (trigger.spellLevel <= hi) {
        return {
          verdict: `UPCAST Lv ${trigger.spellLevel} AUTO-COUNTER · OR Lv ${lo} Check DC ${dc} (${signed(mod)})`,
          summary: `Upcast to Lv ${trigger.spellLevel} to auto-counter, or cast at Lv ${lo} and roll ${scAb} check DC ${dc}.`,
        };
      }
      return {
        verdict: `CHECK DC ${dc} (${signed(mod)} ${scAb})`,
        summary: `Cast Lv ${lo} Counterspell and roll ${scAb} check (${signed(mod)}) vs DC ${dc} to counter ${trigger.spellName}.`,
      };
    }

    case 'silvery-barbs': {
      const isCrit =
        (trigger.kind === 'incoming_attack' || trigger.kind === 'creature_succeeded') && trigger.isCrit === true;
      if (isCrit) {
        return {
          verdict: 'CANCEL CRIT · Force reroll (take lower) + ally Advantage',
          summary: 'Silvery Barbs forces a reroll (can negate the Critical Hit) and grants an ally Advantage.',
        };
      }
      return {
        verdict: 'FORCE REROLL (use lower) + grant ally Advantage',
        summary: 'Silvery Barbs forces the triggering creature to reroll d20 and use the lower roll, granting an ally Advantage.',
      };
    }

    case 'cutting-words': {
      const die = params.bardDie ?? 6;
      const atkTotal =
        trigger.kind === 'incoming_attack'
          ? trigger.attackRoll
          : trigger.kind === 'creature_succeeded'
            ? trigger.total
            : undefined;
      const targetAc = trigger.kind === 'creature_succeeded' ? trigger.targetAc : undefined;
      if (atkTotal !== undefined && targetAc !== undefined) {
        const need = atkTotal - targetAc + 1;
        if (need >= 1 && need <= die) {
          const pct = Math.round(((die - need + 1) / die) * 100);
          return {
            verdict: `SUBTRACT 1d${die} · ${need}+ turns hit to MISS (${pct}%)`,
            summary: `Cutting Words subtracts 1d${die} from ${atkTotal} vs AC ${targetAc} (${pct}% flip odds).`,
          };
        }
        return {
          verdict: `SUBTRACT 1d${die} (cannot flip ${atkTotal} vs AC ${targetAc} alone)`,
          summary: `Cutting Words subtracts 1d${die}, though ${atkTotal} exceeds AC ${targetAc} by more than ${die}.`,
        };
      }
      return {
        verdict: `SUBTRACT 1d${die} from roll`,
        summary: `Cutting Words subtracts 1d${die} from the creature's attack roll, ability check, or damage roll.`,
      };
    }

    case 'sentinel': {
      const melee = combatant.actions.find((a) => a.kind === 'melee');
      const hitLabel = melee?.toHit ? signed(melee.toHit.total) : signed(combatant.abilities.STR.mod + combatant.proficiencyBonus);
      const dmgLabel = melee?.damage?.[0]?.formula ?? '1d8';
      const foeName = trigger.kind === 'incoming_attack' ? trigger.attackerName : 'attacker';
      return {
        verdict: `MELEE STRIKE vs ${foeName} (${hitLabel} · ${dmgLabel})`,
        summary: `Sentinel grants an immediate melee weapon attack against ${foeName} for attacking an ally.`,
      };
    }

    case 'deflect-missiles': {
      const monkLv = params.monkLevel ?? 3;
      const flat = combatant.abilities.DEX.mod + monkLv;
      const dmg = trigger.kind === 'incoming_attack' ? trigger.damageAmount : undefined;
      if (dmg !== undefined) {
        if (dmg <= 1 + flat) {
          return {
            verdict: 'CATCHES MISSILE (0 dmg · 1 Ki to throw back)',
            summary: `Deflect Missiles reduces ${dmg} damage to 0 guaranteed (1d10+${flat}); spend 1 Ki to throw it back.`,
          };
        }
        return {
          verdict: `REDUCE BY 1d10+${flat} (avg ${(5.5 + flat).toFixed(1)} vs ${dmg} dmg)`,
          summary: `Deflect Missiles reduces ranged weapon damage by 1d10+${flat}.`,
        };
      }
      return {
        verdict: `REDUCE BY 1d10+${flat}`,
        summary: `Deflect Missiles reduces ranged weapon attack damage by 1d10+${flat}.`,
      };
    }

    case 'protection': {
      const attackerName = trigger.kind === 'incoming_attack' ? trigger.attackerName : 'attacker';
      const targetName = trigger.kind === 'incoming_attack' ? trigger.targetName : 'ally';
      if (trigger.kind === 'incoming_attack' && trigger.toHitBonus !== undefined) {
        const normal = estimateHitOdds({ toHitBonus: trigger.toHitBonus, targetAc: acWithExtras, mode: 'normal' });
        const disadv = estimateHitOdds({ toHitBonus: trigger.toHitBonus, targetAc: acWithExtras, mode: 'disadvantage' });
        return {
          verdict: `IMPOSE DISADVANTAGE on ${attackerName}'s attack vs ${targetName} (${normal.hitPercent}% -> ${disadv.hitPercent}%)`,
          summary: `Protection imposes Disadvantage on ${attackerName}'s attack against ${targetName}.`,
        };
      }
      return {
        verdict: `IMPOSE DISADVANTAGE on ${attackerName}'s attack vs ${targetName}`,
        summary: `Protection uses ${combatant.name}'s shield to impose Disadvantage on the attack against ${targetName}.`,
      };
    }
  }
}

/**
 * Scans ALL party/ally combatants (or all combatants if `sides: 'all'`) for eligible reactions
 * across all 9 canonical 2014–2023 reactions.
 */
export function scanEligibleReactions(
  context: ScanReactionsContext,
  options?: ScanReactionsOptions,
): EligibleReaction[] {
  const results: EligibleReaction[] = [];
  const allowOverride = options?.allowOverride ?? false;
  const sideFilter = options?.sides ?? 'party';
  const { trigger } = context;

  const combatantById = new Map<string, Combatant>();
  for (const c of context.combatants) combatantById.set(c.id, c);

  for (const c of context.combatants) {
    if (sideFilter === 'party' && c.side !== 'party') continue;

    const character = c.characterId ? context.party?.[c.characterId] : undefined;
    const abilitySet = new Set<ReactionId>(c.reactionAbilities);
    if (character) {
      for (const r of detectCharacterReactionAbilities(character)) abilitySet.add(r);
    }
    if (abilitySet.size === 0) continue;

    const globalBlockers = getGlobalBlockers(c);
    const extraAc = context.extraAcBonusByCombatant?.[c.id] ?? 0;
    const currentAc = effectiveAc(c).total + extraAc;
    const isBlinded = c.conditions.includes('blinded');

    const pushCandidate = (
      reactionId: ReactionId,
      specificBlockers: RuleWarning[],
      verdictParams: {
        acWithExtras?: number;
        minSlotLevel?: number;
        maxSlotLevel?: number;
        sourceLabel?: string;
        bardDie?: number;
        monkLevel?: number;
      },
    ): void => {
      const allWarnings = [...globalBlockers, ...specificBlockers];
      const eligible = allWarnings.length === 0;
      if (!eligible && !allowOverride) return;

      const meta = REACTION_META[reactionId];
      const { verdict, summary } = evaluateReactionVerdict({
        reactionId,
        combatant: c,
        ...(character ? { character } : {}),
        trigger,
        acWithExtras: verdictParams.acWithExtras ?? currentAc,
        ...(verdictParams.minSlotLevel !== undefined ? { minSlotLevel: verdictParams.minSlotLevel } : {}),
        ...(verdictParams.maxSlotLevel !== undefined ? { maxSlotLevel: verdictParams.maxSlotLevel } : {}),
        ...(verdictParams.bardDie !== undefined ? { bardDie: verdictParams.bardDie } : {}),
        ...(verdictParams.monkLevel !== undefined ? { monkLevel: verdictParams.monkLevel } : {}),
      });

      results.push({
        combatantId: c.id,
        ...(c.characterId ? { heroId: c.characterId } : {}),
        combatantName: c.name,
        reactionId,
        reactionName: meta.name,
        eligible,
        canOverride: !eligible && allowOverride,
        verdict,
        summary,
        tooltipId: meta.tooltipId,
        territory: meta.territory,
        ...(verdictParams.sourceLabel ? { sourceLabel: verdictParams.sourceLabel } : {}),
        ...(verdictParams.minSlotLevel !== undefined ? { minSlotLevel: verdictParams.minSlotLevel } : {}),
        ...(verdictParams.maxSlotLevel !== undefined ? { maxSlotLevel: verdictParams.maxSlotLevel } : {}),
        warnings: allWarnings,
      });
    };

    // 1. SHIELD (V, S) — incoming_attack targeting self OR Magic Missile targeting self
    if (abilitySet.has('shield') && trigger.kind === 'incoming_attack' && trigger.targetId === c.id) {
      const access = inspectSpellAccess(c, character, 'shield', 1);
      const blockers: RuleWarning[] = [];
      if (!access.hasResource) {
        blockers.push({ code: 'reaction-no-slot', text: `${c.name} has no 1st-level+ spell slot or cast source for Shield.`, severity: 'warning' });
      }
      if (c.silenced && !access.hasZeroComponentSource) {
        blockers.push({ code: 'reaction-silenced', text: `Shield has a Verbal (V) component and cannot be cast inside Silence (unless via Ring of Spell Storing).`, source: 'PHB p. 275', severity: 'warning' });
      }
      pushCandidate('shield', blockers, {
        minSlotLevel: access.minSlotLevel,
        maxSlotLevel: access.maxSlotLevel,
        sourceLabel: access.sourceLabel,
      });
    }

    // 2. UNCANNY DODGE — incoming_attack targeting self (NOT AoE save), attacker visible
    if (abilitySet.has('uncanny-dodge') && trigger.kind === 'incoming_attack' && trigger.targetId === c.id && !trigger.isMagicMissile) {
      const blockers: RuleWarning[] = [];
      const dist = trigger.distanceFromAttackerFt?.[c.id] ?? 5;
      const canSee = trigger.attackerVisible !== false && (!isBlinded || (hasBlindFighting(c, character) && dist <= 10));
      if (!canSee) {
        blockers.push({ code: 'reaction-cannot-see-attacker', text: `Uncanny Dodge requires seeing the attacker.`, source: 'PHB p. 96', severity: 'warning' });
      }
      pushCandidate('uncanny-dodge', blockers, {});
    }

    // 3. ABSORB ELEMENTS (S only — WORKS in Silence!) — elemental damage targeting self
    if (
      abilitySet.has('absorb-elements') &&
      ((trigger.kind === 'incoming_attack' && trigger.targetId === c.id && trigger.damageType && ELEMENTAL_DAMAGE_TYPES.has(trigger.damageType)) ||
        (trigger.kind === 'incoming_damage' && trigger.targetId === c.id && ELEMENTAL_DAMAGE_TYPES.has(trigger.damageType)))
    ) {
      const access = inspectSpellAccess(c, character, 'absorb-elements', 1);
      const blockers: RuleWarning[] = [];
      if (!access.hasResource) {
        blockers.push({ code: 'reaction-no-slot', text: `${c.name} has no 1st-level+ spell slot for Absorb Elements.`, severity: 'warning' });
      }
      // Somatic-only (S): intentionally NOT blocked by Silence!
      pushCandidate('absorb-elements', blockers, {
        minSlotLevel: access.minSlotLevel,
        maxSlotLevel: access.maxSlotLevel,
        sourceLabel: access.sourceLabel,
      });
    }

    // 4. COUNTERSPELL (S only — WORKS in Silence!) — spell_cast by another creature within 60 ft, visible, w/ components
    if (abilitySet.has('counterspell') && trigger.kind === 'spell_cast' && trigger.casterId !== c.id) {
      const access = inspectSpellAccess(c, character, 'counterspell', 3);
      const blockers: RuleWarning[] = [];
      if (!access.hasResource) {
        blockers.push({ code: 'reaction-no-slot', text: `${c.name} has no 3rd-level+ spell slot for Counterspell.`, severity: 'warning' });
      }
      const dist = trigger.distanceFromCasterFt?.[c.id] ?? 30;
      if (dist > 60) {
        blockers.push({ code: 'reaction-out-of-range', text: `Caster is ${dist} ft away (Counterspell range is 60 ft).`, source: 'PHB p. 228', severity: 'warning' });
      }
      const canSee = trigger.casterVisible !== false && (!isBlinded || (hasBlindFighting(c, character) && dist <= 10));
      if (!canSee) {
        blockers.push({ code: 'reaction-cannot-see-caster', text: `Counterspell requires seeing the caster.`, source: 'PHB p. 228', severity: 'warning' });
      }
      if (trigger.hasComponents === false) {
        blockers.push({ code: 'reaction-unperceivable-spell', text: `A spell cast with no V/S/M components (e.g., Ring of Spell Storing / Subtle Spell) cannot be Counterspelled.`, source: 'Sage Advice Compendium', severity: 'warning' });
      }
      pushCandidate('counterspell', blockers, {
        minSlotLevel: access.minSlotLevel,
        maxSlotLevel: access.maxSlotLevel,
        sourceLabel: access.sourceLabel,
      });
    }

    // 5. SILVERY BARBS (V only — blocked in Silence unless Ring!) — another creature succeeds on attack/save/check
    if (
      abilitySet.has('silvery-barbs') &&
      ((trigger.kind === 'incoming_attack' && trigger.attackerId !== c.id && !trigger.isMagicMissile) ||
        (trigger.kind === 'creature_succeeded' && trigger.actorId !== c.id && trigger.rollKind !== 'damage'))
    ) {
      const access = inspectSpellAccess(c, character, 'silvery-barbs', 1);
      const blockers: RuleWarning[] = [];
      if (!access.hasResource) {
        blockers.push({ code: 'reaction-no-slot', text: `${c.name} has no 1st-level+ spell slot for Silvery Barbs.`, severity: 'warning' });
      }
      if (c.silenced && !access.hasZeroComponentSource) {
        blockers.push({ code: 'reaction-silenced', text: `Silvery Barbs has a Verbal (V) component and cannot be cast inside Silence.`, severity: 'warning' });
      }
      const dist =
        trigger.kind === 'incoming_attack'
          ? (trigger.distanceFromAttackerFt?.[c.id] ?? 30)
          : (trigger.distanceFromActorFt?.[c.id] ?? 30);
      if (dist > 60) {
        blockers.push({ code: 'reaction-out-of-range', text: `Triggering creature is ${dist} ft away (Silvery Barbs range is 60 ft).`, severity: 'warning' });
      }
      const vis = trigger.kind === 'incoming_attack' ? trigger.attackerVisible !== false : trigger.actorVisible !== false;
      if (!vis || (isBlinded && !(hasBlindFighting(c, character) && dist <= 10))) {
        blockers.push({ code: 'reaction-cannot-see-creature', text: `Silvery Barbs requires seeing the triggering creature.`, severity: 'warning' });
      }
      pushCandidate('silvery-barbs', blockers, {
        minSlotLevel: access.minSlotLevel,
        maxSlotLevel: access.maxSlotLevel,
        sourceLabel: access.sourceLabel,
      });
    }

    // 6. CUTTING WORDS — Lore Bard, within 60 ft, target not deafened & not immune to charmed, has Bardic Inspiration
    if (
      abilitySet.has('cutting-words') &&
      ((trigger.kind === 'incoming_attack' && trigger.attackerId !== c.id) ||
        (trigger.kind === 'creature_succeeded' && trigger.actorId !== c.id && trigger.rollKind !== 'save'))
    ) {
      const blockers: RuleWarning[] = [];
      const inspPool = c.resources.find((r) => /bardic.?inspiration/i.test(r.id) || /bardic inspiration/i.test(r.name));
      if (!inspPool || inspPool.cur <= 0) {
        blockers.push({ code: 'reaction-no-bardic-inspiration', text: `${c.name} has no Bardic Inspiration uses remaining.`, severity: 'warning' });
      }
      const dist =
        trigger.kind === 'incoming_attack'
          ? (trigger.distanceFromAttackerFt?.[c.id] ?? 30)
          : (trigger.distanceFromActorFt?.[c.id] ?? 30);
      if (dist > 60) {
        blockers.push({ code: 'reaction-out-of-range', text: `Target is ${dist} ft away (Cutting Words range is 60 ft).`, source: 'PHB p. 54', severity: 'warning' });
      }
      const actorId = trigger.kind === 'incoming_attack' ? trigger.attackerId : trigger.actorId;
      const foe = combatantById.get(actorId);
      if (foe?.conditions.includes('deafened')) {
        blockers.push({ code: 'reaction-target-deafened', text: `${foe.name} cannot hear Cutting Words (Deafened).`, source: 'PHB p. 54', severity: 'warning' });
      }
      if (foe?.conditionImmunities.includes('charmed')) {
        blockers.push({ code: 'reaction-target-charmed-immune', text: `${foe.name} is immune to being Charmed and unaffected by Cutting Words.`, source: 'PHB p. 54', severity: 'warning' });
      }
      const bardLv = character?.classes?.find((cls) => cls.id === 'bard')?.level ?? 5;
      const bardDie = inspPool?.die ?? (bardLv >= 15 ? 12 : bardLv >= 10 ? 10 : bardLv >= 5 ? 8 : 6);
      pushCandidate('cutting-words', blockers, { bardDie, sourceLabel: `Bardic Inspiration (1d${bardDie})` });
    }

    // 7. SENTINEL — incoming_attack targeting an ALLY (who does NOT also have Sentinel), attacker within 5 ft
    if (abilitySet.has('sentinel') && trigger.kind === 'incoming_attack' && trigger.targetId !== c.id && !trigger.isMagicMissile) {
      const target = combatantById.get(trigger.targetId);
      const isAlly = target ? target.side === c.side : true;
      if (isAlly) {
        const blockers: RuleWarning[] = [];
        const targetChar = target?.characterId ? context.party?.[target.characterId] : undefined;
        const targetHasSentinel =
          target?.hasSentinel === true ||
          target?.reactionAbilities.includes('sentinel') === true ||
          (targetChar ? detectCharacterReactionAbilities(targetChar).includes('sentinel') : false);
        if (targetHasSentinel) {
          blockers.push({
            code: 'reaction-ally-has-sentinel',
            text: `Sentinel does not trigger when the attacked ally (${trigger.targetName}) also has the Sentinel feat.`,
            source: 'PHB p. 169',
            severity: 'warning',
          });
        }
        const dist = trigger.distanceFromAttackerFt?.[c.id];
        const within5 =
          trigger.attackerWithin5ftOf !== undefined
            ? trigger.attackerWithin5ftOf.includes(c.id)
            : dist !== undefined
              ? dist <= 5
              : trigger.attackKind === 'melee';
        if (!within5) {
          blockers.push({
            code: 'reaction-out-of-reach',
            text: `${trigger.attackerName} is not within 5 ft of ${c.name} for Sentinel.`,
            source: 'PHB p. 169',
            severity: 'warning',
          });
        }
        pushCandidate('sentinel', blockers, { sourceLabel: 'Sentinel Feat' });
      }
    }

    // 8. DEFLECT MISSILES — ranged WEAPON attack hitting self (NOT spell attack!)
    if (
      abilitySet.has('deflect-missiles') &&
      trigger.kind === 'incoming_attack' &&
      trigger.targetId === c.id &&
      trigger.attackKind === 'ranged' &&
      !trigger.isMagicMissile
    ) {
      const monkLevel = character?.classes?.find((cls) => cls.id === 'monk')?.level ?? 3;
      pushCandidate('deflect-missiles', [], { monkLevel, sourceLabel: `Monk Lv ${monkLevel}` });
    }

    // 9. PROTECTION — incoming_attack targeting an ALLY within 5 ft, attacker visible, reactor holding Shield
    if (abilitySet.has('protection') && trigger.kind === 'incoming_attack' && trigger.targetId !== c.id && !trigger.isMagicMissile) {
      const target = combatantById.get(trigger.targetId);
      const isAlly = target ? target.side === c.side : true;
      if (isAlly) {
        const blockers: RuleWarning[] = [];
        if (!c.shieldHeld) {
          blockers.push({
            code: 'reaction-no-shield',
            text: `Fighting Style: Protection requires wielding a shield.`,
            source: 'PHB p. 72',
            severity: 'warning',
          });
        }
        const targetDist = trigger.distanceFromTargetFt?.[c.id];
        const allyWithin5 =
          trigger.targetWithin5ftOf !== undefined
            ? trigger.targetWithin5ftOf.includes(c.id)
            : targetDist !== undefined
              ? targetDist <= 5
              : true;
        if (!allyWithin5) {
          blockers.push({
            code: 'reaction-ally-out-of-range',
            text: `${trigger.targetName} must be within 5 ft of ${c.name} for Protection.`,
            source: 'PHB p. 72',
            severity: 'warning',
          });
        }
        const canSee = trigger.attackerVisible !== false && !isBlinded;
        if (!canSee) {
          blockers.push({
            code: 'reaction-cannot-see-attacker',
            text: `Protection requires seeing the attacker.`,
            source: 'PHB p. 72',
            severity: 'warning',
          });
        }
        const targetAc = target ? effectiveAc(target).total : currentAc;
        pushCandidate('protection', blockers, { acWithExtras: targetAc, sourceLabel: 'Fighting Style: Protection' });
      }
    }
  }

  return results;
}
