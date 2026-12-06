/**
 * Local play session on top of defaultView: enough state and rules for the screens to behave
 * truthfully (real dice, the legacy advantage and Sneak Attack rules, hit points, pools, item
 * moves, and previews of all of these). The live state is kept in localStorage under its own key
 * (PLAY_KEY) so a reload loses nothing. The real store and engine replace
 * this file behind usePlay(); components never import it for rules.
 */
import { create } from 'zustand';
import { defaultView } from '../view/defaultView';
import type {
  AmountResult,
  D20Result,
  Defense,
  DefenseOption,
  DiceGroup,
  LiveState,
  LoadSummary,
  LogLine,
  PlayActions,
  PlayController,
  PreviewEffects,
  RollOutlook,
  RollResult,
  SpeedNow,
  StateGroup,
} from '../view/controller';
import type { AttackView, DamageSpec, ItemView, PlayView, RollSpec } from '../view/types';
import { rollDice, signed } from './dice';
import { outlookFor, sneakFor } from './rollMods';

const view: PlayView = defaultView;

const INCAPACITATING = ['incapacitated', 'paralyzed', 'stunned', 'petrified', 'unconscious'];
const CLOAK_SUPPRESSING = ['grappled', 'restrained', ...INCAPACITATING];
/** Legacy sheet: these conditions set speed to 0 (legacy/index.html, computeDerived). */
const SPEED_ZERO = ['grappled', 'restrained', ...INCAPACITATING];

let seq = 0;
const next = () => ++seq;

function initialLive(): LiveState {
  return {
    theme: 'paper',
    tab: 'combat',
    panel: null,
    pinned: false,
    pickerOpen: false,
    searchOpen: false,
    rollMode: 'normal',
    preview: null,
    hp: view.vitals.hp,
    tempHp: view.vitals.tempHp,
    ward: false,
    pools: Object.fromEntries(view.pools.map((p) => [p.id, p.max])),
    ringStored: (view.pools.find((p) => p.id === 'ring')?.pips ?? []).map(() => true),
    hitDice: Object.fromEntries(view.hitDice.map((h) => [h.die, h.max])),
    economy: { action: false, bonus: false, reaction: false, sneak: false },
    conditions: [],
    states: [],
    targetStates: [],
    shieldUp: false,
    cloakOn: true,
    cloakOffBy: null,
    resistAll: false,
    moveMode: view.vitals.moveMode,
    concentration: null,
    concentrationDc: null,
    inspiration: false,
    cover: 0,
    exhaustion: 0,
    items: view.inventory.items.map((i) => ({ ...i })),
    selectedItemId: null,
    lastRoll: null,
    lastAttack: null,
    log: [],
    dmLines: [],
    autoCopy: true,
    copiedSeq: null,
    undoDepth: 0,
  };
}

type Store = LiveState & PlayActions;

const pushLog = (log: LogLine[], text: string, tone?: LogLine['tone']): LogLine[] => [{ seq: next(), text, tone }, ...log].slice(0, 40);

function rollAmount(spec: DamageSpec, opts: { crit: boolean; extra?: DiceGroup[] }): { groups: DiceGroup[]; total: number } {
  const groups: DiceGroup[] = spec.terms.map((t) => {
    const doubled = opts.crit && t.critDoubles !== false;
    return { label: t.label, kind: t.kind, ...(t.type ? { type: t.type } : {}), sides: t.sides, dice: rollDice(doubled ? t.count * 2 : t.count, t.sides), ...(opts.crit ? { doubled } : {}) };
  });
  if (opts.extra) groups.push(...opts.extra);
  const total = groups.reduce((sum, g) => sum + g.dice.reduce((a, b) => a + b, 0), 0) + spec.flat;
  return { groups, total };
}

/** One roll as the line the DM reads. */
function dmLine(r: RollResult): string {
  if (r.kind === 'd20') {
    const pool = r.outlook.pool === 1 ? '1d20' : `${r.outlook.pool}d20${r.outlook.mode === 'dis' ? ' keep lowest' : ' keep highest'}`;
    // exactly one die is bracketed: the one that counts
    const at = r.dice.indexOf(r.kept);
    const dice = r.dice.map((d, i) => (i === at ? `[${d}]` : String(d))).join(' ');
    const boosts = (r.boosts ?? [])
      .map((b) => (b.kind === 'extra-d20' ? `, ${b.name} d20: ${b.dice.map((d) => (at < 0 && d === r.kept ? `[${d}]` : String(d))).join(' ')}` : `, ${b.name} +${b.dice.reduce((a, d) => a + d, 0)} (${b.dice.join('+')})`))
      .join('');
    return `[ROLL] ${r.title}: ${r.total} (${pool}: ${dice}${boosts}, ${signed(r.bonus).replace('−', '-')}${r.nat20 ? ', natural 20' : ''}${r.nat1 ? ', natural 1' : ''})`;
  }
  const parts = r.groups.map((g) => `${g.dice.length}d${g.sides}[${g.dice.join(',')}] ${g.label}`).join(' + ');
  return `[ROLL] ${r.title}: ${r.total}${r.kind === 'damage' ? ' damage' : ''} (${parts}${r.flat ? ` + ${r.flat}` : ''}${r.crit ? ', critical hit' : ''})`;
}
const statusLine = (s: LiveState): string =>
  `[HP ${s.hp}/${view.vitals.hpMax}${s.tempHp ? `+${s.tempHp}` : ''} | AC ${view.vitals.ac + s.cover + (s.shieldUp ? view.vitals.shieldSpellBonus : 0)} | ${view.vitals.cloak.name} ${s.cloakOn ? 'on' : 'off'}]`;
