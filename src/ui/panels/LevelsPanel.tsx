/**
 * Panel L: the level plan.
 *
 *   - the roadmap: one rung per level of the plan (Character.progression), the current level
 *     marked, max hit points, Sneak Attack dice and hit dice on each rung
 *   - the preview of the selected level: exactly what applying it would change (hit points, hit
 *     dice, proficiency bonus, Sneak Attack dice, ability scores, skill ranks, features, pools,
 *     attacks, new rule warnings), from previewLevel, which runs the same applyLevel command on a
 *     copy, so the preview cannot disagree with the press
 *   - one press applies it (applyLevel); going down works the same way; Z takes it back
 * Keys inside the ladder: ↑ ↓ select a level, Enter applies the selected one.
 * Any character and any plan: nothing here names a class, a level or an id.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { levelRoadmap, previewLevel } from '../../engine';
import type { LevelPreview, LevelRow } from '../../engine';
import type { HitDieSize } from '../../model/types';
import { useSheet } from '../../store/store';
import { usePlay } from '../view/PlayContext';
import { Key } from '../primitives/kit';
import { Rich } from '../primitives/Tooltip';
import { useLevelsUi } from './levelsUi';

const sgn = (n: number) => (n >= 0 ? `+${n}` : String(n));
const RANK = ['none', 'proficient', 'expertise'];
const hd = (r: Record<HitDieSize, number>) =>
  (Object.entries(r) as [HitDieSize, number][])
    .filter(([, n]) => n > 0)
    .map(([d, n]) => `${n}${d}`)
    .join(' + ');

function Rung({ row, selected, onSelect, onApply, refEl }: { row: LevelRow; selected: boolean; onSelect(): void; onApply(): void; refEl(el: HTMLButtonElement | null): void }) {
  return (
    <li className="lv-rung" data-current={row.current} data-selected={selected}>
      <button
        ref={refEl}
        type="button"
        className="lv-rung__btn"
        aria-pressed={selected}
        aria-current={row.current ? 'step' : undefined}
        aria-label={`Level ${row.level}${row.current ? ', current level' : ''}: ${row.classLabel}. Max HP ${row.maxHp}.`}
        tabIndex={selected ? 0 : -1}
        onClick={onSelect}
        onFocus={onSelect}
        onDoubleClick={onApply}
      >
        <span className="lv-rung__no">{row.level}</span>
        <span className="lv-rung__main">
          <span className="lv-rung__class">{row.classLabel}</span>
          <span className="lv-rung__facts">
            <span data-territory="heal">{row.maxHp} HP</span>
            <span data-territory="offence">{row.sneakDice}d6 sneak</span>
            <span>{hd(row.hitDice)}</span>
          </span>
        </span>
        {row.current && (
          <span className="lv-rung__here">
            <span className="lv-rung__long">You are here</span>
            <span className="lv-rung__short">Now</span>
          </span>
        )}
      </button>
    </li>
  );
}

function Delta({ label, from, to, territory, unit = '' }: { label: string; from: number | string; to: number | string; territory?: string; unit?: string }) {
  const same = from === to;
  const diff = typeof from === 'number' && typeof to === 'number' && !same ? to - from : null;
  return (
    <div className="lv-delta" data-same={same} data-territory={territory}>
      <dt>{label}</dt>
      <dd>
        {same ? (
          <b>
            {to}
            {unit}
          </b>
        ) : (
          <>
            <s>
              {from}
              {unit}
            </s>
            <span aria-hidden="true">→</span>
            <b>
              {to}
              {unit}
            </b>
            {diff !== null && <em data-down={diff < 0}>{sgn(diff)}</em>}
          </>
        )}
      </dd>
    </div>
  );
}

function List({ title, items, kind }: { title: string; items: { key: string; text: string; sub?: string }[]; kind: 'add' | 'remove' | 'change' }) {
  if (!items.length) return null;
  return (
    <div className="lv-list" data-kind={kind}>
      <h5 className="lv-list__h">{title}</h5>
      <ul>
        {items.map((i) => (
          <li key={i.key}>
            <span className="lv-list__mark" aria-hidden="true">
              {kind === 'add' ? '+' : kind === 'remove' ? '−' : '~'}
            </span>
            <span className="lv-list__text">{i.text}</span>
            {i.sub && <small>{i.sub}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Preview({ p, onApply, flash }: { p: LevelPreview; onApply(): void; flash: number | null }) {
  const here = p.level === p.current;
  const down = p.level < p.current;
  const hitDice = p.hitDice.map((h) => ({ ...h, label: `${h.die} hit dice` }));
  return (
    <div className="lv-prev" data-dir={here ? 'here' : down ? 'down' : 'up'}>
      <header className="lv-prev__head">
        <span className="lv-prev__from">{p.current}</span>
        <span className="lv-prev__arrow" aria-hidden="true">
          →
        </span>
        <span className="lv-prev__to">{p.level}</span>
        <span className="lv-prev__cap">{here ? 'Your level now' : down ? `Back down to level ${p.level}` : `Level ${p.level}`}</span>
        <AnimatePresence>
          {flash !== null && (
            <motion.span key={flash} className="lv-stamp" initial={{ scale: 1.6, rotate: -14, opacity: 0 }} animate={{ scale: 1, rotate: -6, opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 700, damping: 22 }}>
              Level {p.current}
            </motion.span>
          )}
        </AnimatePresence>
      </header>
      {p.error ? (
        <p className="lv-err">{p.error}</p>
      ) : (
        <>
          <p className="lv-prev__class">
            {p.classLabel.from === p.classLabel.to ? (
              p.classLabel.to
            ) : (
              <>
                <s>{p.classLabel.from}</s> → <b>{p.classLabel.to}</b>
              </>
            )}
          </p>
          <dl className="lv-deltas">
            <Delta label="Max hit points" from={p.maxHp.from} to={p.maxHp.to} territory="heal" />
            <Delta label="Hit points now" from={p.hp.from} to={p.hp.to} territory="heal" />
            <Delta label="Proficiency bonus" from={sgn(p.proficiencyBonus.from)} to={sgn(p.proficiencyBonus.to)} territory="tempo" />
            <Delta label="Sneak Attack" from={`${p.sneakDice.from}d6`} to={`${p.sneakDice.to}d6`} territory="offence" />
            {hitDice.map((h) => (
              <Delta key={h.die} label={h.label} from={h.from} to={h.to} territory="heal" />
            ))}
            {p.abilities.map((a) => (
              <Delta key={a.ability} label={a.ability} from={a.from} to={a.to} />
            ))}
          </dl>
          <div className="lv-lists">
            <List title="Features gained" kind="add" items={p.features.added.map((f) => ({ key: f.id, text: f.name, sub: f.source }))} />
            <List title="Features lost" kind="remove" items={p.features.removed.map((f) => ({ key: f.id, text: f.name, sub: f.source }))} />
            <List title="New pools" kind="add" items={p.pools.added.map((x) => ({ key: x.id, text: x.name, sub: `${x.max} uses` }))} />
            <List title="Pools that change" kind="change" items={p.pools.changed.map((x) => ({ key: x.id, text: x.name, sub: x.max.from !== x.max.to ? `${x.max.from} → ${x.max.to} uses` : `${x.cur.from} → ${x.cur.to} left` }))} />
            <List title="Pools lost" kind="remove" items={p.pools.removed.map((x) => ({ key: x.id, text: x.name }))} />
            <List title="Skill and tool ranks" kind="change" items={p.ranks.map((r) => ({ key: `${r.kind}:${r.id}`, text: r.name, sub: `${RANK[r.from]} → ${RANK[r.to]}` }))} />
            <List title="Attacks gained" kind="add" items={p.attacks.added.map((a) => ({ key: a.id, text: a.name }))} />
            <List title="Attacks lost" kind="remove" items={p.attacks.removed.map((a) => ({ key: a.id, text: a.name }))} />
            <List title="Rule warnings it brings" kind="change" items={p.warnings.map((w) => ({ key: w.code + (w.recordId ?? ''), text: w.text, ...(w.source ? { sub: w.source } : {}) }))} />
          </div>
          {p.description && (
            <div className="lv-desc">
              <Rich text={p.description} />
            </div>
          )}
          {!p.inPlan && <p className="lv-err">This level is not in the plan: only the level and the proficiency bonus change.</p>}
        </>
      )}
      <div className="lv-apply">
        <button type="button" className="lv-apply__btn" data-dir={down ? 'down' : 'up'} disabled={here || !!p.error} onClick={onApply}>
          {here ? `Level ${p.level} now` : down ? `Go back to level ${p.level}` : `Apply level ${p.level}`}
          {!here && <Key>Enter</Key>}
        </button>
        <span className="lv-apply__note">{here ? 'Pick another level on the ladder to see what it changes.' : 'One press. Z takes it back.'}</span>
      </div>
    </div>
  );
}

export function LevelsPanel() {
  const { act } = usePlay();
  const character = useSheet((s) => s.character);
  const rows = useMemo(() => levelRoadmap(character), [character]);
  const focus = useLevelsUi((s) => s.focus);
  const seq = useLevelsUi((s) => s.seq);
  const next = rows.find((r) => r.level > character.level)?.level ?? character.level;
  const [sel, setSel] = useState<number>(focus ?? next);
  useEffect(() => {
    if (focus != null) setSel(focus);
  }, [focus, seq]);
  const preview = useMemo(() => previewLevel(character, sel), [character, sel]);
  const refs = useRef<Record<number, HTMLButtonElement | null>>({});
  const [flash, setFlash] = useState<number | null>(null);
  useEffect(() => {
    if (flash === null) return;
    const t = window.setTimeout(() => setFlash(null), 1600);
    return () => window.clearTimeout(t);
  }, [flash]);
  useEffect(() => {
    refs.current[sel]?.scrollIntoView({ block: 'nearest' });
  }, [sel]);
  const apply = (level = sel) => {
    if (level === character.level) return;
    if (act.command('applyLevel', { level }).ok) setFlash(Date.now());
  };
  const move = (dir: 1 | -1) => {
    const i = rows.findIndex((r) => r.level === sel);
    const n = rows[Math.min(rows.length - 1, Math.max(0, i + dir))];
    if (n) {
      setSel(n.level);
      refs.current[n.level]?.focus();
    }
  };
  return (
    <div className="lv">
      <div
        className="lv-ladder"
        role="group"
        aria-label="Level plan"
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            move(e.key === 'ArrowDown' ? 1 : -1);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            apply();
          }
        }}
      >
        <header className="lv-ladder__head">
          <span className="lv-ladder__now">
            Level <b>{character.level}</b>
          </span>
          <span className="lv-ladder__cap">
            {rows.length} levels planned · <Key>↑</Key>
            <Key>↓</Key> pick · <Key>Enter</Key> apply
          </span>
        </header>
        <ol className="lv-rungs">
          {rows.map((r) => (
            <Rung
              key={r.level}
              row={r}
              selected={r.level === sel}
              onSelect={() => setSel(r.level)}
              onApply={() => apply(r.level)}
              refEl={(el) => {
                refs.current[r.level] = el;
              }}
            />
          ))}
        </ol>
      </div>
      <Preview p={preview} onApply={() => apply()} flash={flash} />
    </div>
  );
}
