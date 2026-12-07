/**
 * The adapter: a PlayController built from the Character in the sheet store and derive(), with
 * every action a dispatch of a registered command (src/engine/registry.ts) or an engine roll that
 * is then committed by a command. There is no second copy of character data: the view is rebuilt
 * from the store; screen-only state (tab, panel, the roll on the outcome strip) is in the UI store.
 *
 * `createPlayAdapter()` works without React or a browser (the unit tests drive it this way);
 * `usePlayController()` (index.ts) is the React hook the app uses. See docs/ADAPTER.md.
 */
import type { StoreApi } from 'zustand/vanilla';
import { derive } from '../../../engine/derive';
import { run as runCommand, runOn } from '../../../engine/registry';
import { actionReceipt, applyFavored, applyLucky, planDamage, planRoll, receiptBody, rollAttackRider, rollD20, rollDamage, rollFollowUp, rollQuickDie, turnReceipt } from '../../../engine/rolls';
import type { SimpleRoll } from '../../../engine/rolls';
import { rulingsOf } from '../../../engine/rulings';
import type { Rulings } from '../../../engine/rulings';
import { FOLLOW_UPS } from '../../../engine/rolls';
import type { FollowUpKey, RollResult as EngineRoll } from '../../../engine/types';
import { CommandError } from '../../../store/commands';
import { sheetStore } from '../../../store/store';
import type { DispatchResult, SheetState, UndoStep } from '../../../store/store';
import type { Character } from '../../../model/types';
import { CONCENTRATION_OPTIONS } from '../../../model/catalog/rules';
import { emitPlayEvent, publishPlayState } from '../feedback';
import type { PlayEvent } from '../feedback';
import type {
  AmountResult,
  Consideration,
  D20Result,
  Defense,
  DefenseOption,
  LiveState,
  LogLine,
  PlayActions,
  PlayController,
  RollBarOption,
  SneakMode,
  StagePlan,
  StateGroup,
} from '../controller';
import type { AttackView, PlayView, RollSpec } from '../types';
import { fairRandom } from '../format';
import { buildView, locOf } from './buildView';
import { contextOf } from './context';
import { eventsBetween, playStateOf } from './events';
import { previewOf } from './preview';
import {
  SCRATCH,
  cloakSuppressedBy,
  effectsOfSpell,
  endTurnIsNext,
  factsOf,
  loadOf,
  outlookFor,
  rollBarOf,
  rollForDamage,
  shownNames,
  sneakFor,
  speedOf,
  stagePlanOf,
  verdictOf,
} from './projections';
import { d20View, damageView, receiptOf, simpleView } from './results';
import { NO_TARGET, createUiStore, outcomeOf } from './ui';
import type { OutcomeSnapshot, TargetMemory, UiState, UiStorage } from './ui';

export { shownNames };

export interface PlayAdapterOptions {
  /** The sheet store. Default: the app's store (sheetStore()). */
  store?: StoreApi<SheetState>;
  /** Storage for the screen state. Default: localStorage when there is one; null = keep it in memory. */
  uiStorage?: UiStorage | null;
  /** Dice for the adapter's own rolls, a float in [0, 1). Default: the crypto source. */
  rng?: () => number;
  rulings?: Rulings;
  /** Default: navigator.clipboard when there is one. */
  clipboard?: { writeText(text: string): Promise<void> } | null;
  now?: () => number;
}

export interface PlayAdapter {
  getController(): PlayController;
  subscribe(listener: () => void): () => void;
  actions: PlayActions;
  /** The UI store, for tests and tools. */
  ui: StoreApi<UiState>;
  store: StoreApi<SheetState>;
  destroy(): void;
}

/** Commands whose change is worth a line for the DM ("[ACTION] ..."). Toggles of the screen's own switches are not. */
const DM_COMMANDS = new Set([
  'applyDamage',
  'heal',
  'setTempHp',
  'castSpell',
  'useItem',
  'secondWind',
  'ravenQueenStep',
  'uncannyDodge',
  'useFeature',
  'shortRest',
  'longRest',
  'rechargeAt',
  'newTurn',
  'spendHitDie',
  'storeSpellInRing',
  'reloadRing',
  'scribeScroll',
  'toggleCondition',
  'setConcentration',
  'dropConcentration',
  'setDeathSaves',
  'setMountHp',
  // a change of what he holds or wears is part of the turn's line (a weapon switch costs the action)
  'changeGear',
  'setCloakOn',
]);

/** Game events that are not part of a turn: they write their own line and stay out of the turn's one line. */
const OUTSIDE_A_TURN = new Set(['newTurn', 'shortRest', 'longRest', 'rechargeAt']);

const LOG_TONE: Record<string, LogLine['tone']> = { roll: 'roll', spend: 'spend', restore: 'spend', condition: 'state', effect: 'state', rest: 'state', turn: 'state', item: 'state', edit: 'state', level: 'state', system: 'state' };

function defaultStorage(): UiStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function defaultClipboard(): PlayAdapterOptions['clipboard'] {
  return typeof navigator !== 'undefined' && navigator.clipboard ? navigator.clipboard : null;
}

const lower = (s: string): string => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

