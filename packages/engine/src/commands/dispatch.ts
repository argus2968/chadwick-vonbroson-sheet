/**
 * Pure Campaign Command Bus (`dispatchAction`), Actor Authorization, Standee-to-Standee Combat Receipts,
 * Cooperative Reaction Resolution, Bidirectional PC <-> Combatant Sync, and Deterministic Replay.
 *
 * Enforces:
 * - `enablePatches()` at module top-level
 * - Strict pre-mutation actor authorization with hidden-target oracle defense
 * - Two-phase Immer `produceWithPatches` (NEVER mutates `eventLog`/`undoCursor`/`lastEventSeq` inside recipe)
 * - ZERO `undefined` assignments in Immer drafts (`delete` or `null` only)
 * - Post-undo future branch truncation + monotonic `lastEventSeq`
 * - Atomic `batch:execute` (`run_gm_batch` -> 1-step Undo)
 *
 * 100% pure ES2023 TypeScript.
 */
import { current as immerCurrent, enablePatches, isDraft, produceWithPatches } from 'immer';
import type { Draft } from 'immer';

function current<T>(val: T): T {
  return isDraft(val) ? (immerCurrent(val as Draft<T>) as T) : val;
}

function applyEncounterUpdate(
  draft: Draft<Campaign>,
  nextEnc: NonNullable<Campaign['encounter']>,
): void {
  if (!draft.encounter || !isDraft(draft.encounter)) {
    draft.encounter = JSON.parse(JSON.stringify(nextEnc)) as Draft<NonNullable<Campaign['encounter']>>;
    return;
  }
  draft.encounter.round = nextEnc.round;
  draft.encounter.turnIndex = nextEnc.turnIndex;
  draft.encounter.active = nextEnc.active;
  draft.encounter.order = JSON.parse(JSON.stringify(nextEnc.order)) as Draft<typeof nextEnc.order>;
  draft.encounter.timedEffects = JSON.parse(JSON.stringify(nextEnc.timedEffects)) as Draft<
    typeof nextEnc.timedEffects
  >;
  for (const cid of Object.keys(draft.encounter.combatants)) {
    if (!Object.hasOwn(nextEnc.combatants, cid)) {
      delete draft.encounter.combatants[cid];
    }
  }
  for (const [cid, c] of Object.entries(nextEnc.combatants)) {
    const prev = draft.encounter.combatants[cid];
    if (!prev || current(prev) !== c) {
      draft.encounter.combatants[cid] = JSON.parse(JSON.stringify(c)) as Draft<Combatant>;
    }
  }
}
import { derive } from '../character/engine/derive';
import { rngFromValues, rollDie, signed } from '../character/engine/dice';
import { buildCommand } from '../character/engine/registry';
import { coinTotal, giveCoins, takeCoins } from '../character/engine/commands/coins';
import type { Denomination } from '../character/engine/commands/coins';
import type { Rng } from '../character/engine/types';
import { parseCharacter } from '../character/model/schema';
import type {
  AbilityKey,
  Character,
  DamageType,
  Item,
} from '../character/model/types';
import type { RuleWarning } from '../character/store/commands';
import { rollCombatantD20, rollDiceFormula } from '../combat/auditable';
import type { D20Mode } from '../combat/auditable';
import {
  activeEffectAcBonus,
  activeEffectResistances,
  addEncounterTimedEffect,
  breakConcentration,
  removeEncounterTimedEffect,
} from '../combat/clock';
import type { EncounterTimedEffect } from '../combat/clock';
import {
  applyDamageToCombatant,
  applyDeathSaveRoll,
  applyHealingToCombatant,
  applyLongRestToCombatant,
  applyShortRestToCombatant,
  combatantFromCharacter,
  combatantFromStatblock,
  effectiveAc,
  effectiveMaxHp,
  effectiveSave,
  resolveContestedCheck,
  setCombatantCover,
  setCombatantExhaustion,
  setCombatantTempHp,
} from '../combat/combatant';
import type { Combatant, CoverLevel } from '../combat/combatant';
import {
  addCombatantToEncounter,
  advanceEncounterTurn,
  createEncounter,
  removeCombatantFromEncounter,
  rollEncounterInitiative,
  setCombatantInitiative,
  spendLegendaryAction,
} from '../combat/encounter';
import { scanEligibleReactions } from '../combat/reactions';
import {
  deleteMemoryEntity,
  removeMemoryRelationship,
  setMemoryVisibility,
  upsertMemoryEntity,
  upsertMemoryRelationship,
} from '../memory/world';
import type { ChronicleEntry, ChronicleVisibility } from '../memory/types';
import type { IncomingAttackPrompt, TablePrompt } from '../prompts/types';
import {
  addSpatialZone,
  applySpatialMove,
  linkSpatialZones,
  removeSpatialZone,
  switchSpatialMode,
  unlinkSpatialZones,
} from '../spatial/actions';
import type {
  ActionActor,
  Campaign,
  CampaignCommand,
  CampaignDomainEvent,
  CampaignEvent,
  Coins,
  CombatAttackEvent,
  CombatVfxSignature,
} from '../campaign/types';
import { redoCampaign, replayPatches, sanitizePatches, undoCampaign } from './undo';

enablePatches();

export interface DispatchOptions {
  now?: number;
  /** Optional deterministic ID generator override for tests/replays. */
  idGen?: (prefix: string) => string;
  /** Optional explicit sequence number (used by `replayCommands` for post-branch ID parity). */
  seq?: number;
}

export type DispatchOutcome =
  | {
      ok: true;
      campaign: Campaign;
      event: CampaignEvent | null;
      events: CampaignDomainEvent[];
      summary: string;
      publicSummary?: string;
      warnings: RuleWarning[];
      data?: Record<string, unknown>;
    }
  | {
      ok: false;
      campaign: Campaign;
      events: [];
      summary: string;
      error: string;
      warnings: RuleWarning[];
    };

// -----------------------------------------------------------------------------
// Helpers: VFX mapping, Sync, Authorization, IDs
// -----------------------------------------------------------------------------

function vfxForDamageType(damageType: DamageType): CombatVfxSignature {
  switch (damageType) {
    case 'fire':
      return 'fire';
    case 'thunder':
    case 'lightning':
      return 'thunder';
    case 'psychic':
      return 'psychic';
    case 'force':
    case 'radiant':
    case 'necrotic':
    case 'acid':
    case 'cold':
    case 'poison':
      return 'arcane';
    case 'bludgeoning':
    case 'piercing':
    case 'slashing':
      return 'melee';
  }
}

function vfxForAttack(isMiss: boolean, isCrit: boolean, damageType: DamageType): CombatVfxSignature {
  if (isMiss) return 'miss';
  if (isCrit) return 'crit';
  return vfxForDamageType(damageType);
}

function isCombatantOwnedByHero(c: Combatant | undefined, heroId: string): boolean {
  if (!c) return false;
  return c.characterId === heroId || c.id === heroId;
}

function findHeroCombatant(campaign: Campaign, heroId: string): Combatant | undefined {
  if (!campaign.encounter) return undefined;
  return Object.values(campaign.encounter.combatants).find((c) => isCombatantOwnedByHero(c, heroId));
}

function coverToNumeric(cover: CoverLevel): 0 | 2 | 5 {
  if (cover === 'half') return 2;
  if (cover === 'three-quarters' || cover === 'total') return 5;
  return 0;
}

/** Syncs a mutated PC `Combatant` back onto `draft.party[heroId]` inside the same Immer draft. */
function syncCombatantToHero(draft: Draft<Campaign>, combatant: Combatant): void {
  if (!combatant.characterId) return;
  const hero = draft.party[combatant.characterId];
  if (!hero) return;

  hero.vitals.maxHp = Math.max(1, combatant.maxHp);
  hero.vitals.hp = Math.max(0, Math.min(hero.vitals.maxHp, combatant.hp));
  hero.vitals.temp = Math.max(0, combatant.tempHp);
  hero.vitals.exhaustion = combatant.exhaustion;
  hero.vitals.deathSaves.successes = combatant.deathSaves.successes;
  hero.vitals.deathSaves.failures = combatant.deathSaves.failures;

  hero.combat.conditions = [...combatant.conditions];
  hero.combat.cover = coverToNumeric(combatant.cover);
  hero.combat.concentration = combatant.concentration?.spellId ?? null;
  if (combatant.concentration?.pendingSave) {
    hero.combat.concentrationCheck = {
      dc: combatant.concentration.pendingSave.dc,
      damage: combatant.concentration.pendingSave.damage,
    };
  } else {
    hero.combat.concentrationCheck = null;
  }
  hero.combat.cloakOn = combatant.displaced;
  hero.combat.economy.action = combatant.economy.actionUsed;
  hero.combat.economy.bonus = combatant.economy.bonusUsed;
  hero.combat.economy.reaction = combatant.economy.reactionUsed;
  hero.combat.economy.sneakAttack = combatant.economy.sneakAttackUsed;

  if (combatant.spellcasting) {
    for (const [lvStr, slotPool] of Object.entries(combatant.spellcasting.slots)) {
      const lv = Number(lvStr);
      const res = hero.resources.find((r) => r.slotLevel === lv || r.id === `slots-${lv}`);
      if (res) {
        res.cur = Math.max(0, Math.min(typeof res.max === 'number' ? res.max : slotPool.max, slotPool.cur));
      }
    }
  }
}

/** Re-derives a PC's `Combatant` from `draft.party[heroId]` preserving encounter-only fields. */
function syncHeroToCombatant(draft: Draft<Campaign>, heroId: string): void {
  if (!draft.encounter) return;
  const heroDraft = draft.party[heroId];
  if (!heroDraft) return;
  const existingEntry = Object.values(draft.encounter.combatants).find((c) => c.characterId === heroId || c.id === heroId);
  if (!existingEntry) return;

  const plainHero = current(heroDraft) as Character;
  const existing = current(existingEntry) as Combatant;
  const rebuilt = combatantFromCharacter(plainHero, {
    id: existing.id,
    characterId: heroId,
    side: existing.side,
    hidden: existing.visibility.hidden,
  });

  rebuilt.visibility = { ...existing.visibility };
  if (existing.cover === 'total' && plainHero.combat.cover === 5) {
    rebuilt.cover = 'total';
  }
  rebuilt.grappledBy = existing.grappledBy ?? null;
  if (existing.gmNotes !== undefined) rebuilt.gmNotes = existing.gmNotes;
  rebuilt.economy.movementRemaining = Math.min(rebuilt.economy.movementMax, existing.economy.movementRemaining);
  rebuilt.economy.disengagedThisTurn = existing.economy.disengagedThisTurn ?? false;
  rebuilt.economy.attackedTargetIdsThisTurn = [...(existing.economy.attackedTargetIdsThisTurn ?? [])];
  rebuilt.silenced = existing.silenced;

  draft.encounter.combatants[existing.id] = rebuilt as Draft<Combatant>;
}

/**
 * Strict pre-mutation actor authorization.
 * Implements hidden-target oracle defense: players targeting a hidden combatant receive
 * the exact same `'Target not found.'` error as a nonexistent ID!
 */
function authorizeCommand(campaign: Campaign, actor: ActionActor, cmd: CampaignCommand): string | null {
  if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd) || typeof (cmd as { type?: unknown }).type !== 'string') {
    return 'Malformed command: expected an object with a string "type".';
  }
  if (!actor || typeof actor !== 'object' || typeof (actor as { role?: unknown }).role !== 'string') {
    return 'Malformed actor: expected an object with a valid "role".';
  }
  if (actor.role === 'gm' || actor.role === 'ai-gm' || actor.role === 'system') {
    return null;
  }
  if (actor.role !== 'player' || typeof actor.heroId !== 'string' || !actor.heroId) {
    return 'Forbidden: invalid actor.';
  }

  const heroId = actor.heroId;
  switch (cmd.type) {
    case 'party:character_command':
    case 'party:update_hero':
      if (typeof cmd.heroId !== 'string') return 'Malformed command: heroId must be a string.';
      return cmd.heroId === heroId ? null : 'Forbidden: players may only modify their own hero.';

    case 'combat:resolve_attack': {
      if (typeof cmd.attackerId !== 'string' || typeof cmd.targetId !== 'string') {
        return 'Malformed combat:resolve_attack command: attackerId and targetId must be strings.';
      }
      if (cmd.extraTargetIds !== undefined && !Array.isArray(cmd.extraTargetIds)) {
        return 'Malformed combat:resolve_attack command: extraTargetIds must be an array.';
      }
      const enc = campaign.encounter;
      if (!enc) return 'No active encounter.';
      const attacker = enc.combatants[cmd.attackerId];
      if (!isCombatantOwnedByHero(attacker, heroId)) {
        return 'Forbidden: players may only attack with their own hero.';
      }
      const allTargets = [cmd.targetId, ...(cmd.extraTargetIds ?? [])];
      for (const tid of allTargets) {
        if (typeof tid !== 'string') return 'Target not found.';
        const tgt = enc.combatants[tid];
        // Oracle defense: identical message for hidden vs nonexistent IDs!
        if (!tgt || tgt.visibility.hidden) {
          return 'Target not found.';
        }
      }
      return null;
    }

    case 'combat:resolve_check': {
      if (typeof cmd.combatantId !== 'string') {
        return 'Malformed combat:resolve_check command: combatantId must be a string.';
      }
      const enc = campaign.encounter;
      if (!enc) return 'No active encounter.';
      const subject = enc.combatants[cmd.combatantId];
      if (!isCombatantOwnedByHero(subject, heroId)) {
        return 'Forbidden: players may only roll checks for their own hero.';
      }
      if (cmd.targetId !== undefined) {
        if (typeof cmd.targetId !== 'string') return 'Target not found.';
        const tgt = enc.combatants[cmd.targetId];
        if (!tgt || tgt.visibility.hidden) {
          return 'Target not found.';
        }
      }
      return null;
    }

    case 'prompt:respond': {
      if (typeof cmd.responderHeroId !== 'string' || typeof cmd.promptId !== 'string') {
        return 'Malformed prompt:respond command: responderHeroId and promptId must be strings.';
      }
      if (cmd.responderHeroId !== heroId) {
        return 'Forbidden: players may only respond for their own hero.';
      }
      const prompt = campaign.pendingPrompts.find((p) => p.id === cmd.promptId);
      if (
        !prompt ||
        prompt.visibility === 'gm' ||
        (prompt.privateToTargets && !prompt.targetHeroIds.includes(heroId))
      ) {
        return 'Prompt not found.';
      }
      if (prompt.kind === 'concentration_save') {
        const c = campaign.encounter?.combatants[prompt.combatantId];
        if (!c || c.visibility.hidden) {
          return 'Prompt not found.';
        }
      }
      return null;
    }

    case 'spatial:move_combatant': {
      if (!cmd.move || typeof cmd.move !== 'object' || Array.isArray(cmd.move) || typeof cmd.move.combatantId !== 'string') {
        return 'Malformed spatial:move_combatant command: missing move object.';
      }
      const enc = campaign.encounter;
      const subject = enc?.combatants[cmd.move.combatantId];
      if (subject ? !isCombatantOwnedByHero(subject, heroId) : cmd.move.combatantId !== heroId) {
        return 'Forbidden: players may only move their own hero.';
      }
      if ('override' in cmd.move && cmd.move.override === true) {
        return 'Forbidden: players cannot override locked spatial boundaries.';
      }
      if (cmd.sceneId !== undefined) {
        if (typeof cmd.sceneId !== 'string') return 'Scene not found.';
        const scene = campaign.scenes[cmd.sceneId];
        if (!scene || (scene.visibility === 'gm' && cmd.sceneId !== campaign.activeSceneId)) {
          return 'Scene not found.';
        }
      }
      if ('targetCombatantId' in cmd.move && cmd.move.targetCombatantId) {
        if (typeof cmd.move.targetCombatantId !== 'string') return 'Target not found.';
        const tgt = enc?.combatants[cmd.move.targetCombatantId];
        if (!tgt || tgt.visibility.hidden) {
          return 'Target not found.';
        }
      }
      return null;
    }

    case 'encounter:advance_turn': {
      const enc = campaign.encounter;
      if (!enc || enc.order.length === 0) return 'No active encounter.';
      const activeId = enc.order[enc.turnIndex]?.combatantId;
      const activeC = activeId ? enc.combatants[activeId] : undefined;
      if (!isCombatantOwnedByHero(activeC, heroId)) {
        return 'Forbidden: players may only end their own active turn.';
      }
      return null;
    }

    case 'loot:transfer': {
      if (typeof cmd.from !== 'string' || typeof cmd.to !== 'string') {
        return 'Malformed loot:transfer command: from and to must be strings.';
      }
      const validFrom = cmd.from === 'party_stash' || cmd.from === heroId;
      const validTo = cmd.to === 'party_stash' || cmd.to === heroId;
      return validFrom && validTo
        ? null
        : 'Forbidden: players may only transfer loot between Party Stash and their own hero.';
    }

    case 'combatant:mutate': {
      if (typeof cmd.combatantId !== 'string') {
        return 'Malformed combatant:mutate command: combatantId must be a string.';
      }
      if (!campaign.settings.allowPlayerOverrides) {
        return 'Forbidden: direct combatant overrides are disabled by GM settings.';
      }
      const subject = campaign.encounter?.combatants[cmd.combatantId];
      if (!isCombatantOwnedByHero(subject, heroId)) {
        return 'Forbidden: players may only mutate their own hero.';
      }
      if (cmd.gmNotes !== undefined) {
        return 'Forbidden: players cannot edit GM notes.';
      }
      return null;
    }

    case 'chronicle:narrate': {
      if (typeof cmd.text !== 'string') {
        return 'Malformed chronicle:narrate command: text must be a string.';
      }
      if ((cmd.visibility ?? 'party') !== 'party') {
        return 'Forbidden: players may only post party-visible messages.';
      }
      if (cmd.npcId !== undefined) {
        return 'Forbidden: players cannot narrate as NPCs.';
      }
      return null;
    }

    // All GM-only commands strictly rejected for players
    case 'batch:execute':
    case 'co_dm:enqueue':
    case 'co_dm:resolve':
    case 'encounter:start':
    case 'encounter:end':
    case 'encounter:spawn':
    case 'encounter:remove_combatant':
    case 'encounter:roll_initiative':
    case 'encounter:set_initiative':
    case 'encounter:set_visibility':
    case 'encounter:add_timed_effect':
    case 'encounter:remove_timed_effect':
    case 'combat:roll_secret_check':
    case 'prompt:push':
    case 'prompt:dismiss':
    case 'scene:create':
    case 'scene:set_active':
    case 'scene:update':
    case 'spatial:set_mode':
    case 'spatial:upsert_zone':
    case 'spatial:remove_zone':
    case 'spatial:link_zones':
    case 'spatial:unlink_zones':
    case 'loot:grant':
    case 'memory:upsert':
    case 'memory:delete':
    case 'memory:set_visibility':
    case 'memory:upsert_relationship':
    case 'memory:remove_relationship':
    case 'homebrew:record_upsert':
    case 'party:add_hero':
    case 'party:remove_hero':
    case 'campaign:update_settings':
    case 'campaign:undo':
    case 'campaign:redo':
      return `Forbidden: command "${cmd.type}" requires GM privileges.`;

    default:
      return `Unknown command type "${String((cmd as { type?: unknown }).type)}".`;
  }
}