export const dmTextOf = (s: LiveState): string => (s.dmLines.length ? `${s.dmLines.join('\n')}\n${statusLine(s)}` : '');

const attackById = (id: string): AttackView | undefined => view.attacks.find((a) => a.id === id);
const allStates = () => [...view.states.conditions, ...view.states.self, ...view.states.target];

/** Applies a state toggle to a copy of the state, with the side effects the legacy sheet has. */
function withToggle<T extends Pick<LiveState, StateGroup | 'cloakOn' | 'cloakOffBy' | 'concentration' | 'concentrationDc'>>(s: T, group: StateGroup, id: string): T {
  const on = !s[group].includes(id);
  const out = { ...s, [group]: on ? [...s[group], id] : s[group].filter((x) => x !== id) };
  // a suppressed cloak works again as soon as the last suppressing condition ends
  if (group === 'conditions' && !on && s.cloakOffBy === 'condition' && !out.conditions.some((x) => CLOAK_SUPPRESSING.includes(x))) {
    out.cloakOn = true;
    out.cloakOffBy = null;
  }
  if (group === 'conditions' && on) {
    if (CLOAK_SUPPRESSING.includes(id)) {
      out.cloakOn = false;
      out.cloakOffBy = s.cloakOffBy ?? 'condition';
    }
    if (INCAPACITATING.includes(id) && s.concentration) {
      out.concentration = null;
      out.concentrationDc = null;
    }
  }
  return out;
}

/** What taking `amount` damage would do. Temporary hit points go first; the ward turns 0 into 1. */
function afterDamage(s: Pick<LiveState, 'hp' | 'tempHp' | 'ward' | 'concentration'>, amount: number) {
  const fromTemp = Math.min(s.tempHp, amount);
  let hp = Math.max(0, s.hp - (amount - fromTemp));
  const wardSpent = hp === 0 && s.ward && s.hp > 0;
  if (wardSpent) hp = 1;
  return { hp, tempHp: s.tempHp - fromTemp, wardSpent, concentrationDc: s.concentration ? Math.max(10, Math.floor(amount / 2)) : null };
}

// ---- undo: every change to the character is remembered; view state (tabs, panels, rolls) is not
const GAME_KEYS = ['hp', 'tempHp', 'ward', 'pools', 'ringStored', 'hitDice', 'economy', 'conditions', 'states', 'targetStates', 'shieldUp', 'cloakOn', 'cloakOffBy', 'resistAll', 'moveMode', 'concentration', 'concentrationDc', 'inspiration', 'cover', 'exhaustion', 'items'] as const;
/** Undo also puts the outcome stage back: the roll that was showing, its attack and its DM lines. */
const UNDO_KEYS = [...GAME_KEYS, 'lastRoll', 'lastAttack', 'dmLines'] as const;
type Game = Pick<LiveState, (typeof UNDO_KEYS)[number]>;
const past: Game[] = [];

// ---- persistence: the stand-in's live state survives a reload
const PLAY_KEY = 'sheet.play.v2';
const SAVE_KEYS = [...UNDO_KEYS, 'theme', 'tab', 'autoCopy', 'log', 'copiedSeq'] as const;
function loadSaved(): Partial<LiveState> {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(PLAY_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as { v?: number; state?: Partial<LiveState> };
    if (v.v !== 2 || !v.state || typeof v.state !== 'object') return {};
    const st = v.state;
    seq = Math.max(seq, st.lastRoll?.seq ?? 0, ...(st.log ?? []).map((l) => l.seq));
    return Object.fromEntries(SAVE_KEYS.filter((k) => st[k] !== undefined).map((k) => [k, st[k]])) as Partial<LiveState>;
  } catch {
    return {};
  }
}
let saveQueued = false;
function queueSave() {
  if (saveQueued) return;
  saveQueued = true;
  queueMicrotask(() => {
    saveQueued = false;
    try {
      const s = useSession.getState();
      localStorage.setItem(PLAY_KEY, JSON.stringify({ v: 2, state: Object.fromEntries(SAVE_KEYS.map((k) => [k, s[k]])) }));
    } catch {
      /* storage unavailable: the session lasts for this visit */
    }
  });
}

