/**
 * The rest sheet: Short Rest, Long Rest, Dawn and Sunset on one slip, each showing what it would
 * change before it is taken.
 *
 *   Short rest  hit dice are spent one at a time (each rolls its die + Constitution and heals), with
 *               a running total; then what the rest itself brings back; then Finish.
 *   Long rest   what it restores (hit points, hit dice, exhaustion, pools, the spell-storing item)
 *               and what ends, then Take it.
 *   Dawn, Sunset  the pools that recharge then, each its own trigger.
 *
 * The preview is the engine's (src/engine/restPreview.ts): the real command run on a copy. Every
 * step is a command, so Z takes each one back, also while the sheet is open.
 *
 * Keys while it is open: Left / Right change the kind, 1 2 3 roll a hit die, Enter does it,
 * Escape closes. The sheet's other keys are held back so nothing fires underneath.
 */
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { previewRest } from '../../../engine/restPreview';
import type { RestKind, RestPoolChange, RestPreview } from '../../../engine/restPreview';
import { useSheet } from '../../../store/store';
import { usePlay } from '../../view/PlayContext';
import { Key } from '../../primitives/kit';
import { fx } from '../../seams/fx';
import { sfx } from '../../seams/sound';
import { signed } from '../../view/format';
import { TerritoryMark } from '../../theme/TerritoryMark';
import type { Territory } from '../../theme/territory';
import '../../../styles/widgets.css';

interface RestUi {
  open: RestKind | null;
  /** Hit points and hit dice when the sheet was opened: the running total is counted from here. */
  from: { hp: number; hitDice: Record<string, number> } | null;
  show(kind: RestKind, from: { hp: number; hitDice: Record<string, number> }): void;
  pick(kind: RestKind): void;
  close(): void;
}

/** Whether the rest sheet is open, and on which kind. Screen state only. */
export const useRestSheet = create<RestUi>()((set) => ({
  open: null,
  from: null,
  show: (kind, from) => set({ open: kind, from }),
  pick: (kind) => set({ open: kind }),
  close: () => set({ open: null, from: null }),
}));

const KINDS: RestKind[] = ['short', 'long', 'dawn', 'dusk'];

/** What the open sheet's keys act on. Null while it is shut. */
const sheetNow: { current: { root: HTMLElement | null; confirm(): void; rollDie(die: string): void; dice: string[] } | null } = { current: null };

/**
 * The sheet's keys. The listener is added once, when this module loads, on the capture phase of
 * the window: that is before any listener a component adds later, so while the sheet is open
 * nothing of the play screen fires underneath it (the attack rows, the roll modes, the panels).
 * Undo and redo (Z) are let through on purpose.
 */
function onRestKey(e: KeyboardEvent): void {
  const ui = useRestSheet.getState();
  const s = sheetNow.current;
  if (!ui.open || !s) return;
  const key = e.key;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (key.toLowerCase() === 'z') return;
  const inside = e.target instanceof Node && !!s.root?.contains(e.target);
  e.stopImmediatePropagation();
  if (key === 'Escape') {
    e.preventDefault();
    ui.close();
  } else if (key === 'ArrowRight' || key === 'ArrowLeft') {
    e.preventDefault();
    const at = KINDS.indexOf(ui.open);
    ui.pick(KINDS[(at + (key === 'ArrowRight' ? 1 : -1) + KINDS.length) % KINDS.length]!);
  } else if (key === 'Enter') {
    // Enter on a control of the sheet presses that control; anywhere else it takes the rest. A kind
    // tab is already chosen when it has the keyboard, so Enter on it takes that rest too.
    if (inside && e.target instanceof HTMLButtonElement && !e.target.classList.contains('rest__kind')) return;
    e.preventDefault();
    s.confirm();
  } else if (key === 'Tab') {
    const els = [...(s.root?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])') ?? [])];
    if (!els.length) return;
    const at = els.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    els[(at + (e.shiftKey ? -1 : 1) + els.length) % els.length]!.focus();
  } else if (ui.open === 'short' && /^[1-9]$/.test(key)) {
    e.preventDefault();
    const die = s.dice[Number(key) - 1];
    if (die) s.rollDie(die);
  }
}
if (typeof window !== 'undefined') window.addEventListener('keydown', onRestKey, true);