interface ExecutionBag {
  now: number;
  rng: Rng;
  actor: ActionActor;
  nextId: (prefix: string) => string;
  events: CampaignDomainEvent[];
  warnings: RuleWarning[];
  summaries: string[];
  publicSummaries: string[];
  visibility: ChronicleVisibility;
  recipientHeroIds?: string[];
  data: Record<string, unknown>;
}

function mergeVisibility(
  currentVis: ChronicleVisibility,
  incoming: ChronicleVisibility,
): ChronicleVisibility {
  if (currentVis === 'party' || incoming === 'party') return 'party';
  if (currentVis === 'whisper' || incoming === 'whisper') return 'whisper';
  return 'gm';
}

function mergeRecipients(existing: string[] | undefined, incoming: readonly string[]): string[] {
  const set = new Set<string>(existing ?? []);
  for (const id of incoming) set.add(id);
  return [...set];
}

/** Places a combatant into the active scene's spatial state cleanly. */
function placeCombatantInActiveScene(
  draft: Draft<Campaign>,
  combatantId: string,
  opts?: { zoneId?: string; band?: 'engaged' | 'near' | 'far' | 'distant'; cover?: CoverLevel },
): void {
  const scene = draft.scenes[draft.activeSceneId];
  if (!scene) return;
  const spatial = scene.spatial;
  if (spatial.mode === 'zones') {
    const targetZoneId =
      (opts?.zoneId && spatial.zones[opts.zoneId] ? opts.zoneId : Object.keys(spatial.zones)[0]) ?? null;
    if (!targetZoneId) return;
    const zone = spatial.zones[targetZoneId]!;
    spatial.placements[combatantId] = {
      zoneId: targetZoneId,
      engagedWith: [],
      cover: opts?.cover ?? zone.defaultCover ?? 'none',
      elevation: zone.elevation,
    };
  } else if (spatial.mode === 'theater') {
    const band = opts?.band ?? 'near';
    spatial.bands[combatantId] = band;
    spatial.positions[combatantId] = {
      band,
      engagedWith: [],
      cover: opts?.cover ?? 'none',
      elevation: 0,
    };
  } else {
    const count = Object.keys(spatial.placements).length;
    spatial.placements[combatantId] = {
      x: (count * 2) % spatial.gridMeta.width,
      y: Math.floor((count * 2) / spatial.gridMeta.width),
      elevation: 0,
      cover: opts?.cover ?? 'none',
      engagedWith: [],
    };
  }
}

/** Removes a combatant from all scenes' spatial placements and other combatants' engagedWith lists. */
function removeCombatantFromScenes(draft: Draft<Campaign>, combatantId: string): void {
  for (const scene of Object.values(draft.scenes)) {
    const sp = scene.spatial;
    if (sp.mode === 'theater') {
      delete sp.bands[combatantId];
      delete sp.positions[combatantId];
      for (const p of Object.values(sp.positions)) {
        p.engagedWith = p.engagedWith.filter((id) => id !== combatantId);
      }
    } else if (sp.mode === 'zones') {
      delete sp.placements[combatantId];
      for (const p of Object.values(sp.placements)) {
        p.engagedWith = p.engagedWith.filter((id) => id !== combatantId);
      }
    } else {
      delete sp.placements[combatantId];
      for (const p of Object.values(sp.placements)) {
        if (p.engagedWith) p.engagedWith = p.engagedWith.filter((id) => id !== combatantId);
      }
    }
  }
}

/** Checks if target is flanked in active scene (2+ opposing combatants engaged with target). */
function isTargetFlanked(draft: Draft<Campaign>, attackerId: string, targetId: string): boolean {
  if (!draft.settings.flanking || !draft.encounter) return false;
  const scene = draft.scenes[draft.activeSceneId];
  const attacker = draft.encounter.combatants[attackerId];
  if (!scene || !attacker) return false;

  let engagedList: string[] = [];
  if (scene.spatial.mode === 'zones') {
    engagedList = scene.spatial.placements[targetId]?.engagedWith ?? [];
  } else if (scene.spatial.mode === 'theater') {
    engagedList = scene.spatial.positions[targetId]?.engagedWith ?? [];
  } else {
    engagedList = scene.spatial.placements[targetId]?.engagedWith ?? [];
  }

  const alliesEngaged = engagedList.filter((id) => {
    const c = draft.encounter?.combatants[id];
    return c && c.side === attacker.side && c.hp > 0 && !c.deathSaves.dead;
  });
  return alliesEngaged.includes(attackerId) && alliesEngaged.length >= 2;
}

/** Spends the lowest available spell slot >= `minLevel` on a combatant and syncs PC. */
function spendCombatantSpellSlot(
  draft: Draft<Campaign>,
  combatantId: string,
  minLevel: number,
  preferredLevel?: number,
): number | null {
  const c = draft.encounter?.combatants[combatantId];
  if (!c) return null;
  if (c.spellcasting) {
    const levels = Object.keys(c.spellcasting.slots)
      .map(Number)
      .filter((lv) => lv >= minLevel)
      .sort((a, b) => a - b);
    const chosen =
      preferredLevel && preferredLevel >= minLevel && (c.spellcasting.slots[String(preferredLevel)]?.cur ?? 0) > 0
        ? preferredLevel
        : levels.find((lv) => (c.spellcasting!.slots[String(lv)]?.cur ?? 0) > 0);
    if (chosen !== undefined) {
      c.spellcasting.slots[String(chosen)]!.cur -= 1;
      syncCombatantToHero(draft, current(c) as Combatant);
      return chosen;
    }
  }
  return null;
}

/**
 * Consumes a spell slot (or validates an alternate Ring/Scroll/Item/At-Will source) for a spell reaction.
 * Rejects with an error string when no slot/source is available unless `overrideAllowed` is true.
 */
function consumeSpellReaction(
  draft: Draft<Campaign>,
  combatantId: string,
  spellId: string,
  minLevel: number,
  preferredLevel: number | undefined,
  overrideAllowed: boolean,
  bag: ExecutionBag,
): string | null {
  const c = draft.encounter?.combatants[combatantId];
  const heroDraft = c?.characterId ? draft.party[c.characterId] : undefined;
  const needsVerbal = spellId === 'shield' || spellId === 'silvery-barbs';

  if (c?.silenced && needsVerbal) {
    if (heroDraft) {
      const derived = derive(current(heroDraft) as Character);
      const castEntry = derived.casting.find((e) => e.spell === spellId);
      const zeroComp = castEntry?.sources.find(
        (s) => s.components === 'none' && s.available > 0 && !s.blockedBy,
      );
      if (zeroComp) return null;
    }
    if (overrideAllowed) {
      bag.warnings.push({
        code: 'reaction-silenced',
        text: `${c.name} cast ${spellId} while Silenced (override).`,
        severity: 'warning',
      });
      return null;
    }
    return `${c.name} is Silenced and cannot cast ${spellId} without a 0-component casting source.`;
  }

  const spent = spendCombatantSpellSlot(draft, combatantId, minLevel, preferredLevel);
  if (spent !== null) return null;

  if (heroDraft) {
    const derived = derive(current(heroDraft) as Character);
    const castEntry = derived.casting.find((e) => e.spell === spellId);
    const altSource = castEntry?.sources.find(
      (s) => s.kind !== 'slot' && s.available > 0 && !s.blockedBy,
    );
    if (altSource) return null;
  }

  if (overrideAllowed) {
    bag.warnings.push({
      code: 'reaction-no-spell-slot',
      text: `${c?.name ?? combatantId} cast ${spellId} without an available Level ${minLevel}+ spell slot (override).`,
      severity: 'warning',
    });
    return null;
  }

  return `${c?.name ?? combatantId} has no available Level ${minLevel}+ spell slot to cast ${spellId}.`;
}

/**
 * Shared 5e damage applicator used by `combat:resolve_attack`, `combatant:mutate`, and ALL 9
 * damage-applying branches of `prompt:respond`.
 * - Temporarily merges active encounter timed resistances (e.g. `Absorb Elements`) without
 *   mutating permanent `combatant.damageResistances`.
 * - Enforces `zeroHpKeepsConcentration`, `breakConcentration`, and `ConcentrationSavePrompt`
 *   (with `visibility: 'gm'` when target is hidden).
 * - Syncs PC <-> Combatant and optionally emits `combat:damage`.
 */
function applyAttackDamageInDraft(
  draft: Draft<Campaign>,
  bag: ExecutionBag,
  targetId: string,
  dmgInput: {
    amount: number;
    damageType?: DamageType;
    isMagical?: boolean;
    isSilvered?: boolean;
    isAdamantine?: boolean;
    isCrit?: boolean;
    isMeleeWithin5ft?: boolean;
    uncannyDodgeHalve?: boolean;
    flatReduction?: number;
    nonLethal?: boolean;
  },
  opts?: { emitDamageEvent?: boolean },
): {
  dmgRes: ReturnType<typeof applyDamageToCombatant>;
  concentrationPromptId?: string;
} | null {
  if (!draft.encounter) return null;
  const encNow = current(draft.encounter) as NonNullable<Campaign['encounter']>;
  const target = encNow.combatants[targetId];
  if (!target) return null;

  const tempResists = activeEffectResistances(encNow.timedEffects, target.id);
  const evalTarget: Combatant =
    tempResists.length > 0
      ? { ...target, damageResistances: [...target.damageResistances, ...tempResists] }
      : target;

  const dmgRes = applyDamageToCombatant(evalTarget, dmgInput, {
    zeroHpKeepsConcentration: draft.settings.zeroHpKeepsConcentration ?? false,
  });

  const storedCombatant: Combatant =
    tempResists.length > 0
      ? { ...dmgRes.combatant, damageResistances: target.damageResistances }
      : dmgRes.combatant;

  draft.encounter.combatants[target.id] = storedCombatant as Draft<Combatant>;

  let concentrationPromptId: string | undefined;
  let finalCombatant = storedCombatant;

  if (dmgRes.concentrationDropped) {
    const broken = breakConcentration(
      current(draft.encounter) as NonNullable<Campaign['encounter']>,
      target.id,
    );
    applyEncounterUpdate(draft, broken.encounter);
    finalCombatant = broken.encounter.combatants[target.id] ?? storedCombatant;
  } else if (dmgRes.concentrationSaveDc !== null && storedCombatant.concentration) {
    concentrationPromptId = bag.nextId('prm');
    const concVis: 'party' | 'gm' = target.visibility.hidden ? 'gm' : 'party';
    const concPrompt: TablePrompt = {
      id: concentrationPromptId,
      kind: 'concentration_save',
      createdAt: bag.now,
      status: 'open',
      visibility: concVis,
      title: `${target.name}: Concentration Save (DC ${dmgRes.concentrationSaveDc})`,
      description: `Took ${dmgRes.finalDamage} damage while concentrating on ${storedCombatant.concentration.spellName}.`,
      targetHeroIds: target.characterId ? [target.characterId] : [],
      targetCombatantIds: [target.id],
      eligibleReactions: [],
      responses: [],
      combatantId: target.id,
      spellId: storedCombatant.concentration.spellId,
      spellName: storedCombatant.concentration.spellName,
      damageTaken: dmgRes.finalDamage,
      dc: dmgRes.concentrationSaveDc,
    };
    draft.pendingPrompts.push(concPrompt as Draft<TablePrompt>);
    bag.events.push({
      kind: 'prompt:pushed',
      visibility: concVis,
      promptId: concentrationPromptId,
      promptKind: 'concentration_save',
      title: concPrompt.title,
      targetHeroIds: concPrompt.targetHeroIds,
      reactionCount: 0,
      combatantId: target.id,
    });
  }

  syncCombatantToHero(draft, finalCombatant);

  if (opts?.emitDamageEvent !== false) {
    const dmgType: DamageType = dmgInput.damageType ?? 'bludgeoning';
    const vis: 'party' | 'gm' = target.visibility.hidden ? 'gm' : 'party';
    bag.events.push({
      kind: 'combat:damage',
      visibility: vis,
      targetId: finalCombatant.id,
      targetName: finalCombatant.name,
      damagePopped: dmgRes.finalDamage,
      damageType: dmgType,
      vfxSignature: dmgRes.cloakSnapped ? 'cloak-snap' : 'damage-taken',
      hitStop: dmgRes.finalDamage >= Math.max(10, Math.floor(effectiveMaxHp(finalCombatant) * 0.25)),
      droppedToZero: dmgRes.droppedToZero,
      instantDeath: dmgRes.instantDeath,
      cloakSnapped: dmgRes.cloakSnapped,
      ...(concentrationPromptId ? { concentrationPromptId } : {}),
    });
  }

  return {
    dmgRes: { ...dmgRes, combatant: finalCombatant },
    ...(concentrationPromptId ? { concentrationPromptId } : {}),
  };
}

/**
 * Core single-command executor running inside an Immer `Draft<Campaign>`.
 * Returns `null` on success, or an error string on failure.
 */
