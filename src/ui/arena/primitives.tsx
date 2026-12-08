/**
 * Shared Arena primitives and hooks:
 * Consolidates small, universal UI helpers previously scattered across dead M2/M3 files
 * (Stage, Outcome, Lanes, Situation, TableStage) and deduplicates popover dismiss logic
 * and stance/consequence formatting across the Arena.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { sheetStore, useSheet } from '../../store/store';
import { Key } from '../primitives/kit';
import { fx, punch } from '../seams/fx';
import { Mark } from '../seams/marks';
import { sfx } from '../seams/sound';
import { territoryOf, type Territory } from '../theme/territory';
import type { CentreTab, FactView, PlayController } from '../view/controller';
import { onPlayEvent } from '../view/feedback';
import { usePlay } from '../view/PlayContext';
import type { StateDef } from '../view/types';
import { useMoment, type Moment } from '../play/combat/moment';
import type { TableCard } from '../table/hand';
import { pressThing, useTable } from '../table/store';
import { attackOf, isConcentrationSave } from '../table/verdict';

/**
 * Dismisses an open popover/menu on outside pointerdown or Escape.
 * Replaces duplicated capture-phase window listeners across HUD and footer popovers.
 */
export function useDismissable(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
  opts?: { ignoreClosest?: string; canEscape?: () => boolean },
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (ref.current?.contains(target)) return;
      const ignore = optsRef.current?.ignoreClosest;
      if (ignore && target?.closest(ignore)) return;
      onCloseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (optsRef.current?.canEscape && !optsRef.current.canEscape()) return;
      e.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, ref]);
}

/** Short roll kind labels shared by the Arena Result Medallion and Event stage. */
export const KIND: Record<string, string> = {
  attack: 'To hit',
  check: 'Check',
  skill: 'Check',
  tool: 'Check',
  save: 'Save',
  initiative: 'Initiative',
  damage: 'Damage',
  healing: 'Healing',
  dice: 'Dice',
};

const SCENE_TABS: { id: CentreTab; name: string; hotkey: string }[] = [
  { id: 'combat', name: 'Combat', hotkey: '1' },
  { id: 'explore', name: 'Explore', hotkey: '2' },
  { id: 'social', name: 'Social', hotkey: '3' },
];

/** Scene switcher tabs (1 Combat · 2 Explore · 3 Social) in the Stage Footer. */
export function SceneTabs() {
  const { live, act } = usePlay();
  return (
    <div className="tabs" role="tablist" aria-label="Scene">
      {SCENE_TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={live.tab === t.id}
          className="tab"
          onClick={() => {
            sfx('click');
            act.setTab(t.id);
          }}
        >
          <Key>{t.hotkey}</Key>
          {t.name}
        </button>
      ))}
    </div>
  );
}

type TokenId = 'action' | 'bonus' | 'reaction';
const TOKEN_NAME: Record<TokenId, string> = { action: 'Action', bonus: 'Bonus', reaction: 'Reaction' };

/** Interactive Action / Bonus / Reaction economy coin opening its detail slip on click. */
export function TurnToken({ id }: { id: TokenId }) {
  const { live } = usePlay();
  const open = useTable((s) => s.slip?.kind === 'token' && s.slip.id === id);
  const pulse = useTable((s) => s.hoverLane === id);
  const used = live.economy[id];
  const theirs = live.turn.phase === 'theirs';
  // At 0 hit points the character is unconscious: no turn economy token can be spent.
  const locked = live.atZero;
  const words = locked ? (live.fate?.kind === 'dead' ? 'Dead' : 'Down') : used ? 'Used' : theirs && id !== 'reaction' ? 'Their turn' : 'Ready';
  return (
    <button
      type="button"
      className="ttoken"
      data-thing="token"
      data-token={id}
      data-used={used}
      data-locked={locked || undefined}
      data-open={open || undefined}
      data-pulse={pulse && !used && !locked ? 'true' : undefined}
      aria-expanded={open}
      aria-label={`${TOKEN_NAME[id]}: ${words.toLowerCase()}. What it is and what you can do with it`}
      onClick={(e) => pressThing('token', id, e.currentTarget)}
    >
      <span className="ttoken__coin" aria-hidden="true">
        <span className="ttoken__face ttoken__face--up">
          <Mark group="action" id={id} size={24} />
        </span>
        <span className="ttoken__face ttoken__face--down">
          <Mark group="action" id={id} size={24} />
        </span>
      </span>
      <span className="ttoken__words">
        <b>{TOKEN_NAME[id]}</b>
        <small>{words}</small>
      </span>
    </button>
  );
}

/** Captures the DC of a concentration save across Lucky/Favored reroll boosts in the same chain. */
export function useRollDc(): number | null {
  const c = usePlay();
  const { live } = c;
  const r = live.lastRoll;
  const kept = useRef<Record<number, number>>({});
  if (r?.kind !== 'd20' || !isConcentrationSave(c, r)) return null;
  const chain = r.seq - (r.boosts?.length ?? 0);
  if (live.concentrationDc !== null && kept.current[chain] === undefined) {
    kept.current = { [chain]: live.concentrationDc };
  }
  return kept.current[chain] ?? null;
}

/** Formatted target AC bracket ("17", "15–17", "≤ 17", "> 14", or "?"). */
export function targetWords(t: { ac: number | null; hitAt: number | null; missAt: number | null }): string {
  if (t.ac !== null) return String(t.ac);
  if (t.hitAt !== null && t.missAt !== null) return `${t.missAt + 1}–${t.hitAt}`;
  if (t.hitAt !== null) return `≤ ${t.hitAt}`;
  if (t.missAt !== null) return `> ${t.missAt}`;
  return '?';
}

