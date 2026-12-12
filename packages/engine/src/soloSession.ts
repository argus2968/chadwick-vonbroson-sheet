/**
 * Pure Solo + AI DM Session Helpers (`soloSession.ts`).
 *
 * Bridges frozen `PlayerCommand` (`t`-discriminated) and compound monster/NPC turns
 * into authoritative `Campaign` mutations (`dispatchAction` + `CombatTrackerState` incl. B5 marks & B12 out)
 * and Living Painting `Beat[]`.
 * Zero Node/DOM/network dependencies — runs identically in local Host or future Cloudflare DO.
 */

import { produce } from 'immer';
import { derive } from './character/engine/derive';
import { rollDie } from './character/engine/dice';
import type { Rng } from './character/engine/types';
import type { AbilityKey, ConditionId, DamageType, SkillKey } from './character/model/types';
import type { Campaign } from './campaign/types';
import { rollDiceFormula } from './combat/auditable';
import { effectiveAc, effectiveMaxHp, effectiveSpeed } from './combat/combatant';
import { createEmptyCombatTracker, type CombatTrackerState } from './combat/encounter';
import { scanEligibleReactions } from './combat/reactions';
import { dispatchAction } from './commands/dispatch';
import { canRedo, canUndo, redoCampaign, undoCampaign } from './commands/undo';
import type { Beat, CharacterEdit, PlayerCommand, ReactionOption, ReactionPrompt } from './contracts';
import { damageTypeToFace } from './playerView';

export interface SoloCommandResult {
  ok: boolean;
  campaign: Campaign;
  beats: Beat[];
  error?: string;
  /** Emitted when a player submits freeform text ("Say what you do…") for the AI DM. */
  playerSay?: string;
}

export interface CompoundTurnAction {
  actorId: string;
  moveToZone?: string;
  actionId?: string;
  actionName?: string;
  targetId?: string;
  narration?: string;
}

export interface PendingHitPayload {
  attackerId: string;
  targetId: string;
  attackTotal: number;
  targetAc: number;
  crit: boolean;
  damageFormula: string;
  damageType: DamageType;
  actionName: string;
}

export interface CompoundTurnOutcome {
  ok: boolean;
  campaign: Campaign;
  beats: Beat[];
  /** Non-null when an incoming attack triggers a live player Reaction window. */
  reactionPrompt: ReactionPrompt | null;
  pendingHit?: PendingHitPayload;
  summary: string;
  error?: string;
}

function ensureTracker(draft: Campaign): CombatTrackerState | null {
  if (!draft.encounter) return null;
  if (!draft.encounter.tracker) {
    draft.encounter.tracker = createEmptyCombatTracker(draft.encounter.round);
  }
  if (!draft.encounter.tracker.marksByCombatant) draft.encounter.tracker.marksByCombatant = {};
  if (!draft.encounter.tracker.outByCombatant) draft.encounter.tracker.outByCombatant = {};
  if (!draft.encounter.tracker.zoneStands) draft.encounter.tracker.zoneStands = {};
  return draft.encounter.tracker;
}

function appendMark(tracker: CombatTrackerState, targetId: string, seq: number, type: DamageType, frac: number, crit: boolean): void {
  if (!tracker.marksByCombatant) tracker.marksByCombatant = {};
  const list = tracker.marksByCombatant[targetId] ?? [];
  list.push({ seq, type, frac: Math.min(1, Math.max(0.05, frac)), crit });
  if (list.length > 8) list.splice(0, list.length - 8);
  tracker.marksByCombatant[targetId] = list;
}

/** Update observed AC bounds on `CombatTrackerState` when a player attack hits or misses. */
export function recordObservedAc(tracker: CombatTrackerState, targetId: string, rollTotal: number, hit: boolean): string | null {
  const prev = tracker.inferredAc[targetId] ?? {};
  const next = { ...prev };
  if (hit) {
    next.hi = next.hi === undefined ? rollTotal : Math.min(next.hi, rollTotal);
  } else {
    next.lo = next.lo === undefined ? rollTotal + 1 : Math.max(next.lo, rollTotal + 1);
  }
  if (next.lo !== undefined && next.hi !== undefined && next.lo >= next.hi) {
    next.known = true;
    tracker.inferredAc[targetId] = next;
    return `AC ${next.hi}`;
  }
  tracker.inferredAc[targetId] = next;
  return null;
}