function executeCommandInDraft(
  draft: Draft<Campaign>,
  cmd: CampaignCommand,
  bag: ExecutionBag,
): string | null {
  if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd) || typeof (cmd as { type?: unknown }).type !== 'string') {
    return 'Malformed command: expected an object with a string "type".';
  }
  switch (cmd.type) {
    case 'chronicle:narrate': {
      if (typeof cmd.text !== 'string') {
        return 'chronicle:narrate requires a string "text".';
      }
      if (cmd.recipientHeroIds !== undefined && !Array.isArray(cmd.recipientHeroIds)) {
        return 'chronicle:narrate recipientHeroIds must be an array.';
      }
      const visibility: ChronicleVisibility = cmd.visibility ?? 'party';
      if (visibility === 'whisper' && (!cmd.recipientHeroIds || cmd.recipientHeroIds.length === 0)) {
        return 'Whisper narration requires at least one recipientHeroId.';
      }
      const entryId = bag.nextId('chr');
      const npc = cmd.npcId ? draft.worldMemory.npcs[cmd.npcId] : undefined;
      const speaker =
        cmd.speaker ??
        npc?.name ??
        (bag.actor.role === 'player'
          ? draft.party[bag.actor.heroId]?.identity.name ?? bag.actor.heroId
          : bag.actor.role === 'gm'
            ? bag.actor.name ?? 'GM'
            : 'AI-GM');
      const mood = cmd.mood ?? npc?.mood ?? 'neutral';
      const kind =
        cmd.kind ??
        (visibility === 'whisper' ? 'whisper' : cmd.npcId || cmd.speaker ? 'npc_dialogue' : 'narration');

      const entry: ChronicleEntry = {
        id: entryId,
        at: bag.now,
        kind,
        visibility,
        ...(visibility === 'whisper' && cmd.recipientHeroIds ? { recipientHeroIds: [...cmd.recipientHeroIds] } : {}),
        speaker,
        ...(cmd.npcId ? { npcId: cmd.npcId } : {}),
        mood,
        text: cmd.text,
        ...(cmd.metadata ? { metadata: JSON.parse(JSON.stringify(cmd.metadata)) } : {}),
      };
      draft.chronicle.push(entry);

      if (visibility === 'whisper') {
        const recipients = [...(cmd.recipientHeroIds ?? [])];
        bag.visibility = mergeVisibility(bag.visibility, 'whisper');
        bag.recipientHeroIds = mergeRecipients(bag.recipientHeroIds, recipients);
        bag.events.push({
          kind: 'cinema:whisper',
          visibility: 'whisper',
          recipientHeroIds: recipients,
          entryId,
          speaker,
          text: cmd.text,
          mood,
        });
        bag.summaries.push(`Whispered to ${recipients.join(', ')}: ${cmd.text.slice(0, 80)}`);
        bag.publicSummaries.push(`A private whisper reached ${recipients.length} hero(es).`);
      } else {
        const nonWhisperVis: 'party' | 'gm' = visibility;
        bag.visibility = mergeVisibility(bag.visibility, nonWhisperVis);
        bag.events.push({
          kind: 'cinema:dialogue',
          visibility: nonWhisperVis,
          entryId,
          speaker,
          ...(cmd.npcId ? { npcId: cmd.npcId } : {}),
          mood,
          text: cmd.text,
          ...(npc?.bustSeed ? { bustSeed: npc.bustSeed } : {}),
          ...(npc?.portraitUrl !== undefined ? { portraitUrl: npc.portraitUrl } : {}),
        });
        bag.summaries.push(`${speaker}: "${cmd.text.slice(0, 80)}"`);
        if (nonWhisperVis === 'party') {
          bag.publicSummaries.push(`${speaker} spoke.`);
        }
      }
      bag.data.entryId = entryId;
      return null;
    }

    case 'batch:execute': {
      if (!Array.isArray(cmd.commands)) {
        return 'batch:execute requires a "commands" array.';
      }
      for (const sub of cmd.commands) {
        const err = executeCommandInDraft(draft, sub, bag);
        if (err) return err;
      }
      if (cmd.label) {
        bag.summaries.unshift(cmd.label);
        if (bag.visibility === 'party') {
          bag.publicSummaries.unshift(cmd.label);
        }
      }
      return null;
    }

    case 'co_dm:enqueue': {
      if (
        typeof cmd.toolName !== 'string' ||
        typeof cmd.summary !== 'string' ||
        !cmd.args ||
        typeof cmd.args !== 'object' ||
        Array.isArray(cmd.args)
      ) {
        return 'co_dm:enqueue requires toolName, summary, and args object.';
      }
      const actionId = cmd.id ?? bag.nextId('aid');
      draft.pendingAiActions.push({
        id: actionId,
        createdAt: bag.now,
        toolName: cmd.toolName,
        summary: cmd.summary,
        args: JSON.parse(JSON.stringify(cmd.args)),
        status: 'pending',
        ...(cmd.clientId ? { clientId: cmd.clientId } : {}),
      });
      bag.visibility = mergeVisibility(bag.visibility, 'gm');
      bag.events.push({
        kind: 'co_dm:updated',
        visibility: 'gm',
        actionId,
        status: 'pending',
        toolName: cmd.toolName,
      });
      bag.summaries.push(`Queued AI Co-DM action "${cmd.toolName}" (${actionId}).`);
      bag.data.actionId = actionId;
      return null;
    }

    case 'co_dm:resolve': {
      if (typeof cmd.actionId !== 'string') {
        return 'co_dm:resolve requires a string actionId.';
      }
      const item = draft.pendingAiActions.find((a) => a.id === cmd.actionId);
      if (!item) return `Pending AI action "${cmd.actionId}" not found.`;
      item.decidedAt = bag.now;
      item.decidedBy = bag.actor.role === 'gm' ? (bag.actor.name ?? 'GM') : bag.actor.role;
      if (cmd.decision === 'reject') {
        item.status = 'rejected';
        if (cmd.rejectionReason) item.rejectionReason = cmd.rejectionReason;
      } else {
        item.status = cmd.decision === 'edit' ? 'edited' : 'approved';
        if (cmd.editedArgs) item.args = JSON.parse(JSON.stringify(cmd.editedArgs));
        if (cmd.executeCommand) {
          const err = executeCommandInDraft(draft, cmd.executeCommand, bag);
          if (err) return err;
        }
      }
      bag.visibility = mergeVisibility(bag.visibility, 'gm');
      bag.events.push({
        kind: 'co_dm:updated',
        visibility: 'gm',
        actionId: item.id,
        status: item.status,
        toolName: item.toolName,
      });
      bag.summaries.push(`Co-DM action "${item.toolName}" ${item.status}.`);
      return null;
    }

    case 'encounter:start': {
      if (typeof cmd.name !== 'string') {
        return 'encounter:start requires a string name.';
      }
      const combatants: Combatant[] = [];
      if (cmd.includeParty !== false) {
        for (const [heroId, heroDraft] of Object.entries(draft.party)) {
          const hero = current(heroDraft) as Character;
          combatants.push(combatantFromCharacter(hero, { id: heroId, characterId: heroId, side: 'party' }));
        }
      }
      let enc = createEncounter({
        id: cmd.id ?? bag.nextId('enc'),
        name: cmd.name,
        combatants,
        skipDeadMonsters: cmd.skipDeadMonsters ?? true,
        ...(cmd.gmNotes ? { gmNotes: cmd.gmNotes } : {}),
      });
      if (cmd.rollInitiative) {
        enc = rollEncounterInitiative(enc, bag.rng).encounter;
      }
      draft.encounter = enc as Draft<typeof enc>;
      for (const c of combatants) {
        placeCombatantInActiveScene(draft, c.id);
      }
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Started encounter "${enc.name}" with ${combatants.length} combatant(s).`);
      bag.publicSummaries.push(`Encounter started: ${enc.name}.`);
      bag.data.encounterId = enc.id;
      return null;
    }

    case 'encounter:end': {
      if (!draft.encounter) return 'No active encounter to end.';
      const name = draft.encounter.name;
      draft.encounter = null;
      if (cmd.clearPrompts !== false) {
        draft.pendingPrompts = [];
      }
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Ended encounter "${name}".`);
      bag.publicSummaries.push(`Encounter ended: ${name}.`);
      return null;
    }

    case 'encounter:spawn': {
      if (!draft.encounter) {
        draft.encounter = createEncounter({
          id: bag.nextId('enc'),
          name: 'Encounter',
        }) as Draft<NonNullable<Campaign['encounter']>>;
      }
      const count = Math.max(1, Math.min(20, Math.floor(cmd.count ?? 1)));
      const spawnedIds: string[] = [];
      let enc = current(draft.encounter) as NonNullable<Campaign['encounter']>;

      for (let i = 0; i < count; i++) {
        let baseCombatant: Combatant;
        if (cmd.combatant) {
          if (typeof cmd.combatant !== 'object' || Array.isArray(cmd.combatant) || typeof cmd.combatant.id !== 'string') {
            return 'encounter:spawn invalid combatant object.';
          }
          baseCombatant = JSON.parse(JSON.stringify(cmd.combatant)) as Combatant;
          if (count > 1 || enc.combatants[baseCombatant.id]) {
            const baseId = baseCombatant.id;
            let suffix = i + 1;
            while (enc.combatants[`${baseId}-${suffix}`]) suffix += 1;
            baseCombatant.id = `${baseId}-${suffix}`;
            baseCombatant.name = `${cmd.namePrefix ?? baseCombatant.name} ${suffix}`;
          }
        } else if (cmd.statblock) {
          if (typeof cmd.statblock !== 'object' || Array.isArray(cmd.statblock) || typeof cmd.statblock.id !== 'string') {
            return 'encounter:spawn invalid statblock object.';
          }
          const baseName = cmd.namePrefix ?? cmd.statblock.name;
          const existingSame = Object.values(enc.combatants).filter(
            (c) => c.statblockId === cmd.statblock!.id || c.name.startsWith(baseName),
          ).length;
          const needsNumber = count > 1 || existingSame > 0;
          const num = existingSame + 1;
          let cid = `${cmd.statblock.id}-${num}`;
          while (enc.combatants[cid]) cid = `${cmd.statblock.id}-${num}-${bag.nextId('c')}`;
          baseCombatant = combatantFromStatblock(cmd.statblock, {
            id: cid,
            name: needsNumber ? `${baseName} ${num}` : baseName,
            side: cmd.side ?? 'hostile',
            hpMode: cmd.hpMode ?? 'avg',
            rng: bag.rng,
            visibility: cmd.visibility,
            gmNotes: cmd.gmNotes,
          });
        } else {
          return 'encounter:spawn requires either `statblock` or `combatant`.';
        }

        enc = addCombatantToEncounter(enc, baseCombatant, {
          ...(cmd.initiative !== undefined ? { initiative: cmd.initiative } : {}),
          ...(cmd.rollInitiative ? { rng: bag.rng } : {}),
        });
        spawnedIds.push(baseCombatant.id);
      }

      applyEncounterUpdate(draft, enc);
      for (const sid of spawnedIds) {
        const c = enc.combatants[sid];
        placeCombatantInActiveScene(draft, sid, { zoneId: cmd.zoneId, band: cmd.band, cover: c?.cover });
      }
      const allHidden = spawnedIds.every((id) => enc.combatants[id]?.visibility.hidden);
      bag.visibility = mergeVisibility(bag.visibility, allHidden ? 'gm' : 'party');
      bag.summaries.push(`Spawned ${spawnedIds.length} combatant(s): ${spawnedIds.join(', ')}.`);
      if (!allHidden) {
        bag.publicSummaries.push('New combatant(s) entered the fray.');
      }
      bag.data.spawnedIds = spawnedIds;
      return null;
    }

    case 'encounter:remove_combatant': {
      if (!draft.encounter) return 'No active encounter.';
      const existing = draft.encounter.combatants[cmd.combatantId];
      if (!existing) return `Combatant "${cmd.combatantId}" not found.`;
      const wasHidden = existing.visibility.hidden;
      const nextEnc = removeCombatantFromEncounter(
        current(draft.encounter) as NonNullable<Campaign['encounter']>,
        cmd.combatantId,
      );
      applyEncounterUpdate(draft, nextEnc);
      for (const c of Object.values(nextEnc.combatants)) {
        if (c.characterId) syncCombatantToHero(draft, c);
      }
      removeCombatantFromScenes(draft, cmd.combatantId);
      bag.visibility = mergeVisibility(bag.visibility, wasHidden ? 'gm' : 'party');
      bag.summaries.push(`Removed combatant "${existing.name}".`);
      if (!wasHidden) {
        bag.publicSummaries.push(`${existing.name} left the encounter.`);
      }
      return null;
    }

    case 'encounter:roll_initiative': {
      if (!draft.encounter) return 'No active encounter.';
      const res = rollEncounterInitiative(current(draft.encounter) as NonNullable<Campaign['encounter']>, bag.rng, {
        overrides: cmd.overrides,
        rerollAll: cmd.rerollAll,
      });
      applyEncounterUpdate(draft, res.encounter);
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Rolled initiative for ${Object.keys(res.rolls).length} combatant(s).`);
      bag.publicSummaries.push('Initiative order rolled.');
      bag.data.rolls = res.rolls;
      return null;
    }

    case 'encounter:set_initiative': {
      if (!draft.encounter) return 'No active encounter.';
      if (!draft.encounter.combatants[cmd.combatantId]) return `Combatant "${cmd.combatantId}" not found.`;
      const nextEnc = setCombatantInitiative(
        current(draft.encounter) as NonNullable<Campaign['encounter']>,
        cmd.combatantId,
        cmd.initiative,
        cmd.tieBreaker,
      );
      applyEncounterUpdate(draft, nextEnc);
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Set initiative for ${cmd.combatantId} to ${cmd.initiative}.`);
      bag.publicSummaries.push('Initiative order updated.');
      return null;
    }

    case 'encounter:advance_turn': {
      if (!draft.encounter) return 'No active encounter.';
      const outcome = advanceEncounterTurn(current(draft.encounter) as NonNullable<Campaign['encounter']>, bag.rng);
      applyEncounterUpdate(draft, outcome.encounter);
      // Sync PC combatants whose economy/conditions/cloak/effects updated
      for (const c of Object.values(outcome.encounter.combatants)) {
        if (c.characterId) syncCombatantToHero(draft, c);
      }
      const activeC = outcome.activeCombatantId ? outcome.encounter.combatants[outcome.activeCombatantId] : undefined;
      const isHiddenTurn = activeC?.visibility.hidden === true;
      const expiredEffectNames = outcome.expiredEffects.map((e) => e.name);
      const publicExpiredEffectNames = outcome.expiredEffects
        .filter((e) => {
          if (e.visibility === 'gm') return false;
          const tgt = outcome.encounter.combatants[e.targetId];
          if (tgt?.visibility.hidden) return false;
          return true;
        })
        .map((e) => e.name);
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.events.push({
        kind: 'combat:turn_advanced',
        visibility: 'party',
        round: outcome.encounter.round,
        activeCombatantId: outcome.activeCombatantId,
        isLairActionTurn: outcome.isLairActionTurn,
        expiredEffectNames,
        publicExpiredEffectNames,
        rechargeRolls: outcome.rechargeRolls,
        deathSaveDue: outcome.deathSaveDue,
      });
      bag.summaries.push(
        `Round ${outcome.encounter.round}: ${activeC?.name ?? outcome.activeCombatantId ?? 'none'}'s turn.`,
      );
      bag.publicSummaries.push(
        isHiddenTurn
          ? `Round ${outcome.encounter.round}: turn advanced.`
          : `Round ${outcome.encounter.round}: ${activeC?.name ?? 'Turn advanced'}'s turn.`,
      );
      bag.data.round = outcome.encounter.round;
      bag.data.activeCombatantId = outcome.activeCombatantId;
      bag.data.expiredEffects = outcome.expiredEffects.map((e) => e.id);
      bag.data.rechargeRolls = outcome.rechargeRolls;
      return null;
    }

    case 'encounter:set_visibility': {
      if (!draft.encounter) return 'No active encounter.';
      if (typeof cmd.combatantId !== 'string' || !cmd.visibility || typeof cmd.visibility !== 'object') {
        return 'encounter:set_visibility requires combatantId and visibility object.';
      }
      const c = draft.encounter.combatants[cmd.combatantId];
      if (!c) return `Combatant "${cmd.combatantId}" not found.`;
      if (cmd.visibility.hidden !== undefined) {
        c.visibility.hidden = cmd.visibility.hidden;
        c.hidden = cmd.visibility.hidden;
      }
      if (cmd.visibility.hpVisibility !== undefined) c.visibility.hpVisibility = cmd.visibility.hpVisibility;
      if (cmd.visibility.acVisible !== undefined) c.visibility.acVisible = cmd.visibility.acVisible;
      bag.visibility = mergeVisibility(bag.visibility, 'gm');
      bag.summaries.push(`Updated visibility for ${c.name}.`);
      return null;
    }

    case 'encounter:add_timed_effect': {
      if (!draft.encounter) return 'No active encounter.';
      if (!cmd.effect || typeof cmd.effect !== 'object' || typeof cmd.effect.targetId !== 'string') {
        return 'encounter:add_timed_effect requires a valid effect object.';
      }
      const enc = current(draft.encounter) as NonNullable<Campaign['encounter']>;
      const effect: EncounterTimedEffect = {
        ...cmd.effect,
        appliedRound: cmd.effect.appliedRound ?? enc.round,
        appliedTurnIndex: cmd.effect.appliedTurnIndex ?? enc.turnIndex,
      };
      const res = addEncounterTimedEffect(enc, effect);
      applyEncounterUpdate(draft, res.encounter);
      const target = res.encounter.combatants[effect.targetId];
      if (target?.characterId) syncCombatantToHero(draft, target);
      if (res.conditionBlockedByImmunity) {
        bag.warnings.push({
          code: 'condition-immunity',
          text: `${target?.name ?? effect.targetId} is immune to ${effect.condition}.`,
          severity: 'warning',
        });
      }
      const effectVis: 'party' | 'gm' =
        effect.visibility === 'gm' || target?.visibility.hidden ? 'gm' : 'party';
      bag.visibility = mergeVisibility(bag.visibility, effectVis);
      bag.summaries.push(`Applied effect "${effect.name}" to ${target?.name ?? effect.targetId}.`);
      if (effectVis === 'party') {
        bag.publicSummaries.push(`Effect applied: ${effect.name}.`);
      }
      return null;
    }

    case 'encounter:remove_timed_effect': {
      if (!draft.encounter) return 'No active encounter.';
      const res = removeEncounterTimedEffect(
        current(draft.encounter) as NonNullable<Campaign['encounter']>,
        cmd.effectId,
      );
      if (!res.removed) return `Timed effect "${cmd.effectId}" not found.`;
      applyEncounterUpdate(draft, res.encounter);
      const target = res.encounter.combatants[res.removed.targetId];
      if (target?.characterId) syncCombatantToHero(draft, target);
      const removedVis: 'party' | 'gm' =
        res.removed.visibility === 'gm' || target?.visibility.hidden ? 'gm' : 'party';
      bag.visibility = mergeVisibility(bag.visibility, removedVis);
      bag.summaries.push(`Removed effect "${res.removed.name}".`);
      if (removedVis === 'party') {
        bag.publicSummaries.push(`Effect ended: ${res.removed.name}.`);
      }
      return null;
    }

    case 'combat:resolve_attack': {
      if (!draft.encounter) return 'No active encounter.';
      if (typeof cmd.attackerId !== 'string' || typeof cmd.targetId !== 'string') {
        return 'combat:resolve_attack requires attackerId and targetId.';
      }
      if (cmd.extraTargetIds !== undefined && !Array.isArray(cmd.extraTargetIds)) {
        return 'combat:resolve_attack extraTargetIds must be an array.';
      }
      const enc0 = current(draft.encounter) as NonNullable<Campaign['encounter']>;
      const attacker = enc0.combatants[cmd.attackerId];
      if (!attacker) return `Attacker "${cmd.attackerId}" not found.`;

      const targetIds = [cmd.targetId, ...(cmd.extraTargetIds ?? [])];
      const action = cmd.actionId
        ? [...attacker.actions, ...attacker.bonusActions, ...attacker.reactions, ...(attacker.legendaryActions ?? [])].find(
            (a) => a.id === cmd.actionId,
          )
        : attacker.actions.find((a) => a.kind !== 'multiattack' && a.kind !== 'utility');

      const attackName = cmd.attackName ?? action?.name ?? 'Attack';
      const attackKind = cmd.attackKind ?? (action?.kind === 'ranged' ? 'ranged' : action?.kind === 'spell' ? 'spell' : 'melee');
      const toHitBonus = cmd.toHitBonus ?? action?.toHit?.total ?? (attacker.abilities.STR.mod + attacker.proficiencyBonus);
      const damageFormula = cmd.damageFormula ?? action?.damage?.[0]?.formula ?? '1d6';
      const damageType: DamageType = cmd.damageType ?? action?.damage?.[0]?.damageType ?? 'slashing';
      const critOn = cmd.critOn ?? action?.critOn ?? attacker.critOn ?? 20;
      const isMagical = cmd.isMagical ?? action?.isMagical ?? attackKind === 'spell';
      const isSilvered = cmd.isSilvered ?? action?.isSilvered ?? false;
      const isAdamantine = cmd.isAdamantine ?? action?.isAdamantine ?? false;

      const receiptPromptIds: string[] = [];

      for (const tid of targetIds) {
        if (!draft.encounter) return 'No active encounter.';
        const enc = current(draft.encounter) as NonNullable<Campaign['encounter']>;
        const target = enc.combatants[tid];
        if (!target) return 'Target not found.';

        // Track melee attack target for Swashbuckler Fancy Footwork
        if (attackKind === 'melee') {
          const atkDraft = draft.encounter.combatants[attacker.id];
          if (atkDraft) {
            atkDraft.economy.attackedTargetIdsThisTurn = atkDraft.economy.attackedTargetIdsThisTurn ?? [];
            if (!atkDraft.economy.attackedTargetIdsThisTurn.includes(target.id)) {
              atkDraft.economy.attackedTargetIdsThisTurn.push(target.id);
            }
          }
        }

        // Determine effective roll mode (Flanking / Hidden / Cloak / Dodging / Prone)
        let advCount = cmd.mode === 'advantage' || cmd.mode === 'elven-accuracy' ? 1 : 0;
        let disadvCount = cmd.mode === 'disadvantage' ? 1 : 0;
        if (attackKind === 'melee' && isTargetFlanked(draft, attacker.id, target.id)) advCount += 1;
        if (attacker.hidden || attacker.conditions.includes('invisible')) advCount += 1;
        if (target.displaced || target.dodging || target.conditions.includes('invisible')) disadvCount += 1;
        if (attacker.conditions.includes('poisoned') || attacker.conditions.includes('blinded') || attacker.conditions.includes('frightened')) {
          disadvCount += 1;
        }
        if (target.conditions.includes('paralyzed') || target.conditions.includes('unconscious') || target.conditions.includes('stunned') || target.conditions.includes('restrained')) {
          advCount += 1;
        }
        const effectiveMode: D20Mode =
          advCount > 0 && disadvCount === 0
            ? cmd.mode === 'elven-accuracy' || (attacker.elvenAccuracy && attackKind !== 'melee')
              ? 'elven-accuracy'
              : 'advantage'
            : disadvCount > 0 && advCount === 0
              ? 'disadvantage'
              : 'normal';

        // Effective target AC including active encounter timed effects (e.g. Shield +5)
        const extraAcMods = activeEffectAcBonus(enc.timedEffects, target.id);
        const effAcVal = effectiveAc(target, extraAcMods).total;
        const blockedByTotalCover = target.cover === 'total';

        let d20Roll = rollCombatantD20(toHitBonus, effectiveMode, bag.rng, { critOn });
        let isHit: boolean;
        let isCrit: boolean;
        let isNat1: boolean;

        if (cmd.isMagicMissile) {
          d20Roll = { mode: 'normal', rolls: [20], kept: 20, bonus: 0, total: 20, isNat20: false, isNat1: false, isCrit: false };
          isHit = !blockedByTotalCover;
          isCrit = false;
          isNat1 = false;
        } else if (blockedByTotalCover) {
          isHit = false;
          isCrit = false;
          isNat1 = d20Roll.isNat1;
        } else {
          isNat1 = d20Roll.isNat1;
          isCrit = !isNat1 && d20Roll.isCrit;
          isHit = isCrit || (!isNat1 && d20Roll.total >= effAcVal);
          if (
            isHit &&
            attackKind === 'melee' &&
            (target.conditions.includes('paralyzed') || target.conditions.includes('unconscious'))
          ) {
            isCrit = true;
          }
        }
        const isMiss = !isHit;

        // Roll damage on hit
        let rolledDamage = 0;
        const damageBreakdown: NonNullable<CombatAttackEvent['damageBreakdown']> = [];
        if (isHit) {
          const allDamageSpecs =
            cmd.damageFormula !== undefined
              ? [{ formula: damageFormula, damageType, doublesOnCrit: true }]
              : action?.damage && action.damage.length > 0
                ? action.damage
                : [{ formula: damageFormula, damageType, doublesOnCrit: true }];
          for (const spec of allDamageSpecs) {
            const res = rollDiceFormula(spec.formula, bag.rng, {
              doubleDice: isCrit && spec.doublesOnCrit !== false,
              crunchyCrit: draft.settings.crunchyCrits,
              floorAtZero: true,
            });
            rolledDamage += res.total;
            damageBreakdown.push({
              formula: spec.formula,
              rolls: res.rolls,
              total: res.total,
              damageType: spec.damageType,
            });
          }
        }

        // Scan party for cooperative reactions (only when a hostile/other strikes a party member or triggers Silvery Barbs / Sentinel / Protection)
        const partyPlain: Record<string, Character> = {};
        for (const [hid, hd] of Object.entries(draft.party)) partyPlain[hid] = current(hd) as Character;
        const extraAcMap: Record<string, number> = {};
        for (const cid of Object.keys(enc.combatants)) {
          extraAcMap[cid] = activeEffectAcBonus(enc.timedEffects, cid).reduce((s, m) => s + m.value, 0);
        }

        const reactionTriggers = isHit
          ? scanEligibleReactions({
              combatants: Object.values(enc.combatants),
              party: partyPlain,
              extraAcBonusByCombatant: extraAcMap,
              trigger: {
                kind: 'incoming_attack',
                attackerId: attacker.id,
                attackerName: attacker.name,
                targetId: target.id,
                targetName: target.name,
                attackKind,
                attackRoll: d20Roll.total,
                toHitBonus,
                isCrit,
                isMagicMissile: cmd.isMagicMissile,
                damageAmount: rolledDamage,
                damageType,
                attackerVisible: !attacker.visibility.hidden && !attacker.hidden && !attacker.conditions.includes('invisible'),
              },
            })
          : [];

        let damagePopped = 0;
        let cloakSnapped = false;
        let promptId: string | undefined;
        let concentrationPromptId: string | undefined;

        if (isHit && cmd.pauseForReactions && reactionTriggers.length > 0) {
          promptId = bag.nextId('prm');
          receiptPromptIds.push(promptId);
          const heroTargets = new Set<string>();
          if (target.characterId) heroTargets.add(target.characterId);
          for (const r of reactionTriggers) if (r.heroId) heroTargets.add(r.heroId);
          const promptVis: 'party' | 'gm' = target.visibility.hidden ? 'gm' : 'party';

          const incomingPrompt: IncomingAttackPrompt = {
            id: promptId,
            kind: 'incoming_attack',
            createdAt: bag.now,
            status: 'open',
            visibility: promptVis,
            title: `${attacker.name}'s ${attackName} hits ${target.name} (${d20Roll.total})!`,
            description: `Pending ${rolledDamage} ${damageType} damage${isCrit ? ' (CRITICAL HIT!)' : ''}. Eligible reactions ready!`,
            targetHeroIds: [...heroTargets],
            targetCombatantIds: [target.id],
            eligibleReactions: reactionTriggers,
            responses: [],
            attackerId: attacker.id,
            attackerName: attacker.name,
            targetId: target.id,
            targetName: target.name,
            attackName,
            attackKind,
            attackRoll: d20Roll.total,
            toHitBonus,
            isCrit,
            ...(cmd.isMagicMissile ? { isMagicMissile: true } : {}),
            pendingDamage: rolledDamage,
            damageType,
            isMagical,
            isSilvered,
            isAdamantine,
            applied: false,
          };
          draft.pendingPrompts.push(incomingPrompt as Draft<TablePrompt>);
          bag.events.push({
            kind: 'prompt:pushed',
            visibility: promptVis,
            promptId,
            promptKind: 'incoming_attack',
            title: incomingPrompt.title,
            targetHeroIds: incomingPrompt.targetHeroIds,
            reactionCount: reactionTriggers.length,
            attackerId: attacker.id,
            attackerName: attacker.name,
          });
        } else if (isHit) {
          const applied = applyAttackDamageInDraft(
            draft,
            bag,
            target.id,
            {
              amount: rolledDamage,
              damageType,
              isMagical,
              isSilvered,
              isAdamantine,
              isCrit,
              isMeleeWithin5ft: attackKind === 'melee',
              nonLethal: cmd.nonLethal,
            },
            { emitDamageEvent: false },
          );
          if (!applied) return 'No active encounter.';
          damagePopped = applied.dmgRes.finalDamage;
          cloakSnapped = applied.dmgRes.cloakSnapped;
          concentrationPromptId = applied.concentrationPromptId;
        }

        const vfxSignature = vfxForAttack(isMiss, isCrit, damageType);
        const hitStop = isCrit || damagePopped >= Math.max(10, Math.floor(effectiveMaxHp(target) * 0.25));
        const evVisibility: 'party' | 'gm' = target.visibility.hidden ? 'gm' : 'party';

        const attackEvent: CombatAttackEvent = {
          kind: 'combat:attack',
          visibility: evVisibility,
          attackerId: attacker.id,
          attackerName: attacker.name,
          targetId: target.id,
          targetIds,
          attackName,
          vfxSignature,
          rollMode: effectiveMode,
          d20s: d20Roll.rolls,
          keptD20: d20Roll.kept,
          toHitBonus,
          attackTotal: d20Roll.total,
          targetAc: effAcVal,
          isHit,
          isCrit,
          isMiss,
          isNat1,
          damagePopped,
          damageType,
          ...(damageBreakdown.length > 0 ? { damageBreakdown } : {}),
          hitStop,
          ...(cloakSnapped ? { cloakSnapped: true } : {}),
          reactionTriggers,
          ...(promptId ? { promptId } : {}),
          ...(concentrationPromptId ? { concentrationPromptId } : {}),
          ...(cmd.originNormalized ? { originNormalized: cmd.originNormalized } : {}),
          ...(cmd.seed !== undefined ? { seed: cmd.seed } : {}),
        };
        bag.events.push(attackEvent);
        bag.visibility = mergeVisibility(bag.visibility, evVisibility);

        const outcomeText = isMiss
          ? `MISSED (${d20Roll.total})`
          : promptId
            ? `HIT (${d20Roll.total}) — awaiting Reaction Surge (${rolledDamage} ${damageType} pending)`
            : `${isCrit ? 'CRIT' : 'HIT'} (${d20Roll.total}) for ${damagePopped} ${damageType}`;
        bag.summaries.push(`${attacker.name} used ${attackName} on ${target.name}: ${outcomeText}.`);
        if (evVisibility === 'party') {
          bag.publicSummaries.push(
            `${attacker.visibility.hidden ? 'Unseen Attacker' : attacker.name} used ${attackName} on ${target.name}: ${outcomeText}.`,
          );
        }
      }

      if (receiptPromptIds.length > 0) bag.data.promptIds = receiptPromptIds;
      return null;
    }

    case 'combat:resolve_check': {
      if (!draft.encounter) return 'No active encounter.';
      if (typeof cmd.combatantId !== 'string' || typeof cmd.checkKind !== 'string') {
        return 'combat:resolve_check requires combatantId and checkKind.';
      }
      const enc = current(draft.encounter) as NonNullable<Campaign['encounter']>;
      const subject = enc.combatants[cmd.combatantId];
      if (!subject) return `Combatant "${cmd.combatantId}" not found.`;

      if (cmd.checkKind === 'death_save') {
        const res = applyDeathSaveRoll(subject, bag.rng, {
          mode: cmd.mode,
          allowOverride: cmd.allowOverride,
        });
        draft.encounter.combatants[subject.id] = res.combatant as Draft<Combatant>;
        syncCombatantToHero(draft, res.combatant);
        bag.warnings.push(...res.warnings);
        const deathVis: 'party' | 'gm' = subject.visibility.hidden ? 'gm' : 'party';
        if (res.rolled && res.d20 !== null && res.total !== null) {
          bag.events.push({
            kind: 'combat:check',
            visibility: deathVis,
            combatantId: subject.id,
            combatantName: subject.name,
            checkKind: 'death_save',
            label: 'Death Saving Throw',
            rollMode: cmd.mode ?? 'normal',
            d20s: [res.d20],
            keptD20: res.d20,
            bonus: 0,
            total: res.total,
            dc: 10,
            passed: res.total >= 10,
          });
        }
        bag.visibility = mergeVisibility(bag.visibility, deathVis);
        bag.summaries.push(`${subject.name} Death Save: ${res.verdict} (${res.d20 ?? '-'}).`);
        if (deathVis === 'party') {
          bag.publicSummaries.push(`${subject.name} Death Save: ${res.verdict}.`);
        }
        return null;
      }

      if (cmd.checkKind === 'grapple' || cmd.checkKind === 'shove') {
        if (!cmd.targetId) return `${cmd.checkKind} requires targetId.`;
        const defender = enc.combatants[cmd.targetId];
        if (!defender) return 'Target not found.';
        const res = resolveContestedCheck(subject, defender, cmd.checkKind, bag.rng, {
          shoveMode: cmd.shoveMode,
          attackerMode: cmd.mode,
          allowOverride: cmd.allowOverride,
        });
        if (!res.ok) return res.error ?? `${cmd.checkKind} failed.`;
        draft.encounter.combatants[defender.id] = res.defender as Draft<Combatant>;
        syncCombatantToHero(draft, res.defender);
        bag.warnings.push(...res.warnings);
        const checkVis: 'party' | 'gm' =
          subject.visibility.hidden || defender.visibility.hidden ? 'gm' : 'party';
        bag.events.push({
          kind: 'combat:check',
          visibility: checkVis,
          combatantId: subject.id,
          combatantName: subject.name,
          checkKind: cmd.checkKind,
          label: cmd.checkKind === 'grapple' ? 'Grapple (Athletics)' : `Shove (${res.shoveMode})`,
          rollMode: cmd.mode ?? 'normal',
          d20s: [res.attackerRoll],
          keptD20: res.attackerRoll,
          bonus: res.attackerTotal - res.attackerRoll,
          total: res.attackerTotal,
          passed: res.succeeded,
          targetId: defender.id,
          targetTotal: res.defenderTotal,
        });
        bag.visibility = mergeVisibility(bag.visibility, checkVis);
        const summaryLine = `${subject.name} ${cmd.checkKind} vs ${defender.name}: ${res.attackerTotal} vs ${res.defenderTotal} (${res.succeeded ? 'SUCCEEDED' : 'FAILED'}).`;
        bag.summaries.push(summaryLine);
        if (checkVis === 'party') {
          bag.publicSummaries.push(summaryLine);
        }
        return null;
      }

      // Ability / Skill / Save / Concentration check
      let bonus = 0;
      let label = 'Check';
      let mode: D20Mode = cmd.mode ?? 'normal';
      let dc = cmd.dc;

      if (cmd.checkKind === 'concentration') {
        bonus = effectiveSave(subject, 'CON').total;
        dc = dc ?? subject.concentration?.pendingSave?.dc ?? 10;
        label = `Concentration (${subject.concentration?.spellName ?? 'Spell'})`;
        // War Caster advantage on concentration saves!
        const hero = subject.characterId ? current(draft.party[subject.characterId]!) as Character : undefined;
        if (hero && mode === 'normal' && derive(hero).concentrationSave.roll.mode === 'advantage') {
          mode = 'advantage';
        }
      } else if (cmd.checkKind === 'save') {
        const ab: AbilityKey = cmd.ability ?? 'CON';
        bonus = effectiveSave(subject, ab).total;
        label = `${ab} Saving Throw`;
      } else if (cmd.checkKind === 'skill' && cmd.skill) {
        const skEntry = subject.skills[cmd.skill];
        if (!skEntry) return `Unknown skill "${String(cmd.skill)}".`;
        bonus = skEntry.total;
        label = `${cmd.skill} Check`;
      } else {
        const ab: AbilityKey = cmd.ability ?? 'STR';
        const abEntry = subject.abilities[ab];
        if (!abEntry) return `Unknown ability "${String(ab)}".`;
        bonus = abEntry.mod;
        label = `${ab} Ability Check`;
      }

      const roll = rollCombatantD20(bonus, mode, bag.rng);
      const passed = dc !== undefined ? roll.total >= dc : undefined;

      if (cmd.checkKind === 'concentration') {
        if (passed === false) {
          const broken = breakConcentration(
            current(draft.encounter) as NonNullable<Campaign['encounter']>,
            subject.id,
          );
          applyEncounterUpdate(draft, broken.encounter);
          const updated = broken.encounter.combatants[subject.id];
          if (updated) syncCombatantToHero(draft, updated);
        } else {
          const subDraft = draft.encounter.combatants[subject.id];
          if (subDraft?.concentration) {
            subDraft.concentration.pendingSave = null;
            syncCombatantToHero(draft, current(subDraft) as Combatant);
          }
        }
      }

      bag.events.push({
        kind: 'combat:check',
        visibility: subject.visibility.hidden ? 'gm' : 'party',
        combatantId: subject.id,
        combatantName: subject.name,
        checkKind: cmd.checkKind,
        label,
        rollMode: mode,
        d20s: roll.rolls,
        keptD20: roll.kept,
        bonus,
        total: roll.total,
        ...(dc !== undefined ? { dc } : {}),
        ...(passed !== undefined ? { passed } : {}),
      });
      bag.visibility = mergeVisibility(bag.visibility, subject.visibility.hidden ? 'gm' : 'party');
      const resStr = passed === undefined ? `${roll.total}` : `${roll.total} vs DC ${dc} (${passed ? 'PASS' : 'FAIL'})`;
      bag.summaries.push(`${subject.name} ${label}: ${resStr}.`);
      if (!subject.visibility.hidden) {
        bag.publicSummaries.push(`${subject.name} ${label}: ${resStr}.`);
      }
      bag.data.total = roll.total;
      if (passed !== undefined) bag.data.passed = passed;
      return null;
    }

    case 'combat:roll_secret_check': {
      // Strictly GM / AI-GM only! Evaluates real PC stats or passives and logs ONLY to GM visibility.
      let bonus = cmd.bonus ?? 0;
      let passiveTarget: number | undefined;
      let subjectName = 'GM';

      const hero = cmd.heroId && draft.party[cmd.heroId] ? (current(draft.party[cmd.heroId]!) as Character) : undefined;
      const combatant =
        cmd.combatantId && draft.encounter?.combatants[cmd.combatantId]
          ? (current(draft.encounter.combatants[cmd.combatantId]!) as Combatant)
          : undefined;

      if (hero) {
        const d = derive(hero);
        subjectName = hero.identity.name;
        if (cmd.passiveKind) {
          passiveTarget = d.passives[cmd.passiveKind].total;
        }
        if (cmd.bonus === undefined) {
          if (cmd.skill) bonus = d.skills[cmd.skill].bonus.total;
          else if (cmd.ability) bonus = d.abilities[cmd.ability].mod;
        }
      } else if (combatant) {
        subjectName = combatant.name;
        if (cmd.passiveKind) {
          passiveTarget = combatant.passives[cmd.passiveKind].total;
        }
        if (cmd.bonus === undefined) {
          if (cmd.skill) bonus = combatant.skills[cmd.skill].total;
          else if (cmd.ability) bonus = combatant.abilities[cmd.ability].mod;
        }
      }

      const roll = rollCombatantD20(bonus, cmd.mode ?? 'normal', bag.rng);
      const targetNum = cmd.dc ?? passiveTarget;
      const margin = targetNum !== undefined ? roll.total - targetNum : undefined;
      const passed = targetNum !== undefined ? roll.total >= targetNum : undefined;
      const label = cmd.label ?? `Secret ${cmd.skill ?? cmd.ability ?? 'Check'} (${subjectName})`;

      const entryId = bag.nextId('chr');
      draft.chronicle.push({
        id: entryId,
        at: bag.now,
        kind: 'secret_roll',
        visibility: 'gm',
        speaker: 'GM (Secret)',
        ...(combatant ? { combatantId: combatant.id } : {}),
        text: `${label}: rolled ${roll.total} (d20=${roll.kept} ${signed(bonus)})${targetNum !== undefined ? ` vs ${targetNum} (${passed ? 'PASS' : 'FAIL'}, margin ${signed(margin!)})` : ''}.`,
      });

      bag.visibility = mergeVisibility(bag.visibility, 'gm');
      bag.events.push({
        kind: 'combat:secret_check',
        visibility: 'gm',
        ...(combatant ? { combatantId: combatant.id } : {}),
        ...(cmd.heroId ? { heroId: cmd.heroId } : {}),
        label,
        d20s: roll.rolls,
        bonus,
        total: roll.total,
        ...(cmd.dc !== undefined ? { dc: cmd.dc } : {}),
        ...(passiveTarget !== undefined ? { passiveTarget } : {}),
        ...(margin !== undefined ? { margin } : {}),
        ...(passed !== undefined ? { passed } : {}),
      });
      bag.summaries.push(`Secret check "${label}": ${roll.total}.`);
      bag.data = {
        ...bag.data,
        total: roll.total,
        rolls: roll.rolls,
        bonus,
        ...(cmd.dc !== undefined ? { dc: cmd.dc } : {}),
        ...(passiveTarget !== undefined ? { passiveTarget } : {}),
        ...(margin !== undefined ? { margin } : {}),
        ...(passed !== undefined ? { passed } : {}),
      };
      return null;
    }

    case 'combatant:mutate': {
      if (!draft.encounter) return 'No active encounter.';
      if (typeof cmd.combatantId !== 'string') {
        return 'combatant:mutate requires combatantId.';
      }
      if (cmd.addConditions !== undefined && !Array.isArray(cmd.addConditions)) {
        return 'combatant:mutate addConditions must be an array.';
      }
      if (cmd.removeConditions !== undefined && !Array.isArray(cmd.removeConditions)) {
        return 'combatant:mutate removeConditions must be an array.';
      }
      if (
        cmd.damage !== undefined &&
        cmd.damage !== null &&
        (typeof cmd.damage !== 'object' || Array.isArray(cmd.damage) || typeof cmd.damage.amount !== 'number')
      ) {
        return 'combatant:mutate damage must be an object with numeric amount.';
      }
      if (
        cmd.slotAdjust !== undefined &&
        (typeof cmd.slotAdjust !== 'object' ||
          cmd.slotAdjust === null ||
          typeof cmd.slotAdjust.level !== 'number' ||
          typeof cmd.slotAdjust.delta !== 'number')
      ) {
        return 'combatant:mutate slotAdjust must be { level, delta }.';
      }
      if (
        cmd.concentration !== undefined &&
        cmd.concentration !== null &&
        (typeof cmd.concentration !== 'object' ||
          typeof cmd.concentration.spellId !== 'string' ||
          typeof cmd.concentration.spellName !== 'string')
      ) {
        return 'combatant:mutate concentration must be null or { spellId, spellName }.';
      }
      const rawBefore = draft.encounter.combatants[cmd.combatantId];
      if (!rawBefore) return `Combatant "${cmd.combatantId}" not found.`;
      let c = current(rawBefore) as Combatant;
      const vis: 'party' | 'gm' = c.visibility.hidden ? 'gm' : 'party';

      if (cmd.setMaxHp !== undefined) {
        c = { ...c, maxHp: Math.max(1, Math.floor(cmd.setMaxHp)), hp: Math.min(c.hp, Math.max(1, Math.floor(cmd.setMaxHp))) };
      }
      if (cmd.setHp !== undefined) {
        const effMax = effectiveMaxHp(c);
        c = { ...c, hp: Math.max(0, Math.min(effMax, Math.floor(cmd.setHp))) };
      }
      if (cmd.tempHp !== undefined) {
        c = setCombatantTempHp(c, cmd.tempHp, { replace: cmd.replaceTempHp });
      }
      if (cmd.cover !== undefined) {
        c = setCombatantCover(c, cmd.cover);
      }
      if (cmd.exhaustion !== undefined) {
        c = setCombatantExhaustion(c, cmd.exhaustion);
      }
      if (cmd.addConditions && cmd.addConditions.length > 0) {
        const nextConds = [...c.conditions];
        for (const cond of cmd.addConditions) {
          if (c.conditionImmunities.includes(cond) && !cmd.allowOverride) {
            bag.warnings.push({ code: 'condition-immunity', text: `${c.name} is immune to ${cond}.`, severity: 'warning' });
          } else if (!nextConds.includes(cond)) {
            nextConds.push(cond);
          }
        }
        c = { ...c, conditions: nextConds };
      }
      if (cmd.removeConditions && cmd.removeConditions.length > 0) {
        const rm = new Set(cmd.removeConditions);
        c = { ...c, conditions: c.conditions.filter((id) => !rm.has(id)) };
      }
      if (cmd.concentration !== undefined) {
        if (cmd.concentration === null) {
          draft.encounter.combatants[c.id] = c as Draft<Combatant>;
          const broken = breakConcentration(current(draft.encounter) as NonNullable<Campaign['encounter']>, c.id);
          applyEncounterUpdate(draft, broken.encounter);
          c = broken.encounter.combatants[c.id]!;
        } else {
          c = { ...c, concentration: { spellId: cmd.concentration.spellId, spellName: cmd.concentration.spellName, pendingSave: null } };
        }
      }
      if (cmd.slotAdjust && c.spellcasting) {
        const key = String(cmd.slotAdjust.level);
        const slot = c.spellcasting.slots[key];
        if (slot) {
          const rawNext = slot.cur + cmd.slotAdjust.delta;
          if (rawNext < 0 || rawNext > slot.max) {
            bag.warnings.push({
              code: 'slot-adjust-clamped',
              text: `${c.name} level ${key} spell slot adjustment (${cmd.slotAdjust.delta}) clamped to ${Math.max(0, Math.min(slot.max, rawNext))}/${slot.max}${cmd.allowOverride ? ' (override)' : ''}.`,
              severity: 'warning',
            });
          }
          c = {
            ...c,
            spellcasting: {
              ...c.spellcasting,
              slots: {
                ...c.spellcasting.slots,
                [key]: { cur: Math.max(0, Math.min(slot.max, rawNext)), max: slot.max },
              },
            },
          };
        }
      }
      if (cmd.spendRecharge) {
        c = {
          ...c,
          actions: c.actions.map((a) =>
            a.id === cmd.spendRecharge && a.recharge ? { ...a, recharge: { ...a.recharge, ready: false } } : a,
          ),
        };
      }
      if (cmd.restoreRecharge) {
        c = {
          ...c,
          actions: c.actions.map((a) =>
            a.id === cmd.restoreRecharge && a.recharge ? { ...a, recharge: { ...a.recharge, ready: true } } : a,
          ),
        };
      }
      if (cmd.gmNotes !== undefined) {
        if (cmd.gmNotes === null) {
          const copy = { ...c };
          delete copy.gmNotes;
          c = copy;
        } else {
          c = { ...c, gmNotes: cmd.gmNotes };
        }
      }
      if (cmd.rest === 'short') {
        c = applyShortRestToCombatant(c);
      } else if (cmd.rest === 'long') {
        c = applyLongRestToCombatant(c);
      }

      if (cmd.damage) {
        draft.encounter.combatants[c.id] = c as Draft<Combatant>;
        const applied = applyAttackDamageInDraft(draft, bag, c.id, cmd.damage, { emitDamageEvent: true });
        if (applied) {
          c = applied.dmgRes.combatant;
        }
      }

      if (cmd.heal !== undefined) {
        const healRes = applyHealingToCombatant(c, cmd.heal, {
          allowOverride: cmd.allowOverride,
          healingKeepsDeathSavePips: draft.settings.healingKeepsDeathSavePips ?? false,
        });
        c = healRes.combatant;
        bag.warnings.push(...healRes.warnings);
        if (healRes.healed > 0) {
          bag.events.push({
            kind: 'combat:heal',
            visibility: vis,
            targetId: c.id,
            targetName: c.name,
            healed: healRes.healed,
            revivedFromZero: healRes.revivedFromZero,
            vfxSignature: 'heal',
          });
        }
      }

      draft.encounter.combatants[c.id] = c as Draft<Combatant>;

      if (cmd.spendLegendary) {
        const leg = spendLegendaryAction(
          current(draft.encounter) as NonNullable<Campaign['encounter']>,
          c.id,
          cmd.spendLegendary,
          { allowOverride: cmd.allowOverride },
        );
        if (!leg.ok) return leg.error ?? 'Failed to spend legendary action.';
        applyEncounterUpdate(draft, leg.encounter);
        c = leg.encounter.combatants[c.id]!;
      }

      syncCombatantToHero(draft, c);
      if (cmd.allowOverride && !bag.warnings.some((w) => w.severity === 'warning')) {
        bag.warnings.push({
          code: 'gm-combatant-override',
          text: `GM rule override applied to ${c.name}.`,
          severity: 'warning',
        });
      }
      const mutVis: ChronicleVisibility = cmd.gmNotes !== undefined && !cmd.damage && cmd.heal === undefined ? 'gm' : vis;
      bag.visibility = mergeVisibility(bag.visibility, mutVis);
      bag.summaries.push(`Updated combatant ${c.name} (HP ${c.hp}/${effectiveMaxHp(c)}).`);
      if (mutVis === 'party') {
        bag.publicSummaries.push(`${c.name} status updated.`);
      }
      return null;
    }

    case 'prompt:push': {
      if (!cmd.prompt || typeof cmd.prompt !== 'object' || typeof cmd.prompt.kind !== 'string' || typeof cmd.prompt.title !== 'string') {
        return 'prompt:push requires a valid prompt object.';
      }
      const promptId = cmd.prompt.id ?? bag.nextId('prm');
      const fullPrompt = {
        ...cmd.prompt,
        id: promptId,
        createdAt: bag.now,
        status: 'open' as const,
        targetHeroIds: Array.isArray(cmd.prompt.targetHeroIds) ? cmd.prompt.targetHeroIds : [],
        targetCombatantIds: Array.isArray(cmd.prompt.targetCombatantIds) ? cmd.prompt.targetCombatantIds : [],
        eligibleReactions: Array.isArray(cmd.prompt.eligibleReactions) ? cmd.prompt.eligibleReactions : [],
        responses: [],
      } as TablePrompt;
      draft.pendingPrompts.push(fullPrompt as Draft<TablePrompt>);
      if (fullPrompt.visibility === 'gm') {
        bag.visibility = mergeVisibility(bag.visibility, 'gm');
      } else if (fullPrompt.privateToTargets) {
        bag.visibility = mergeVisibility(bag.visibility, 'whisper');
        bag.recipientHeroIds = mergeRecipients(bag.recipientHeroIds, fullPrompt.targetHeroIds);
      } else {
        bag.visibility = mergeVisibility(bag.visibility, 'party');
        bag.publicSummaries.push(`Prompt: ${fullPrompt.title}`);
      }
      bag.events.push({
        kind: 'prompt:pushed',
        visibility: fullPrompt.visibility,
        promptId,
        promptKind: fullPrompt.kind,
        title: fullPrompt.title,
        targetHeroIds: [...fullPrompt.targetHeroIds],
        reactionCount: fullPrompt.eligibleReactions.length,
        ...(fullPrompt.privateToTargets ? { privateToTargets: true } : {}),
        ...(fullPrompt.kind === 'incoming_attack'
          ? { attackerId: fullPrompt.attackerId, attackerName: fullPrompt.attackerName }
          : {}),
        ...(fullPrompt.kind === 'concentration_save' ? { combatantId: fullPrompt.combatantId } : {}),
      });
      bag.summaries.push(`Pushed prompt "${fullPrompt.title}".`);
      bag.data.promptId = promptId;
      return null;
    }

    case 'prompt:dismiss': {
      const p = draft.pendingPrompts.find((x) => x.id === cmd.promptId);
      if (!p) return `Prompt "${cmd.promptId}" not found.`;
      p.status = 'dismissed';
      if (p.visibility === 'gm') {
        bag.visibility = mergeVisibility(bag.visibility, 'gm');
      } else if (p.privateToTargets) {
        bag.visibility = mergeVisibility(bag.visibility, 'whisper');
        bag.recipientHeroIds = mergeRecipients(bag.recipientHeroIds, p.targetHeroIds);
      } else {
        bag.visibility = mergeVisibility(bag.visibility, 'party');
        bag.publicSummaries.push('Prompt dismissed.');
      }
      bag.summaries.push(`Dismissed prompt "${p.title}".`);
      return null;
    }

    case 'prompt:respond': {
      if (typeof cmd.promptId !== 'string' || typeof cmd.responderHeroId !== 'string') {
        return 'prompt:respond requires promptId and responderHeroId.';
      }
      const p = draft.pendingPrompts.find((x) => x.id === cmd.promptId);
      if (!p) return `Prompt "${cmd.promptId}" not found.`;
      if (p.status !== 'open') return `Prompt "${cmd.promptId}" is already ${p.status}.`;

      const enc = draft.encounter ? (current(draft.encounter) as NonNullable<Campaign['encounter']>) : null;
      const responderCombatant = enc
        ? Object.values(enc.combatants).find((c) => isCombatantOwnedByHero(c, cmd.responderHeroId))
        : undefined;
      let gmVerdict = 'Responded.';
      let publicVerdict = 'Responded.';
      let vfxSignature: CombatVfxSignature | undefined;
      let rollTotal: number | undefined;
      let d20s: number[] | undefined;

      if (p.kind === 'incoming_attack') {
        const target = enc?.combatants[p.targetId];
        const attackerHidden =
          p.attackerId !== null && enc?.combatants[p.attackerId]?.visibility.hidden === true;
        const publicAttackerName = attackerHidden ? 'Unseen Attacker' : p.attackerName;
        const attackDmgBase = {
          amount: p.pendingDamage,
          damageType: p.damageType,
          isMagical: p.isMagical,
          isSilvered: p.isSilvered,
          isAdamantine: p.isAdamantine,
          isCrit: p.isCrit,
          isMeleeWithin5ft: p.attackKind === 'melee',
        };

        if (cmd.action === 'reaction') {
          if (!cmd.reactionId || !responderCombatant || !draft.encounter) {
            return 'Reaction response requires a valid reactionId and active responder combatant.';
          }

          const candidate = p.eligibleReactions.find(
            (r) => r.combatantId === responderCombatant.id && r.reactionId === cmd.reactionId,
          );
          const gmOverride = Boolean(cmd.allowOverride) && bag.actor.role !== 'player';
          const overrideAllowed =
            Boolean(cmd.allowOverride) &&
            (bag.actor.role !== 'player' || draft.settings.allowPlayerOverrides);

          if (!candidate) {
            if (!gmOverride) {
              return `${responderCombatant.name} is not eligible to use reaction "${cmd.reactionId}" on this prompt.`;
            }
            bag.warnings.push({
              code: 'reaction-override',
              text: `GM override allowed ${responderCombatant.name} to use reaction "${cmd.reactionId}".`,
              severity: 'warning',
            });
          } else if (!candidate.eligible) {
            if (!overrideAllowed) {
              return (
                candidate.warnings[0]?.text ??
                `${responderCombatant.name} cannot use reaction "${cmd.reactionId}" right now.`
              );
            }
            bag.warnings.push(...candidate.warnings);
          }

          const rDraft = draft.encounter.combatants[responderCombatant.id];
          if (rDraft) {
            if (rDraft.economy.reactionUsed) {
              if (!overrideAllowed) {
                return `${responderCombatant.name} has already used their Reaction this round.`;
              }
              bag.warnings.push({
                code: 'reaction-already-spent',
                text: `${responderCombatant.name} used reaction "${cmd.reactionId}" despite Reaction already spent (override).`,
                severity: 'warning',
              });
            }
          }

          // Validate spell / resource availability BEFORE consuming Reaction
          if (cmd.reactionId === 'shield' || cmd.reactionId === 'absorb-elements' || cmd.reactionId === 'silvery-barbs') {
            const spellErr = consumeSpellReaction(
              draft,
              responderCombatant.id,
              cmd.reactionId,
              1,
              cmd.slotLevel,
              overrideAllowed,
              bag,
            );
            if (spellErr) return spellErr;
          } else if (cmd.reactionId === 'counterspell') {
            const spellErr = consumeSpellReaction(
              draft,
              responderCombatant.id,
              'counterspell',
              3,
              cmd.slotLevel,
              overrideAllowed,
              bag,
            );
            if (spellErr) return spellErr;
          } else if (cmd.reactionId === 'cutting-words') {
            const inspCheck = draft.encounter.combatants[responderCombatant.id]?.resources.find(
              (r) => /bardic.?inspiration/i.test(r.id) || /bardic inspiration/i.test(r.name),
            );
            if (inspCheck && inspCheck.cur <= 0) {
              if (!overrideAllowed) {
                return `${responderCombatant.name} has no Bardic Inspiration remaining for Cutting Words.`;
              }
              bag.warnings.push({
                code: 'reaction-no-inspiration',
                text: `${responderCombatant.name} used Cutting Words with 0 Bardic Inspiration (override).`,
                severity: 'warning',
              });
            }
          }

          const rDraftAfterSpell = draft.encounter.combatants[responderCombatant.id];
          if (rDraftAfterSpell) {
            rDraftAfterSpell.economy.reactionUsed = true;
            syncCombatantToHero(draft, current(rDraftAfterSpell) as Combatant);
          }

          switch (cmd.reactionId) {
            case 'shield': {
              const encNow = current(draft.encounter) as NonNullable<Campaign['encounter']>;
              const added = addEncounterTimedEffect(encNow, {
                id: bag.nextId('eff'),
                name: 'Shield (+5 AC)',
                sourceId: responderCombatant.id,
                sourceName: responderCombatant.name,
                targetId: responderCombatant.id,
                visibility: 'party',
                acBonus: 5,
                expiryTrigger: 'start_of_source_turn',
                remainingRounds: 1,
                appliedRound: encNow.round,
                appliedTurnIndex: encNow.turnIndex,
                tooltipId: 'shield-spell',
              });
              applyEncounterUpdate(draft, added.encounter);
              const targetNow = added.encounter.combatants[p.targetId]!;
              const newAc = effectiveAc(targetNow, activeEffectAcBonus(added.encounter.timedEffects, targetNow.id)).total;
              vfxSignature = 'shield';
              if (p.isMagicMissile) {
                gmVerdict = `SHIELD · BLOCKED MAGIC MISSILE (0 dmg · AC ${newAc})`;
                p.applied = true;
              } else if (!p.isCrit && p.attackRoll < newAc) {
                gmVerdict = `SHIELD (+5 AC -> ${newAc}) · MISS! (vs ${p.attackRoll})`;
                p.applied = true;
              } else {
                gmVerdict = `SHIELD (+5 AC -> ${newAc}) · Attack (${p.attackRoll}) still hits!`;
                applyAttackDamageInDraft(draft, bag, targetNow.id, attackDmgBase, { emitDamageEvent: true });
                p.applied = true;
              }
              publicVerdict = gmVerdict;
              p.status = 'resolved';
              break;
            }

            case 'uncanny-dodge': {
              if (target) {
                const applied = applyAttackDamageInDraft(
                  draft,
                  bag,
                  target.id,
                  { ...attackDmgBase, uncannyDodgeHalve: true },
                  { emitDamageEvent: true },
                );
                const finalDmg = applied?.dmgRes.finalDamage ?? 0;
                p.applied = true;
                p.status = 'resolved';
                vfxSignature = 'shield';
                gmVerdict = `UNCANNY DODGE · Halved damage (${p.pendingDamage} -> ${finalDmg} ${p.damageType})`;
                publicVerdict = gmVerdict;
              }
              break;
            }

            case 'absorb-elements': {
              const encNow = current(draft.encounter) as NonNullable<Campaign['encounter']>;
              const added = addEncounterTimedEffect(encNow, {
                id: bag.nextId('eff'),
                name: `Absorb Elements (${p.damageType})`,
                sourceId: responderCombatant.id,
                sourceName: responderCombatant.name,
                targetId: responderCombatant.id,
                visibility: 'party',
                resistance: p.damageType,
                expiryTrigger: 'start_of_source_turn',
                remainingRounds: 1,
                appliedRound: encNow.round,
                appliedTurnIndex: encNow.turnIndex,
                tooltipId: 'absorb-elements',
              });
              applyEncounterUpdate(draft, added.encounter);
              if (target) {
                // `applyAttackDamageInDraft` automatically applies active timed resistances (Absorb Elements)
                // without polluting permanent `combatant.damageResistances`!
                const applied = applyAttackDamageInDraft(draft, bag, target.id, attackDmgBase, {
                  emitDamageEvent: true,
                });
                const finalDmg = applied?.dmgRes.finalDamage ?? 0;
                p.applied = true;
                p.status = 'resolved';
                vfxSignature = 'arcane';
                gmVerdict = `ABSORB ELEMENTS · Resisted ${p.damageType} (${p.pendingDamage} -> ${finalDmg}) + 1d6 next melee`;
                publicVerdict = gmVerdict;
              }
              break;
            }

            case 'silvery-barbs': {
              const reroll = rollDie(bag.rng, 20);
              const attacker = p.attackerId ? enc?.combatants[p.attackerId] : undefined;
              const bonus =
                p.toHitBonus ?? attacker?.actions.find((a) => a.name === p.attackName)?.toHit?.total ?? 4;
              const lowerTotal = Math.min(p.attackRoll, reroll + bonus);
              const encNow = current(draft.encounter) as NonNullable<Campaign['encounter']>;
              const targetNow = encNow.combatants[p.targetId];
              const targetAc = targetNow
                ? effectiveAc(targetNow, activeEffectAcBonus(encNow.timedEffects, targetNow.id)).total
                : 15;
              const flippedToMiss = reroll === 1 || lowerTotal < targetAc;
              vfxSignature = 'arcane';
              if (flippedToMiss) {
                gmVerdict = `SILVERY BARBS · Forced reroll ${lowerTotal} vs AC ${targetAc} -> MISS! Ally gains Advantage.`;
                p.applied = true;
              } else {
                gmVerdict = `SILVERY BARBS · Reroll ${lowerTotal} still hits AC ${targetAc}; ally still gains Advantage.`;
                if (targetNow) {
                  applyAttackDamageInDraft(
                    draft,
                    bag,
                    targetNow.id,
                    { ...attackDmgBase, isCrit: reroll >= (attacker?.critOn ?? 20) },
                    { emitDamageEvent: true },
                  );
                }
                p.applied = true;
              }
              publicVerdict = gmVerdict;
              p.status = 'resolved';
              break;
            }

            case 'cutting-words': {
              const insp = draft.encounter.combatants[responderCombatant.id]?.resources.find(
                (r) => /bardic.?inspiration/i.test(r.id) || /bardic inspiration/i.test(r.name),
              );
              const dieSides = insp?.die ?? 8;
              if (insp && insp.cur > 0) insp.cur -= 1;
              const penalty = rollDie(bag.rng, dieSides);
              const reducedRoll = p.attackRoll - penalty;
              const encNow = current(draft.encounter) as NonNullable<Campaign['encounter']>;
              const targetNow = encNow.combatants[p.targetId];
              const targetAc = targetNow
                ? effectiveAc(targetNow, activeEffectAcBonus(encNow.timedEffects, targetNow.id)).total
                : 15;
              vfxSignature = 'psychic';
              if (!p.isCrit && reducedRoll < targetAc) {
                gmVerdict = `CUTTING WORDS (-${penalty}) · ${p.attackRoll} -> ${reducedRoll} vs AC ${targetAc} -> MISS!`;
                p.applied = true;
              } else {
                gmVerdict = `CUTTING WORDS (-${penalty}) · ${reducedRoll} still meets AC ${targetAc}.`;
                if (targetNow) {
                  applyAttackDamageInDraft(draft, bag, targetNow.id, attackDmgBase, { emitDamageEvent: true });
                }
                p.applied = true;
              }
              publicVerdict = gmVerdict;
              p.status = 'resolved';
              break;
            }

            case 'deflect-missiles': {
              const monkLv = draft.party[cmd.responderHeroId]?.classes?.find((cl) => cl.id === 'monk')?.level ?? 3;
              const reduction = rollDie(bag.rng, 10) + responderCombatant.abilities.DEX.mod + monkLv;
              if (target) {
                const applied = applyAttackDamageInDraft(
                  draft,
                  bag,
                  target.id,
                  { ...attackDmgBase, flatReduction: reduction },
                  { emitDamageEvent: true },
                );
                const finalDmg = applied?.dmgRes.finalDamage ?? 0;
                p.applied = true;
                p.status = 'resolved';
                vfxSignature = 'shield';
                gmVerdict = `DEFLECT MISSILES (-${reduction}) · Took ${finalDmg} damage${finalDmg === 0 ? ' (CAUGHT!)' : ''}.`;
                publicVerdict = gmVerdict;
              }
              break;
            }

            case 'protection': {
              const reroll = rollDie(bag.rng, 20);
              const attacker = p.attackerId ? enc?.combatants[p.attackerId] : undefined;
              const bonus =
                p.toHitBonus ?? attacker?.actions.find((a) => a.name === p.attackName)?.toHit?.total ?? 4;
              const lowerTotal = Math.min(p.attackRoll, reroll + bonus);
              const encNow = current(draft.encounter) as NonNullable<Campaign['encounter']>;
              const targetNow = encNow.combatants[p.targetId];
              const targetAc = targetNow
                ? effectiveAc(targetNow, activeEffectAcBonus(encNow.timedEffects, targetNow.id)).total
                : 15;
              vfxSignature = 'shield';
              if (reroll === 1 || lowerTotal < targetAc) {
                gmVerdict = `PROTECTION · Imposed Disadvantage (${lowerTotal} vs AC ${targetAc}) -> MISS!`;
                p.applied = true;
              } else {
                gmVerdict = `PROTECTION · Disadvantage roll ${lowerTotal} still hits AC ${targetAc}.`;
                if (targetNow) {
                  applyAttackDamageInDraft(
                    draft,
                    bag,
                    targetNow.id,
                    { ...attackDmgBase, isCrit: reroll >= (attacker?.critOn ?? 20) },
                    { emitDamageEvent: true },
                  );
                }
                p.applied = true;
              }
              publicVerdict = gmVerdict;
              p.status = 'resolved';
              break;
            }

            case 'sentinel': {
              vfxSignature = 'melee';
              if (p.attackerId && draft.encounter.combatants[p.attackerId]) {
                const counterErr = executeCommandInDraft(
                  draft,
                  {
                    type: 'combat:resolve_attack',
                    attackerId: responderCombatant.id,
                    targetId: p.attackerId,
                    attackKind: 'melee',
                  },
                  bag,
                );
                gmVerdict = counterErr
                  ? `SENTINEL counter-attack failed: ${counterErr}`
                  : `SENTINEL · ${responderCombatant.name} struck back at ${p.attackerName}!`;
                publicVerdict = counterErr
                  ? `SENTINEL counter-attack failed: ${counterErr}`
                  : `SENTINEL · ${responderCombatant.name} struck back at ${publicAttackerName}!`;
              } else {
                gmVerdict = `SENTINEL triggered by ${responderCombatant.name}.`;
                publicVerdict = gmVerdict;
              }
              if (!p.applied && target) {
                applyAttackDamageInDraft(draft, bag, target.id, attackDmgBase, { emitDamageEvent: true });
                p.applied = true;
              }
              p.status = 'resolved';
              break;
            }

            case 'counterspell': {
              vfxSignature = 'arcane';
              gmVerdict = `COUNTERSPELL · ${responderCombatant.name} interrupted the cast!`;
              publicVerdict = gmVerdict;
              p.applied = true;
              p.status = 'resolved';
              break;
            }
          }
        } else if (cmd.action === 'pass') {
          if (!p.applied && target && draft.encounter) {
            const applied = applyAttackDamageInDraft(draft, bag, target.id, attackDmgBase, {
              emitDamageEvent: true,
            });
            const finalDmg = applied?.dmgRes.finalDamage ?? 0;
            p.applied = true;
            gmVerdict = `No reaction taken; ${target.name} took ${finalDmg} ${p.damageType} damage.`;
            publicVerdict = gmVerdict;
          } else {
            gmVerdict = 'Passed on reaction.';
            publicVerdict = gmVerdict;
          }
          p.status = 'resolved';
        }
      } else if (p.kind === 'concentration_save') {
        if (responderCombatant && draft.encounter) {
          const hero = draft.party[cmd.responderHeroId] ? (current(draft.party[cmd.responderHeroId]!) as Character) : undefined;
          let mode: D20Mode = cmd.mode ?? 'normal';
          if (hero && mode === 'normal' && derive(hero).concentrationSave.roll.mode === 'advantage') {
            mode = 'advantage';
          }
          const roll = rollCombatantD20(effectiveSave(responderCombatant, 'CON').total, mode, bag.rng);
          rollTotal = roll.total;
          d20s = roll.rolls;
          const passed = roll.total >= p.dc;
          if (!passed) {
            const broken = breakConcentration(
              current(draft.encounter) as NonNullable<Campaign['encounter']>,
              p.combatantId,
            );
            applyEncounterUpdate(draft, broken.encounter);
            const updated = broken.encounter.combatants[p.combatantId];
            if (updated) syncCombatantToHero(draft, updated);
            gmVerdict = `CON Save ${roll.total} vs DC ${p.dc} -> FAILED! Concentration on ${p.spellName} broken.`;
          } else {
            const cDraft = draft.encounter.combatants[p.combatantId];
            if (cDraft?.concentration) {
              cDraft.concentration.pendingSave = null;
              syncCombatantToHero(draft, current(cDraft) as Combatant);
            }
            gmVerdict = `CON Save ${roll.total} vs DC ${p.dc} -> MAINTAINED ${p.spellName}!`;
          }
          publicVerdict = gmVerdict;
          p.status = 'resolved';
        }
      } else if (p.kind === 'saving_throw' || p.kind === 'skill_check') {
        const hero = draft.party[cmd.responderHeroId] ? (current(draft.party[cmd.responderHeroId]!) as Character) : undefined;
        let bonus = 0;
        if (responderCombatant) {
          bonus =
            p.kind === 'saving_throw'
              ? effectiveSave(responderCombatant, p.ability).total
              : p.skill
                ? responderCombatant.skills[p.skill].total
                : responderCombatant.abilities[p.ability].mod;
        } else if (hero) {
          const d = derive(hero);
          bonus =
            p.kind === 'saving_throw'
              ? d.saves[p.ability].bonus.total
              : p.skill
                ? d.skills[p.skill].bonus.total
                : d.abilities[p.ability].mod;
        }
        const roll = rollCombatantD20(bonus, cmd.mode ?? 'normal', bag.rng);
        rollTotal = roll.total;
        d20s = roll.rolls;
        if (p.dc !== undefined) {
          const outcome = roll.total >= p.dc ? 'SUCCESS' : 'FAIL';
          gmVerdict = `Rolled ${roll.total} vs DC ${p.dc} (${outcome})`;
          publicVerdict = p.dcVisible === false ? `Rolled ${roll.total} (${outcome})` : gmVerdict;
        } else {
          gmVerdict = `Rolled ${roll.total}`;
          publicVerdict = gmVerdict;
        }
        p.status = 'resolved';
      } else if (p.kind === 'choice') {
        const opt = p.options.find((o) => o.id === cmd.choiceId);
        gmVerdict = opt ? `Chose: ${opt.label}` : `Chose: ${cmd.choiceId ?? 'option'}`;
        publicVerdict = gmVerdict;
        p.status = 'resolved';
      }

      p.responses.push({
        id: bag.nextId('rsp'),
        at: bag.now,
        heroId: cmd.responderHeroId,
        ...(responderCombatant ? { combatantId: responderCombatant.id } : {}),
        action: cmd.action,
        ...(cmd.reactionId ? { reactionId: cmd.reactionId } : {}),
        ...(cmd.slotLevel !== undefined ? { slotLevel: cmd.slotLevel } : {}),
        ...(rollTotal !== undefined ? { rollTotal } : {}),
        ...(d20s ? { d20s } : {}),
        ...(cmd.choiceId ? { choiceId: cmd.choiceId } : {}),
        verdict: publicVerdict,
        ...(cmd.note ? { note: cmd.note } : {}),
      });

      if (p.visibility === 'gm') {
        bag.visibility = mergeVisibility(bag.visibility, 'gm');
      } else if (p.privateToTargets) {
        bag.visibility = mergeVisibility(bag.visibility, 'whisper');
        bag.recipientHeroIds = mergeRecipients(bag.recipientHeroIds, p.targetHeroIds);
      } else {
        bag.visibility = mergeVisibility(bag.visibility, 'party');
        bag.publicSummaries.push(publicVerdict);
      }

      bag.events.push({
        kind: 'prompt:resolved',
        visibility: p.visibility,
        promptId: p.id,
        responderHeroId: cmd.responderHeroId,
        ...(cmd.reactionId ? { reactionId: cmd.reactionId } : {}),
        verdict: publicVerdict,
        ...(vfxSignature ? { vfxSignature } : {}),
        ...(p.privateToTargets ? { privateToTargets: true, targetHeroIds: [...p.targetHeroIds] } : {}),
      });
      bag.summaries.push(gmVerdict);
      return null;
    }

    case 'scene:create': {
      if (!cmd.scene || typeof cmd.scene !== 'object' || typeof cmd.scene.id !== 'string') {
        return 'scene:create requires a valid scene object with id.';
      }
      draft.scenes[cmd.scene.id] = JSON.parse(JSON.stringify(cmd.scene));
      if (cmd.setActive) {
        draft.activeSceneId = cmd.scene.id;
        bag.events.push({
          kind: 'cinema:scene',
          visibility: cmd.scene.visibility,
          sceneId: cmd.scene.id,
          title: cmd.scene.title,
          ...(cmd.scene.subtitle ? { subtitle: cmd.scene.subtitle } : {}),
          mood: cmd.scene.mood,
          lightingTemp: cmd.scene.lightingTemp,
          ambientHint: cmd.scene.ambientHint ?? null,
        });
      }
      bag.visibility = mergeVisibility(bag.visibility, cmd.scene.visibility);
      bag.summaries.push(`Created scene "${cmd.scene.title}".`);
      if (cmd.scene.visibility === 'party') {
        bag.publicSummaries.push(`Scene: ${cmd.scene.title}`);
      }
      return null;
    }

    case 'scene:set_active': {
      const scene = draft.scenes[cmd.sceneId];
      if (!scene) return `Scene "${cmd.sceneId}" not found.`;
      draft.activeSceneId = cmd.sceneId;
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.events.push({
        kind: 'cinema:scene',
        visibility: 'party',
        sceneId: scene.id,
        title: scene.title,
        ...(scene.subtitle ? { subtitle: scene.subtitle } : {}),
        mood: scene.mood,
        lightingTemp: scene.lightingTemp,
        ambientHint: scene.ambientHint ?? null,
      });
      draft.chronicle.push({
        id: bag.nextId('chr'),
        at: bag.now,
        kind: 'scene_shift',
        visibility: 'party',
        speaker: scene.title,
        text: scene.description,
      });
      bag.summaries.push(`Activated scene "${scene.title}".`);
      bag.publicSummaries.push(`Scene shifted to ${scene.title}.`);
      return null;
    }

    case 'scene:update': {
      if (typeof cmd.sceneId !== 'string' || !cmd.patch || typeof cmd.patch !== 'object') {
        return 'scene:update requires sceneId and patch object.';
      }
      const scene = draft.scenes[cmd.sceneId];
      if (!scene) return `Scene "${cmd.sceneId}" not found.`;
      if (cmd.patch.title !== undefined) scene.title = cmd.patch.title;
      if (cmd.patch.subtitle !== undefined) scene.subtitle = cmd.patch.subtitle;
      if (cmd.patch.description !== undefined) scene.description = cmd.patch.description;
      if (cmd.patch.mood !== undefined) scene.mood = cmd.patch.mood;
      if (cmd.patch.lightingTemp !== undefined) scene.lightingTemp = cmd.patch.lightingTemp;
      if (cmd.patch.ambientHint !== undefined) scene.ambientHint = cmd.patch.ambientHint;
      if (cmd.patch.visibility !== undefined) scene.visibility = cmd.patch.visibility;
      if (cmd.patch.gmNotes !== undefined) scene.gmNotes = cmd.patch.gmNotes;
      const sceneVis: 'party' | 'gm' =
        scene.visibility === 'gm' && scene.id !== draft.activeSceneId ? 'gm' : 'party';
      bag.visibility = mergeVisibility(bag.visibility, sceneVis);
      bag.summaries.push(`Updated scene "${scene.title}".`);
      if (sceneVis === 'party') {
        bag.publicSummaries.push(`Scene updated: ${scene.title}.`);
      }
      return null;
    }

    case 'spatial:set_mode': {
      if (cmd.mode !== 'theater' && cmd.mode !== 'zones' && cmd.mode !== 'grid') {
        return `Invalid spatial mode "${String((cmd as { mode?: unknown }).mode)}".`;
      }
      const scene = draft.scenes[cmd.sceneId ?? draft.activeSceneId];
      if (!scene) return 'Target scene not found.';
      const switched = switchSpatialMode(current(scene.spatial), cmd.mode);
      scene.spatial = JSON.parse(JSON.stringify(switched)) as Draft<typeof switched>;
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Switched spatial mode to "${cmd.mode}".`);
      bag.publicSummaries.push(`Stage mode switched to ${cmd.mode}.`);
      return null;
    }

    case 'spatial:upsert_zone': {
      if (!cmd.zone || typeof cmd.zone !== 'object' || typeof cmd.zone.id !== 'string') {
        return 'spatial:upsert_zone requires a valid zone object with id.';
      }
      const scene = draft.scenes[cmd.sceneId ?? draft.activeSceneId];
      if (!scene) return 'Target scene not found.';
      const nextSp = addSpatialZone(current(scene.spatial), cmd.zone);
      scene.spatial = JSON.parse(JSON.stringify(nextSp)) as Draft<typeof nextSp>;
      bag.visibility = mergeVisibility(bag.visibility, cmd.zone.visibility);
      bag.summaries.push(`Upserted zone "${cmd.zone.name}".`);
      if (cmd.zone.visibility === 'party') {
        bag.publicSummaries.push(`Zone updated: ${cmd.zone.name}.`);
      }
      return null;
    }

    case 'spatial:remove_zone': {
      const scene = draft.scenes[cmd.sceneId ?? draft.activeSceneId];
      if (!scene) return 'Target scene not found.';
      const nextSp = removeSpatialZone(current(scene.spatial), cmd.zoneId);
      scene.spatial = JSON.parse(JSON.stringify(nextSp)) as Draft<typeof nextSp>;
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Removed zone "${cmd.zoneId}".`);
      bag.publicSummaries.push('Stage zone removed.');
      return null;
    }

    case 'spatial:link_zones': {
      if (
        !cmd.edge ||
        typeof cmd.edge !== 'object' ||
        typeof cmd.edge.fromZoneId !== 'string' ||
        typeof cmd.edge.toZoneId !== 'string'
      ) {
        return 'spatial:link_zones requires a valid edge object.';
      }
      const scene = draft.scenes[cmd.sceneId ?? draft.activeSceneId];
      if (!scene) return 'Target scene not found.';
      const nextSp = linkSpatialZones(current(scene.spatial), cmd.edge);
      scene.spatial = JSON.parse(JSON.stringify(nextSp)) as Draft<typeof nextSp>;
      bag.visibility = mergeVisibility(bag.visibility, cmd.edge.hidden ? 'gm' : 'party');
      bag.summaries.push(`Linked zones ${cmd.edge.fromZoneId} -> ${cmd.edge.toZoneId} (${cmd.edge.kind}).`);
      if (!cmd.edge.hidden) {
        bag.publicSummaries.push('Stage route updated.');
      }
      return null;
    }

    case 'spatial:unlink_zones': {
      const scene = draft.scenes[cmd.sceneId ?? draft.activeSceneId];
      if (!scene) return 'Target scene not found.';
      const nextSp = unlinkSpatialZones(current(scene.spatial), cmd.edgeId);
      scene.spatial = JSON.parse(JSON.stringify(nextSp)) as Draft<typeof nextSp>;
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Unlinked edge "${cmd.edgeId}".`);
      bag.publicSummaries.push('Stage route removed.');
      return null;
    }

    case 'spatial:move_combatant': {
      if (
        !cmd.move ||
        typeof cmd.move !== 'object' ||
        Array.isArray(cmd.move) ||
        typeof cmd.move.kind !== 'string' ||
        typeof cmd.move.combatantId !== 'string'
      ) {
        return 'spatial:move_combatant requires a valid move object with kind and combatantId.';
      }
      const scene = draft.scenes[cmd.sceneId ?? draft.activeSceneId];
      if (!scene) return 'Target scene not found.';
      const plainCombatants = draft.encounter
        ? (current(draft.encounter.combatants) as Record<string, Combatant>)
        : undefined;
      const moveRes = applySpatialMove(current(scene.spatial), cmd.move, {
        combatants: plainCombatants,
        actorRole: bag.actor.role,
      });
      if (!moveRes.ok) return moveRes.error ?? 'Spatial movement failed.';
      scene.spatial = moveRes.spatial as Draft<typeof moveRes.spatial>;
      bag.warnings.push(...moveRes.warnings);

      // Sync cover or disengage flag to Combatant + PC Hero
      const movedC = draft.encounter?.combatants[cmd.move.combatantId];
      if (movedC) {
        if (cmd.move.kind === 'set_cover') {
          movedC.cover = cmd.move.cover;
        } else if (cmd.move.kind === 'move_to_zone' && scene.spatial.mode === 'zones') {
          const pl = scene.spatial.placements[cmd.move.combatantId];
          if (pl) movedC.cover = pl.cover;
        } else if (cmd.move.kind === 'disengage') {
          movedC.economy.disengagedThisTurn = true;
        }
        syncCombatantToHero(draft, current(movedC) as Combatant);
      }

      const destZoneHidden =
        scene.spatial.mode === 'zones' &&
        moveRes.toZoneId != null &&
        scene.spatial.zones[moveRes.toZoneId]?.visibility === 'gm';
      const isHidden = movedC?.visibility.hidden === true || destZoneHidden;
      bag.visibility = mergeVisibility(bag.visibility, isHidden ? 'gm' : 'party');
      bag.events.push({
        kind: 'spatial:moved',
        visibility: isHidden ? 'gm' : 'party',
        combatantId: cmd.move.combatantId,
        ...(moveRes.fromZoneId !== undefined ? { fromZoneId: moveRes.fromZoneId } : {}),
        ...(moveRes.toZoneId !== undefined ? { toZoneId: moveRes.toZoneId } : {}),
        ...(moveRes.fromBand !== undefined ? { fromBand: moveRes.fromBand } : {}),
        ...(moveRes.toBand !== undefined ? { toBand: moveRes.toBand } : {}),
        opportunityAttackProvokers: moveRes.opportunityAttackProvokers,
        ...(moveRes.hazardTriggered !== undefined ? { hazardTriggered: moveRes.hazardTriggered } : {}),
      });
      bag.summaries.push(`Spatial action "${cmd.move.kind}" for ${movedC?.name ?? cmd.move.combatantId}.`);
      if (!isHidden) {
        bag.publicSummaries.push(`${movedC?.name ?? cmd.move.combatantId} moved (${cmd.move.kind}).`);
      }
      return null;
    }

    case 'loot:grant': {
      if (cmd.targetHeroIds !== undefined && !Array.isArray(cmd.targetHeroIds)) {
        return 'loot:grant targetHeroIds must be an array.';
      }
      if (cmd.items !== undefined && !Array.isArray(cmd.items)) {
        return 'loot:grant items must be an array.';
      }
      if (cmd.coins !== undefined && (typeof cmd.coins !== 'object' || cmd.coins === null || Array.isArray(cmd.coins))) {
        return 'loot:grant coins must be an object.';
      }
      const targetIds =
        cmd.targetHeroIds && cmd.targetHeroIds.length > 0 ? cmd.targetHeroIds : Object.keys(draft.party);
      const itemNames: string[] = [];

      if (cmd.coins) {
        const denoms: Denomination[] = ['cp', 'sp', 'ep', 'gp', 'pp'];
        if (cmd.toPartyStash !== false || targetIds.length === 0) {
          for (const d of denoms) {
            const amt = Math.max(0, Math.floor(cmd.coins[d] ?? 0));
            if (amt > 0) draft.partyStash.coins[d] += amt;
          }
        } else {
          for (const hid of targetIds) {
            const hero = draft.party[hid];
            if (!hero) continue;
            for (const d of denoms) {
              const amt = Math.max(0, Math.floor(cmd.coins[d] ?? 0));
              if (amt > 0) giveCoins(hero, d, amt);
            }
          }
        }
      }

      if (cmd.items && cmd.items.length > 0) {
        for (const item of cmd.items) {
          itemNames.push(item.name);
          if (cmd.toPartyStash !== false || targetIds.length === 0) {
            draft.partyStash.items.push(JSON.parse(JSON.stringify(item)));
          } else {
            const hero = draft.party[targetIds[0]!];
            if (hero) hero.items.push(JSON.parse(JSON.stringify(item)));
          }
        }
      }

      const levelUpEligibleHeroIds = cmd.milestoneLevelUp ? [...targetIds] : [];
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.events.push({
        kind: 'loot:granted',
        visibility: 'party',
        ...(cmd.xp !== undefined ? { xp: cmd.xp } : {}),
        ...(cmd.milestoneLevelUp ? { milestoneLevelUp: true } : {}),
        ...(cmd.coins ? { coins: { ...cmd.coins } } : {}),
        itemNames,
        levelUpEligibleHeroIds,
      });
      draft.chronicle.push({
        id: bag.nextId('chr'),
        at: bag.now,
        kind: 'loot',
        visibility: 'party',
        speaker: 'Loot & Rewards',
        text:
          (cmd.note ??
            [
              cmd.xp ? `+${cmd.xp} XP` : '',
              cmd.milestoneLevelUp ? 'Milestone Level Up!' : '',
              itemNames.length ? `Items: ${itemNames.join(', ')}` : '',
            ]
              .filter(Boolean)
              .join(' · ')) ||
          'Loot awarded to the party.',
      });
      bag.summaries.push(`Granted loot (${itemNames.length} item(s), XP=${cmd.xp ?? 0}).`);
      bag.publicSummaries.push(`Party received loot${itemNames.length ? `: ${itemNames.join(', ')}` : ''}.`);
      return null;
    }

    case 'loot:transfer': {
      if (typeof cmd.from !== 'string' || typeof cmd.to !== 'string') {
        return 'loot:transfer requires from and to strings.';
      }
      if (cmd.coins !== undefined && (typeof cmd.coins !== 'object' || cmd.coins === null || Array.isArray(cmd.coins))) {
        return 'loot:transfer coins must be an object.';
      }
      const denoms: Denomination[] = ['cp', 'sp', 'ep', 'gp', 'pp'];
      if (cmd.coins) {
        for (const d of denoms) {
          const amt = Math.max(0, Math.floor(cmd.coins[d] ?? 0));
          if (amt <= 0) continue;
          if (cmd.from === 'party_stash') {
            if (draft.partyStash.coins[d] < amt) return `Not enough ${d} in Party Stash.`;
            draft.partyStash.coins[d] -= amt;
          } else {
            const fromHero = draft.party[cmd.from];
            if (!fromHero) return `Hero "${cmd.from}" not found.`;
            if (coinTotal(fromHero, d) < amt) return `Not enough ${d} on ${fromHero.identity.name}.`;
            takeCoins(fromHero, d, amt);
          }
          if (cmd.to === 'party_stash') {
            draft.partyStash.coins[d] += amt;
          } else {
            const toHero = draft.party[cmd.to];
            if (!toHero) return `Hero "${cmd.to}" not found.`;
            giveCoins(toHero, d, amt);
          }
        }
      }

      if (cmd.itemId) {
        let movedItem: Item | null = null;
        if (cmd.from === 'party_stash') {
          const idx = draft.partyStash.items.findIndex((i) => i.id === cmd.itemId);
          if (idx < 0) return `Item "${cmd.itemId}" not found in Party Stash.`;
          const src = draft.partyStash.items[idx]!;
          const takeQty = Math.min(src.qty, Math.max(1, Math.floor(cmd.qty ?? src.qty)));
          movedItem = { ...(current(src) as Item), qty: takeQty, loc: { carried: true } };
          if (src.qty <= takeQty) draft.partyStash.items.splice(idx, 1);
          else src.qty -= takeQty;
        } else {
          const fromHero = draft.party[cmd.from];
          if (!fromHero) return `Hero "${cmd.from}" not found.`;
          const idx = fromHero.items.findIndex((i) => i.id === cmd.itemId);
          if (idx < 0) return `Item "${cmd.itemId}" not found on ${fromHero.identity.name}.`;
          const src = fromHero.items[idx]!;
          const takeQty = Math.min(src.qty, Math.max(1, Math.floor(cmd.qty ?? src.qty)));
          movedItem = { ...(current(src) as Item), qty: takeQty, loc: { carried: true } };
          if (src.qty <= takeQty) fromHero.items.splice(idx, 1);
          else src.qty -= takeQty;
        }

        if (movedItem) {
          if (cmd.to === 'party_stash') {
            draft.partyStash.items.push(movedItem as Draft<Item>);
          } else {
            const toHero = draft.party[cmd.to];
            if (!toHero) return `Hero "${cmd.to}" not found.`;
            toHero.items.push(movedItem as Draft<Item>);
          }
        }
      }

      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Transferred loot from ${cmd.from} to ${cmd.to}.`);
      bag.publicSummaries.push(`Loot transferred between ${cmd.from} and ${cmd.to}.`);
      return null;
    }

    case 'memory:upsert': {
      if (!cmd.entity || typeof cmd.entity !== 'object' || !cmd.entity.record || typeof cmd.entity.record !== 'object') {
        return 'memory:upsert requires entity with record.';
      }
      const nextMem = upsertMemoryEntity(current(draft.worldMemory), cmd.entity);
      draft.worldMemory = nextMem as Draft<typeof nextMem>;
      bag.visibility = mergeVisibility(bag.visibility, cmd.entity.record.visibility);
      bag.summaries.push(`Upserted ${cmd.entity.kind} "${cmd.entity.record.id}".`);
      if (cmd.entity.record.visibility === 'party') {
        bag.publicSummaries.push(`World Bible updated (${cmd.entity.kind}).`);
      }
      return null;
    }

    case 'memory:delete': {
      const res = deleteMemoryEntity(current(draft.worldMemory), cmd.kind, cmd.id);
      if (!res.deleted) return `WorldMemory ${cmd.kind} "${cmd.id}" not found.`;
      draft.worldMemory = res.memory as Draft<typeof res.memory>;
      bag.visibility = mergeVisibility(bag.visibility, 'gm');
      bag.summaries.push(`Deleted ${cmd.kind} "${cmd.id}" (pruned ${res.prunedRelationships} relationship(s)).`);
      return null;
    }

    case 'memory:set_visibility': {
      const res = setMemoryVisibility(current(draft.worldMemory), { kind: cmd.kind, id: cmd.id }, cmd.visibility);
      if (!res.updated) return `WorldMemory ${cmd.kind} "${cmd.id}" not found.`;
      draft.worldMemory = res.memory as Draft<typeof res.memory>;
      bag.visibility = mergeVisibility(bag.visibility, cmd.visibility);
      bag.summaries.push(`Set visibility of ${cmd.kind} "${cmd.id}" to ${cmd.visibility}.`);
      if (cmd.visibility === 'party') {
        bag.publicSummaries.push('New World Bible entry revealed.');
      }
      return null;
    }

    case 'memory:upsert_relationship': {
      if (!cmd.relationship || typeof cmd.relationship !== 'object') {
        return 'memory:upsert_relationship requires relationship object.';
      }
      const nextMem = upsertMemoryRelationship(current(draft.worldMemory), cmd.relationship);
      draft.worldMemory = nextMem as Draft<typeof nextMem>;
      bag.visibility = mergeVisibility(bag.visibility, cmd.relationship.visibility);
      bag.summaries.push(`Upserted relationship "${cmd.relationship.label}".`);
      if (cmd.relationship.visibility === 'party') {
        bag.publicSummaries.push('World Bible relationship updated.');
      }
      return null;
    }

    case 'memory:remove_relationship': {
      const res = removeMemoryRelationship(current(draft.worldMemory), cmd.relationshipId);
      if (!res.removed) return `Relationship "${cmd.relationshipId}" not found.`;
      draft.worldMemory = res.memory as Draft<typeof res.memory>;
      bag.visibility = mergeVisibility(bag.visibility, 'gm');
      bag.summaries.push(`Removed relationship "${cmd.relationshipId}".`);
      return null;
    }

    case 'homebrew:record_upsert': {
      draft.homebrewPackId = cmd.packId;
      bag.visibility = mergeVisibility(bag.visibility, 'gm');
      bag.summaries.push(`Recorded homebrew ${cmd.entryKind} "${cmd.entryName}" in pack "${cmd.packId}".`);
      return null;
    }

    case 'party:add_hero': {
      if (typeof cmd.heroId !== 'string' || !cmd.heroId) return 'party:add_hero requires heroId.';
      const parsed = parseCharacter(cmd.character);
      if (!parsed.ok) return `Invalid character: ${parsed.errors[0] ?? 'validation failed'}`;
      draft.party[cmd.heroId] = parsed.character as Draft<Character>;
      if (cmd.addToEncounter !== false && draft.encounter) {
        const c = combatantFromCharacter(parsed.character, { id: cmd.heroId, characterId: cmd.heroId, side: 'party' });
        const nextEnc = addCombatantToEncounter(
          current(draft.encounter) as NonNullable<Campaign['encounter']>,
          c,
          { rng: bag.rng },
        );
        applyEncounterUpdate(draft, nextEnc);
        placeCombatantInActiveScene(draft, c.id);
      }
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Added hero "${parsed.character.identity.name}" (${cmd.heroId}) to party.`);
      bag.publicSummaries.push(`${parsed.character.identity.name} joined the party.`);
      return null;
    }

    case 'party:remove_hero': {
      const existing = draft.party[cmd.heroId];
      if (!existing) return `Hero "${cmd.heroId}" not found.`;
      const name = existing.identity.name;
      delete draft.party[cmd.heroId];
      if (draft.encounter) {
        const nextEnc = removeCombatantFromEncounter(
          current(draft.encounter) as NonNullable<Campaign['encounter']>,
          cmd.heroId,
        );
        applyEncounterUpdate(draft, nextEnc);
        for (const c of Object.values(nextEnc.combatants)) {
          if (c.characterId) syncCombatantToHero(draft, c);
        }
      }
      removeCombatantFromScenes(draft, cmd.heroId);
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Removed hero "${name}" from party.`);
      bag.publicSummaries.push(`${name} left the party.`);
      return null;
    }

    case 'party:update_hero': {
      if (typeof cmd.heroId !== 'string' || !cmd.heroId) return 'party:update_hero requires heroId.';
      const parsed = parseCharacter(cmd.character);
      if (!parsed.ok) return `Invalid character: ${parsed.errors[0] ?? 'validation failed'}`;
      draft.party[cmd.heroId] = parsed.character as Draft<Character>;
      syncHeroToCombatant(draft, cmd.heroId);
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(`Updated hero "${parsed.character.identity.name}".`);
      bag.publicSummaries.push(`${parsed.character.identity.name} updated.`);
      return null;
    }

    case 'party:character_command': {
      if (typeof cmd.heroId !== 'string' || typeof cmd.commandName !== 'string') {
        return 'party:character_command requires heroId and commandName.';
      }
      const heroDraft = draft.party[cmd.heroId];
      if (!heroDraft) return `Hero "${cmd.heroId}" not found.`;
      const built = buildCommand(cmd.commandName, cmd.args);
      if (!built.ok) return built.error;
      const out = built.command.run(heroDraft, { rng: bag.rng, now: bag.now });
      const text = typeof out === 'string' ? out : out?.text ?? `${heroDraft.identity.name}: ${cmd.commandName}`;
      if (out && typeof out === 'object' && out.warnings) {
        bag.warnings.push(...out.warnings);
      }
      heroDraft.updatedAt = bag.now;
      syncHeroToCombatant(draft, cmd.heroId);
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push(text ?? `${heroDraft.identity.name}: ${cmd.commandName}`);
      bag.publicSummaries.push(text ?? `${heroDraft.identity.name}: ${cmd.commandName}`);
      return null;
    }

    case 'campaign:update_settings': {
      if (!cmd.patch || typeof cmd.patch !== 'object' || Array.isArray(cmd.patch)) {
        return 'campaign:update_settings requires patch object.';
      }
      Object.assign(draft.settings, cmd.patch);
      bag.visibility = mergeVisibility(bag.visibility, 'party');
      bag.summaries.push('Updated campaign settings.');
      bag.publicSummaries.push('Campaign settings updated.');
      return null;
    }

    case 'campaign:undo':
    case 'campaign:redo':
      return 'Undo/Redo is handled at dispatch root.';

    default:
      return `Unknown command type "${String((cmd as { type?: unknown }).type)}".`;
  }
}