interface KindInfo {
  name: string;
  lede: string;
  go: string;
  territory: Territory;
}

const pipsOf = (n: number) => Math.max(0, Math.min(12, Math.floor(n)));

/** A pool before and after: discs for what he has, ringed discs for what comes back. */
function PoolChange({ p }: { p: RestPoolChange }) {
  const few = p.max <= 8;
  return (
    <li className="rest__chg">
      <span className="rest__chg-name">{p.name}</span>
      <i className="lead" />
      {few ? (
        <span className="rest__dots" aria-hidden="true">
          {Array.from({ length: pipsOf(Math.max(p.max, p.to)) }, (_, i) => (
            <i key={i} data-on={i < p.to} data-new={i >= p.from && i < p.to} />
          ))}
        </span>
      ) : null}
      <span className="rest__chg-val">
        {p.from} <b>→ {p.to}</b>
        <small>/{p.max}</small>
      </span>
    </li>
  );
}

function Row({ name, from, to, of, children }: { name: string; from: number | string; to: number | string; of?: number | string; children?: ReactNode }) {
  return (
    <li className="rest__chg">
      <span className="rest__chg-name">{name}</span>
      <i className="lead" />
      {children}
      <span className="rest__chg-val">
        {from} <b>→ {to}</b>
        {of !== undefined && <small>/{of}</small>}
      </span>
    </li>
  );
}

/** A flat emblem of the hour: day, night, the sun coming up, the sun going down. */
function Emblem({ kind }: { kind: RestKind }) {
  return (
    <svg className="rest__emblem" data-kind={kind} viewBox="0 0 96 96" aria-hidden="true">
      <rect className="rest__sky" x="0" y="0" width="96" height="96" />
      {kind === 'short' && (
        <>
          <circle className="rest__sun" cx="48" cy="40" r="20" />
          <path className="rest__ray" d="M48 6v8M48 66v8M14 40h8M74 40h8M24 16l6 6M66 58l6 6M72 16l-6 6M30 58l-6 6" />
        </>
      )}
      {kind === 'long' && (
        <>
          <circle className="rest__moon" cx="46" cy="42" r="24" />
          <circle className="rest__sky rest__bite" cx="57" cy="34" r="20" />
          <path className="rest__star" d="M74 62l2.200 5.800 5.800 2.200-5.800 2.200L74 78l-2.200-5.800-5.800-2.200 5.800-2.200zM20 14l1.500 4 4 1.500-4 1.500L20 25l-1.500-4-4-1.500 4-1.500z" />
        </>
      )}
      {(kind === 'dawn' || kind === 'dusk') && (
        <>
          <circle className="rest__sun" cx="48" cy={kind === 'dawn' ? 60 : 68} r="26" />
          {kind === 'dawn' && <path className="rest__ray" d="M48 12v12M16 28l9 9M80 28l-9 9M4 54h12M80 54h12" />}
          <rect className="rest__land" x="0" y="62" width="96" height="34" />
          <path className="rest__hatch" d="M8 72h80M8 80h80M8 88h80" />
        </>
      )}
    </svg>
  );
}