function applyCharacterEdit(campaign: Campaign, heroId: string, edit: CharacterEdit, rng: Rng, now: number): SoloCommandResult {
  const hero = campaign.party[heroId];
  if (!hero) return { ok: false, campaign, beats: [], error: `Unknown hero: ${heroId}` };
  const actor = { role: 'player' as const, heroId, playerName: hero.identity.name };

  if (edit.op === 'rest') {
    const res = dispatchAction(
      campaign,
      actor,
      { type: 'party:character_command', heroId, commandName: edit.kind === 'long' ? 'longRest' : 'shortRest' },
      rng,
      { now },
    );
    if (!res.ok) return { ok: false, campaign, beats: [], error: res.error };
    return {
      ok: true,
      campaign: res.campaign,
      beats: [{ k: 'feature', who: heroId, name: edit.kind === 'long' ? 'Long Rest' : 'Short Rest', text: 'Resources and vitality restored.', labels: {} }],
    };
  }

  const next = produce(campaign, (draft) => {
    const h = draft.party[heroId]!;
    const c = draft.encounter?.combatants[heroId];
    switch (edit.op) {
      case 'hp_delta': {
        h.vitals.hp = Math.max(0, Math.min(h.vitals.maxHp, h.vitals.hp + edit.delta));
        if (c) c.hp = Math.max(0, Math.min(effectiveMaxHp(c), c.hp + edit.delta));
        break;
      }
      case 'set_temp_hp': {
        h.vitals.temp = Math.max(0, edit.value);
        if (c) c.tempHp = Math.max(0, edit.value);
        break;
      }
      case 'toggle_condition': {
        const cid = edit.conditionId as ConditionId;
        const has = h.combat.conditions.includes(cid);
        h.combat.conditions = has ? h.combat.conditions.filter((x) => x !== cid) : [...h.combat.conditions, cid];
        if (c) {
          c.conditions = has ? c.conditions.filter((x) => x !== cid) : [...c.conditions, cid];
        }
        break;
      }
      case 'set_concentration': {
        h.combat.concentration = edit.spellName;
        if (c) {
          c.concentration = edit.spellName ? { spellId: edit.spellName.toLowerCase().replace(/\s+/g, '-'), spellName: edit.spellName } : null;
        }
        break;
      }
      case 'spend_pool': {
        const pool = h.resources.find((r) => r.id === edit.poolId);
        if (pool) pool.cur = Math.max(0, pool.cur - (edit.amount ?? 1));
        break;
      }
      case 'restore_pool': {
        const pool = h.resources.find((r) => r.id === edit.poolId);
        if (pool) {
          const max = typeof pool.max === 'number' ? pool.max : derive(h).proficiencyBonus;
          pool.cur = Math.min(max, pool.cur + (edit.amount ?? 1));
        }
        break;
      }
      case 'toggle_attune': {
        const item = h.items.find((i) => i.id === edit.itemId);
        if (item?.attunement) item.attunement.attuned = !item.attunement.attuned;
        break;
      }
      case 'equip_item': {
        const item = h.items.find((i) => i.id === edit.itemId);
        if (item) item.loc = edit.slot as never;
        break;
      }
      case 'set_portrait': {
        h.identity.portrait = edit.dataUrl;
        if (c) c.portrait = edit.dataUrl;
        break;
      }
      case 'set_notes': {
        h.campaign[edit.field] = edit.text;
        break;
      }
    }
    draft.updatedAt = now;
  });

  return { ok: true, campaign: next, beats: [] };
}

/**
 * Pure execution of a frozen `PlayerCommand` (`t`-discriminated) against `Campaign`.
 */