export const useSession = create<Store>()((set, get) => ({
  ...initialLive(),
  ...loadSaved(),

  setTheme: (theme) => set({ theme }),
  setTab: (tab) => set({ tab }),
  togglePanel: (panel) => set((s) => ({ panel: s.panel === panel ? null : panel })),
  openPanel: (panel) => set({ panel }),
  closePanel: () => set({ panel: null }),
  setPinned: (pinned) => set({ pinned }),
  setPickerOpen: (pickerOpen) => set((s) => ({ pickerOpen, preview: pickerOpen ? s.preview : null })),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setRollMode: (rollMode) => set({ rollMode }),
  setPreview: (preview) => {
    const cur = get().preview;
    if (JSON.stringify(cur) !== JSON.stringify(preview)) set({ preview });
  },

  roll: (spec: RollSpec) => {
    const s = get();
    const outlook = outlookFor(s, spec);
    const dice = rollDice(outlook.pool, 20);
    const kept = outlook.mode === 'dis' ? Math.min(...dice) : Math.max(...dice);
    const result: D20Result = {
      kind: 'd20',
      seq: next(),
      title: spec.label,
      spec,
      dice,
      kept,
      outlook,
      bonus: spec.bonus,
      total: kept + spec.bonus,
      nat20: spec.kind === 'attack' && kept === 20,
      nat1: spec.kind === 'attack' && kept === 1,
    };
    const isAttack = spec.kind === 'attack';
    const attack = spec.attack ? attackById(spec.attack.id) : undefined;
    set({
      lastRoll: result,
      dmLines: [dmLine(result)],
      lastAttack: isAttack ? result : s.lastAttack,
      // legacy rules: Hidden ends with the attack roll; Inspiration is spent on the roll it helped
      states: isAttack ? s.states.filter((x) => x !== 'hidden') : s.states,
      inspiration: outlook.adv.includes('Inspiration') ? false : s.inspiration,
      economy: attack ? { ...s.economy, ...(attack.cost === 'reaction' ? { reaction: true } : { action: true }) } : s.economy,
      log: pushLog(s.log, `${spec.label}: ${result.total}${result.nat20 ? ' (natural 20)' : ''}${result.nat1 ? ' (natural 1)' : ''}`, 'roll'),
    });
  },

  rollDamage: (attackId) => {
    const s = get();
    const attack = attackById(attackId);
    if (!attack) return;
    const lastHit = s.lastAttack && s.lastAttack.spec.attack?.id === attackId ? s.lastAttack : null;
    const crit = !!lastHit?.nat20;
    const outlook: RollOutlook = lastHit?.outlook ?? (attack.toHit ? outlookFor(s, attack.toHit) : { pool: 1, mode: 'normal', adv: [], dis: [], canceled: false });
    const sneak = sneakFor(s, attack, outlook);
    const extra: DiceGroup[] = [];
    if (attack.sneak && sneak?.applies) {
      extra.push({ label: 'Sneak Attack', kind: 'sneak', ...(attack.damage.terms[0]?.type ? { type: attack.damage.terms[0].type } : {}), sides: 6, dice: rollDice(attack.sneak.dice * (crit ? 2 : 1), 6), ...(crit ? { doubled: true } : {}) });
    }
    const { groups, total } = rollAmount(attack.damage, { crit, extra });
    const result: AmountResult = { kind: 'damage', seq: next(), title: `${attack.name}: damage`, groups, flat: attack.damage.flat, total, crit, type: attack.damage.type, attackId };
    set({
      lastRoll: result,
      dmLines: lastHit ? [...s.dmLines.slice(0, 4), dmLine(result)] : [dmLine(result)],
      economy: { ...s.economy, ...(extra.length && attack.cost !== 'reaction' ? { sneak: true } : {}) },
      log: pushLog(s.log, `${attack.name}: ${total} damage${crit ? ' (critical hit)' : ''}`, 'damage'),
    });
  },

  rollRider: (attackId, riderId) => {
    const s = get();
    const attack = attackById(attackId);
    const rider = attack?.riders?.find((r) => r.id === riderId);
    if (!attack || !rider) return;
    const { groups, total } = rollAmount(rider.damage, { crit: false });
    const riderResult: AmountResult = { kind: 'damage', seq: next(), title: `${attack.name}: ${rider.label.toLowerCase()}`, groups, flat: rider.damage.flat, total, crit: false, type: rider.damage.type, attackId };
    set({
      lastRoll: riderResult,
      dmLines: [...s.dmLines.slice(0, 4), dmLine(riderResult)],
      log: pushLog(s.log, `${attack.name}, ${rider.label.toLowerCase()}: ${total} ${rider.damage.type}`, 'damage'),
    });
  },

  copyLastRoll: async () => {
    const s = get();
    const text = dmTextOf(s);
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      set({ copiedSeq: s.lastRoll?.seq ?? null });
      return true;
    } catch {
      return false;
    }
  },
  toggleAutoCopy: () => set((s) => ({ autoCopy: !s.autoCopy })),
  undo: () => {
    const g = past.pop();
    if (!g) return;
    undoing = true;
    set((s) => ({ ...g, undoDepth: past.length, preview: null, copiedSeq: null, log: pushLog(s.log, 'Undo', 'state') }));
    undoing = false;
  },

  dismissRoll: () => set({ lastRoll: null }),

  boostRoll: (boostId) => {
    const s = get();
    const b = view.rollBoosts.find((x) => x.id === boostId);
    const r = s.lastRoll;
    if (!b || !r || r.kind !== 'd20' || (s.pools[b.poolId] ?? 0) <= 0 || !b.appliesTo.includes(r.spec.kind)) return;
    if (r.boosts?.some((x) => x.name === b.name)) return;
    const dice = b.kind === 'extra-d20' ? rollDice(1, 20) : rollDice(b.dice?.count ?? 1, b.dice?.sides ?? 4);
    const sides = b.kind === 'extra-d20' ? 20 : (b.dice?.sides ?? 4);
    // an extra d20 replaces the kept die when it is higher; added dice go on the total
    const kept = b.kind === 'extra-d20' ? Math.max(r.kept, dice[0] ?? 0) : r.kept;
    const added = [...(r.boosts ?? []), { name: b.name, sides, dice, kind: b.kind }]
      .filter((x) => x.kind === 'add-dice')
      .reduce((sum, x) => sum + x.dice.reduce((a, d) => a + d, 0), 0);
    const result: D20Result = {
      ...r,
      seq: next(),
      kept,
      total: kept + r.bonus + added,
      nat20: r.spec.kind === 'attack' && kept === 20,
      nat1: r.spec.kind === 'attack' && kept === 1,
      boosts: [...(r.boosts ?? []), { name: b.name, sides, dice, kind: b.kind }],
    };
    set({
      lastRoll: result,
      dmLines: [dmLine(result)],
      lastAttack: r.spec.kind === 'attack' ? result : s.lastAttack,
      pools: { ...s.pools, [b.poolId]: (s.pools[b.poolId] ?? 0) - 1 },
      log: pushLog(s.log, `${b.name} on ${r.title}: ${result.total}`, 'spend'),
    });
  },

  rest: (kind) => {
    const s = get();
    const pools = { ...s.pools };
    for (const p of view.pools) {
      if (p.recharge === 'short rest' || (kind === 'long' && p.recharge === 'long rest')) pools[p.id] = p.max;
    }
    const suppressed = s.conditions.some((c) => CLOAK_SUPPRESSING.includes(c));
    const patch: Partial<LiveState> = { pools, economy: { action: false, bonus: false, reaction: false, sneak: false }, shieldUp: false, resistAll: false, concentrationDc: null, cloakOn: !suppressed, cloakOffBy: suppressed ? 'condition' : null };
    if (kind === 'long') {
      // 2014 PHB p. 186: all hit points, spent hit dice up to half the total (minimum 1), one level of exhaustion
      patch.hp = view.vitals.hpMax;
      const total = view.hitDice.reduce((sum, h) => sum + h.max, 0);
      let back = Math.max(1, Math.floor(total / 2));
      const hitDice = { ...s.hitDice };
      for (const h of view.hitDice) {
        const give = Math.min(back, h.max - (hitDice[h.die] ?? 0));
        hitDice[h.die] = (hitDice[h.die] ?? 0) + give;
        back -= give;
      }
      patch.hitDice = hitDice;
      patch.exhaustion = Math.max(0, s.exhaustion - 1);
      patch.concentration = null;
    }
    patch.log = pushLog(s.log, kind === 'long' ? 'Long rest' : 'Short rest', 'state');
    set(patch);
  },

  toggleState: (group, id) => {
    const s = get();
    const on = !s[group].includes(id);
    const after = withToggle(s, group, id);
    const def = allStates().find((d) => d.id === id);
    set({
      [group]: after[group],
      cloakOn: after.cloakOn,
      cloakOffBy: after.cloakOffBy,
      concentration: after.concentration,
      concentrationDc: after.concentrationDc,
      log: pushLog(s.log, `${def?.name ?? id}: ${on ? 'on' : 'off'}`, 'state'),
    });
  },

  setPool: (id, value) => {
    const pool = view.pools.find((p) => p.id === id);
    if (!pool) return;
    set((s) => {
      const v = Math.max(0, Math.min(pool.max, value));
      const was = s.pools[id] ?? 0;
      if (v === was) return s;
      return { pools: { ...s.pools, [id]: v }, log: pushLog(s.log, `${pool.name}: ${v < was ? 'spent' : 'restored'} ${Math.abs(v - was)} (${v} left)`, 'spend') };
    });
  },
  setRingStored: (index, stored) =>
    set((s) => {
      const ringStored = s.ringStored.map((v, i) => (i === index ? stored : v));
      return { ringStored, pools: { ...s.pools, ring: ringStored.filter(Boolean).length } };
    }),
  setHitDie: (die, value) => {
    const hd = view.hitDice.find((h) => h.die === die);
    if (!hd) return;
    set((s) => ({ hitDice: { ...s.hitDice, [die]: Math.max(0, Math.min(hd.max, value)) } }));
  },
  rollHitDie: (die) => {
    const s = get();
    const hd = view.hitDice.find((h) => h.die === die);
    const left = s.hitDice[die] ?? 0;
    if (!hd || left <= 0) return;
    const sides = Number(die.slice(1));
    const con = view.abilities.find((a) => a.key === 'CON')?.mod ?? 0;
    const dice = rollDice(1, sides);
    const total = Math.max(0, (dice[0] ?? 0) + con);
    const hp = Math.min(view.vitals.hpMax, s.hp + total);
    const result: AmountResult = { kind: 'healing', seq: next(), title: `Hit die ${die} (${hd.source})`, groups: [{ label: 'hit die', kind: 'healing', sides, dice }], flat: con, total, crit: false, type: 'healing' };
    set({ hitDice: { ...s.hitDice, [die]: left - 1 }, hp, lastRoll: result, dmLines: [dmLine(result)], log: pushLog(s.log, `Hit die ${die}: healed ${hp - s.hp} (${hp} / ${view.vitals.hpMax})`, 'heal') });
  },
  toggleEconomy: (key) => set((s) => ({ economy: { ...s.economy, [key]: !s.economy[key] } })),

  newTurn: () =>
    set((s) => ({
      economy: { action: false, bonus: false, reaction: false, sneak: false },
      shieldUp: false,
      resistAll: false,
      states: s.states.filter((x) => x !== 'steady-aim' && x !== 'dodging'),
      cloakOn: !s.conditions.some((c) => CLOAK_SUPPRESSING.includes(c)),
      cloakOffBy: s.conditions.some((c) => CLOAK_SUPPRESSING.includes(c)) ? ('condition' as const) : null,
      log: pushLog(s.log, 'New turn', 'state'),
    })),

  damage: (amount, note) => {
    if (!(amount > 0)) return;
    const s = get();
    const after = afterDamage(s, amount);
    set({
      tempHp: after.tempHp,
      hp: after.hp,
      ward: after.wardSpent ? false : s.ward,
      cloakOn: false,
      cloakOffBy: 'damage',
      concentrationDc: after.concentrationDc,
      log: pushLog(s.log, `Took ${amount} damage${note ? ` (${note})` : ''}: ${after.hp} / ${view.vitals.hpMax}${after.wardSpent ? `. ${view.vitals.ward.name} spent` : ''}`, 'damage'),
    });
  },
  heal: (amount, note) => {
    if (!(amount > 0)) return;
    const s = get();
    const hp = Math.min(view.vitals.hpMax, s.hp + amount);
    set({ hp, log: pushLog(s.log, `Healed ${hp - s.hp}${note ? ` (${note})` : ''}: ${hp} / ${view.vitals.hpMax}`, 'heal') });
  },
  setTempHp: (amount) => set({ tempHp: Math.max(0, Math.floor(amount) || 0) }),
  toggleShieldSpell: () => set((s) => ({ shieldUp: !s.shieldUp })),

  useBonusAction: (id, option) => {
    const s = get();
    const b = view.bonusActions.find((x) => x.id === id);
    if (!b) return;
    if (b.poolId && (s.pools[b.poolId] ?? 0) <= 0) return;
    const patch: Partial<LiveState> = { economy: { ...s.economy, bonus: true } };
    if (b.poolId) patch.pools = { ...s.pools, [b.poolId]: (s.pools[b.poolId] ?? 0) - 1 };
    let text = option ? `${b.name}: ${option}` : b.name;
    if (id === 'steady-aim' && !s.states.includes('steady-aim')) patch.states = [...s.states, 'steady-aim'];
    if (id === 'cunning-action' && option === 'Hide' && !s.states.includes('hidden')) patch.states = [...s.states, 'hidden'];
    if (id === 'raven-queen') patch.resistAll = true;
    if (b.heal) {
      const { groups, total } = rollAmount(b.heal, { crit: false });
      const hp = Math.min(view.vitals.hpMax, s.hp + total);
      patch.hp = hp;
      patch.lastRoll = { kind: 'healing', seq: next(), title: b.name, groups, flat: b.heal.flat, total, crit: false, type: 'healing' };
      patch.dmLines = [dmLine(patch.lastRoll)];
      text = `${b.name}: healed ${hp - s.hp}`;
    }
    patch.log = pushLog(s.log, text, 'spend');
    set(patch);
  },

  castReaction: (reactionId, sourceId) => {
    const s = get();
    const r = view.reactions.find((x) => x.id === reactionId);
    if (!r) return;
    const src = r.sources?.find((x) => x.id === sourceId);
    const patch: Partial<LiveState> = { economy: { ...s.economy, reaction: true } };
    if (src?.kind === 'slot') {
      if ((s.pools.sorc ?? 0) <= 0) return;
      patch.pools = { ...s.pools, sorc: (s.pools.sorc ?? 0) - 1 };
    }
    if (src?.kind === 'ring') {
      const i = ringIndexFor(s, r.name);
      if (i < 0) return;
      const ringStored = s.ringStored.map((v, idx) => (idx === i ? false : v));
      patch.ringStored = ringStored;
      patch.pools = { ...s.pools, ring: ringStored.filter(Boolean).length };
    }
    if (src?.kind === 'scroll') {
      const item = s.items.find((it) => it.kind === 'scroll' && it.name.endsWith(r.name));
      if (!item || item.qty <= 0) return;
      patch.items = s.items.map((it) => (it.id === item.id ? { ...it, qty: it.qty - 1 } : it));
    }
    if (reactionId === 'shield') patch.shieldUp = true;
    patch.log = pushLog(s.log, `${r.name}${src ? ` from ${src.label.toLowerCase()}` : ''}`, 'spend');
    set(patch);
  },

  resolveDefense: (optionId, sourceId, damage) => {
    const s = get();
    const resisted = (n: number) => (s.resistAll ? Math.floor(n / 2) : n);
    if (optionId === 'shield') {
      get().castReaction('shield', sourceId);
      return;
    }
    if (damage === null) return;
    if (optionId === 'uncanny-dodge') {
      get().castReaction('uncanny-dodge');
      get().damage(Math.floor(resisted(damage) / 2), 'Uncanny Dodge');
      return;
    }
    get().damage(resisted(damage), s.resistAll ? 'resisted' : undefined);
  },

  answerConcentration: (kept) =>
    set((s) => ({
      concentrationDc: null,
      concentration: kept ? s.concentration : null,
      log: pushLog(s.log, kept ? 'Concentration kept' : 'Concentration lost', 'state'),
    })),

  setMoveMode: (moveMode) => set({ moveMode }),
  setConcentration: (concentration) => set({ concentration, concentrationDc: null }),
  toggleInspiration: () => set((s) => ({ inspiration: !s.inspiration })),
  setCover: (cover) => set({ cover }),
  setExhaustion: (level) => set({ exhaustion: Math.max(0, Math.min(6, level)) }),

  selectItem: (selectedItemId) => set({ selectedItemId }),
  moveItem: (id, where) => {
    const s = get();
    const item = s.items.find((i) => i.id === id);
    if (!item || JSON.stringify(item.where) === JSON.stringify(where)) return;
    set({
      items: s.items.map((i) => (i.id === id ? { ...i, where } : i)),
      log: pushLog(s.log, `Moved ${item.name}: ${describeWhere(item, s.items)} to ${describeWhere({ ...item, where }, s.items)}`, 'state'),
    });
  },
  useItem: (id) => {
    const s = get();
    const item = s.items.find((i) => i.id === id);
    if (!item?.use || item.qty <= 0) return;
    const patch: Partial<LiveState> = {
      items: s.items.map((i) => (i.id === id ? { ...i, qty: i.qty - 1 } : i)),
      economy: { ...s.economy, ...(item.use.cost === 'action' ? { action: true } : item.use.cost === 'bonus' ? { bonus: true } : {}) },
    };
    let text = `${item.use.label}: ${item.name}`;
    if (item.use.heal) {
      const { groups, total } = rollAmount(item.use.heal, { crit: false });
      const hp = Math.min(view.vitals.hpMax, s.hp + total);
      patch.hp = hp;
      patch.lastRoll = { kind: 'healing', seq: next(), title: item.name, groups, flat: item.use.heal.flat, total, crit: false, type: 'healing' };
      patch.dmLines = [dmLine(patch.lastRoll)];
      text = `${item.name}: healed ${hp - s.hp}`;
    }
    if (item.use.effect === 'death-ward') patch.ward = true;
    patch.log = pushLog(s.log, text, 'heal');
    set(patch);
  },
}));