export function RestSheet() {
  const { open, from, pick, close } = useRestSheet();
  const { view, live, act } = usePlay();
  const character = useSheet((s) => s.character);
  const preview: RestPreview | null = useMemo(() => (open ? previewRest(character, open) : null), [character, open]);
  const root = useRef<HTMLDivElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);

  // the long rest of a character who trances is four hours; say so, from the feature, not from a name
  const trance = character.features.some((f) => f.effects.some((e) => e.type === 'special' && e.key === 'trance'));
  const INFO: Record<RestKind, KindInfo> = {
    short: { name: 'Short rest', lede: 'At least an hour. Spend hit dice to heal, then finish.', go: 'Finish the short rest', territory: 'heal' },
    long: { name: 'Long rest', lede: trance ? 'A four-hour trance. This is what it restores.' : 'Eight hours. This is what it restores.', go: 'Take the long rest', territory: 'heal' },
    dawn: { name: 'Dawn', lede: 'The pools that recharge at dawn.', go: 'Dawn breaks', territory: 'tempo' },
    dusk: { name: 'Sunset', lede: 'The pools that recharge at sunset.', go: 'The sun sets', territory: 'tempo' },
  };

  const con = view.abilities.find((a) => a.key === 'CON')?.mod ?? 0;
  const dice = view.hitDice.filter((h) => h.max > 0);

  const confirm = () => {
    if (!open) return;
    fx.play('rest');
    if (open === 'short' || open === 'long') act.rest(open);
    else act.rechargeAt(open);
    close();
  };
  const rollDie = (die: string) => {
    if ((live.hitDice[die] ?? 0) <= 0) return;
    sfx('click');
    act.rollHitDie(die);
  };

  // what the keys act on right now (the listener is above, registered when the module loads)
  useEffect(() => {
    sheetNow.current = open ? { root: root.current, confirm, rollDie, dice: dice.map((h) => h.die) } : null;
  });
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    goRef.current?.focus({ preventScroll: true });
    return () => {
      sheetNow.current = null;
      back?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open !== null]);

  if (!open || !preview) return null;
  const info = INFO[open];
  const max = view.vitals.hpMax;
  const spent = from ? dice.reduce((n, h) => n + Math.max(0, (from.hitDice[h.die] ?? 0) - (live.hitDice[h.die] ?? 0)), 0) : 0;
  const healed = from ? live.hp - from.hp : 0;
  const lastDie = live.lastRoll?.kind === 'healing' && /hit die/i.test(live.lastRoll.title) ? live.lastRoll : null;
  const hdChanges = preview.hitDice.filter((h) => h.from !== h.to);
  const restores = open === 'long' && (preview.hp.from !== preview.hp.to || hdChanges.length > 0 || preview.exhaustion.from !== preview.exhaustion.to || preview.deathSavesCleared);

  return createPortal(
    <div className="rest" data-kind={open} data-territory={info.territory}>
      <i className="rest__veil" onPointerDown={close} aria-hidden="true" />
      <div ref={root} className="rest__sheet" role="dialog" aria-modal="true" aria-label={info.name}>
        <header className="rest__head">
          <Emblem kind={open} />
          <div className="rest__title">
            <h2>{info.name}</h2>
            <p>{info.lede}</p>
          </div>
          <div className="rest__kinds" role="radiogroup" aria-label="Rest or time of day">
            {KINDS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={open === k} tabIndex={open === k ? 0 : -1} className="rest__kind" data-kind={k} onClick={() => pick(k)}>
                {INFO[k].name}
              </button>
            ))}
            <span className="rest__arrows" aria-hidden="true">
              <Key>←</Key>
              <Key>→</Key>
            </span>
          </div>
        </header>

        <div className="rest__body" data-cols={open === 'short' || restores ? 2 : 1}>
          {open === 'short' && (
            <section className="rest__col" aria-label="Hit dice">
              <div className="rest__hp">
                <span className="cap">Hit points</span>
                <b className="rest__hp-n">{live.hp}</b>
                <span className="rest__hp-of">/{max}</span>
                <span className="rest__meter" aria-hidden="true">
                  <i style={{ transform: `scaleX(${max ? Math.min(1, live.hp / max) : 0})` }} />
                </span>
              </div>
              <h3 className="lab">
                Spend hit dice <small>each rolls and heals</small>
              </h3>
              <ul className="rest__dice">
                {dice.map((h, i) => {
                  const left = live.hitDice[h.die] ?? 0;
                  const sides = Number(h.die.slice(1));
                  return (
                    <li key={h.die}>
                      <button
                        type="button"
                        className="rest__die"
                        disabled={left <= 0}
                        onClick={(e) => {
                          rollDie(h.die);
                          // after a press with the pointer, Enter is the sheet's key again and never a second roll
                          if (e.detail > 0) goRef.current?.focus({ preventScroll: true });
                        }}
                        aria-label={`Roll a ${h.die} hit die, ${signed(con)} Constitution: ${left} of ${h.max} left`}
                      >
                        <Key>{i + 1}</Key>
                        <b className="rest__die-n">{h.die}</b>
                        <span className="rest__die-m">
                          {signed(con)} CON
                          <small>
                            {Math.max(1, 1 + con)} to {Math.max(1, sides + con)}
                          </small>
                        </span>
                        <span className="rest__stubs" aria-hidden="true">
                          {Array.from({ length: pipsOf(h.max) }, (_, k) => (
                            <i key={k} data-torn={k >= left} />
                          ))}
                        </span>
                        <span className="rest__die-left">
                          {left}
                          <small>/{h.max}</small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="rest__run" aria-live="polite">
                <b>
                  {spent} {spent === 1 ? 'die' : 'dice'}
                </b>
                <span>spent this rest</span>
                <b data-good="true">{healed >= 0 ? `+${healed}` : healed}</b>
                <span>hit points</span>
                {lastDie && (
                  <em>
                    last roll {lastDie.total} ({lastDie.groups.flatMap((g) => g.dice).join(' + ')}
                    {lastDie.flat ? ` ${signed(lastDie.flat)}` : ''})
                  </em>
                )}
              </p>
            </section>
          )}

          {restores && (
            <section className="rest__col" aria-label="Restores">
              <h3 className="lab">Restores</h3>
              <ul className="rest__list">
                {preview.hp.from !== preview.hp.to && <Row name="Hit points" from={preview.hp.from} to={preview.hp.to} of={preview.hp.max} />}
                {hdChanges.map((h) => (
                  <Row key={h.die} name={`${h.die} hit dice`} from={h.from} to={h.to} of={h.max}>
                    <span className="rest__stubs" aria-hidden="true">
                      {Array.from({ length: pipsOf(h.max) }, (_, k) => (
                        <i key={k} data-torn={k >= h.to} data-new={k >= h.from && k < h.to} />
                      ))}
                    </span>
                  </Row>
                ))}
                {preview.exhaustion.from !== preview.exhaustion.to && <Row name="Exhaustion" from={preview.exhaustion.from} to={preview.exhaustion.to} />}
                {preview.deathSavesCleared && <Row name="Death save marks" from="marked" to="clear" />}
              </ul>
            </section>
          )}

          <section className="rest__col" aria-label="Comes back">
            <h3 className="lab">{open === 'short' ? 'The rest brings back' : open === 'long' ? 'Comes back' : 'Recharges'}</h3>
            {preview.pools.length > 0 || preview.storage ? (
              <ul className="rest__list">
                {preview.pools.map((p) => (
                  <PoolChange key={p.id} p={p} />
                ))}
                {preview.storage && (
                  <Row name={preview.storage.name} from={preview.storage.from} to={preview.storage.to} of={preview.storage.capacity}>
                    {preview.storage.added.length > 0 && <span className="rest__added">+ {preview.storage.added.map((s) => s.name).join(', ')}</span>}
                  </Row>
                )}
              </ul>
            ) : (
              <p className="rest__none">
                {open === 'short'
                  ? 'Nothing that a short rest brings back is spent.'
                  : open === 'long'
                    ? 'Every pool is full.'
                    : open === 'dawn'
                      ? 'Nothing that recharges at dawn is spent.'
                      : 'Nothing that recharges at sunset is spent.'}
              </p>
            )}
            {preview.ends.length > 0 && (
              <>
                <h3 className="lab rest__ends-h">Ends</h3>
                <ul className="rest__ends">
                  {preview.ends.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        <footer className="rest__foot">
          <p>
            <Key>Z</Key> takes back any step, the rest included.
          </p>
          <button type="button" className="rest__close" onClick={close}>
            Close <Key>Esc</Key>
          </button>
          <button ref={goRef} type="button" className="rest__go" onClick={confirm}>
            <TerritoryMark territory={info.territory} size={14} />
            {info.go}
            <Key>Enter</Key>
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
