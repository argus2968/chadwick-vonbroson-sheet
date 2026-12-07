/**
 * A list of records with add (+), edit (pencil) and delete (x), for any record type. Editing and
 * adding open a RecordForm built from the same field list. A delete happens at once; the row is
 * replaced in place by an undo strip for a few seconds instead of asking first.
 *
 * The list knows nothing about the store: it calls onAdd / onUpdate / onRemove / onRestore and
 * renders whatever `items` it is given next.
 */
import { useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { AddButton, DeleteButton, EditButton, UndoStrip } from './buttons';
import { RecordForm } from './RecordForm';
import type { FieldSpec, WarningsInput } from './types';
import '../../styles/edit.css';

export interface EditListProps<T, D extends Record<string, unknown>> {
  items: T[];
  getId(item: T): string;
  getLabel(item: T): string;
  /** The row's content between the drag edge and the edit and delete plates. */
  renderItem(item: T): ReactNode;
  /** Record type in words, for headings and button names: "item", "attack". */
  noun: string;
  fields: FieldSpec[];
  /** Record -> form draft, and back. Identity functions work when the record is the draft. */
  toDraft(item: T): D;
  blank(): D;
  onAdd?(draft: D): void;
  onUpdate?(item: T, draft: D): void;
  onRemove?(item: T, index: number): void;
  /** Puts a deleted record back at its old place. Without it the strip is not offered. */
  onRestore?(item: T, index: number): void;
  /** Rule warnings for the draft being edited (shown, never blocking). */
  warnings?: WarningsInput;
  /** Per-row warnings to mark a row (a small stamp); the text shows in the editor. */
  rowWarned?(item: T): boolean;
  /** Text when the list is empty. */
  empty?: ReactNode;
  addLabel?: string;
  className?: string;
}

interface Tomb<T> {
  item: T;
  index: number;
  key: string;
}

export function EditList<T, D extends Record<string, unknown>>({
  items,
  getId,
  getLabel,
  renderItem,
  noun,
  fields,
  toDraft,
  blank,
  onAdd,
  onUpdate,
  onRemove,
  onRestore,
  warnings,
  rowWarned,
  empty,
  addLabel,
  className,
}: EditListProps<T, D>) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [tombs, setTombs] = useState<Tomb<T>[]>([]);

  // rows and the tombstones of deleted rows, each at its old place
  const rows: ({ kind: 'item'; item: T } | { kind: 'tomb'; tomb: Tomb<T> })[] = items.map((item) => ({ kind: 'item' as const, item }));
  for (const t of [...tombs].sort((a, b) => a.index - b.index)) rows.splice(Math.min(t.index, rows.length), 0, { kind: 'tomb', tomb: t });

  const editingItem = editing != null ? items.find((i) => getId(i) === editing) : undefined;
  const Noun = noun[0]!.toUpperCase() + noun.slice(1);

  return (
    <div className={clsx('ek-elist', className)}>
      <ul className="ek-elist__rows">
        {rows.map((r) => {
          if (r.kind === 'tomb')
            return (
              <li key={`tomb:${r.tomb.key}`} className="ek-elist__row" data-tomb>
                <UndoStrip
                  what={getLabel(r.tomb.item)}
                  onUndo={() => {
                    onRestore?.(r.tomb.item, r.tomb.index);
                    setTombs((ts) => ts.filter((t) => t.key !== r.tomb.key));
                  }}
                  onExpire={() => setTombs((ts) => ts.filter((t) => t.key !== r.tomb.key))}
                />
              </li>
            );
          const id = getId(r.item);
          if (editing === id && editingItem)
            return (
              <li key={id} className="ek-elist__row" data-editing>
                <RecordForm
                  title={`Edit ${getLabel(r.item)}`}
                  fields={fields}
                  value={toDraft(r.item)}
                  warnings={warnings}
                  recordType={noun}
                  onCancel={() => setEditing(null)}
                  onCommit={(d) => {
                    onUpdate?.(r.item, d);
                    setEditing(null);
                  }}
                />
              </li>
            );
          return (
            <li key={id} className="ek-elist__row" data-warned={rowWarned?.(r.item) ?? false}>
              <div className="ek-elist__body">{renderItem(r.item)}</div>
              <span className="ek-elist__tools">
                {onUpdate && <EditButton size="sm" label={`Edit ${getLabel(r.item)}`} onClick={() => setEditing(id)} />}
                {onRemove && (
                  <DeleteButton
                    size="sm"
                    label={`Delete ${getLabel(r.item)}`}
                    onClick={() => {
                      const index = items.indexOf(r.item);
                      onRemove(r.item, index);
                      if (onRestore) setTombs((ts) => [...ts, { item: r.item, index, key: `${id}:${Date.now()}` }]);
                      if (editing === id) setEditing(null);
                    }}
                  />
                )}
              </span>
            </li>
          );
        })}
        {!rows.length && !adding && <li className="ek-elist__empty">{empty ?? `No ${noun}s yet.`}</li>}
      </ul>
      {adding ? (
        <RecordForm
          title={`New ${noun}`}
          fields={fields}
          value={blank()}
          warnings={warnings}
          recordType={noun}
          commitLabel={`Add ${noun}`}
          onCancel={() => setAdding(false)}
          onCommit={(d) => {
            onAdd?.(d);
            setAdding(false);
          }}
        />
      ) : (
        onAdd && (
          <AddButton label={addLabel ?? `Add ${noun}`} onClick={() => setAdding(true)}>
            {addLabel ?? `Add ${Noun}`}
          </AddButton>
        )
      )}
    </div>
  );
}
