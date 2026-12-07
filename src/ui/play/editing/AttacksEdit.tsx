/**
 * The attack rows in edit mode (BRIEF-M3 section 4: add, edit and delete custom attacks). Opens with
 * F2 or the pencil under the attacks. Every row can be renamed, given a note or deleted (with an
 * undo strip); a custom row (its own formula) edits every field of the kit's ATTACK_FIELDS; a new
 * attack is a custom row. A row whose numbers the engine works out (from a weapon, a spell and his
 * features) keeps doing so; "Copy to change" makes a custom row with the same numbers written out,
 * so to hit, damage and properties can be changed by hand without losing the original. Each change is one registered command and undoes with Z. Nothing here
 * knows about Chadwick: it lists whatever attack records the character holds.
 */
import { useState } from 'react';
import type { AttackEntry } from '../../../model/types';
import type { AttackView, PlayView } from '../../view/types';
import { signed } from '../../view/format';
import { useSheet } from '../../../store/store';
import { ATTACK_FIELDS, AddButton, DeleteButton, EditButton, RecordForm, TextField, UndoStrip } from '../../edit';
import type { FieldSpec } from '../../edit';
import { usePlay } from '../../view/PlayContext';
import { useEditing } from './editMode';
import { Pencil } from './parts';

/** The fields a built-in row keeps editable: its rules come from the engine, its words from him. */
const BUILTIN_FIELDS: FieldSpec[] = ATTACK_FIELDS.filter((f) => ['name', 'cost', 'note'].includes(f.key));

const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'attack';

function newAttack(d: Record<string, unknown>, taken: Set<string>): AttackEntry {
  const name = String(d.name ?? '').trim() || 'New attack';
  let id = `atk-${slug(name)}`;
  for (let n = 2; taken.has(id); n++) id = `atk-${slug(name)}-${n}`;
  const custom = (d.custom ?? {}) as Record<string, unknown>;
  return {
    id,
    name,
    kind: (d.kind as AttackEntry['kind']) ?? 'melee',
    weapon: null,
    spell: null,
    cost: (d.cost as AttackEntry['cost']) ?? 'action',
    builtin: null,
    sneak: !!d.sneak,
    elven: !!d.elven,
    ck: null,
    note: String(d.note ?? ''),
    custom: {
      stat: (custom.stat as NonNullable<AttackEntry['custom']>['stat']) ?? 'DEX',
      bonus: typeof custom.bonus === 'number' ? custom.bonus : 0,
      damage: String(custom.damage ?? '1d6'),
    },
    origin: 'homebrew',
  } as AttackEntry;
}

/**
 * A custom row with the numbers of a row the engine works out, written out so they can be edited:
 * the ability it rolls with, what is added on top of ability and proficiency, the damage formula
 * as printed, its damage types and its follow-up rolls. Nothing here names a weapon or a spell.
 */
function customCopy(a: AttackEntry, row: AttackView | undefined, view: PlayView, name: string, taken: Set<string>): AttackEntry {
  let id = `atk-${slug(name)}`;
  for (let n = 2; taken.has(id); n++) id = `atk-${slug(name)}-${n}`;
  const save = !!row?.save || a.kind === 'save';
  const stat = save ? 'SAVE' : (row?.toHit?.ability ?? 'DEX');
  const mod = save ? 0 : (view.abilities.find((x) => x.key === stat)?.mod ?? 0);
  const bonus = save || !row?.toHit ? 0 : row.toHit.bonus - mod - view.vitals.proficiencyBonus;
  const terms = row?.damage.terms ?? [];
  const flat = row?.damage.flat ?? 0;
  const damage = terms.length ? terms.map((t, i) => `${t.count}d${t.sides}${i === 0 && flat ? signed(flat) : ''}`).join(' + ') : '1d6';
  const damageTypes = terms.map((t) => t.type).filter((t): t is NonNullable<typeof t> => !!t);
  const riders = (row?.riders ?? []).map((r, i) => ({
    id: `r${i + 1}`,
    name: r.label,
    dice: r.damage.terms.map((t, k) => `${t.count}d${t.sides}${k === 0 && r.damage.flat ? signed(r.damage.flat) : ''}`).join(' + ') || '1d6',
    ...(r.damage.terms[0]?.type ? { damageType: r.damage.terms[0].type } : {}),
  }));
  return {
    id,
    name,
    kind: a.kind,
    weapon: null,
    spell: null,
    cost: a.cost,
    builtin: null,
    sneak: a.sneak,
    elven: a.elven,
    ck: null,
    note: a.note,
    custom: {
      stat,
      bonus,
      damage,
      ...(damageTypes.length ? { damageTypes } : {}),
      ...(row?.range ? { range: row.range } : {}),
      ...(riders.length ? { riders } : {}),
      ...(save && row?.save ? { saveAbility: row.save.ability } : {}),
    },
    origin: 'homebrew',
  } as AttackEntry;
}

