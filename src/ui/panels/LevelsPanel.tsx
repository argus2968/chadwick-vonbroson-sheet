/**
 * Panel L: the level plan.
 *
 *   - the ladder: every level from 1 to 20; a planned level (Character.progression) carries its
 *     class, max hit points, Sneak Attack dice and hit dice, an unplanned one is a thin rung; the
 *     current level marked
 *   - the plan is data: any level can be planned, changed or taken out (setPlanRow,
 *     removePlanRow), the whole plan cleared (clearPlan); a character with no plan sees an empty
 *     state that invites him to write one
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
import { levelLadder, previewLevel } from '../../engine';
import type { LadderRung, LevelPreview } from '../../engine';
import type { Character, HitDieSize } from '../../model/types';
import { useSheet } from '../../store/store';
import { usePlay } from '../view/PlayContext';
import { Key } from '../primitives/kit';
import { Rich } from '../primitives/Tooltip';
import { plainWords } from '../tooltips/plain';
import { DeleteButton, EditButton, RecordForm, type FieldSpec } from '../edit';
import { useLevelsUi } from './levelsUi';
import { useGameNav } from '../arena/navigation';

const sgn = (n: number) => (n >= 0 ? `+${n}` : String(n));
const RANK = ['none', 'proficient', 'expertise'];
const hd = (r: Partial<Record<HitDieSize, number>>) =>
  (Object.entries(r) as [HitDieSize, number | undefined][])
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([d, n]) => `${n}${d}`)
    .join(' + ');

function Rung({ rung, selected, onSelect, onApply, refEl }: { rung: LadderRung; selected: boolean; onSelect(): void; onApply(): void; refEl(el: HTMLButtonElement | null): void }) {
  const row = rung.row;
  return (
    <li className="lv-rung" data-current={rung.current} data-selected={selected} data-planned={!!row}>
      <button
        ref={refEl}
        type="button"
        className="lv-rung__btn"
        aria-pressed={selected}
        aria-current={rung.current ? 'step' : undefined}
        aria-label={`Level ${rung.level}${rung.current ? ', current level' : ''}: ${row ? `${row.classLabel}. Max HP ${row.maxHp}.` : 'not planned.'}`}
        tabIndex={selected ? 0 : -1}
        onClick={onSelect}
        onFocus={onSelect}
        onDoubleClick={onApply}
      >
        <span className="lv-rung__no">{rung.level}</span>
        <span className="lv-rung__main">
          {row ? (
            <>
              <span className="lv-rung__class">{row.classLabel}</span>
              <span className="lv-rung__facts">
                <span data-territory="heal">{row.maxHp} HP</span>
                {row.sneakDice > 0 && <span data-territory="offence">{row.sneakDice}d6 sneak</span>}
                <span>{hd(row.hitDice)}</span>
              </span>
            </>
          ) : (
            <span className="lv-rung__open">Not planned</span>
          )}
        </span>
        {rung.current && (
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
            {(p.sneakDice.from > 0 || p.sneakDice.to > 0) && <Delta label="Sneak Attack" from={`${p.sneakDice.from}d6`} to={`${p.sneakDice.to}d6`} territory="offence" />}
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
              <Rich text={plainWords(p.description)} />
            </div>
          )}
          {!p.inPlan && !here && (
            <p className="lv-note">
              Level {p.level} is not in the plan.{' '}
              {p.hitDice.some((h) => h.from !== h.to) ? 'Applying it moves the hit dice and max hit points by the class table.' : 'Applying it changes the level and the proficiency bonus; plan it to set the class, hit points and hit dice.'}
            </p>
          )}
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

const HIT_DICE: HitDieSize[] = ['d6', 'd8', 'd10'];

interface PlanDraft extends Record<string, unknown> {
  classLabel: string;
  hp: number;
  hitDice: Record<HitDieSize, number>;
  sneakDice: number;
  description: string;
}

const PLAN_FIELDS: FieldSpec[] = [
  { key: 'classLabel', label: 'Class at this level', kind: 'text', required: true, span: 6, placeholder: 'Wizard 4 (School of Evocation)' },
  { key: 'hp', label: 'Max hit points', kind: 'number', min: 1, max: 999, step: 1, span: 2 },
  { key: 'hitDice.d6', label: 'd6 hit dice', kind: 'number', min: 0, max: 20, step: 1, span: 1 },
  { key: 'hitDice.d8', label: 'd8 hit dice', kind: 'number', min: 0, max: 20, step: 1, span: 1 },
  { key: 'hitDice.d10', label: 'd10 hit dice', kind: 'number', min: 0, max: 20, step: 1, span: 1 },
  { key: 'sneakDice', label: 'Sneak Attack d6', kind: 'number', min: 0, max: 10, step: 1, span: 1 },
  { key: 'description', label: 'What this level brings', kind: 'textarea', span: 6 },
];

/** A draft for planning a level: the plan's row when there is one, else what applying it would give now. */
function planDraft(character: Character, level: number, p: LevelPreview): PlanDraft {
  const row = character.progression.find((r) => r.level === level);
  if (row) {
    return {
      classLabel: row.classLabel,
      hp: row.hp,
      hitDice: { d6: row.hitDice.d6, d8: row.hitDice.d8, d10: row.hitDice.d10, d12: row.hitDice.d12 ?? 0 },
      sneakDice: row.sneakDice,
      description: row.description,
    };
  }
  const lower = [...character.progression].filter((r) => r.level < level).sort((a, b) => b.level - a.level)[0];
  const dice = Object.fromEntries(HIT_DICE.map((d) => [d, p.hitDice.find((h) => h.die === d)?.to ?? character.vitals.hitDice[d]?.max ?? 0])) as Record<HitDieSize, number>;
  return { classLabel: lower?.classLabel ?? character.identity.classLabel, hp: p.maxHp.to, hitDice: dice, sneakDice: p.sneakDice.to, description: '' };
}

