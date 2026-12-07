/**
 * Pure PlayController snapshot builder extracted from adapter.ts.
 * Assembles LiveState, active condition/state badges, log lines, defense queries, and
 * speculative `after()` considerations from immutable Character + UiState inputs.
 */
import { derive } from '../../../engine/derive';
import { runOn } from '../../../engine/registry';
import { receiptBody, turnReceipt } from '../../../engine/rolls';
import { rulingsOf } from '../../../engine/rulings';
import type { Rulings } from '../../../engine/rulings';
import { CONCENTRATION_OPTIONS } from '../../../model/catalog/rules';
import type { Character } from '../../../model/types';
import type { SheetState } from '../../../store/store';
import type {
  Consideration,
  LiveState,
  LogLine,
  PlayActions,
  PlayController,
  StagePlan,
} from '../controller';
import type { PlayView } from '../types';
import { buildView } from './buildView';
import { computeDefense } from './defense';
import { playStateOf } from './events';
import { previewOf } from './preview';
import {
  SCRATCH,
  cloakSuppressedBy,
  endTurnIsNext,
  factsOf,
  loadOf,
  outlookFor,
  rollBarOf,
  shownNames,
  sneakFor,
  speedOf,
  stagePlanOf,
  verdictOf,
} from './projections';
import type { UiState } from './ui';

const LOG_TONE: Record<string, LogLine['tone']> = {
  roll: 'roll',
  spend: 'spend',
  restore: 'spend',
  condition: 'state',
  effect: 'state',
  rest: 'state',
  turn: 'state',
  item: 'state',
  edit: 'state',
  level: 'state',
  system: 'state',
};

/** What `after` worked out for a character already (per command and arguments), so a card that asks on every render costs one run. */
const considered = new WeakMap<Character, Map<string, { ui: UiState; out: Consideration } | null>>();