/** The pencil under the attack rows, and the editor when the section is on. */
export function AttacksEdit() {
  const on = useEditing('attacks');
  const { act, live, view } = usePlay();
  const attacks = useSheet((s) => s.character.attacks);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [gone, setGone] = useState<{ attack: AttackEntry; index: number; depth: number } | null>(null);

  if (!on)
    return (
      <div className="atkedit atkedit--off">
        <Pencil section="attacks" label="attacks" />
        <span>Add, change or delete attacks</span>
      </div>
    );

  // The editor speaks the names the rows show (the derived display name of a shipped row), and
  // stores a name only when he changes it (buildView's isUserNamed then shows his name).
  const shown = (a: AttackEntry): string => view.attacks.find((v) => v.id === a.id)?.name ?? a.name;
  const rename = (a: AttackEntry, name: string): Record<string, unknown> => (name.trim() && name !== shown(a) ? { name } : {});

  const remove = (a: AttackEntry) => {
    const index = attacks.findIndex((x) => x.id === a.id);
    const res = act.command('remove:attacks', { id: a.id });
    if (res.ok) setGone({ attack: a, index, depth: live.undoDepth + 1 });
  };
  const restore = () => {
    if (!gone) return;
    if (live.undoDepth === gone.depth) act.undo();
    else act.command('add:attacks', { value: gone.attack, index: gone.index });
    setGone(null);
  };
  /** A custom copy of a worked-out row, put under it and opened: every field of it can then be changed. */
  const copy = (a: AttackEntry) => {
    const value = customCopy(a, view.attacks.find((v) => v.id === a.id), view, `${shown(a)} (custom)`, new Set(attacks.map((x) => x.id)));
    const res = act.command('add:attacks', { value, index: attacks.findIndex((x) => x.id === a.id) + 1 });
    if (res.ok) setOpen(value.id);
  };

  return (
    <section className="atkedit" aria-label="Edit attacks">
      <h3 className="lab">
        Attacks
        <Pencil section="attacks" label="attacks" />
      </h3>
      <ul className="atkedit__rows">
        {attacks.map((a) => (
          <li key={a.id} className="atkedit__row" data-custom={!!a.custom || undefined}>
            {open === a.id ? (
              <RecordForm
                title={`Edit ${shown(a)}`}
                recordType="attack"
                fields={a.custom ? ATTACK_FIELDS : BUILTIN_FIELDS}
                value={{ ...a, name: shown(a) } as unknown as Record<string, unknown>}
                onCancel={() => setOpen(null)}
                onCommit={(d) => {
                  const patch: Record<string, unknown> = { ...rename(a, String(d.name ?? '')), cost: d.cost ?? a.cost, note: String(d.note ?? '') };
                  if (a.custom) Object.assign(patch, { kind: d.kind ?? a.kind, sneak: !!d.sneak, elven: !!d.elven, custom: { ...a.custom, ...((d.custom as object) ?? {}) } });
                  act.command('update:attacks', { id: a.id, patch });
                  setOpen(null);
                }}
              />
            ) : (
              <>
                <TextField size="sm" name={`Name of ${shown(a)}`} value={shown(a)} required onCommit={(name) => { const p = rename(a, name); if (p.name) act.command('update:attacks', { id: a.id, patch: p }); }} />
                <small className="atkedit__kind">{a.custom ? `Custom · ${a.custom.damage}` : a.kind === 'save' ? 'Save' : a.kind === 'ranged' ? 'Ranged' : 'Melee'}</small>
                {!a.custom && (
                  <button type="button" className="atkedit__copy" aria-label={`Copy ${shown(a)} to a custom attack whose to hit, damage and properties can be changed`} onClick={() => copy(a)}>
                    Copy to change
                  </button>
                )}
                <EditButton size="sm" label={`Edit ${shown(a)}`} onClick={() => setOpen(a.id)} />
                <DeleteButton size="sm" label={`Delete attack ${shown(a)}`} onClick={() => remove(a)} />
              </>
            )}
          </li>
        ))}
      </ul>
      {gone && <UndoStrip what={shown(gone.attack)} onUndo={restore} onExpire={() => setGone(null)} />}
      {adding ? (
        <RecordForm
          title="New attack"
          recordType="attack"
          commitLabel="Add attack"
          fields={ATTACK_FIELDS}
          value={{ name: '', kind: 'melee', cost: 'action', sneak: false, elven: false, note: '', custom: { stat: 'DEX', bonus: 0, damage: '' } } as Record<string, unknown>}
          onCancel={() => setAdding(false)}
          onCommit={(d) => {
            act.command('add:attacks', { value: newAttack(d, new Set(attacks.map((x) => x.id))) });
            setAdding(false);
          }}
        />
      ) : (
        <AddButton size="sm" label="Add an attack" onClick={() => setAdding(true)}>
          Add attack
        </AddButton>
      )}
    </section>
  );
}