/**
 * Pure Campaign Command Bus dispatcher.
 * - Authorizes actor BEFORE any mutation (exact original `campaign` reference returned on refusal).
 * - Executes domain mutation inside Immer `produceWithPatches` (NEVER mutates `eventLog`/`undoCursor` inside recipe).
 * - Truncates undone future timeline (`eventLog.slice(0, undoCursor)`), increments monotonic `lastEventSeq`,
 *   and records `rngDraws` for deterministic command replay.
 */
export function dispatchAction(
  campaign: Campaign,
  actor: ActionActor,
  command: CampaignCommand,
  rng?: Rng,
  options?: DispatchOptions,
): DispatchOutcome {
  // 1. Strict pre-mutation actor authorization
  const authError = authorizeCommand(campaign, actor, command);
  if (authError) {
    return {
      ok: false,
      campaign,
      events: [],
      summary: authError,
      error: authError,
      warnings: [],
    };
  }

  // 2. Root Undo / Redo shortcuts
  if (command.type === 'campaign:undo') {
    const next = undoCampaign(campaign, command.steps ?? 1);
    return {
      ok: true,
      campaign: next,
      event: null,
      events: [],
      summary: next === campaign ? 'Nothing to undo.' : `Undid ${command.steps ?? 1} step(s).`,
      publicSummary: 'Action undone.',
      warnings: [],
    };
  }
  if (command.type === 'campaign:redo') {
    const next = redoCampaign(campaign, command.steps ?? 1);
    return {
      ok: true,
      campaign: next,
      event: null,
      events: [],
      summary: next === campaign ? 'Nothing to redo.' : `Redid ${command.steps ?? 1} step(s).`,
      publicSummary: 'Action redone.',
      warnings: [],
    };
  }

  // 3. Wrap RNG with deterministic draw recorder (for `replayCommands`)
  const baseRng: Rng = rng ?? Math.random;
  const rngDraws: number[] = [];
  const trackedRng: Rng = () => {
    const v = baseRng();
    rngDraws.push(v);
    return v;
  };

  const now = options?.now ?? Date.now();
  const activeTimeline = campaign.eventLog.slice(0, campaign.undoCursor);
  const nextSeq =
    options?.seq ??
    Math.max(
      campaign.lastEventSeq ?? 0,
      campaign.eventLog.reduce((m, e) => Math.max(m, e.seq), 0),
    ) + 1;

  let localIdSeq = 0;
  const nextId =
    options?.idGen ??
    ((prefix: string): string => {
      localIdSeq += 1;
      return `${prefix}-${nextSeq}-${localIdSeq}`;
    });

  const bag: ExecutionBag = {
    now,
    rng: trackedRng,
    actor,
    nextId,
    events: [],
    warnings: [],
    summaries: [],
    publicSummaries: [],
    visibility: 'gm',
    data: {},
  };

  let execError: string | null = null;
  const [nextDomain, rawForward, rawInverse] = produceWithPatches(campaign, (draft) => {
    execError = executeCommandInDraft(draft, command, bag);
    if (!execError) {
      draft.updatedAt = now;
    }
  });

  if (execError) {
    return {
      ok: false,
      campaign,
      events: [],
      summary: execError,
      error: execError,
      warnings: bag.warnings,
    };
  }

  const forwardPatches = sanitizePatches(rawForward);
  const inversePatches = sanitizePatches(rawInverse);

  if (forwardPatches.length === 0 && bag.events.length === 0) {
    return {
      ok: true,
      campaign,
      event: null,
      events: [],
      summary: bag.summaries.join(' ') || 'No changes.',
      warnings: bag.warnings,
      ...(Object.keys(bag.data).length > 0 ? { data: bag.data } : {}),
    };
  }

  const summary = bag.summaries.join(' ') || `Executed ${command.type}.`;
  const publicSummary = bag.publicSummaries.join(' ') || 'Action resolved.';

  const eventRecord: CampaignEvent = {
    id: nextId('ev'),
    seq: nextSeq,
    at: now,
    actor,
    command: JSON.parse(JSON.stringify(command)) as CampaignCommand,
    visibility: bag.visibility,
    ...(bag.recipientHeroIds ? { recipientHeroIds: bag.recipientHeroIds } : {}),
    summary,
    publicSummary,
    ...(bag.warnings.length > 0 ? { warnings: bag.warnings } : {}),
    emittedEvents: bag.events,
    forwardPatches,
    inversePatches,
    ...(rngDraws.length > 0 ? { rngDraws } : {}),
  };

  const finalCampaign: Campaign = {
    ...nextDomain,
    eventLog: [...activeTimeline, eventRecord],
    undoCursor: activeTimeline.length + 1,
    lastEventSeq: Math.max(campaign.lastEventSeq ?? 0, nextSeq),
  };

  return {
    ok: true,
    campaign: finalCampaign,
    event: eventRecord,
    events: bag.events,
    summary,
    publicSummary,
    warnings: bag.warnings,
    ...(Object.keys(bag.data).length > 0 ? { data: bag.data } : {}),
  };
}