let undoing = false;
let lastPush = 0;
useSession.subscribe((s, prev) => {
  if (!SAVE_KEYS.every((k) => s[k] === prev[k])) queueSave();
  if (undoing) return;
  // a step is any change to the character, or a new roll
  if (!GAME_KEYS.every((k) => s[k] === prev[k]) || (s.lastRoll !== prev.lastRoll && s.lastRoll !== null)) {
    // changes made within one action (a reaction, then its damage) are one step
    const now = performance.now();
    if (now - lastPush > 40) past.push(Object.fromEntries(UNDO_KEYS.map((k) => [k, prev[k]])) as Game);
    lastPush = now;
    if (past.length > 60) past.shift();
    if (s.undoDepth !== past.length) {
      undoing = true;
      useSession.setState({ undoDepth: past.length });
      undoing = false;
    }
  }
  // a new roll goes to the clipboard as it is made, when that is switched on
  if (s.lastRoll && s.lastRoll !== prev.lastRoll && s.autoCopy && s.copiedSeq !== s.lastRoll.seq) {
    const seq = s.lastRoll.seq;
    navigator.clipboard?.writeText(dmTextOf(s)).then(
      () => useSession.getState().lastRoll?.seq === seq && useSession.setState({ copiedSeq: seq }),
      () => {},
    );
  }
});

