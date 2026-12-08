/**
 * Shared Stage Event primitives:
 * Timing constants, reveal synchronization, centered gravity-well Arena frame,
 * monumental VerdictCrest (single authoritative result readout), PlanLine, DeathBoard,
 * ChangePlate, and keyboard focus helpers.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import gsap from 'gsap';
import { reducedMotion } from '../../fx';
import { centerOf, gpuBus } from '../../gpu/fxBus';
import { usePrefs } from '../../prefs';
import { Key } from '../../primitives/kit';
import { signed } from '../../view/format';
import { usePlay } from '../../view/PlayContext';
import type { AmountResult, D20Result, StagePlan } from '../../view/controller';
import { Fn } from '../../play/combat/parts';
import { CardArtwork, crestMotifOf } from '../../arena/CardArtwork';
import { PlaqueCrestAccent } from '../../arena/SculptedFrames';
import type { TableCard } from '../hand';
import { useTable } from '../store';

export const DIE_GAP = 95;
export const JOIN_GAP = 55;
export const REVEAL_GAP = 65;

export function rollSpeedFactor(): number {
  const s = usePrefs.getState().rollSpeed;
  return s === 'instant' ? 0 : s === 'snappy' ? 0.48 : 1;
}

const PART_NAME: Record<string, string> = {
  strength: 'Str',
  dexterity: 'Dex',
  constitution: 'Con',
  intelligence: 'Int',
  wisdom: 'Wis',
  charisma: 'Cha',
  proficiency: 'Prof',
};

export function partName(label: string): string {
  const clean = label.replace(/ bonus$/i, '').replace(/ modifier$/i, '');
  return PART_NAME[clean.toLowerCase()] ?? clean;
}

/** Milliseconds until a roll's dice have landed and its modifiers have converged into the total. */
export function settleOf(r: D20Result | AmountResult, t0: number): number {
  const f = rollSpeedFactor();
  if (f === 0) return 0;
  if (r.kind === 'd20') {
    const parts = r.spec.parts?.length ?? 1;
    return Math.round((t0 + r.dice.length * DIE_GAP + 100 + (parts + (r.extras?.length ?? 0) + (r.boosts?.length ?? 0)) * JOIN_GAP + 70) * f);
  }
  const n = Math.min(8, r.groups.reduce((s, g) => s + g.dice.length, 0));
  return Math.round((t0 + n * 58 + 160) * f);
}

/** Synchronizes `rolling` in table store so verdicts/offers/receipts wait until dice slam; any click/key skips. */
export function useReveal(key: number, at: number, still: boolean): boolean {
  const rollSpeed = usePrefs((s) => s.rollSpeed);
  const quiet = still || reducedMotion() || rollSpeed === 'instant';
  const delay = Math.round(at * (rollSpeed === 'snappy' ? 0.48 : 1));
  const [shown, setShown] = useState(quiet ? key : -1);
  const setRolling = useTable((s) => s.setRolling);
  useEffect(() => {
    if (quiet) {
      setShown(key);
      setRolling(false);
      return;
    }
    setRolling(true);
    const done = () => {
      setShown(key);
      setRolling(false);
    };
    const id = window.setTimeout(done, delay);
    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      done();
    };
    const arm = window.setTimeout(() => {
      window.addEventListener('pointerdown', skip, true);
      window.addEventListener('keydown', skip, true);
    }, 80);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(arm);
      window.removeEventListener('pointerdown', skip, true);
      window.removeEventListener('keydown', skip, true);
      setRolling(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, quiet]);
  return shown === key;
}

export function chainKey(r: D20Result): number {
  return r.seq - (r.boosts?.length ?? 0);
}