export function buildController(
  c: Character,
  u: UiState,
  st: SheetState,
  act: PlayActions,
  rulings: Rulings,
  { d, view }: { d: ReturnType<typeof derive>; view: PlayView },
): PlayController {
  const ring = c.items.find((i) => i.storage);
  const ringSpells = (ring?.storage?.stored ?? []).map((s) => ({ spell: s.spell, name: s.name, level: s.level }));
  const ringPool = view.pools.find((p) => p.kind === 'storage');
  const pools: Record<string, number> = Object.fromEntries(d.resources.map((r) => [r.id, r.cur]));
  if (ringPool && d.ring) pools[ringPool.id] = d.ring.levelsStored;
  const effects = c.combat.effects.map((e) => e.key);
  const check = c.combat.concentrationCheck;

  const active: LiveState['active'] = [
    ...c.combat.conditions.map((id) => {
      const def = view.states.conditions.find((x) => x.id === id);
      return { id, group: 'conditions' as const, name: def?.name ?? id, tag: def?.tag ?? id, term: `state:${id}` };
    }),
    ...c.combat.selfStates.map((id) => {
      const def = view.states.self.find((x) => x.id === id);
      return { id, group: 'states' as const, name: def?.name ?? id, tag: def?.tag ?? id, term: `state:${id}` };
    }),
    ...c.combat.targetStates.map((id) => {
      const def = view.states.target.find((x) => x.id === id);
      return { id, group: 'targetStates' as const, name: def?.name ?? id, tag: def?.tag ?? id, term: `state:${id}` };
    }),
    ...d.active
      .filter((a) => a.kind === 'effect' || a.kind === 'concentration')
      .map((a) => ({
        id: a.id,
        group: a.kind as 'effect' | 'concentration',
        // the plain name on screen ('Greater Invisibility'), not the old select's 'Greater Invis'
        name:
          a.kind === 'concentration'
            ? (c.spells.find((s) => s.id === a.id)?.name ??
              CONCENTRATION_OPTIONS.find((o) => o.id === a.id)?.name ??
              a.label)
            : a.label,
        tag: a.kind,
      })),
  ];

  const shown = shownNames(c, view);
  const log: LogLine[] = c.log
    .slice(-40)
    .reverse()
    .map((l, i, arr) => ({
      seq: arr.length - i,
      text: shown.text(l.text),
      ...(LOG_TONE[l.kind]
        ? { tone: LOG_TONE[l.kind] }
        : l.kind === 'hp'
          ? { tone: /heal|regain|\+\d+ HP/i.test(l.text) ? 'heal' : 'damage' }
          : {}),
    }));

  const live: LiveState = {
    theme: u.theme,
    tab: u.tab,
    panel: u.panel,
    pinned: u.pinned,
    pickerOpen: u.pickerOpen,
    searchOpen: u.searchOpen,
    rollMode: c.combat.rollMode === 'disadv' ? 'dis' : c.combat.rollMode === 'normal' ? 'normal' : 'adv',
    preview: u.preview,
    hp: c.vitals.hp,
    tempHp: c.vitals.temp,
    ward: effects.includes('death-ward'),
    pools,
    ringStored: (ringPool?.pips ?? []).map((_, i) => i < (d.ring?.levelsStored ?? 0)),
    hitDice: Object.fromEntries(d.hitDice.pools.map((p) => [p.die, p.cur])),
    economy: {
      action: c.combat.economy.action,
      bonus: c.combat.economy.bonus,
      reaction: c.combat.economy.reaction,
      sneak: c.combat.economy.sneakAttack,
    },
    conditions: [...c.combat.conditions],
    states: [...c.combat.selfStates],
    targetStates: [...c.combat.targetStates],
    shieldUp: effects.includes('shield-spell'),
    cloakOn: d.cloak.on,
    cloakOffBy: d.cloak.on ? null : d.cloak.suppressed ? 'condition' : d.cloak.present ? 'damage' : null,
    resistAll: d.resistances.some((r) => r.damage === 'all'),
    moveMode: c.movement.mode,
    concentration: c.combat.concentration,
    concentrationDc: check && !check.dismissed && c.combat.concentration ? check.dc : null,
    inspiration: c.vitals.inspiration,
    cover: c.combat.cover,
    exhaustion: c.vitals.exhaustion,
    items: view.inventory.items,
    selectedItemId: u.selectedItemId,
    lastRoll: shown.roll(u.lastRoll),
    lastAttack: u.lastAttack,
    log,
    dmLines: shown.lines(u.dmLines),
    autoCopy: u.autoCopy,
    copiedSeq: u.copiedSeq,
    undoDepth: st.past.length + (endTurnIsNext(u, st) ? 1 : 0),
    undoEndsTurn: endTurnIsNext(u, st),
    redoDepth: st.future.length,
    rollBar: rollBarOf(c, d, rulings),
    sneakMode: !c.combat.sneakAttackOn ? 'hold' : c.combat.sneakAttackForce ? 'apply' : 'auto',
    deathSaves: { ...c.vitals.deathSaves },
    atZero: c.vitals.hp === 0,
    mountHp: c.mount?.hp ?? 0,
    mountSummoned: c.mount?.summoned ?? false,
    ringSpells,
    active,
    warnings: u.warnings,
    refusal: u.refusal,
    playState: playStateOf(c, d),
    clockworkArmed: c.combat.clockworkArmed,
    attackModes: u.attackModes,
    copiedText: u.copiedText,
    turn: {
      phase: u.phase,
      lines: u.turnLog.map((e) => receiptBody(shown.text(e.line))),
      text: shown.text(turnReceipt(c, u.turnLog.map((e) => e.line), rulings)),
    },
    target: { ...u.target },
    verdict: verdictOf(u),
    fate:
      c.vitals.hp !== 0
        ? null
        : c.vitals.deathSaves.failures >= 3
          ? {
              kind: 'dead',
              by: u.killed ? 'massive' : 'saves',
              ...(u.killed ? { left: u.killed.left, max: u.killed.max } : {}),
            }
          : c.vitals.deathSaves.successes >= 3
            ? { kind: 'stable' }
            : null,
    rules: {
      luckyLeavesDeathMarks: rulings.luckyFavoredLeaveDeathSavePips,
      sneakEveryAttack: rulings.sneakAttackNotLimitedPerTurn,
      zeroHpKeepsConcentration: rulings.zeroHpKeepsConcentration,
      luckyForgetsAdvantage: rulings.luckyFavoredForgetAdvantage,
      inspirationAuto: rulings.inspirationAppliesAutomatically,
      healingKeepsDeathMarks: rulings.healingKeepsDeathSavePips,
      moveDiceOnOpportunity: rulings.opportunityAttackAlwaysAddsMoveDice,
    },
  };

  const ac = d.ac.total.total;
  const speed = speedOf(c, d, view);
  const load = loadOf(c, d);
  const resistAll = live.resistAll;

  const sourceCount = (reactionId: string, sourceId: string): number => {
    const r = view.reactions.find((x) => x.id === reactionId);
    return r?.sources?.find((x) => x.id === sourceId)?.count ?? 0;
  };

  const defense = (attackRoll: number | null, damage: number | null) =>
    computeDefense(c, d, view, { ac, shieldUp: live.shieldUp, resistAll }, attackRoll, damage);

  let plan: StagePlan | null | undefined;
  return {
    get stagePlan() {
      if (plan === undefined) plan = stagePlanOf(c, u, view, rulings);
      return plan;
    },
    view,
    live,
    act,
    ac,
    speed,
    cloakSuppressedBy: cloakSuppressedBy(c, view, rulings),
    outlook: (spec) => outlookFor(c, spec, rulings),
    sneak: (attack) => sneakFor(c, attack, rulings),
    load,
    containerLoad: (id) => d.load.containers.find((x) => x.id === id)?.contents ?? 0,
    attunedCount: d.attunement.count,
    sourceCount,
    defense,
    dmText: shown.lines(u.dmLines).join('\n'),
    preview: previewOf(c, u, rulings, { d, view, speed, load, ac }),
    facts: (attackId) => factsOf(c, view, attackId, rulings),
    after: (name, args) => {
      const key = `${name}:${JSON.stringify(args ?? null)}`;
      let seen = considered.get(c);
      if (!seen) considered.set(c, (seen = new Map()));
      const hit = seen.get(key);
      if (hit !== undefined && (hit === null || hit.ui === u)) return hit?.out ?? null;
      const res = runOn(c, name, args, SCRATCH);
      if (!res.ok) {
        seen.set(key, null);
        return null;
      }
      const r2 = rulingsOf(res.character);
      const d2 = derive(res.character, r2);
      const out: Consideration = {
        controller: buildController(res.character, u, st, act, r2, { d: d2, view: buildView(res.character, d2, r2) }),
        text: res.text,
        warnings: (res.warnings ?? []).map((w) => ({ ...w })),
      };
      seen.set(key, { ui: u, out });
      return out;
    },
  };
}