/** The first stored Ring pip that holds the named spell (pips are lettered by the spell's initial). */
function ringIndexFor(s: Pick<LiveState, 'ringStored'>, spellName: string): number {
  const pips = view.pools.find((p) => p.id === 'ring')?.pips ?? [];
  return pips.findIndex((p, idx) => p.title.startsWith(spellName) && s.ringStored[idx]);
}

export function describeWhere(item: ItemView, items: ItemView[]): string {
  const w = item.where;
  switch (w.at) {
    case 'worn':
      return w.slot;
    case 'skin':
      return 'On skin';
    case 'carried':
      return w.slot ?? 'Carried';
    case 'container':
      return items.find((i) => i.id === w.id)?.name ?? 'Container';
    case 'stash':
      return w.place;
    case 'unplaced':
      return 'Not placed yet';
  }
}

const stackWeight = (i: ItemView): number => (i.weight ?? 0) * i.qty;

export function loadOf(items: ItemView[], capacity: number, conditions: string[]): LoadSummary {
  const carried = items.filter((i) => i.where.at === 'worn' || i.where.at === 'carried').reduce((sum, i) => sum + stackWeight(i), 0);
  const rounded = Math.round(carried * 100) / 100;
  if (conditions.includes('petrified')) return { carried: rounded, capacity, canFly: false, reason: 'Petrified: no flight.' };
  const canFly = rounded <= capacity;
  return { carried: rounded, capacity, canFly, reason: canFly ? 'Load within carrying capacity: flight available.' : 'Load over carrying capacity: no flight.' };
}