/** Compact played-card emblem at the top-left of the event header. */
export function Dock({ card, kind }: { card: TableCard | undefined; kind?: string }) {
  const motif = card ? crestMotifOf(card) : undefined;
  return (
    <span
      className="dock"
      data-stage-dock
      data-territory={card?.territory ?? undefined}
      data-motif={motif}
      data-empty={(!card && !kind) || undefined}
      data-loose={(!card && !!kind) || undefined}
      data-kind={kind}
      aria-hidden="true"
    >
      {card ? (
        <>
          <i className="dock__screen" />
          <span className="dock__crest">
            <CardArtwork card={card} />
          </span>
          <b className="dock__name">{card.name}</b>
        </>
      ) : kind ? (
        <b className="dock__die">{kind === 'damage' || kind === 'healing' ? '±' : '20'}</b>
      ) : (
        <small className="dock__hint">Play a card</small>
      )}
    </span>
  );
}

export function Head({
  title,
  kind,
  term,
  stamp,
  children,
}: {
  title: string;
  kind: string;
  term?: string | null;
  stamp?: string;
  children?: ReactNode;
}) {
  return (
    <h3 className="ev__title">
      <span className="ev__kind">{kind}</span>
      <b data-long={title.length > 16 || undefined}>{title}</b>
      {stamp && <em className="ev__stamp">{stamp}</em>}
      <Fn k={term ?? undefined} label={title} className="ev__fn" />
      {children}
    </h3>
  );
}

export interface CountStep {
  at: number;
  value: number;
}

/**
 * Single authoritative Monumental Verdict Crest inside the centered gravity well.
 * Supports live BG3-style step-counting synced to each landing die and flying modifier
 * chip, firing crisp GSAP scale-punches + subtle GPU gold sparks as modifiers converge.
 */
export function VerdictCrest({
  total,
  label,
  verdict,
  tone,
  crit,
  rolling,
  sub,
  steps,
  rollKey,
}: {
  total: number;
  label: string;
  verdict?: string | null;
  tone?: 'good' | 'bad' | 'plain' | null;
  crit?: boolean;
  rolling: boolean;
  sub?: string | null;
  steps?: CountStep[];
  rollKey?: number;
}) {
  const [step, setStep] = useState<{ val: number | null; bump: number }>({ val: null, bump: 0 });
  const numRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!rolling || !steps || steps.length === 0 || reducedMotion()) {
      setStep({ val: null, bump: 0 });
      return;
    }
    setStep({ val: null, bump: 0 });
    const timers = steps.map((st, idx) =>
      window.setTimeout(() => {
        setStep({ val: st.value, bump: idx + 1 });
        const el = numRef.current;
        if (el) {
          gsap.fromTo(
            el,
            { scale: idx === 0 ? 1.24 : 1.18 },
            { scale: 1, duration: 0.22, ease: 'back.out(2.2)', overwrite: true, clearProps: 'transform' },
          );
          if (idx > 0) {
            const pt = centerOf(el);
            if (pt) gpuBus.fireFx({ kind: 'mod-spark', from: pt, to: pt, intensity: 0.72 + idx * 0.12 });
          }
        }
      }, Math.max(0, st.at)),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollKey, rolling]);

  const liveVal = rolling ? (step.val ?? '···') : total;
  const stepping = rolling && step.val !== null;

  return (
    <div
      className="vcrest"
      data-rolling={rolling || undefined}
      data-stepping={stepping || undefined}
      data-crit={crit || undefined}
      data-tone={tone ?? undefined}
    >
      <span
        ref={numRef}
        key={rolling ? `s-${step.bump}` : `f-${rollKey ?? total}`}
        className="vcrest__num"
        data-step={stepping || undefined}
        aria-live="polite"
      >
        {liveVal}
      </span>
      <span className="vcrest__meta">
        <span className="vcrest__lab">{label}</span>
        {!rolling && verdict && (
          <em className="vcrest__stamp" data-tone={tone ?? 'plain'} data-crit={crit || undefined}>
            {verdict}
          </em>
        )}
        {!rolling && sub && <small className="vcrest__sub">{sub}</small>}
      </span>
    </div>
  );
}

/**
 * Centered Gravity-Well Arena Frame:
 * Keeps header crisp at top, and unites focal dice/clash + verdict crest + primary action
 * plates cleanly inside the centered visual sweet spot (zero 400px dead chasm!).
 */