export function createPlayAdapter(options: PlayAdapterOptions = {}): PlayAdapter {
  const store = options.store ?? sheetStore();
  const ui = createUiStore(options.uiStorage === undefined ? defaultStorage() : options.uiStorage);
  const rng = options.rng ?? fairRandom;
  /** The rulings of the character in the store now (its own table switches), unless the options fix them. */
  const R = (): Rulings => options.rulings ?? rulingsOf(character());
  const clipboard = options.clipboard === undefined ? defaultClipboard() : options.clipboard;
  const now = options.now ?? (() => Date.now());

  const character = (): Character => store.getState().character;
  // What loading had to say (a save mended field by field, an old save that could not be read) is
  // shown once, as a warning, so a reset never happens out of sight.
  const loadProblems = store.getState().problems;
  if (loadProblems.length) ui.setState({ warnings: loadProblems.map((text) => ({ code: 'load-problem', text })) });
  /** Outcome strip before and after each undo step, so undo and redo put the strip back with the change. */
  const outcomes = new WeakMap<UndoStep, { before: OutcomeSnapshot; after?: OutcomeSnapshot }>();

  // ---- derived data, cached by Character ---------------------------------------------------------
  let cachedFor: Character | null = null;
  let cachedDerived = derive(character(), R());
  let cachedView: PlayView = buildView(character(), cachedDerived, R());
  const derivedOf = (c: Character) => {
    if (c !== cachedFor) {
      cachedFor = c;
      const r = options.rulings ?? rulingsOf(c);
      cachedDerived = derive(c, r);
      cachedView = buildView(c, cachedDerived, r);
    }
    return { d: cachedDerived, view: cachedView };
  };
  derivedOf(character());

  // ---- feedback: events for every change of the Character, and the play state -------------------
  const emitAll = (events: PlayEvent[]) => events.forEach(emitPlayEvent);
  publishPlayState(playStateOf(character(), cachedDerived));
  const unsubStore = store.subscribe((s, prev) => {
    if (s.character === prev.character) return;
    // why he died is remembered only while he is dead
    if (ui.getState().killed && (s.character.vitals.hp > 0 || s.character.vitals.deathSaves.failures < 3)) ui.setState({ killed: null });
    emitAll(eventsBetween(prev.character, s.character, now()));
    publishPlayState(playStateOf(s.character, derivedOf(s.character).d));
  });

  // ---- auto copy: the lines for the DM go to the clipboard as they are written --------------------
  // A new roll, and a game event that is not a roll (damage taken, a spell cast, a rest): whatever
  // the caption shows is what a paste gives. Undo and redo put old lines back and copy nothing.
  let restoring = false;
  const shownNow = (lines: string[]): string[] => shownNames(character(), derivedOf(character()).view).lines(lines);
  const unsubCopy = ui.subscribe((s, prev) => {
    if (restoring || !s.autoCopy || !clipboard || !s.dmLines.length) return;
    const newRoll = !!s.lastRoll && s.lastRoll !== prev.lastRoll;
    if (!newRoll && s.dmLines === prev.dmLines) return;
    const text = shownNow(s.dmLines).join('\n');
    const seq = s.lastRoll?.seq ?? null;
    clipboard.writeText(text).then(
      () => {
        const now = ui.getState();
        if (shownNow(now.dmLines).join('\n') !== text) return;
        ui.setState({ copiedText: text, ...(newRoll && seq !== null && now.lastRoll?.seq === seq ? { copiedSeq: seq } : {}) });
      },
      () => {},
    );
  });

  const nextSeq = (): number => {
    const seq = ui.getState().seq + 1;
    ui.setState({ seq });
    return seq;
  };

  /**
   * Writes a receipt into this turn's log (on his own turn only; off his turn each line stands
   * alone). 'start': a new entry that the roll on the stage owns. 'chain': replaces that entry (its
   * reroll, its damage), or starts one. 'new': an entry of its own.
   */
  function logTurn(line: string, how: 'start' | 'chain' | 'new' = 'new'): void {
    const s = ui.getState();
    // off his turn the entries are collected too: Start your turn writes them as one line
    if (how === 'chain' && s.turnChain !== null && s.turnLog.some((e) => e.id === s.turnChain)) {
      ui.setState({ turnLog: s.turnLog.map((e) => (e.id === s.turnChain ? { ...e, line } : e)) });
      return;
    }
    const id = (s.turnLog.at(-1)?.id ?? 0) + 1;
    ui.setState({ turnLog: [...s.turnLog, { id, line }], ...(how === 'new' ? {} : { turnChain: id }) });
  }

  /**
   * Dispatches one registered command by name. Records the outcome strip for undo, reports
   * warnings and refusals, and for game events writes the DM line from the engine's receipts.
   */
  function dispatch(name: string, args?: unknown, opts: { dm?: boolean } = {}): DispatchResult {
    const top = store.getState().past.at(-1);
    const before = outcomeOf(ui.getState());
    const res = runCommand(name, args, store.getState());
    if (!res.ok) {
      ui.setState({ refusal: res.error, warnings: [] });
      return res;
    }
    ui.setState({ refusal: null, warnings: res.warnings ? res.warnings.map((w) => ({ ...w })) : [] });
    const step = store.getState().past.at(-1);
    if (step && step !== top) outcomes.set(step, { before });
    if (res.text && (opts.dm ?? DM_COMMANDS.has(name))) {
      const after = character();
      const line = res.roll ? receiptOf(after, res.roll, R()) : actionReceipt(after, res.text, R());
      if (res.roll) {
        const view = simpleView(res.roll, nextSeq());
        ui.setState({ lastRoll: view, engineRoll: null, engineDamage: null, dmLines: [line] });
      } else {
        ui.setState({ dmLines: [line] });
      }
      if (!OUTSIDE_A_TURN.has(name)) logTurn(line);
    }
    return res;
  }

  function refuse(message: string): void {
    ui.setState({ refusal: message, warnings: [] });
  }

  /**
   * Damage to him. When it drops him to 0 with as much left over as his hit point maximum, he is
   * killed outright (PHB p. 197, "Instant Death"): the three failure marks are set as their own
   * undo step and the line for the DM says so. (docs/RULES-REVIEW.md, M3-Z3.)
   */
  function takeDamage(amount: number, mode: 'full' | 'half' | 'quarter' = 'full'): void {
    const before = character();
    const max = derivedOf(before).d.hp.effectiveMax;
    const pool = before.vitals.hp + before.vitals.temp;
    const raw = Math.max(0, Math.floor(amount));
    const dmg = mode === 'quarter' ? Math.floor(Math.floor(raw / 2) / 2) : mode === 'half' ? Math.floor(raw / 2) : raw;
    const res = dispatch('applyDamage', { amount: raw, mode });
    if (!res.ok) return;
    const left = dmg - pool;
    if (before.vitals.hp > 0 && character().vitals.hp === 0 && left >= max) {
      dispatch('setDeathSaves', { successes: 0, failures: 3 }, { dm: false });
      const line = actionReceipt(character(), `KILLED OUTRIGHT: ${left} dmg left over at 0 HP, HP max ${max} (massive damage, PHB p. 197)`, R());
      ui.setState({ killed: { left, max }, dmLines: [line] });
      logTurn(line);
    }
  }

  function boostNames(): Record<string, string> {
    const { view } = derivedOf(character());
    const out: Record<string, string> = {};
    for (const b of view.rollBoosts) out[b.kind === 'extra-d20' ? 'lucky' : 'favored'] = b.name;
    return out;
  }

  /** Commits an engine d20 result and shows it on the outcome strip. `boost`: it is the roll on the stage with Lucky or Favored spent on it. */
  function commitD20(result: EngineRoll, spec: RollSpec, boost = false): void {
    const res = dispatch('commitRoll', { roll: result }, { dm: false });
    if (!res.ok) return;
    const after = character();
    const view = d20View(result, spec, nextSeq(), boostNames());
    const isAttack = spec.kind === 'attack';
    const line = receiptOf(after, result, R());
    ui.setState((s) => ({
      lastRoll: view,
      engineRoll: result,
      engineSpec: spec,
      engineDamage: null,
      lastAttack: isAttack ? view : s.lastAttack,
      dmLines: [line],
    }));
    logTurn(line, boost ? 'chain' : 'start');
    const at = now();
    const k = result.plan.context.kind;
    const rollKind = k === 'mount-attack' || k === 'mount-save' ? 'mount' : k === 'ability' ? 'check' : k;
    emitPlayEvent({
      kind: 'roll',
      at,
      tags: {
        roll: rollKind,
        mode: result.plan.flat10 ? 'flat10' : result.plan.mode,
        ...(view.nat20 ? { natural: 20 as const } : view.nat1 ? { natural: 1 as const } : {}),
        ...(result.critical ? { crit: true } : {}),
      },
      amount: result.total,
      text: result.title,
    });
    if (isAttack && result.critical) emitPlayEvent({ kind: 'critical-hit', at, tags: { crit: true }, sourceId: spec.attack?.id, amount: result.total });
    else if (isAttack && view.nat1) emitPlayEvent({ kind: 'attack-miss', at, tags: {}, sourceId: spec.attack?.id, amount: result.total });
    else if (isAttack) {
      // the target's armor class is known well enough: the table says hit or miss itself
      const verdict = verdictOf(ui.getState());
      if (verdict?.by === 'ac') emitPlayEvent({ kind: verdict.result === 'hit' ? 'attack-hit' : 'attack-miss', at, tags: { roll: 'attack' }, sourceId: spec.attack?.id, amount: result.total });
    }
  }

  function attackViewOf(attackId: string): AttackView | undefined {
    return derivedOf(character()).view.attacks.find((a) => a.id === attackId);
  }

  // ---- actions ------------------------------------------------------------------------------------
  const act: PlayActions = {
    setTheme: (theme) => ui.setState({ theme }),
    setTab: (tab) => ui.setState({ tab }),
    togglePanel: (panel) => ui.setState((s) => ({ panel: s.panel === panel ? null : panel })),
    openPanel: (panel) => ui.setState({ panel }),
    closePanel: () => ui.setState({ panel: null }),
    setPinned: (pinned) => ui.setState({ pinned }),
    setPickerOpen: (pickerOpen) => ui.setState((s) => ({ pickerOpen, preview: pickerOpen ? s.preview : null })),
    setSearchOpen: (searchOpen) => ui.setState({ searchOpen }),
    setRollMode: (mode) => act.setRollBar(mode === 'adv' ? 'adv' : mode === 'dis' ? 'dis' : 'normal'),
    setPreview: (preview) => {
      if (JSON.stringify(ui.getState().preview) !== JSON.stringify(preview)) ui.setState({ preview });
    },

    roll: (spec) => {
      const ctx = contextOf(spec.id);
      if (!ctx) return refuse(`No roll "${spec.id}".`);
      try {
        const plan = planRoll(character(), ctx, {}, R());
        commitD20(rollD20(plan, rng), spec);
      } catch (e) {
        if (e instanceof CommandError) refuse(e.message);
        else throw e;
      }
    },

    rollDamage: (attackId) => {
      const s = ui.getState();
      try {
        const from = rollForDamage(s, R());
        const planned = planDamage(character(), attackId, from ? { afterRoll: from } : {}, R());
        // nothing blocks (Charlie, 2026-12-06): a verbal save cantrip inside Silence rolls and warns
        // (the old sheet refused; tests/oracle/README.md, explained differences)
        const silenced = planned.blockedBy;
        const plan = silenced ? { ...planned, blockedBy: null } : planned;
        const result = rollDamage(plan, rng);
        const res = dispatch('commitRoll', { damage: result }, { dm: false });
        if (!res.ok) return;
        if (silenced) ui.setState({ warnings: [...ui.getState().warnings, { code: 'verbal-in-silence', text: `${silenced.replace(/ — blocked inside Silence!$/, '')}; inside Silence a spell with a verbal component cannot be cast.`, source: 'PHB p. 275' }] });
        const after = character();
        const view = damageView(result, nextSeq());
        const line = receiptOf(after, result, R());
        ui.setState({ lastRoll: view, engineDamage: result, dmLines: [line] });
        // damage rolled after its attack roll is the same entry of the turn: "... to hit -> ... dmg"
        logTurn(line, plan.paired ? 'chain' : 'new');
        const at = now();
        const types = [...new Set(result.plan.terms.map((t) => t.damageType).filter((t): t is NonNullable<typeof t> => !!t))];
        const attack = attackViewOf(attackId);
        if (plan.paired) emitPlayEvent({ kind: 'attack-hit', at, tags: { damageTypes: types, ...(attack?.school ? { school: attack.school } : {}), ...(attack ? { delivery: attack.delivery } : {}), crit: plan.crit }, sourceId: attackId });
        emitPlayEvent({ kind: 'damage-dealt', at, tags: { damageTypes: types, crit: plan.crit, ...(attack ? { delivery: attack.delivery } : {}) }, amount: result.total, sourceId: attackId });
      } catch (e) {
        if (e instanceof CommandError) refuse(e.message);
        else throw e;
      }
    },

    rollRider: (attackId, riderId) => {
      if (!riderId.startsWith('custom:')) return act.rollFollowUp(attackId, riderId);
      // A rider written on a custom attack row (AttackEntry.custom.riders).
      const roll = rollAttackRider(character(), attackId, riderId.slice('custom:'.length), rng);
      if (!roll) return refuse(`No rider "${riderId}" on that attack.`);
      const res = dispatch('recordRoll', { roll: { title: roll.title, total: roll.total, detail: roll.detail, tag: roll.tag } }, { dm: false });
      if (!res.ok) return;
      const rider = character().attacks.find((a) => a.id === attackId)?.custom?.riders?.find((r) => `custom:${r.id}` === riderId);
      const type = rider?.damageType ?? undefined;
      const view = simpleView(roll, nextSeq(), { attackId, ...(type ? { type } : {}) });
      const line = receiptOf(character(), roll, R());
      ui.setState((s) => ({ lastRoll: view, dmLines: [...s.dmLines.slice(0, 4), line] }));
      logTurn(line);
      emitPlayEvent({ kind: 'damage-dealt', at: now(), tags: { damageTypes: type ? [type] : [] }, amount: roll.total, sourceId: attackId });
    },

    rollFollowUp: (attackId, key) => {
      if (!(key in FOLLOW_UPS)) return refuse(`No follow-up "${key}".`);
      const roll = rollFollowUp(character(), key as FollowUpKey, rng, R());
      const res = dispatch('recordRoll', { roll: { title: roll.title, total: roll.total, detail: roll.detail, tag: roll.tag } }, { dm: false });
      if (!res.ok) return;
      const view = simpleView(roll, nextSeq(), { attackId, type: FOLLOW_UPS[key as FollowUpKey].damageType });
      const line = receiptOf(character(), roll, R());
      ui.setState((s) => ({ lastRoll: view, dmLines: [...s.dmLines.slice(0, 4), line] }));
      logTurn(line);
      emitPlayEvent({ kind: 'damage-dealt', at: now(), tags: { damageTypes: [FOLLOW_UPS[key as FollowUpKey].damageType] }, amount: roll.total, sourceId: attackId });
    },

    copyLastRoll: async () => {
      const text = ui.getState().dmLines.join('\n');
      if (!text || !clipboard) return false;
      try {
        await clipboard.writeText(text);
        ui.setState({ copiedSeq: ui.getState().lastRoll?.seq ?? null, copiedText: text });
        return true;
      } catch {
        return false;
      }
    },
    dismissRoll: () => ui.setState({ lastRoll: null }),

    boostRoll: (boostId) => {
      const s = ui.getState();
      const r = s.engineRoll;
      const spec = s.engineSpec ?? (s.lastRoll?.kind === 'd20' ? s.lastRoll.spec : s.lastAttack?.spec);
      if (!r || !spec) return refuse('No roll to use it on.');
      try {
        const next = boostId === 'favored' ? applyFavored(r, rng, R()) : applyLucky(r, character(), rng, R());
        commitD20(next, spec, true);
      } catch (e) {
        if (e instanceof CommandError) refuse(e.message);
        else throw e;
      }
    },

    rest: (kind) => void dispatch(kind === 'long' ? 'longRest' : 'shortRest', undefined),
    toggleAutoCopy: () => ui.setState((s) => ({ autoCopy: !s.autoCopy })),

    undo: () => {
      const st = store.getState();
      // the first Undo after End turn takes End turn back: his turn again, with its entries
      const ended = ui.getState().ended;
      if (ended && ui.getState().phase === 'theirs' && st.past.length === ended.depth) {
        restoring = true;
        ui.setState({ phase: 'mine', turnLog: ended.turnLog, turnChain: ended.turnChain, dmLines: ended.dmLines, lastRoll: ended.lastRoll, ended: null, copiedSeq: null, copiedText: null });
        restoring = false;
        emitPlayEvent({ kind: 'undo', at: now(), tags: {}, text: 'End turn' });
        return;
      }
      const step = st.past.at(-1);
      if (!step) return;
      const snap = outcomes.get(step);
      if (snap) snap.after = outcomeOf(ui.getState());
      const text = st.undo();
      restoring = true;
      if (snap) ui.setState({ ...snap.before, copiedSeq: null, preview: null });
      restoring = false;
      emitPlayEvent({ kind: 'undo', at: now(), tags: {}, ...(text ? { text } : {}) });
    },
    redo: () => {
      const st = store.getState();
      const step = st.future.at(-1);
      if (!step) return;
      const text = st.redo();
      const snap = outcomes.get(step);
      restoring = true;
      if (snap?.after) ui.setState({ ...snap.after, copiedSeq: null, preview: null });
      restoring = false;
      emitPlayEvent({ kind: 'redo', at: now(), tags: {}, ...(text ? { text } : {}) });
    },

    toggleState: (group: StateGroup, id: string) => {
      const name = group === 'conditions' ? 'toggleCondition' : group === 'states' ? 'toggleSelfState' : 'toggleTargetState';
      dispatch(name, { id });
    },
    setPool: (id, value) => {
      const ring = derivedOf(character()).d.ring;
      if (ring && ring.itemId === id) {
        const levels = ring.levelsStored;
        if (value < levels) act.setRingStored(Math.max(0, value), false);
        else if (value > levels) act.setRingStored(value - 1, true);
        return;
      }
      dispatch('setResource', { id, cur: value });
    },
    setRingStored: (index, stored) => {
      const c = character();
      const ring = c.items.find((i) => i.storage);
      if (!ring?.storage) return refuse('No spell-storing item.');
      if (!stored) {
        // The spell whose pips include this one is cast from the item.
        let at = 0;
        const entry = ring.storage.stored.find((s) => {
          const hit = index >= at && index < at + s.level;
          at += s.level;
          return hit;
        });
        if (!entry) return;
        act.castSpell(entry.spell, `ring:${ring.id}`);
      } else dispatch('reloadRing', { itemId: ring.id });
    },
    setHitDie: (die, value) => {
      const pool = character().vitals.hitDice[die as 'd6' | 'd8' | 'd10'];
      if (!pool) return;
      const next = Math.max(0, Math.min(pool.max, Math.floor(value)));
      if (next === pool.cur) return;
      dispatch('setField', { path: ['vitals', 'hitDice', die, 'cur'], value: next, text: `Hit dice ${die}: ${next}/${pool.max}.` });
    },
    rollHitDie: (die) => void dispatch('spendHitDie', { die }),
    toggleEconomy: (key) => void dispatch('toggleEconomy', { slot: key === 'sneak' ? 'sneakAttack' : key }),
    newTurn: () => void dispatch('newTurn', undefined),

    damage: (amount) => takeDamage(amount),
    heal: (amount) => void dispatch('heal', { amount: Math.max(0, Math.floor(amount)) }),
    setTempHp: (amount) => void dispatch('setTempHp', { amount: Math.max(0, Math.floor(amount) || 0) }),
    toggleShieldSpell: () => void dispatch('toggleEffect', { key: 'shield-spell' }),

    useBonusAction: (id, option) => {
      const b = derivedOf(character()).view.bonusActions.find((x) => x.id === id);
      if (!b) return refuse(`No bonus action "${id}".`);
      if (id === 'second-wind') dispatch('secondWind', undefined);
      else if (id === 'blessing-of-the-raven-queen' || id === 'raven-queen') dispatch('ravenQueenStep', undefined);
      else dispatch('useFeature', { featureId: b.featureId ?? id, ...(option ? { option } : {}) });
    },

    castReaction: (reactionId, sourceId) => {
      const { view } = derivedOf(character());
      const r = view.reactions.find((x) => x.id === reactionId);
      if (!r) return refuse(`No reaction "${reactionId}".`);
      if (r.attackId) {
        const a = view.attacks.find((x) => x.id === r.attackId);
        if (a?.toHit) act.roll(a.toHit);
        return;
      }
      if (r.sources) {
        if (sourceId) act.castSpell(reactionId, sourceId);
        else dispatch('castSpell', { spell: reactionId, source: { kind: 'auto' } });
        return;
      }
      if (reactionId === 'uncanny-dodge') dispatch('uncannyDodge', undefined);
      else if (r.featureId) dispatch('useFeature', { featureId: r.featureId });
    },

    resolveDefense: (optionId, sourceId, damage) => {
      const resisted = derivedOf(character()).d.resistances.some((x) => x.damage === 'all');
      if (effectsOfSpell(optionId)) return act.castReaction(optionId, sourceId);
      if (damage === null) return;
      if (optionId === 'uncanny-dodge') {
        dispatch('uncannyDodge', undefined);
        takeDamage(damage, resisted ? 'quarter' : 'half');
        return;
      }
      takeDamage(damage, resisted ? 'half' : 'full');
    },
    answerConcentration: (kept) => void dispatch(kept ? 'keepConcentration' : 'dropConcentration', undefined),

    setMoveMode: (mode) => void dispatch('setMovementMode', { mode }),
    setConcentration: (id) => void dispatch('setConcentration', { on: id }),
    toggleInspiration: () => void dispatch('setInspiration', {}),
    setCover: (cover) => void dispatch('setCover', { cover }),
    setExhaustion: (level) => void dispatch('setExhaustion', { level: Math.max(0, Math.min(6, Math.floor(level))) }),

    selectItem: (selectedItemId) => ui.setState({ selectedItemId }),
    moveItem: (id, where) => {
      const c = character();
      const item = c.items.find((i) => i.id === id);
      if (!item) return;
      dispatch('moveItem', { id, to: locOf(c, where, item) });
    },
    useItem: (id) => void dispatch('useItem', { itemId: id }),

    setRollBar: (option: RollBarOption) => void dispatch('setRollBar', { option }),
    setSneakMode: (mode: SneakMode) => void dispatch('setSneakAttackMode', { mode }),

    rollDice: (sides, count = 1) => {
      const n = Math.max(1, Math.min(20, Math.floor(count)));
      const dice = Array.from({ length: n }, () => rollQuickDie(sides, rng));
      const rolls = dice.map((d) => d.total);
      const total = rolls.reduce((a, b) => a + b, 0);
      const roll: SimpleRoll = {
        kind: 'dice',
        title: n === 1 ? `Quick d${sides}` : `Quick ${n}d${sides}`,
        total,
        detail: `${n}d${sides}[${rolls.join('+')}]`,
        tag: `d${sides}`,
        tone: 'info',
        rolls: [{ label: `d${sides}`, sides, rolls, total }],
      };
      const res = dispatch('recordRoll', { roll: { title: roll.title, total, detail: roll.detail, tag: roll.tag } }, { dm: false });
      if (!res.ok) return;
      const view = simpleView(roll, nextSeq());
      const line = receiptOf(character(), roll, R());
      ui.setState({ lastRoll: view, engineRoll: null, engineDamage: null, dmLines: [line] });
      logTurn(line);
      emitPlayEvent({ kind: 'roll', at: now(), tags: { roll: 'dice' }, amount: total, text: roll.title });
    },

    rollDeathSave: () => {
      const spec = derivedOf(character()).view.deathSave;
      // three marks of either kind decide it: no more death saves are rolled (PHB p. 197)
      const ds = character().vitals.deathSaves;
      if (ds.failures >= 3) return refuse('Three failed death saves: he is dead. Only the DM brings him back.');
      if (ds.successes >= 3) return refuse('Three death saves passed: he is stable and rolls no more.');
      if (spec) act.roll(spec);
    },
    setDeathSaves: (successes, failures) => void dispatch('setDeathSaves', { successes: Math.max(0, Math.min(3, successes)), failures: Math.max(0, Math.min(3, failures)) }),

    rollMount: (which, ability) => {
      const mount = derivedOf(character()).view.mount;
      if (!mount) return refuse('No mount.');
      if (which === 'attack') return act.roll(mount.attack.toHit);
      const spec = mount.saves.find((s) => s.ability === ability) ?? mount.saves[0];
      if (spec) act.roll(spec);
    },
    setMountHp: (hp) => void dispatch('setMountHp', { hp: Math.max(0, Math.floor(hp)) }),
    rechargeAt: (when) => void dispatch('rechargeAt', { when }),

    castSpell: (spellId, sourceId) => {
      const [kind, id] = [sourceId.slice(0, sourceId.indexOf(':')), sourceId.slice(sourceId.indexOf(':') + 1)];
      const spell = character().spells.find((s) => s.id === spellId);
      if (kind === 'at-will') {
        if (spell?.concentration) dispatch('setConcentration', { on: spellId });
        else refuse(`${spell?.name ?? spellId} is cast through its attack row.`);
        return;
      }
      const source =
        kind === 'slot' ? { kind: 'slot' } : kind === 'ring' || kind === 'scroll' || kind === 'item' ? { kind, itemId: id } : { kind: 'auto' };
      dispatch('castSpell', { spell: spellId, source });
    },
    storeSpellInRing: (spellId, level, fromSlot) => {
      const ring = derivedOf(character()).d.ring;
      if (!ring) return refuse('No spell-storing item.');
      dispatch('storeSpellInRing', { itemId: ring.itemId, spell: spellId, level, fromSlot });
    },
    scribeScroll: (spell) => void dispatch('scribeScroll', { spell }),

    command: (name, args) => {
      const res = dispatch(name, args);
      return res.ok ? { ok: true, text: res.text } : res;
    },
    dismissWarnings: () => ui.setState({ warnings: [], refusal: null }),
    setAttackMode: (weaponId, attackId) => {
      if (ui.getState().attackModes[weaponId] !== attackId) ui.setState((s) => ({ attackModes: { ...s.attackModes, [weaponId]: attackId } }));
    },

    // ---- the table -------------------------------------------------------------------------------
    judge: (result) => {
      const s = ui.getState();
      const r = s.lastRoll;
      if (!r || r.kind !== 'd20' || r.spec.kind !== 'attack') return refuse('No attack roll on the stage to judge.');
      // a natural 20 or 1 says nothing about the armor class; any other total narrows it
      const t: TargetMemory = { ...s.target };
      if (!r.nat20 && !r.nat1) {
        if (result === 'hit') {
          t.hitAt = Math.min(t.hitAt ?? r.total, r.total);
          if (t.missAt !== null && t.missAt >= t.hitAt) t.missAt = null;
          if (t.ac !== null && t.ac > r.total) t.ac = null;
        } else {
          t.missAt = Math.max(t.missAt ?? r.total, r.total);
          if (t.hitAt !== null && t.hitAt <= t.missAt) t.hitAt = null;
          if (t.ac !== null && t.ac <= r.total) t.ac = null;
        }
        if (t.ac === null && t.hitAt !== null && t.missAt !== null && t.hitAt === t.missAt + 1) t.ac = t.hitAt;
      }
      // only the last few answers are kept: an answer belongs to the roll on the stage
      const kept = Object.fromEntries(Object.entries(s.verdicts).slice(-7));
      ui.setState({ verdicts: { ...kept, [r.seq]: result }, target: t });
      const chain = ui.getState().turnLog.find((e) => e.id === ui.getState().turnChain);
      if (chain && result === 'miss' && !/-> MISS/.test(chain.line)) logTurn(chain.line.replace(/(\s*\[HP [^\]]*\])?\s*$/, (m) => ` -> MISS${m}`), 'chain');
      emitPlayEvent({ kind: result === 'hit' ? 'attack-hit' : 'attack-miss', at: now(), tags: { roll: 'attack' }, amount: r.total, ...(r.spec.attack ? { sourceId: r.spec.attack.id } : {}) });
    },
    setTargetAc: (ac) => {
      const n = ac === null || !Number.isFinite(ac) ? null : Math.max(1, Math.min(40, Math.floor(ac)));
      ui.setState({ target: { ac: n, hitAt: null, missAt: null } });
    },
    newTarget: () => {
      for (const id of [...character().combat.targetStates]) dispatch('toggleTargetState', { id });
      ui.setState({ target: { ...NO_TARGET }, verdicts: {} });
    },
    endTurn: async () => {
      const s = ui.getState();
      const text = turnReceipt(character(), s.turnLog.map((e) => e.line), R());
      // the turn's one line takes the caption; the copy is made here, once, whatever auto copy says
      restoring = true;
      // the stage is cleared with it: off his turn it shows what comes at him
      ui.setState({ dmLines: [text], turnLog: [], turnChain: null, phase: 'theirs', copiedSeq: null, lastRoll: null, ended: { depth: store.getState().past.length, turnLog: s.turnLog, turnChain: s.turnChain, dmLines: s.dmLines, lastRoll: s.lastRoll } });
      restoring = false;
      const shown = shownNow([text]).join('\n');
      if (!clipboard) return false;
      try {
        await clipboard.writeText(shown);
        ui.setState({ copiedText: shown });
        return true;
      } catch {
        return false;
      }
    },
    startTurn: () => {
      // what happened off his turn (what he took, the reaction he spent, a save) is one line for the DM
      const theirs = ui.getState().turnLog.map((e) => e.line);
      dispatch('newTurn', undefined, { dm: false });
      const text = theirs.length
        ? turnReceipt(character(), theirs, R())
            .replace(/^\[TURN\]/, '[THEIR TURN]')
            // the old sheet's button names mean nothing to the DM
            .replace(/\s*\(Cloak suppressed until ↻ New Turn\)/g, ' (Cloak of Displacement off until his next turn)')
        : null;
      restoring = true;
      ui.setState({ phase: 'mine', turnLog: [], turnChain: null, lastRoll: null, ended: null, ...(text ? { dmLines: [text], copiedSeq: null } : {}) });
      restoring = false;
      if (text && clipboard) {
        const shown = shownNow([text]).join('\n');
        clipboard.writeText(shown).then(
          () => ui.setState({ copiedText: shown }),
          () => {},
        );
      }
    },
    note: (text) => {
      const line = actionReceipt(character(), text, R());
      ui.setState({ dmLines: [line] });
      logTurn(line);
    },
    revive: () => {
      const res = dispatch('setDeathSaves', { successes: 0, failures: 0 }, { dm: false });
      if (!res.ok) return;
      if (character().vitals.hp === 0) dispatch('setHp', { hp: 1 }, { dm: false });
      ui.setState({ killed: null });
      act.note('The DM brought him back: 1 HP, death saves cleared');
    },
  };

  // ---- the controller ----------------------------------------------------------------------------
  let lastController: PlayController | null = null;
  let lastKey: [Character, UiState, number, number] | null = null;

  function getController(): PlayController {
    const st = store.getState();
    const c = st.character;
    const u = ui.getState();
    if (lastController && lastKey && lastKey[0] === c && lastKey[1] === u && lastKey[2] === st.past.length && lastKey[3] === st.future.length) return lastController;
    lastController = buildController(c, u, st, act, R(), derivedOf(c));
    lastKey = [c, u, st.past.length, st.future.length];
    return lastController;
  }

  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  const unsubA = store.subscribe(notify);
  const unsubB = ui.subscribe(notify);

  return {
    getController,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    actions: act,
    ui,
    store,
    destroy() {
      unsubStore();
      unsubCopy();
      unsubA();
      unsubB();
      listeners.clear();
    },
  };
}