/**
 * Full deterministic command replay: re-executes every `CampaignEvent['command']` from `baseCampaign`
 * using the recorded `rngDraws` and `at` timestamps, proving 100% deterministic rules execution.
 */
export function replayCommands(
  baseCampaign: Campaign,
  events: readonly CampaignEvent[],
  upToCursor?: number,
): Campaign {
  const limit = upToCursor === undefined ? events.length : Math.max(0, Math.min(events.length, Math.floor(upToCursor)));
  let state = baseCampaign;
  for (let i = 0; i < limit; i++) {
    const ev = events[i];
    if (!ev) break;
    const rng = ev.rngDraws && ev.rngDraws.length > 0 ? rngFromValues(ev.rngDraws) : () => 0.5;
    const res = dispatchAction(state, ev.actor, ev.command, rng, { now: ev.at, seq: ev.seq });
    if (res.ok) state = res.campaign;
  }
  return state;
}

/**
 * Replays an event log onto `baseCampaign` either via fast O(N) `'patches'` (default, M2 SQLite parity)
 * or full deterministic `'commands'` re-execution.
 */
export function replayEventLog(
  baseCampaign: Campaign,
  events: readonly CampaignEvent[],
  opts?: { mode?: 'patches' | 'commands'; upToCursor?: number },
): Campaign {
  if (opts?.mode === 'commands') {
    return replayCommands(baseCampaign, events, opts.upToCursor);
  }
  return replayPatches(baseCampaign, events, opts?.upToCursor);
}