export function Arena({
  dock,
  head,
  lead,
  mid,
  foot,
  shown,
  kind,
}: {
  dock: ReactNode;
  head: ReactNode;
  lead?: ReactNode;
  mid?: ReactNode;
  foot?: ReactNode;
  shown?: boolean;
  kind?: string;
}) {
  const { live } = usePlay();
  return (
    <div className="ev__main arena" data-shown={shown} data-arena={kind}>
      <div className="arena__top">
        <span className="arena__crest-pin" aria-hidden="true">
          <PlaqueCrestAccent theme={live.theme} />
        </span>
        {dock}
        <div className="arena__lead">
          {head}
          {lead}
        </div>
      </div>
      <div className="arena__well">
        {mid && <div className="arena__mid">{mid}</div>}
        {foot && <div className="arena__foot">{foot}</div>}
      </div>
    </div>
  );
}

export function Ruling({ children, press, onPress }: { children: ReactNode; press: string; onPress(): void }) {
  return (
    <span className="ev__ruling">
      <span>
        <i>Your table</i>
        {children}
      </span>
      <button type="button" className="ev__inline" onClick={onPress}>
        {press}
      </button>
    </span>
  );
}

export function PlanLine({ plan }: { plan: StagePlan }) {
  return (
    <span
      className="plan"
      aria-label={`${plan.terms.map((t) => `${t.count}d${t.sides} ${t.label}`).join(' + ')}${plan.flat ? ` ${signed(plan.flat)}` : ''}`}
    >
      {plan.terms.map((t, i) => (
        <span key={i} className="plan__term" data-sneak={t.sneak || undefined}>
          <i className="dg" data-sides={t.sides} aria-hidden="true" />
          <b>
            {t.count}d{t.sides}
            {i === 0 && plan.flat ? signed(plan.flat) : ''}
          </b>
          {t.sneak && <small>Sneak</small>}
        </span>
      ))}
    </span>
  );
}

export function DeathBoard() {
  const { live } = usePlay();
  const { successes, failures } = live.deathSaves;
  return (
    <div className="dboard" role="img" aria-label={`Death saves: ${successes} passed, ${failures} failed`}>
      <span className="dboard__row" data-kind="pass">
        <small>Passed</small>
        {[0, 1, 2].map((i) => (
          <i key={i} data-on={i < successes || undefined} />
        ))}
      </span>
      <span className="dboard__row" data-kind="fail">
        <small>Failed</small>
        {[0, 1, 2].map((i) => (
          <i key={i} data-on={i < failures || undefined} />
        ))}
      </span>
    </div>
  );
}

export function Left() {
  const { live } = usePlay();
  if (live.tab !== 'combat' || live.turn.phase !== 'mine') return null;
  const left = (['action', 'bonus'] as const).filter((t) => !live.economy[t]);
  return (
    <span className="ev__say ev__say--left">
      {left.length > 0 ? (
        <>
          Still yours this turn: <b>{left.map((t) => (t === 'bonus' ? 'bonus action' : t)).join(' and ')}</b>.
        </>
      ) : (
        <>
          Nothing left to spend. <b>End turn</b> writes the line for the DM. <Key>N</Key>
        </>
      )}
    </span>
  );
}

export function ChangePlate({ text, tone }: { text: string; tone?: string | undefined }) {
  const m = /^(.+?)\s+([+\-−]?[\w.]+(?: [a-z]+)?)\s+→\s+(.+)$/.exec(text);
  if (!m) {
    return (
      <span className="chg chg--line" data-tone={tone}>
        {text}
      </span>
    );
  }
  return (
    <span className="chg" data-tone={tone}>
      <small>{m[1]}</small>
      <b>
        <s>{m[2]}</s>
        <i aria-hidden="true">→</i>
        {m[3]}
      </b>
    </span>
  );
}

export function useFirstFocus() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('button:not(:disabled)');
    if (el && document.activeElement instanceof HTMLElement && document.activeElement.matches(':focus-visible, body')) {
      el.focus({ preventScroll: true });
    }
  }, []);
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = all[(at + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };
  return { ref, onKey };
}
