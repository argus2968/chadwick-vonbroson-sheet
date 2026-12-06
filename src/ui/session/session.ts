/**
 * Local play session on top of defaultView: enough state and rules for the screens to behave
 * truthfully (real dice, the legacy advantage and Sneak Attack rules, hit points, pools, item
 * moves). Nothing is persisted. The real store and engine replace this file behind usePlay().
 */
import { create } from 'zustand';
import { defaultView } from '../view/defaultView';
import type {
  AmountResult,
  D20Result,
  DiceGroup,
  LiveState,
  LoadSummary,
  LogLine,
  PlayActions,
  PlayController,
  RollOutlook,
} from '../view/controller';
import type { AttackView, DamageSpec, ItemView, PlayView, RollSpec } from '../view/types';
import { rollDice, signed } from './dice';
import { outlookFor, sneakFor } from './rollMods';

const view: PlayView = defaultView;

const INCAPACITATING = ['incapacitated', 'paralyzed', 'stunned', 'petrified', 'unconscious'];
const CLOAK_SUPPRESSING = ['grappled', 'restrained', ...INCAPACITATING];

let seq = 0;
const next = () => ++seq;

function initialLive(): LiveState {
  const wide = typeof window !== 'undefined' && window.innerWidth >= 2100;
  return {
    theme: 'dark',
    tab: 'combat',
    panel: wide ? 'inventory' : null,
    pinned: wide,
    pickerOpen: false,
    rollMode: 'normal',
    hp: view.vitals.hp,
    tempHp: view.vitals.tempHp,
    pools: Object.fromEntries(view.pools.map((p) => [p.id, p.max])),
    ringStored: (view.pools.find((p) => p.id === 'ring')?.pips ?? []).map(() => true),
    hitDice: Object.fromEntries(view.hitDice.map((h) => [h.die, h.max])),
    economy: { action: false, bonus: false, reaction: false, sneak: false },
    conditions: [],
    states: [],
    targetStates: [],
    shieldUp: false,
    cloakOn: true,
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
  };
}

type Store = LiveState & PlayActions;

const pushLog = (log: LogLine[], text: string, tone?: LogLine['tone']): LogLine[] =>
  [{ seq: next(), text, tone }, ...log].slice(0, 40);

function rollAmount(spec: DamageSpec, opts: { crit: boolean; extra?: DiceGroup[] }): { groups: DiceGroup[]; total: number } {
  const groups: DiceGroup[] = spec.terms.map((t) => {
    const count = opts.crit && t.critDoubles !== false ? t.count * 2 : t.count;
    return { label: t.label, kind: t.kind, sides: t.sides, dice: rollDice(count, t.sides) };
  });
  if (opts.extra) groups.push(...opts.extra);
  const total = groups.reduce((sum, g) => sum + g.dice.reduce((a, b) => a + b, 0), 0) + spec.flat;
  return { groups, total };
}

const attackById = (id: string): AttackView | undefined => view.attacks.find((a) => a.id === id);