export function containerLoadOf(items: ItemView[], containerId: string): number {
  const sum = items.filter((i) => i.where.at === 'container' && i.where.id === containerId).reduce((s, i) => s + stackWeight(i), 0);
  return Math.round(sum * 100) / 100;
}

function speedOf(s: Pick<LiveState, 'conditions' | 'states' | 'exhaustion' | 'moveMode'>, load: LoadSummary): SpeedNow {
  const stop = s.conditions.find((c) => SPEED_ZERO.includes(c));
  const stopName = stop ? allStates().find((d) => d.id === stop)?.name : undefined;
  if (stopName) return { value: 0, unit: 'ft', zero: true, reason: stopName };
  if (s.states.includes('steady-aim')) return { value: 0, unit: 'ft', zero: true, reason: 'Steady Aim' };
  if (s.exhaustion >= 5) return { value: 0, unit: 'ft', zero: true, reason: 'Exhaustion 5' };
  const mode = view.vitals.moveModes.find((m) => m.id === s.moveMode) ?? view.vitals.moveModes[0];
  const grounded = s.moveMode === 'boots' && !load.canFly;
  const n = Number((grounded ? '30' : mode?.speed ?? '').match(/\d+/)?.[0] ?? 0);
  const value = s.exhaustion >= 2 ? Math.floor(n / 2) : n;
  const unit = grounded || s.moveMode === 'foot' ? 'ft on foot' : s.moveMode === 'boots' ? 'ft fly, hover' : 'ft fly, mounted';
  return { value, unit, zero: false, reason: grounded ? load.reason : s.exhaustion >= 2 ? `Exhaustion ${s.exhaustion}: halved` : undefined };
}

