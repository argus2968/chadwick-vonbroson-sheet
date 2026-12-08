/**
 * Editing on the reference rail: ability scores and saving throw proficiencies, skill and tool
 * ranks (none, proficient, expertise), the lists of languages and proficiencies, and the resource
 * pools and hit dice.
 *
 * The rows keep the shape they have in play, with a control where the value was, and every number
 * that depends on a value is still printed beside it, so a change shows at once in what it feeds.
 * Each commit is one registered command (`act.command`); Z takes it back.
 */
import { useEffect, useRef, useState } from 'react';
import { poolViews } from '../../../engine/panels';
import type { PoolView } from '../../../engine/panels';
import { skillKeyFromName } from '../../../model/catalog/rules';
import type { HitDieSize, ResourcePool } from '../../../model/types';
import { useSheet } from '../../../store/store';
import { AddButton, DeleteButton, NumberField, POOL_FIELDS, RECHARGE_OPTIONS, TERRITORY_OPTIONS, RankToggle, RecordForm, SelectField, TextField, UndoStrip, emitEditEvent, type Rank } from '../../edit';
import { usePlay } from '../../view/PlayContext';
import { signed } from '../../view/format';
import { WarnMark, useRuleWarnings } from '../widgets/RuleWarnings';
import { Chips } from './parts';

const asKit = (list: { id: string; text: string; source?: string }[]) => list.map((w) => ({ id: w.id, text: w.text, ...(w.source ? { source: w.source } : {}) }));

// ---------------------------------------------------------------------------------------------
// abilities and saving throws
// ---------------------------------------------------------------------------------------------