export const useSession = create<Store>()((set, get) => ({
  ...initialLive(),

  setTheme: (theme) => set({ theme }),
  setTab: (tab) => set({ tab }),
  togglePanel: (panel) => set((s) => ({ panel: s.panel === panel ? null : panel })),
  closePanel: () => set({ panel: null }),
  setPinned: (pinned) => set({ pinned }),
  setPickerOpen: (pickerOpen) => set({ pickerOpen }),
  setRollMode: (rollMode) => set({ rollMode }),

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
      lastAttack: isAttack ? result : s.lastAttack,
      // legacy rules: Hidden ends with the attack roll; Inspiration is spent on the roll it helped
      states: isAttack ? s.states.filter((x) => x !== 'hidden') : s.states,
      inspiration: outlook.adv.includes('Inspiration') ? false : s.inspiration,
      economy: attack
        ? { ...s.economy, ...(attack.cost === 'reaction' ? { reaction: true } : { action: true }) }
        : s.economy,
      log: pushLog(
        s.log,
        `${spec.label}: ${result.total}${result.nat20 ? ' (natural 20)' : ''}${result.nat1 ? ' (natural 1)' : ''}`,
        'roll',
      ),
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
      extra.push({ label: 'Sneak Attack', kind: 'sneak', sides: 6, dice: rollDice(attack.sneak.dice * (crit ? 2 : 1), 6) });
    }
    const { groups, total } = rollAmount(attack.damage, { crit, extra });
    const result: AmountResult = {
      kind: 'damage',
      seq: next(),
      title: `${attack.name}: damage`,
      groups,
      flat: attack.damage.flat,
      total,
      crit,
      type: attack.damage.type,
      attackId,
    };
    set({
      lastRoll: result,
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
    set({
      lastRoll: { kind: 'damage', seq: next(), title: `${attack.name}: ${rider.label.toLowerCase()}`, groups, flat: rider.damage.flat, total, crit: false, type: rider.damage.type, attackId },
      log: pushLog(s.log, `${attack.name}, ${rider.label.toLowerCase()}: ${total} ${rider.damage.type}`, 'damage'),
    });
  },

  copyLastRoll: async () => {
    const r = get().lastRoll;
    if (!r) return false;
    const s = get();
    const status = `[HP ${s.hp}/${view.vitals.hpMax}${s.tempHp ? `+${s.tempHp}` : ''} · AC ${view.vitals.ac + s.cover + (s.shieldUp ? view.vitals.shieldSpellBonus : 0)} · Cloak ${s.cloakOn ? 'ON' : 'OFF'}]`;
    let line: string;
    if (r.kind === 'd20') {
      const pool = r.outlook.pool === 1 ? '1d20' : `${r.outlook.pool}d20${r.outlook.mode === 'dis' ? '↓' : '↑'}`;
      const dice = r.dice.map((d) => (d === r.kept ? `[${d}]` : String(d))).join(' ');
      line = `[ROLL] ${r.title}: ${r.total} (${pool} ${dice} ${signed(r.bonus).replace('−', '-')}${r.nat20 ? ' · natural 20' : ''}${r.nat1 ? ' · natural 1' : ''}) ${status}`;
    } else {
      const parts = r.groups.map((g) => `${g.dice.length}d${g.sides}[${g.dice.join(',')}] ${g.label}`).join(' + ');
      line = `[ROLL] ${r.title}: ${r.total} (${parts}${r.flat ? ` + ${r.flat}` : ''}${r.crit ? ' · critical hit' : ''}) ${status}`;
    }
    try {
      await navigator.clipboard.writeText(line);
      return true;
    } catch {
      return false;
    }
  },

  toggleState: (group, id) => {
    const s = get();
    const on = !s[group].includes(id);
    const list = on ? [...s[group], id] : s[group].filter((x) => x !== id);
    const patch: Partial<LiveState> = { [group]: list };
    if (group === 'conditions' && on) {
      if (CLOAK_SUPPRESSING.includes(id)) patch.cloakOn = false;
      if (INCAPACITATING.includes(id) && s.concentration) {
        patch.concentration = null;
        patch.concentrationDc = null;
      }
    }
    const def = [...view.states.conditions, ...view.states.self, ...view.states.target].find((d) => d.id === id);
    patch.log = pushLog(s.log, `${def?.name ?? id}: ${on ? 'on' : 'off'}`, 'state');
    set(patch);
  },

  setPool: (id, value) => {
    const pool = view.pools.find((p) => p.id === id);
    if (!pool) return;
    set((s) => ({ pools: { ...s.pools, [id]: Math.max(0, Math.min(pool.max, value)) } }));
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
  toggleEconomy: (key) => set((s) => ({ economy: { ...s.economy, [key]: !s.economy[key] } })),

  newTurn: () =>
    set((s) => ({
      economy: { action: false, bonus: false, reaction: false, sneak: false },
      shieldUp: false,
      resistAll: false,
      states: s.states.filter((x) => x !== 'steady-aim' && x !== 'dodging'),
      cloakOn: !s.conditions.some((c) => CLOAK_SUPPRESSING.includes(c)),
      log: pushLog(s.log, 'New turn', 'state'),
    })),

  damage: (amount, note) => {
    if (!(amount > 0)) return;
    const s = get();
    const fromTemp = Math.min(s.tempHp, amount);
    const hp = Math.max(0, s.hp - (amount - fromTemp));
    set({
      tempHp: s.tempHp - fromTemp,
      hp,
      cloakOn: false,
      concentrationDc: s.concentration ? Math.max(10, Math.floor(amount / 2)) : null,
      log: pushLog(s.log, `Took ${amount} damage${note ? ` (${note})` : ''}: ${hp} / ${view.vitals.hpMax}`, 'damage'),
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
      const want = r.name.charAt(0);
      const pips = view.pools.find((p) => p.id === 'ring')?.pips ?? [];
      const i = pips.findIndex((p, idx) => p.label === want && s.ringStored[idx]);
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
    if (!item) return;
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
      text = `${item.name}: healed ${hp - s.hp}`;
    }
    patch.log = pushLog(s.log, text, 'heal');
    set(patch);
  },
}));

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
  return {
    carried: rounded,
    capacity,
    canFly,
    reason: canFly ? 'Load within carrying capacity: flight available.' : 'Load over carrying capacity: no flight.',
  };
}

export function containerLoadOf(items: ItemView[], containerId: string): number {
  const sum = items.filter((i) => i.where.at === 'container' && i.where.id === containerId).reduce((s, i) => s + stackWeight(i), 0);
  return Math.round(sum * 100) / 100;
}

/** Builds the controller the screens use from the session store. */
export function useSessionController(): PlayController {
  const s = useSession();
  return {
    view,
    live: s,
    act: s,
    ac: view.vitals.ac + s.cover + (s.shieldUp ? view.vitals.shieldSpellBonus : 0),
    outlook: (spec) => outlookFor(s, spec),
    sneak: (attack) => (attack.toHit ? sneakFor(s, attack, outlookFor(s, attack.toHit)) : null),
    load: loadOf(s.items, view.inventory.carryCapacity, s.conditions),
    containerLoad: (id) => containerLoadOf(s.items, id),
    attunedCount: s.items.filter((i) => i.attuned).length,
  };
}