/** Focused attack card for live stance/Sneak preview: hovered card, else staged roll, else first playable attack. */
export function useFocus(cards: TableCard[]): TableCard | undefined {
  const c = usePlay();
  const lifted = useTable((s) => s.lifted);
  const onStage = attackOf(c, c.live.lastRoll);
  return (
    cards.find((k) => k.id === lifted && k.attack) ??
    cards.find((k) => k.attack && onStage && k.attack.id === onStage.id) ??
    cards.find((k) => k.attack && k.playable) ??
    cards.find((k) => k.attack)
  );
}

/** Concise mechanical consequence of toggling a stance or target fiction fact. */
export function consequence(f: FactView): string | null {
  const parts: string[] = [];
  if (f.roll) {
    parts.push(
      f.roll.flat10
        ? 'counts as 10'
        : f.roll.mode === 'adv'
          ? `${f.roll.pool}d20`
          : f.roll.mode === 'dis'
            ? 'disadvantage'
            : '1d20',
    );
  }
  if (f.sneak) parts.push(f.sneak.applies ? 'Sneak' : 'no Sneak');
  return parts.length ? parts.join(' · ') : null;
}

/** Builds ordered lead + active state stamps for either self ('states') or target ('targetStates'). */
export function stampsOf(
  defs: readonly StateDef[],
  on: readonly string[],
  facts: FactView[],
  group: FactView['group'],
): FactView[] {
  const out: FactView[] = [];
  const make = (d: StateDef): FactView =>
    facts.find((f) => f.group === group && f.id === d.id) ?? {
      group,
      id: d.id,
      name: d.name,
      short: d.short ?? d.name,
      tag: d.tag,
      on: on.includes(d.id),
      lead: !!d.lead,
      ...(d.valence ? { valence: d.valence } : {}),
      roll: null,
      sneak: null,
    };
  for (const d of defs) if (d.lead) out.push(make(d));
  for (const d of defs) if (!d.lead && on.includes(d.id)) out.push(make(d));
  return out;
}

const REST_MOMENTS: Record<string, [string, string, Territory]> = {
  short: ['Short rest', 'Short-rest uses are back', 'heal'],
  long: ['Long rest', 'Hit points, slots and uses are back', 'heal'],
  dawn: ['Dawn', 'What recharges at dawn is back', 'tempo'],
  dusk: ['Sunset', 'What recharges at sunset is back', 'tempo'],
};

/**
 * Publishes non-roll milestone moments (spell cast, rest, level-up, revived from 0 HP)
 * to the Arena Result Medallion with synchronized punch + particle feedback.
 */
export function useMoments(c: PlayController): Moment | null {
  const now = useRef(c);
  now.current = c;
  const last = useSheet((s) => s.character.log.at(-1));
  const seen = useRef<Set<string> | null>(null);
  if (seen.current === null) seen.current = new Set(sheetStore().getState().character.log.map((e) => e.id));
  const level = c.view.identity.level;
  const wasLevel = useRef(level);
  const acWas = useRef(c.ac);

  const show = (m: { title: string; sub: string; territory: Territory | null }, effect: 'arm' | 'heal' | 'rest' | null = 'arm') => {
    window.setTimeout(() => {
      useMoment.getState().show({ ...m, rollSeq: now.current.live.lastRoll?.seq ?? null });
      const medallion = document.querySelector('.rmedal');
      punch(medallion, 'pop');
      if (effect && medallion) fx.play(effect, { at: medallion, valence: 'favour', label: null });
    }, 0);
  };

  useEffect(() => {
    const ac = acWas.current;
    acWas.current = c.ac;
    if (!last || seen.current!.has(last.id)) return;
    seen.current!.add(last.id);
    if (Date.now() - last.at > 4000) return;
    const { view, live } = now.current;
    if (last.command === 'castSpell') {
      const spell = (view.spells ?? [])
        .filter((s) => last.text.toLowerCase().includes(s.name.toLowerCase()))
        .sort((a, b) => b.name.length - a.name.length)[0];
      if (!spell) return;
      const sub =
        now.current.ac !== ac
          ? `Armor class ${now.current.ac}`
          : live.concentration === spell.id
            ? 'Concentrating'
            : spell.level === 0
              ? 'Cantrip'
              : `Level ${spell.level} spell`;
      show({ title: spell.name, sub, territory: territoryOf({ ...(spell.school ? { school: spell.school } : {}) }, 'arcane') });
    } else if (last.command === 'applyLevel' && view.identity.level !== wasLevel.current) {
      show({ title: `Level ${view.identity.level}`, sub: view.identity.classes.map((x) => `${x.name} ${x.level}`).join(' · '), territory: 'tempo' });
    }
    wasLevel.current = view.identity.level;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.id]);

  useEffect(
    () =>
      onPlayEvent((e) => {
        if (e.kind === 'rest' && e.tags.rest) {
          const [title, sub, territory] = REST_MOMENTS[e.tags.rest] ?? REST_MOMENTS.short!;
          show({ title, sub, territory }, null);
        } else if (e.kind === 'revived') {
          window.setTimeout(() => {
            const { live } = now.current;
            if (live.lastRoll?.kind === 'd20' && live.lastRoll.spec.id === now.current.view.deathSave?.id && live.lastRoll.nat20) return;
            show({ title: 'Back up', sub: `${live.hp} hit point${live.hp === 1 ? '' : 's'}`, territory: 'heal' }, 'heal');
          }, 0);
        }
      }),
    [],
  );

  const moment = useMoment((s) => s.moment);
  return moment && moment.rollSeq === (c.live.lastRoll?.seq ?? null) ? moment : null;
}