// ---- building the controller ---------------------------------------------------------------------

/** What `after` worked out for a character already (per command and arguments), so a card that asks on every render costs one run. */
const considered = new WeakMap<Character, Map<string, { ui: UiState; out: Consideration } | null>>();

function buildController(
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
        name: a.kind === 'concentration' ? (c.spells.find((s) => s.id === a.id)?.name ?? CONCENTRATION_OPTIONS.find((o) => o.id === a.id)?.name ?? a.label) : a.label,
        tag: a.kind,
      })),
  ];

  const shown = shownNames(c, view);
  const log: LogLine[] = c.log
    .slice(-40)
    .reverse()
    .map((l, i, arr) => ({ seq: arr.length - i, text: shown.text(l.text), ...(LOG_TONE[l.kind] ? { tone: LOG_TONE[l.kind] } : l.kind === 'hp' ? { tone: /heal|regain|\+\d+ HP/i.test(l.text) ? 'heal' : 'damage' } : {}) }));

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
    economy: { action: c.combat.economy.action, bonus: c.combat.economy.bonus, reaction: c.combat.economy.reaction, sneak: c.combat.economy.sneakAttack },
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
          ? { kind: 'dead', by: u.killed ? 'massive' : 'saves', ...(u.killed ? { left: u.killed.left, max: u.killed.max } : {}) }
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

  const defense = (attackRoll: number | null, damage: number | null): Defense => {
    const verdict = attackRoll === null ? null : attackRoll >= ac ? 'hit' : 'miss';
    const options: DefenseOption[] = [];
    const spent = c.combat.economy.reaction ? 'Reaction already used this round' : undefined;
    const shield = view.reactions.find((r) => r.sources && effectsOfSpell(r.id));
    if (verdict === 'hit' && shield && !live.shieldUp && attackRoll !== null) {
      const shieldAc = ac + (d.ac.withShieldSpell - d.ac.base.total);
      const saves = attackRoll < shieldAc;
      options.push({
        id: shield.id,
        name: shield.name,
        note: `AC ${shieldAc}`,
        outcome: saves ? { kind: 'miss' } : { kind: 'hit' },
        best: saves,
        usesReaction: true,
        sources: (shield.sources ?? []).filter((x) => !x.caveat && !x.blockedBy).map((x) => ({ id: x.id, label: x.label, count: x.count })),
        ...(spent ? { unavailable: spent } : {}),
      });
    }
    if (damage !== null && verdict !== 'miss') {
      const half = (n: number) => Math.floor(n / 2);
      const taken = resistAll ? half(damage) : damage;
      if (view.reactions.some((r) => r.id === 'uncanny-dodge')) {
        options.push({ id: 'uncanny-dodge', name: view.reactions.find((r) => r.id === 'uncanny-dodge')!.name, note: 'Halve it', outcome: { kind: 'take', amount: half(taken) }, usesReaction: true, ...(spent ? { unavailable: spent } : {}) });
      }
      options.push({ id: 'none', name: 'No reaction', note: resistAll ? 'Halved by resistance' : 'Full damage', outcome: { kind: 'take', amount: taken }, usesReaction: false });
    }
    return { verdict, ac, options };
  };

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

export type { AmountResult, D20Result };