export function LevelsPanel() {
  const { act } = usePlay();
  const character = useSheet((s) => s.character);
  const rungs = useMemo(() => levelLadder(character), [character]);
  const planned = rungs.filter((r) => r.row);
  const focus = useLevelsUi((s) => s.focus);
  const seq = useLevelsUi((s) => s.seq);
  const next = planned.find((r) => r.level > character.level)?.level ?? Math.min(20, character.level + 1);
  const [sel, setSel] = useState<number>(focus ?? next);
  const [planning, setPlanning] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);
  useEffect(() => {
    if (focus != null) setSel(focus);
  }, [focus, seq]);
  useEffect(() => {
    setPlanning(false);
  }, [sel]);
  useEffect(() => {
    if (!clearArmed) return;
    const t = window.setTimeout(() => setClearArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [clearArmed]);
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
    const n = Math.min(20, Math.max(1, sel + dir));
    setSel(n);
    refs.current[n]?.focus();
  };
  const selRow = rungs[sel - 1]?.row ?? null;
  // a plan whose class labels share no class name with the character's (an imported or rebuilt
  // character still carrying another build's plan) is called out before anything is applied
  const words = (t: string) => new Set((t.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => w !== 'school' && w !== 'level'));
  const mine = words(character.identity.classLabel);
  const planMismatch = planned.length > 0 && mine.size > 0 && !planned.some((r) => [...words(r.row!.classLabel)].some((w) => mine.has(w)));
  return (
    <div className="lv">
      <div
        className="lv-ladder"
        role="group"
        aria-label="Level plan"
        onKeyDown={(e) => {
          if ((e.target as HTMLElement).closest('form, input, textarea')) return;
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
            {planned.length ? `${planned.length} of 20 levels planned` : 'No plan yet'} · <Key>↑</Key>
            <Key>↓</Key> pick · <Key>Enter</Key> apply
          </span>
          {character.level < 20 && (
            <button
              type="button"
              className="lv-wizard-btn"
              onClick={() => {
                useGameNav.getState().openLevelUp();
              }}
            >
              ✦ Guided Level Up (+1 Lv)
            </button>
          )}
          {planned.length > 0 && (
            <button type="button" className="lv-clear" data-armed={clearArmed} onClick={() => (clearArmed ? (act.command('clearPlan'), setClearArmed(false)) : setClearArmed(true))}>
              {clearArmed ? 'Press again to clear the plan' : 'Clear the plan'}
            </button>
          )}
        </header>
        {planMismatch && (
          <div className="lv-empty lv-empty--warn" role="note">
            <b>This plan is for another build.</b>
            <p>
              Its levels read “{planned[0]!.row!.classLabel}”; this character is “{character.identity.classLabel}”. Applying one of its levels would turn him into that build. Clear the plan, or change its levels one by one.
            </p>
          </div>
        )}
        {planned.length === 0 && (
          <div className="lv-empty">
            <b>No level plan yet.</b>
            <p>Pick a level on the ladder and press Plan level to write its class, hit points and hit dice. Until then, Apply raises the level and moves the hit dice and hit points by the class table.</p>
          </div>
        )}
        <ol className="lv-rungs">
          {rungs.map((r) => (
            <Rung
              key={r.level}
              rung={r}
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
      <div className="lv-side">
        <Preview p={preview} onApply={() => apply()} flash={flash} />
        <div className="lv-plan">
          {planning ? (
            <RecordForm<PlanDraft>
              key={`plan-${sel}`}
              title={selRow ? `Level ${sel} in the plan` : `Plan level ${sel}`}
              fields={PLAN_FIELDS}
              value={planDraft(character, sel, preview)}
              className="isf-form lv-plan__form"
              commitLabel={selRow ? 'Save level' : 'Add to the plan'}
              onCancel={() => setPlanning(false)}
              onCommit={(d) => {
                act.command('setPlanRow', { level: sel, classLabel: String(d.classLabel), hp: Math.max(1, Math.round(Number(d.hp) || 1)), hitDice: { d6: Number(d.hitDice?.d6) || 0, d8: Number(d.hitDice?.d8) || 0, d10: Number(d.hitDice?.d10) || 0 }, sneakDice: Number(d.sneakDice) || 0, description: String(d.description ?? '') });
                setPlanning(false);
              }}
            />
          ) : (
            <div className="lv-plan__bar">
              <EditButton label={selRow ? `Change level ${sel} in the plan` : `Plan level ${sel}`} onClick={() => setPlanning(true)} />
              <span>{selRow ? `Change level ${sel} in the plan` : `Plan level ${sel}`}</span>
              {selRow && <DeleteButton size="sm" label={`Take level ${sel} out of the plan`} onClick={() => act.command('removePlanRow', { level: sel })} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