export function executeSoloPlayerCommand(
  campaign: Campaign,
  heroId: string,
  cmd: PlayerCommand,
  opts: { rng?: Rng; now?: number } = {},
): SoloCommandResult {
  const rng = opts.rng ?? Math.random;
  const now = opts.now ?? Date.now();
  const hero = campaign.party[heroId];
  if (!hero) {
    return { ok: false, campaign, beats: [], error: `Unknown hero: ${heroId}` };
  }
  const actor = { role: 'player' as const, heroId, playerName: hero.identity.name };

  if (cmd.t === 'undo') {
    if (!canUndo(campaign)) return { ok: false, campaign, beats: [], error: 'Nothing to undo' };
    const next = undoCampaign(campaign, 1);
    return { ok: true, campaign: next, beats: [{ k: 'undo', toSeq: next.undoCursor }] };
  }

  if (cmd.t === 'redo') {
    if (!canRedo(campaign)) return { ok: false, campaign, beats: [], error: 'Nothing to redo' };
    const next = redoCampaign(campaign, 1);
    return { ok: true, campaign: next, beats: [{ k: 'idle' }] };
  }

  if (cmd.t === 'character_edit') {
    return applyCharacterEdit(campaign, heroId, cmd.edit, rng, now);
  }

  if (cmd.t === 'say_action') {
    const text = cmd.text.trim();
    if (!text) return { ok: false, campaign, beats: [], error: 'Empty action text' };
    const next = produce(campaign, (draft) => {
      draft.chronicle.push({
        id: `say-${now}`,
        at: now,
        kind: 'npc_dialogue',
        visibility: 'party',
        speaker: hero.identity.name,
        text,
      });
      draft.updatedAt = now;
    });
    return {
      ok: true,
      campaign: next,
      beats: [{ k: 'narrate', speaker: hero.identity.name, text }],
      playerSay: text,
    };
  }

  if (cmd.t === 'quick_roll') {
    const d = derive(hero);
    const mode = cmd.mode ?? 'normal';
    const d20s = mode === 'normal' ? [rollDie(rng, 20)] : [rollDie(rng, 20), rollDie(rng, 20)];
    const kept = mode === 'advantage' ? Math.max(...d20s) : mode === 'disadvantage' ? Math.min(...d20s) : d20s[0]!;
    let bonus = 0;
    let label = cmd.key;
    let purpose: 'check' | 'save' | 'initiative' | 'death' = 'check';

    if (cmd.kind === 'ability') {
      const k = cmd.key.toUpperCase() as AbilityKey;
      bonus = d.abilities[k]?.mod ?? 0;
      label = `${k} Check`;
    } else if (cmd.kind === 'save') {
      const k = cmd.key.toUpperCase() as AbilityKey;
      bonus = d.saves[k]?.bonus.total ?? 0;
      label = `${k} Save`;
      purpose = 'save';
    } else if (cmd.kind === 'skill') {
      const k = cmd.key.toLowerCase() as SkillKey;
      bonus = d.skills[k]?.bonus.total ?? 0;
      label = d.skills[k]?.name ?? cmd.key;
    } else if (cmd.key === 'initiative') {
      bonus = d.initiative.bonus.total;
      label = 'Initiative';
      purpose = 'initiative';
    } else if (cmd.key === 'death') {
      bonus = d.deathSave.bonus.total;
      label = 'Death Save';
      purpose = 'death';
    }

    const total = kept + bonus;
    const outcome = kept === 20 ? 'crit' : kept === 1 ? 'nat1' : 'none';
    return {
      ok: true,
      campaign,
      beats: [
        {
          k: 'd20',
          who: heroId,
          purpose,
          label,
          d20s,
          kept,
          mode,
          bonus,
          extra: 0,
          total,
          versus: null,
          versusLabel: '',
          outcome,
          hero: true,
          targetId: null,
          labels: {},
          knownVersus: false,
        },
      ],
    };
  }

  if (cmd.t === 'move_zone') {
    const scene = campaign.scenes[campaign.activeSceneId];
    const fromZone = scene?.spatial.mode === 'zones' ? (scene.spatial.placements[heroId]?.zoneId ?? 'floor') : 'floor';
    const res = dispatchAction(
      campaign,
      actor,
      { type: 'spatial:move_combatant', move: { kind: 'move_to_zone', combatantId: heroId, zoneId: cmd.zoneId } },
      rng,
      { now },
    );
    if (!res.ok) return { ok: false, campaign, beats: [], error: res.error };

    const beats: Beat[] = [
      { k: 'move', who: heroId, fromZone, toZone: cmd.zoneId, how: cmd.how ?? 'walk', targetId: null },
    ];
    let next = res.campaign;

    // Trigger Booming Blade 2d8 thunder damage if hero willingly moves while boomed
    const boomCaster = next.encounter?.tracker?.boomingTargetOf[heroId];
    if (boomCaster) {
      const boomRoll = rollDiceFormula('2d8', rng);
      const dmg = Math.max(0, boomRoll.total);
      const frac = dmg / Math.max(1, hero.vitals.maxHp);
      next = produce(next, (draft) => {
        const t = ensureTracker(draft);
        if (t) {
          delete t.boomingTargetOf[heroId];
          t.stats.taken += dmg;
          appendMark(t, heroId, (draft.lastEventSeq ?? 0) + 1, 'thunder', frac, false);
        }
        const c = draft.encounter?.combatants[heroId];
        if (c) c.hp = Math.max(0, c.hp - dmg);
        const h = draft.party[heroId];
        if (h) h.vitals.hp = Math.max(0, h.vitals.hp - dmg);
      });
      beats.push({
        k: 'damage',
        targetId: heroId,
        actorId: boomCaster,
        parts: [{ type: 'thunder', amount: dmg, dice: [{ sides: 8, rolls: boomRoll.rolls, label: 'Booming Blade', type: 'thunder' }], label: 'Booming Blade' }],
        total: dmg,
        crit: false,
        resisted: false,
        vulnerable: false,
        immune: false,
        halved: false,
        sneak: false,
        frac,
        dropped: (next.party[heroId]?.vitals.hp ?? 1) <= 0,
        killed: false,
        labels: { damageType: 'thunder', actionName: 'Booming Blade', face: 'thunder' },
      });
    }
    return { ok: true, campaign: next, beats };
  }

  if (cmd.t === 'end_turn') {
    const res = dispatchAction(campaign, actor, { type: 'encounter:advance_turn' }, rng, { now });
    if (!res.ok) return { ok: false, campaign, beats: [], error: res.error };
    const nextActive = res.campaign.encounter?.order[res.campaign.encounter.turnIndex]?.combatantId ?? null;
    const round = res.campaign.encounter?.round ?? 1;
    const next = produce(res.campaign, (draft) => {
      const t = ensureTracker(draft);
      if (t && nextActive) {
        t.turnFlags[nextActive] = {};
        const c = draft.encounter?.combatants[nextActive];
        t.moveRemainingFt[nextActive] = c ? effectiveSpeed(c).walk : 30;
        t.reactionAvailable[nextActive] = true;
        t.stats.rounds = round;
      }
    });
    const beats: Beat[] = [{ k: 'turn_end', id: heroId }];
    if (nextActive) {
      beats.push({ k: 'turn_start', id: nextActive, isHero: nextActive === heroId, round });
    }
    return { ok: true, campaign: next, beats };
  }

  if (cmd.t === 'play_card') {
    if (cmd.cardId === 'action:dodge' || cmd.cardId === 'action:dash' || cmd.cardId === 'action:disengage' || cmd.cardId === 'action:hide') {
      const d = derive(hero);
      const next = produce(campaign, (draft) => {
        const t = ensureTracker(draft);
        const c = draft.encounter?.combatants[heroId];
        if (c) c.economy.actionUsed = true;
        if (cmd.cardId === 'action:dodge') {
          if (t) t.turnFlags[heroId] = { ...(t.turnFlags[heroId] ?? {}), dodging: true };
          if (c) c.dodging = true;
        } else if (cmd.cardId === 'action:dash') {
          if (t) {
            t.turnFlags[heroId] = { ...(t.turnFlags[heroId] ?? {}), dashed: true };
            t.moveRemainingFt[heroId] = (t.moveRemainingFt[heroId] ?? d.movement.walk) + d.movement.walk;
          }
        } else if (cmd.cardId === 'action:disengage') {
          if (c) c.economy.disengagedThisTurn = true;
        } else if (cmd.cardId === 'action:hide') {
          if (c) c.hidden = true;
        }
      });
      const labelMap: Record<string, { name: string; text: string }> = {
        'action:dodge': { name: 'Dodge', text: 'Attacks against you have disadvantage until your next turn.' },
        'action:dash': { name: 'Dash', text: `Gained +${d.movement.walk} ft of movement this turn.` },
        'action:disengage': { name: 'Disengage', text: 'Your movement provokes no opportunity attacks this turn.' },
        'action:hide': { name: 'Hide', text: 'You slip out of sight.' },
      };
      const info = labelMap[cmd.cardId]!;
      return {
        ok: true,
        campaign: next,
        beats: [{ k: 'feature', who: heroId, name: info.name, text: info.text, labels: { cost: 'action', face: cmd.cardId === 'action:dodge' ? 'ward' : 'plain' } }],
      };
    }

    if (cmd.cardId.startsWith('move:')) {
      const zoneId = cmd.cardId.slice('move:'.length);
      return executeSoloPlayerCommand(campaign, heroId, { t: 'move_zone', zoneId }, opts);
    }

    if (cmd.cardId.startsWith('atk:')) {
      const atkId = cmd.cardId.slice('atk:'.length);
      const d = derive(hero);
      const atk = d.attacks.find((a) => a.id === atkId);
      if (!atk) return { ok: false, campaign, beats: [], error: `Attack not found: ${atkId}` };
      if (!cmd.targetId || !campaign.encounter?.combatants[cmd.targetId]) {
        return { ok: false, campaign, beats: [], error: 'Target required for attack' };
      }

      const target = campaign.encounter.combatants[cmd.targetId]!;
      const targetAc = effectiveAc(target).total;
      const toHit = atk.toHit?.total ?? 0;
      const d20 = rollDie(rng, 20);
      const total = d20 + toHit;
      const crit = d20 === 20;
      const nat1 = d20 === 1;
      const hit = crit || (!nat1 && total >= targetAc);
      const dmgType = (atk.damage.terms[0]?.damageType ?? 'slashing') as DamageType;
      const face = damageTypeToFace(dmgType);

      const beats: Beat[] = [
        { k: 'windup', actorId: heroId, targetId: target.id, labels: { damageType: dmgType, actionId: atk.id, actionName: atk.name, cost: 'action', face } },
        {
          k: 'd20',
          who: heroId,
          purpose: 'attack',
          label: atk.name,
          d20s: [d20],
          kept: d20,
          mode: 'normal',
          bonus: toHit,
          extra: 0,
          total,
          versus: targetAc,
          versusLabel: 'AC',
          outcome: crit ? 'crit' : nat1 ? 'nat1' : hit ? 'hit' : 'miss',
          hero: true,
          targetId: target.id,
          labels: { damageType: dmgType, actionId: atk.id, actionName: atk.name, face },
          knownVersus: Boolean(target.visibility.acVisible || campaign.encounter.tracker?.inferredAc[target.id]?.known),
        },
      ];

      let learnedFact: string | null = null;
      let dmgTotal = 0;
      let killed = false;
      let victoryNow = false;
      const maxHp = Math.max(1, effectiveMaxHp(target));

      const next = produce(campaign, (draft) => {
        const t = ensureTracker(draft);
        const hc = draft.encounter?.combatants[heroId];
        if (hc) hc.economy.actionUsed = true;
        if (t) {
          t.turnFlags[heroId] = { ...(t.turnFlags[heroId] ?? {}), attackedThisTurn: true };
          if (!crit && !nat1) {
            learnedFact = recordObservedAc(t, target.id, total, hit);
          }
        }
        if (hit) {
          const formula = atk.damageLabel.split(' ')[0] ?? '1d8';
          const r1 = rollDiceFormula(formula, rng);
          const r2 = crit ? rollDiceFormula(formula, rng) : null;
          dmgTotal = Math.max(1, r1.total + (r2 ? r2.total : 0));
          const tc = draft.encounter?.combatants[target.id];
          if (tc) {
            tc.hp = Math.max(0, tc.hp - dmgTotal);
            killed = tc.hp <= 0;
          }
          if (t) {
            appendMark(t, target.id, (draft.lastEventSeq ?? 0) + 1, dmgType, dmgTotal / maxHp, crit);
            t.stats.dealt += dmgTotal;
            if (crit) {
              t.stats.crits += 1;
              t.stats.nat20Die = true;
            }
            if (killed) {
              t.outByCombatant![target.id] = 'dead';
              t.stats.kills.push(target.name);
              t.notches[heroId] = (t.notches[heroId] ?? 0) + 1;
              // Check B12 victory: no hostile still in the fight
              const hostilesLeft = Object.entries(draft.encounter!.combatants).some(([cid, c]) => {
                if (c.side !== 'hostile') return false;
                return !t.outByCombatant?.[cid] && !t.yieldedIds.includes(cid) && c.hp > 0;
              });
              if (!hostilesLeft) {
                draft.encounter!.active = false;
                victoryNow = true;
              }
            }
          }
        }
      });

      if (!hit) {
        beats.push({
          k: 'miss',
          actorId: heroId,
          targetId: target.id,
          why: nat1 ? 'nat1' : 'ac',
          margin: Math.max(0, targetAc - total),
          labels: { damageType: dmgType, actionName: atk.name, face },
        });
      } else {
        beats.push({
          k: 'damage',
          targetId: target.id,
          actorId: heroId,
          parts: [{ type: dmgType, amount: dmgTotal, dice: [], label: atk.name }],
          total: dmgTotal,
          crit,
          resisted: false,
          vulnerable: false,
          immune: false,
          halved: false,
          sneak: false,
          frac: dmgTotal / maxHp,
          dropped: killed,
          killed,
          labels: { damageType: dmgType, actionName: atk.name, face },
        });
        if (killed) {
          beats.push({ k: 'death', id: target.id, byId: heroId, labels: { damageType: dmgType, face } });
        }
        if (victoryNow) {
          beats.push({ k: 'encounter_end', outcome: 'victory' }, { k: 'victory' });
        }
      }

      if (learnedFact) {
        beats.push({ k: 'learn', id: target.id, fact: learnedFact });
      }
      return { ok: true, campaign: next, beats };
    }

    return { ok: false, campaign, beats: [], error: `Unsupported card id: ${cmd.cardId}` };
  }

  return { ok: true, campaign, beats: [] };
}