const suppressor = (conditions: string[]): string | null => {
  const id = conditions.find((x) => CLOAK_SUPPRESSING.includes(x));
  return id ? (allStates().find((d) => d.id === id)?.name ?? id) : null;
};
const sameOutlook = (a: RollOutlook, b: RollOutlook) => a.pool === b.pool && a.mode === b.mode;

/** Builds the controller the screens use from the session store. */
export function useSessionController(): PlayController {
  const s = useSession();
  const capacity = view.inventory.carryCapacity;
  const load = loadOf(s.items, capacity, s.conditions);
  const ac = view.vitals.ac + s.cover + (s.shieldUp ? view.vitals.shieldSpellBonus : 0);
  const speed = speedOf(s, load);
  const resisted = (n: number) => (s.resistAll ? Math.floor(n / 2) : n);

  const sourceCount = (reactionId: string, sourceId: string): number => {
    const r = view.reactions.find((x) => x.id === reactionId);
    const src = r?.sources?.find((x) => x.id === sourceId);
    if (!r || !src) return 0;
    if (src.kind === 'slot') return s.pools.sorc ?? 0;
    if (src.kind === 'ring') return (view.pools.find((p) => p.id === 'ring')?.pips ?? []).filter((p, i) => p.title.startsWith(r.name) && s.ringStored[i]).length;
    return s.items.find((it) => it.kind === 'scroll' && it.name.endsWith(r.name))?.qty ?? 0;
  };

  const defense = (attackRoll: number | null, damage: number | null): Defense => {
    const verdict = attackRoll === null ? null : attackRoll >= ac ? 'hit' : 'miss';
    const options: DefenseOption[] = [];
    const spent = s.economy.reaction ? 'Reaction already used this round' : undefined;
    const shield = view.reactions.find((r) => r.id === 'shield');
    if (verdict === 'hit' && shield && !s.shieldUp && attackRoll !== null) {
      const shieldAc = ac + view.vitals.shieldSpellBonus;
      const saves = attackRoll < shieldAc;
      options.push({
        id: 'shield',
        name: shield.name,
        note: `AC ${shieldAc}`,
        outcome: saves ? { kind: 'miss' } : { kind: 'hit' },
        best: saves,
        usesReaction: true,
        sources: (shield.sources ?? []).filter((x) => !x.caveat).map((x) => ({ id: x.id, label: x.label, count: sourceCount('shield', x.id) })),
        unavailable: spent,
      });
    }
    if (damage !== null && verdict !== 'miss') {
      options.push({ id: 'uncanny-dodge', name: 'Uncanny Dodge', note: 'Halve it', outcome: { kind: 'take', amount: Math.floor(resisted(damage) / 2) }, usesReaction: true, unavailable: spent });
      options.push({ id: 'none', name: 'No reaction', note: s.resistAll ? 'Halved by resistance' : 'Full damage', outcome: { kind: 'take', amount: resisted(damage) }, usesReaction: false });
    }
    return { verdict, ac, options };
  };

  // ---- what the current preview would change
  const p = s.preview;
  const nothing: PreviewEffects = {
    active: false,
    outlook: () => null,
    sneak: () => null,
    ac: null,
    cloakOn: null,
    cloakSuppressedBy: null,
    speed: null,
    load: null,
    containerLoad: () => null,
    hp: null,
    heal: null,
    spend: null,
  };
  let preview: PreviewEffects = nothing;
  if (p?.kind === 'state') {
    const after = withToggle(s, p.group, p.id);
    const speedAfter = speedOf({ ...after, exhaustion: s.exhaustion, moveMode: s.moveMode }, loadOf(s.items, capacity, after.conditions));
    preview = {
      ...nothing,
      active: true,
      outlook: (spec) => {
        const now = outlookFor(s, spec);
        const then = outlookFor({ ...s, ...after }, spec);
        return sameOutlook(now, then) ? null : then;
      },
      sneak: (attack) => {
        if (!attack.toHit) return null;
        const now = sneakFor(s, attack, outlookFor(s, attack.toHit));
        const then = sneakFor({ ...s, ...after }, attack, outlookFor({ ...s, ...after }, attack.toHit));
        return now?.applies === then?.applies ? null : then;
      },
      cloakOn: after.cloakOn === s.cloakOn ? null : after.cloakOn,
      cloakSuppressedBy: suppressor(after.conditions),
      speed: speedAfter.value === speed.value ? null : speedAfter,
    };
  } else if (p?.kind === 'reaction') {
    const r = view.reactions.find((x) => x.id === p.reactionId);
    const src = r?.sources?.find((x) => x.id === p.sourceId);
    let spend: PreviewEffects['spend'] = null;
    if (src?.kind === 'slot' && (s.pools.sorc ?? 0) > 0) spend = { poolId: 'sorc', index: (s.pools.sorc ?? 1) - 1 };
    if (src?.kind === 'ring' && r) {
      const i = ringIndexFor(s, r.name);
      if (i >= 0) spend = { poolId: 'ring', index: i };
    }
    preview = { ...nothing, active: true, ac: p.reactionId === 'shield' && !s.shieldUp ? ac + view.vitals.shieldSpellBonus : null, spend };
  } else if (p?.kind === 'heal') {
    preview = { ...nothing, active: true, heal: { min: p.min, max: p.max } };
  } else if (p?.kind === 'hp') {
    const total = s.hp + s.tempHp;
    if (p.value < total) {
      const amount = total - p.value;
      const after = afterDamage(s, amount);
      preview = { ...nothing, active: true, hp: { hp: after.hp, tempHp: after.tempHp, delta: -amount, concentrationDc: after.concentrationDc, cloakOff: s.cloakOn, wardSpent: after.wardSpent }, cloakOn: s.cloakOn ? false : null };
    } else if (p.value > total) {
      const amount = Math.min(p.value - total, view.vitals.hpMax - s.hp);
      preview = { ...nothing, active: amount > 0, hp: amount > 0 ? { hp: s.hp + amount, tempHp: s.tempHp, delta: amount, concentrationDc: null, cloakOff: false, wardSpent: false } : null };
    }
  } else if (p?.kind === 'move') {
    const moved = s.items.map((i) => (i.id === p.itemId ? { ...i, where: p.where } : i));
    const loadAfter = loadOf(moved, capacity, s.conditions);
    preview = {
      ...nothing,
      active: true,
      load: loadAfter.carried === load.carried ? null : loadAfter,
      containerLoad: (id) => {
        const then = containerLoadOf(moved, id);
        return then === containerLoadOf(s.items, id) ? null : then;
      },
      speed: loadAfter.canFly === load.canFly ? null : speedOf(s, loadAfter),
    };
  }

  return {
    view,
    live: s,
    act: s,
    ac,
    speed,
    cloakSuppressedBy: suppressor(s.conditions),
    outlook: (spec) => outlookFor(s, spec),
    sneak: (attack) => (attack.toHit ? sneakFor(s, attack, outlookFor(s, attack.toHit)) : null),
    load,
    containerLoad: (id) => containerLoadOf(s.items, id),
    attunedCount: s.items.filter((i) => i.attuned).length,
    sourceCount,
    defense,
    dmText: dmTextOf(s),
    preview,
  };
}
