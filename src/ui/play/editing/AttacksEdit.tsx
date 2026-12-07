/**
 * The attack rows in edit mode (BRIEF-M3 section 4: add, edit and delete custom attacks). Opens with
 * F2 or the pencil under the attacks. Every row can be renamed, given a note or deleted (with an
 * undo strip); a custom row (its own formula) edits every field of the kit's ATTACK_FIELDS; a new
 * attack is a custom row. Each change is one registered command and undoes with Z. Nothing here
 * knows about Chadwick: it lists whatever attack records the character holds.
 */
import { useState } from 'react';
import type { AttackEntry } from '../../../model/types';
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

/** The pencil under the attack rows, and the editor when the section is on. */
export function AttacksEdit() {
  const on = useEditing('attacks');
  const { act, live } = usePlay();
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
                title={`Edit ${a.name}`}
                recordType="attack"
                fields={a.custom ? ATTACK_FIELDS : BUILTIN_FIELDS}
                value={a as unknown as Record<string, unknown>}
                onCancel={() => setOpen(null)}
                onCommit={(d) => {
                  const patch: Record<string, unknown> = { name: String(d.name ?? a.name), cost: d.cost ?? a.cost, note: String(d.note ?? '') };
                  if (a.custom) Object.assign(patch, { kind: d.kind ?? a.kind, sneak: !!d.sneak, elven: !!d.elven, custom: { ...a.custom, ...((d.custom as object) ?? {}) } });
                  act.command('update:attacks', { id: a.id, patch });
                  setOpen(null);
                }}
              />
            ) : (
              <>
                <TextField size="sm" name={`Name of ${a.name}`} value={a.name} required onCommit={(name) => act.command('update:attacks', { id: a.id, patch: { name } })} />
                <small className="atkedit__kind">{a.custom ? `Custom · ${a.custom.damage}` : a.kind === 'save' ? 'Save' : a.kind === 'ranged' ? 'Ranged' : 'Melee'}</small>
                <EditButton size="sm" label={`Edit ${a.name}`} onClick={() => setOpen(a.id)} />
                <DeleteButton size="sm" label={`Delete attack ${a.name}`} onClick={() => remove(a)} />
              </>
            )}
          </li>
        ))}
      </ul>
      {gone && <UndoStrip what={gone.attack.name} onUndo={restore} onExpire={() => setGone(null)} />}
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