/**
 * Compound 1-call monster/NPC turn (`run_turn` MCP tool + Host autopilot).
 * Moves, rolls attack, and PAUSES with a `ReactionPrompt` (incl. `msLeft`) when the hero
 * has an eligible reaction (Shield, Uncanny Dodge, Absorb Elements, etc.).
 */
export function startCompoundMonsterTurn(
  campaign: Campaign,
  heroId: string,
  action: CompoundTurnAction,
  opts: { rng?: Rng; now?: number; reactionTimerMs?: number | null } = {},
): CompoundTurnOutcome {
  const rng = opts.rng ?? Math.random;
  const now = opts.now ?? Date.now();
  const enc = campaign.encounter;
  if (!enc || !enc.active) {
    return { ok: false, campaign, beats: [], reactionPrompt: null, summary: '', error: 'No active encounter' };
  }
  const attacker = enc.combatants[action.actorId];
  if (!attacker) {
    return { ok: false, campaign, beats: [], reactionPrompt: null, summary: '', error: `Unknown combatant: ${action.actorId}` };
  }

  let cur = campaign;
  const beats: Beat[] = [];
  const gm = { role: 'gm' as const, name: 'AI DM' };

  if (action.narration?.trim()) {
    cur = produce(cur, (draft) => {
      draft.chronicle.push({
        id: `gm-${now}`,
        at: now,
        kind: 'narration',
        visibility: 'party',
        speaker: attacker.name,
        text: action.narration!.trim(),
      });
    });
    beats.push({ k: 'narrate', speaker: attacker.name, text: action.narration.trim() });
  }

  if (action.moveToZone) {
    const scene = cur.scenes[cur.activeSceneId];
    const fromZone = scene?.spatial.mode === 'zones' ? (scene.spatial.placements[attacker.id]?.zoneId ?? 'floor') : 'floor';
    const moved = dispatchAction(
      cur,
      gm,
      { type: 'spatial:move_combatant', move: { kind: 'move_to_zone', combatantId: attacker.id, zoneId: action.moveToZone, override: true } },
      rng,
      { now },
    );
    if (moved.ok) {
      cur = moved.campaign;
      beats.push({ k: 'move', who: attacker.id, fromZone, toZone: action.moveToZone, how: 'walk', targetId: null });
      const boomCaster = cur.encounter?.tracker?.boomingTargetOf[attacker.id];
      if (boomCaster) {
        const boom = rollDiceFormula('2d8', rng);
        const dmg = Math.max(1, boom.total);
        const frac = dmg / Math.max(1, effectiveMaxHp(attacker));
        cur = produce(cur, (draft) => {
          const t = ensureTracker(draft);
          if (t) {
            delete t.boomingTargetOf[attacker.id];
            appendMark(t, attacker.id, (draft.lastEventSeq ?? 0) + 1, 'thunder', frac, false);
          }
          const c = draft.encounter?.combatants[attacker.id];
          if (c) {
            c.hp = Math.max(0, c.hp - dmg);
            if (c.hp <= 0 && t) t.outByCombatant![attacker.id] = 'dead';
          }
        });
        beats.push({
          k: 'damage',
          targetId: attacker.id,
          actorId: boomCaster,
          parts: [{ type: 'thunder', amount: dmg, dice: [], label: 'Booming Blade' }],
          total: dmg,
          crit: false,
          resisted: false,
          vulnerable: false,
          immune: false,
          halved: false,
          sneak: false,
          frac,
          dropped: (cur.encounter?.combatants[attacker.id]?.hp ?? 1) <= 0,
          killed: (cur.encounter?.combatants[attacker.id]?.hp ?? 1) <= 0,
          labels: { damageType: 'thunder', actionName: 'Booming Blade', face: 'thunder' },
        });
      }
    }
  }

  if (!action.targetId) {
    return { ok: true, campaign: cur, beats, reactionPrompt: null, summary: `${attacker.name} completes turn.` };
  }
  const target = cur.encounter?.combatants[action.targetId];
  if (!target) {
    return { ok: false, campaign: cur, beats, reactionPrompt: null, summary: '', error: `Unknown target: ${action.targetId}` };
  }

  const statAction =
    attacker.actions.find(
      (a) =>
        (action.actionId && a.id === action.actionId) ||
        (action.actionName && a.name.toLowerCase() === action.actionName.toLowerCase()),
    ) ??
    attacker.actions.find((a) => a.kind !== 'multiattack' && a.toHit !== undefined) ??
    attacker.actions[0];

  const atkName = statAction?.name ?? action.actionName ?? 'Strike';
  const toHit = statAction?.toHit?.total ?? 4;
  const dmgFormula = statAction?.damage?.[0]?.formula ?? '1d8+2';
  const dmgType = (statAction?.damage?.[0]?.damageType ?? 'slashing') as DamageType;
  const face = damageTypeToFace(dmgType);

  const targetDodging = Boolean(target.dodging || cur.encounter?.tracker?.turnFlags[target.id]?.dodging);
  const d20s = targetDodging ? [rollDie(rng, 20), rollDie(rng, 20)] : [rollDie(rng, 20)];
  const kept = targetDodging ? Math.min(...d20s) : d20s[0]!;
  const total = kept + toHit;
  const crit = kept === 20;
  const nat1 = kept === 1;
  const targetAc = effectiveAc(target).total;
  const hit = crit || (!nat1 && total >= targetAc);

  beats.push(
    { k: 'windup', actorId: attacker.id, targetId: target.id, labels: { damageType: dmgType, actionName: atkName, face } },
    {
      k: 'd20',
      who: attacker.id,
      purpose: 'attack',
      label: atkName,
      d20s,
      kept,
      mode: targetDodging ? 'disadvantage' : 'normal',
      bonus: toHit,
      extra: 0,
      total,
      versus: targetAc,
      versusLabel: `AC ${targetAc}`,
      outcome: crit ? 'crit' : nat1 ? 'nat1' : hit ? 'hit' : 'miss',
      hero: false,
      targetId: target.id,
      labels: { damageType: dmgType, actionName: atkName, face },
      knownVersus: true,
    },
  );

  if (!hit) {
    beats.push({
      k: 'miss',
      actorId: attacker.id,
      targetId: target.id,
      why: nat1 ? 'nat1' : targetDodging ? 'dodge' : 'ac',
      margin: Math.max(0, targetAc - total),
      labels: { damageType: dmgType, actionName: atkName, face },
    });
    return {
      ok: true,
      campaign: cur,
      beats,
      reactionPrompt: null,
      summary: `${attacker.name}'s ${atkName} missed ${target.name} (${total} vs AC ${targetAc}).`,
    };
  }

  // Solo rule (Fable #002 §2.3): only offer reactions belonging to the player's active hero, never allied NPCs
  const heroChar = cur.party[heroId];
  const isTargetHero = target.id === heroId || target.characterId === heroId;
  if (isTargetHero && heroChar && !target.economy.reactionUsed) {
    const attackKind = statAction?.kind === 'ranged' ? 'ranged' : statAction?.kind === 'spell' ? 'spell' : 'melee';
    const evals = scanEligibleReactions({
      trigger: {
        kind: 'incoming_attack',
        attackerId: attacker.id,
        attackerName: attacker.name,
        targetId: target.id,
        targetName: target.name,
        attackKind,
        attackRoll: total,
        toHitBonus: toHit,
        isCrit: crit,
        damageType: dmgType,
        attackerVisible: !attacker.hidden,
      },
      combatants: [target, attacker],
      party: cur.party,
    });
    const eligible = evals.filter((e) => e.eligible && (e.combatantId === target.id || e.heroId === heroId));
    if (eligible.length > 0) {
      const promptId = `react-${now}`;
      const options: ReactionOption[] = [
        ...eligible.map((e) => ({
          id: e.reactionId,
          name: e.reactionName,
          big: e.reactionId === 'shield' ? '+5 AC' : e.reactionId === 'uncanny-dodge' ? '½ DMG' : 'REACT',
          note: e.verdict,
          verdict: e.verdict,
          enabled: true,
          cost: 'Reaction',
        })),
        { id: 'pass', name: 'Take the hit', big: 'PASS', note: 'Save your reaction', verdict: 'Take full damage', enabled: true, cost: 'Free' },
      ];
      const reactionPrompt: ReactionPrompt = {
        promptId,
        title: `${attacker.name}'s ${atkName} hits you`,
        line: `${total} against your AC ${targetAc}`,
        msLeft: opts.reactionTimerMs === undefined ? 15_000 : opts.reactionTimerMs,
        attackerId: attacker.id,
        targetId: target.id,
        options,
      };
      return {
        ok: true,
        campaign: cur,
        beats,
        reactionPrompt,
        pendingHit: {
          attackerId: attacker.id,
          targetId: target.id,
          attackTotal: total,
          targetAc,
          crit,
          damageFormula: dmgFormula,
          damageType: dmgType,
          actionName: atkName,
        },
        summary: `${attacker.name}'s ${atkName} rolled ${total} vs AC ${targetAc} — paused for player reaction (${eligible.map((e) => e.reactionName).join(', ')}).`,
      };
    }
  }

  return finishPendingHit(
    cur,
    heroId,
    {
      attackerId: attacker.id,
      targetId: target.id,
      attackTotal: total,
      targetAc,
      crit,
      damageFormula: dmgFormula,
      damageType: dmgType,
      actionName: atkName,
    },
    'pass',
    beats,
    { rng },
  );
}