/** Ability scores as steppers, saving throw proficiency as a mark that is pressed; modifier, check and save stay printed. */
export function AbilitiesEdit() {
  const { view, act } = usePlay();
  const warnings = useRuleWarnings();
  return (
    <div className="abils abils--edit">
      {view.abilities.map((a) => {
        const save = view.saves.find((s) => s.key === a.key);
        const warned = warnings.filter((w) => w.recordId === a.key);
        const saveWarned = warnings.filter((w) => w.recordId === `save:${a.key}`);
        return (
          <div key={a.key} className="abil abil--edit">
            <b className="abil__key">{a.key}</b>
            <NumberField size="sm" name={`${a.name} score`} value={a.score} min={1} max={30} warnings={asKit(warned)} onCommit={(v) => act.command('setAbilityScore', { ability: a.key, score: v ?? a.score })} />
            <WarnMark match={a.key} />
            <span className="abil__live">
              <small>mod</small>
              <b>{signed(a.mod)}</b>
            </span>
            <span className="abil__live">
              <small>check</small>
              <b>{signed(a.roll.bonus)}</b>
            </span>
            {save && (
              <span className="abil__live abil__live--save">
                <RankToggle
                  variant="mark"
                  maxRank={1}
                  labels={['Not proficient', 'Proficient', 'Proficient']}
                  name={`${a.name} saving throws`}
                  value={save.proficient ? 1 : 0}
                  warnings={asKit(saveWarned)}
                  onCommit={(r: Rank) => act.command('setSaveProficiency', { ability: a.key, proficient: r > 0 })}
                />
                <small>save</small>
                <b>{signed(save.roll.bonus)}</b>
                <WarnMark match={`save:${a.key}`} />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// skills and tools
// ---------------------------------------------------------------------------------------------

/** Every skill and tool with its rank as a mark that cycles on a press (or 0, 1, 2 on the keyboard); tools can be renamed, added and deleted. */
export function SkillsEdit() {
  const { view, act } = usePlay();
  const warnings = useRuleWarnings();
  const [text, setText] = useState('');
  const addTool = () => {
    const name = text.trim();
    if (!name) return;
    act.command('addTool', { name });
    emitEditEvent({ kind: 'commit', target: 'Tool' });
    setText('');
  };
  return (
    <div className="skills skills--edit">
      {view.skills.map((s) => {
        const key = skillKeyFromName(s.name);
        const warned = warnings.filter((w) => w.recordId === `skill:${key}`);
        return (
          <div key={s.name} className="rr rr--edit">
            <RankToggle variant="mark" name={s.name} value={s.rank} warnings={asKit(warned)} onCommit={(rank: Rank) => act.command('setSkillRank', { skill: key, rank })} />
            <span className="rr__name">{s.name}</span>
            <span className="rr__key">{s.ability}</span>
            <WarnMark match={`skill:${key}`} />
            <i className="lead" />
            <span className="rr__val">{signed(s.roll.bonus)}</span>
          </div>
        );
      })}
      <span className="skills__sub">Tools</span>
      {view.tools.map((t) => {
        const id = t.id ?? t.name;
        const warned = warnings.filter((w) => w.recordId === `tool:${id}`);
        return (
          <div key={id} className="rr rr--edit rr--tool">
            <RankToggle variant="mark" name={t.name} value={(t.rank ?? 1) as Rank} warnings={asKit(warned)} onCommit={(rank: Rank) => act.command('setToolRank', { toolId: id, rank })} />
            <TextField size="sm" name={`Name of ${t.name}`} value={t.name} required onCommit={(name) => act.command('renameTool', { toolId: id, name })} />
            <WarnMark match={`tool:${id}`} />
            <span className="rr__val">{signed(t.roll.bonus)}</span>
            <DeleteButton size="sm" label={`Delete tool ${t.name}`} onClick={() => act.command('removeTool', { toolId: id })} />
          </div>
        );
      })}
      <div className="rr rr--edit rr--add">
        <input
          type="text"
          className="ek-text__input"
          value={text}
          placeholder="Add a tool"
          aria-label="Add a tool"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              addTool();
            }
          }}
        />
        <AddButton size="sm" label="Add the tool" onClick={addTool} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// languages and proficiencies
// ---------------------------------------------------------------------------------------------

const LISTS = [
  { list: 'languages', label: 'Languages', noun: 'language' },
  { list: 'armor', label: 'Armor', noun: 'armor proficiency' },
  { list: 'weapons', label: 'Weapons', noun: 'weapon proficiency' },
] as const;

/** Languages and the armor and weapon proficiencies: read as lines in play, chips with an x and an add field while editing. */
export function Proficiencies({ editing }: { editing: boolean }) {
  const { act } = usePlay();
  const prof = useSheet((s) => s.character.proficiencies);
  return (
    <dl className="profs" data-editing={editing}>
      {LISTS.map(({ list, label, noun }) => (
        <div key={list}>
          <dt>{label}</dt>
          <dd>
            {editing ? (
              <Chips noun={noun} values={prof[list]} onAdd={(value) => act.command('addProficiency', { list, value })} onRemove={(value) => act.command('removeProficiency', { list, value })} />
            ) : (
              prof[list].join(', ') || 'None'
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// ---------------------------------------------------------------------------------------------
// resource pools and hit dice
// ---------------------------------------------------------------------------------------------

const LEGACY_REST: Record<ResourcePool['recharge'], ResourcePool['legacyRest']> = { short: 'short', long: 'long', dawn: 'manual', dusk: 'manual', manual: 'manual' };
const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'pool';

const HIT_DICE: HitDieSize[] = ['d6', 'd8', 'd10'];

/** The kit's recharge options with labels short enough for one line of the rail (a short-rest pool also comes back on a long rest). */
/** The territory a pool prints in, in words short enough for one line of the rail ('' = by what its owner does). */
const TERRITORY_SHORT = TERRITORY_OPTIONS.map((o) => ({ ...o, label: o.value === '' ? 'Ink: auto' : o.label.replace(/ \(.*\)$/, '') }));
const RECHARGE_SHORT = RECHARGE_OPTIONS.map((o) => ({ ...o, label: o.value === 'short' ? 'Short rest' : o.value === 'dusk' ? 'Sunset' : o.label }));

/**
 * Every resource pool: its name, its maximum, when it recharges, and an x; one press adds a pool.
 * Under them the hit dice by size: how many he has in all and how many are left. A pool whose
 * maximum is the proficiency bonus says so, and typing a number takes it over by hand.
 */
export function PoolsEdit() {
  const { act, live } = usePlay();
  const character = useSheet((s) => s.character);
  const pools = poolViews(character);
  const [adding, setAdding] = useState(false);
  const [gone, setGone] = useState<{ pool: ResourcePool; index: number; depth: number } | null>(null);
  const addRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (adding) addRef.current?.scrollIntoView({ block: 'nearest' });
  }, [adding]);

  const remove = (p: PoolView) => {
    const index = character.resources.findIndex((r) => r.id === p.id);
    const pool = character.resources[index];
    if (!pool) return;
    const res = act.command('remove:resources', { id: p.id });
    if (res.ok) setGone({ pool, index, depth: live.undoDepth + 1 });
  };
  const restore = () => {
    if (!gone) return;
    // when the delete is still the last change, undo is its exact inverse (it also puts back the links to the pool)
    if (live.undoDepth === gone.depth) act.undo();
    else act.command('add:resources', { value: gone.pool, index: gone.index });
    setGone(null);
  };

  return (
    <div className="pooled">
      <ul className="pooled__rows">
        {pools.map((p) => (
          <li key={p.id} className="pooled__row" data-over={p.over}>
            <TextField size="sm" name={`Name of ${p.name}`} value={p.name} required onCommit={(name) => act.command('update:resources', { id: p.id, patch: { name } })} />
            <NumberField
              size="sm"
              name={`${p.name} maximum`}
              value={p.max}
              min={0}
              max={99}
              onCommit={(v) => act.command('update:resources', { id: p.id, patch: { max: v ?? 0 } })}
            />
            <SelectField size="sm" variant="list" name={`${p.name} recharges`} value={p.recharge} options={RECHARGE_SHORT} onCommit={(recharge) => act.command('update:resources', { id: p.id, patch: { recharge, legacyRest: LEGACY_REST[recharge as ResourcePool['recharge']] } })} />
            <SelectField
              size="sm"
              variant="list"
              name={`${p.name} prints in`}
              value={character.resources.find((r) => r.id === p.id)?.territory ?? ''}
              options={TERRITORY_SHORT}
              onCommit={(territory) => act.command('update:resources', { id: p.id, patch: { territory: territory || null } })}
            />
            <WarnMark match={p.id} />
            <DeleteButton size="sm" label={`Delete pool ${p.name}`} onClick={() => remove(p)} />
            {p.maxRule === 'pb' && <small className="pooled__rule">The maximum follows the proficiency bonus. A number typed here replaces it.</small>}
          </li>
        ))}
      </ul>
      {gone && <UndoStrip what={gone.pool.name} onUndo={restore} onExpire={() => setGone(null)} />}
      {adding ? (
        <div ref={addRef}>
          <RecordForm
            title="New pool"
            recordType="pool"
            commitLabel="Add pool"
            // "Left now" follows the maximum until he types a number of its own
            fields={POOL_FIELDS.map((f) => (f.key === 'cur' ? { ...f, nullable: true, placeholder: 'Full', hint: 'Empty: as many as the maximum' } : f))}
            value={{ name: '', recharge: 'long', max: 1, cur: null, die: null, territory: '' } as Record<string, unknown>}
            onCancel={() => setAdding(false)}
            onCommit={(d) => {
              const name = String(d.name ?? '').trim();
              const max = typeof d.max === 'number' ? d.max : 1;
              const recharge = (d.recharge as ResourcePool['recharge']) ?? 'long';
              const value: ResourcePool = {
                id: slug(name),
                name,
                owner: { kind: 'feature', id: '' },
                max,
                cur: typeof d.cur === 'number' ? d.cur : max,
                recharge,
                legacyRest: LEGACY_REST[recharge],
                legacyKey: '',
                ck: null,
                origin: 'homebrew',
                ...(typeof d.die === 'number' ? { die: d.die } : {}),
                ...(typeof d.territory === 'string' && d.territory ? { territory: d.territory as NonNullable<ResourcePool['territory']> } : {}),
              };
              act.command('add:resources', { value });
              setAdding(false);
            }}
          />
        </div>
      ) : (
        <AddButton size="sm" label="Add a pool" onClick={() => setAdding(true)}>
          Add pool
        </AddButton>
      )}

      <h4 className="pooled__sub">Hit dice</h4>
      <ul className="pooled__hd">
        {HIT_DICE.map((die) => {
          const pool = character.vitals.hitDice[die] ?? { cur: 0, max: 0 };
          return (
            <li key={die} className="pooled__die">
              <b>{die}</b>
              <NumberField
                size="sm"
                label="In all"
                name={`${die} hit dice in all`}
                value={pool.max}
                min={0}
                max={20}
                onCommit={(v) => act.command('setField', { path: ['vitals', 'hitDice', die, 'max'], value: v ?? 0, text: `Hit dice ${die}: ${v ?? 0} in all.` })}
              />
              <NumberField
                size="sm"
                label="Left"
                name={`${die} hit dice left`}
                value={pool.cur}
                min={0}
                max={20}
                onCommit={(v) => act.command('setField', { path: ['vitals', 'hitDice', die, 'cur'], value: v ?? 0, text: `Hit dice ${die}: ${v ?? 0}/${pool.max}.` })}
              />
              <WarnMark match={`hit-dice:${die}`} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