export function finishPendingHit(
  campaign: Campaign,
  heroId: string,
  hit: PendingHitPayload,
  reactionOptionId: string,
  priorBeats: Beat[] = [],
  opts: { rng?: Rng } = {},
): CompoundTurnOutcome {
  const rng = opts.rng ?? Math.random;
  const beats = [...priorBeats];
  const target = campaign.encounter?.combatants[hit.targetId];
  if (!target) {
    return { ok: false, campaign, beats, reactionPrompt: null, summary: '', error: 'Target vanished' };
  }
  const face = damageTypeToFace(hit.damageType);

  if (reactionOptionId === 'shield' && !hit.crit && hit.attackTotal < hit.targetAc + 5) {
    const next = produce(campaign, (draft) => {
      const tc = draft.encounter?.combatants[hit.targetId];
      if (tc) {
        tc.economy.reactionUsed = true;
        const l1 = tc.spellcasting?.slots['1'];
        if (l1 && l1.cur > 0) l1.cur -= 1;
      }
      const h = draft.party[heroId];
      if (h) {
        const slotPool = h.resources.find((r) => (r.slotLevel === 1 || /-slots-1$/.test(r.id)) && r.cur > 0);
        if (slotPool) slotPool.cur -= 1;
      }
    });
    beats.push(
      {
        k: 'reaction_used',
        who: heroId,
        reactionId: 'shield',
        name: 'Shield',
        verdict: `AC ${hit.targetAc + 5} turns the blow aside`,
        targetId: hit.targetId,
        attackerId: hit.attackerId,
      },
      {
        k: 'miss',
        actorId: hit.attackerId,
        targetId: hit.targetId,
        why: 'shield',
        margin: hit.targetAc + 5 - hit.attackTotal,
        labels: { damageType: hit.damageType, actionName: hit.actionName, face },
      },
    );
    return { ok: true, campaign: next, beats, reactionPrompt: null, summary: `Player cast Shield (AC ${hit.targetAc + 5}) — ${hit.actionName} missed.` };
  }

  const r1 = rollDiceFormula(hit.damageFormula, rng);
  const r2 = hit.crit ? rollDiceFormula(hit.damageFormula, rng) : null;
  let dmg = Math.max(1, r1.total + (r2 ? r2.total : 0));
  let halved = false;

  if (reactionOptionId === 'uncanny-dodge' || reactionOptionId === 'absorb-elements') {
    dmg = Math.floor(dmg / 2);
    halved = true;
    beats.push({
      k: 'reaction_used',
      who: heroId,
      reactionId: reactionOptionId,
      name: reactionOptionId === 'uncanny-dodge' ? 'Uncanny Dodge' : 'Absorb Elements',
      verdict: `Damage halved to ${dmg}`,
      targetId: hit.targetId,
      attackerId: hit.attackerId,
    });
  }

  let dropped = false;
  const frac = dmg / Math.max(1, effectiveMaxHp(target));
  const next = produce(campaign, (draft) => {
    const tc = draft.encounter?.combatants[hit.targetId];
    if (tc) {
      if (halved) tc.economy.reactionUsed = true;
      tc.hp = Math.max(0, tc.hp - dmg);
      dropped = tc.hp <= 0;
    }
    const h = draft.party[heroId];
    if (h && (hit.targetId === heroId || tc?.characterId === heroId)) {
      h.vitals.hp = Math.max(0, h.vitals.hp - dmg);
    }
    const t = ensureTracker(draft);
    if (t) {
      appendMark(t, hit.targetId, (draft.lastEventSeq ?? 0) + 1, hit.damageType, frac, hit.crit);
      t.stats.taken += dmg;
    }
  });

  beats.push({
    k: 'damage',
    targetId: hit.targetId,
    actorId: hit.attackerId,
    parts: [{ type: hit.damageType, amount: dmg, dice: [], label: hit.actionName }],
    total: dmg,
    crit: hit.crit,
    resisted: false,
    vulnerable: false,
    immune: false,
    halved,
    sneak: false,
    frac,
    dropped,
    killed: false,
    labels: { damageType: hit.damageType, actionName: hit.actionName, face },
  });
  if (dropped) {
    beats.push({ k: 'down', id: hit.targetId });
  }

  return {
    ok: true,
    campaign: next,
    beats,
    reactionPrompt: null,
    summary: `${hit.actionName} dealt ${dmg} ${hit.damageType} damage${halved ? ' (halved by reaction)' : ''} to ${target.name}.`,
  };
}
