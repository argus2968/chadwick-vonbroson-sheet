/**
 * Panel I: every item, where it is and what it weighs, each one on its own.
 *
 *   - places as drop zones: on the body (a figure with leader lines to each slot), carried, every
 *     container (with its capacity), every stash, not placed yet. Drag a card, or open it and
 *     press a Move key. While a card is held the load shows what dropping it would do.
 *   - the load against capacity (flight follows it), attunement as gems with the count, the purse
 *     with a stepper per coin, + Add item.
 *   - an item's sheet (press a card): where, weight of one and of the stack, quantity stepper,
 *     charges, Use (a potion's healing lands on the outcome strip), attune, move all or part of a
 *     stack, edit every field, a picture, delete with undo.
 * Every change is a registered command (docs/ADAPTER.md); a change that bends a rule is made and
 * the strip at the top says what it bends.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DragDropProvider, DragOverlay, useDragOperation, useDroppable } from '@dnd-kit/react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { ItemKind, ItemView, Where } from '../view/types';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { Btn, Num, Pips, Scale, Stamp } from '../primitives/kit';
import { ItemCard, ItemFace, ItemMark, itemTerritory, lb } from '../primitives/ItemCard';
import { Rich, Term } from '../primitives/Tooltip';
import { lookupTerm } from '../tooltips/source';
import { useImages } from '../view/images';
import { describeWhere } from '../view/format';
import { locOf } from '../view/adapter';
import { AddButton, DeleteButton, EditButton, NumberField, RecordForm, itemFields, type RuleWarning } from '../edit';
import { chargesPoolOf } from '../../engine/commands';
import { RuleStrip, plainWords, useCharacter, useTombs, newId } from './isf/shared';
import { ItemShopDrawer } from './ItemShopDrawer';
import { COIN_WORDS, DENOMINATIONS, blankItemDraft, callsOfEdit, coinTotals, draftOfItem, gpValue, itemOfDraft, locationOptions, type ItemDraft } from './isf/items';

const stack = (i: ItemView) => (i.weight ?? 0) * i.qty;
const sum = (list: ItemView[]) => Math.round(list.reduce((s, i) => s + stack(i), 0) * 100) / 100;

/** Worn slots in body order, each with the point on the figure its leader line runs to. */
const SLOTS: { slot: string; x: number; y: number }[] = [
  { slot: 'Neck', x: 45, y: 43 },
  { slot: 'Shoulders', x: 62, y: 50 },
  { slot: 'Body', x: 45, y: 84 },
  { slot: 'Clothing', x: 54, y: 118 },
  { slot: 'Charm', x: 60, y: 146 },
  { slot: 'Off hand', x: 79, y: 168 },
  { slot: 'Finger', x: 77, y: 176 },
  { slot: 'Main hand', x: 11, y: 170 },
  { slot: 'Pocket', x: 34, y: 162 },
  { slot: 'Feet', x: 56, y: 322 },
];
/** The slot a thing goes to when it is dropped on the figure. */
const SLOT_FOR: Partial<Record<ItemKind, string>> = { weapon: 'Main hand', 'ranged weapon': 'Main hand', shield: 'Off hand', armor: 'Body', ring: 'Finger', clothing: 'Clothing' };

/** Height of one row on the figure; the leader lines are drawn to it (overlay.css .figure__rows li). */
const ROW = 48;
const HALF = 'M45 36V42L27 47Q18 49.5 17 59L13 104L10 150Q8.5 160 10 170L13.5 170L16 151L22 108L25 74L27 118L26 168L27 236L25 312L20 325V330H38V318L40 240L45 176Z';

/** A zone id and the item being dragged give the place the item would go. */
function whereFor(zone: string, item: ItemView | undefined): Where | null {
  if (!item) return null;
  if (zone === 'worn') return { at: 'worn', slot: item.where.at === 'worn' ? item.where.slot : (SLOT_FOR[item.kind] ?? 'Worn') };
  if (zone === 'carried') return { at: 'carried' };
  if (zone === 'unplaced') return { at: 'unplaced' };
  if (zone.startsWith('container:')) return zone.slice(10) === item.id ? null : { at: 'container', id: zone.slice(10) };
  if (zone.startsWith('stash:')) return { at: 'stash', place: zone.slice(6) };
  return null;
}
const same = (a: Where, b: Where) => JSON.stringify(a) === JSON.stringify(b);

/** While a card is held over a zone, the sheet shows what dropping it there would do. */
function DragWatcher() {
  const { live, act } = usePlay();
  const { source, target } = useDragOperation();
  const sid = source ? String(source.id) : null;
  const tid = target ? String(target.id) : null;
  useEffect(() => {
    const item = live.items.find((i) => i.id === sid);
    const where = tid && item ? whereFor(tid, item) : null;
    act.setPreview(item && where && !same(where, item.where) ? { kind: 'move', itemId: item.id, where } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, tid]);
  return null;
}

function Zone({ id, className, children, label }: { id: string; className?: string; children: ReactNode; label?: string }) {
  const { ref, isDropTarget } = useDroppable({ id });
  return (
    <section ref={ref} className={clsx('zone', className)} data-over={isDropTarget} data-zone={id} aria-label={label}>
      {children}
    </section>
  );
}

function Figure({ items, selectedId, onSelect }: { items: ItemView[]; selectedId: string | null; onSelect(id: string): void }) {
  const known = SLOTS.map((s) => ({ ...s, item: items.find((i) => i.where.at === 'worn' && i.where.slot === s.slot) })).filter((r) => r.item);
  const others = items.filter((i) => !known.some((k) => k.item?.id === i.id));
  const height = Math.max(340, (known.length + others.length) * ROW + 4);
  return (
    <div className="figure" style={{ minHeight: height }}>
      <svg className="figure__svg" viewBox={`0 0 92 ${height}`} width="92" height={height} aria-hidden="true">
        <g className="figure__body">
          <ellipse cx="45" cy="23" rx="10" ry="12.5" />
          <path d={HALF} />
          <path d={HALF} transform="translate(90 0) scale(-1 1)" />
        </g>
        {known.map((r, i) => {
          const y = i * ROW + ROW / 2;
          const on = r.item?.id === selectedId;
          return (
            <g key={r.slot} className="figure__lead" data-on={on}>
              <path d={`M${r.x} ${r.y}L84 ${y}H92`} />
              <circle cx={r.x} cy={r.y} r={on ? 3.6 : 2.4} />
            </g>
          );
        })}
      </svg>
      <ul className="figure__rows">
        {known.map((r) =>
          r.item ? (
            <li key={r.slot}>
              <ItemCard item={r.item} label={r.slot} selected={r.item.id === selectedId} onSelect={onSelect} />
            </li>
          ) : null,
        )}
        {others.map((i) => (
          <li key={i.id}>
            <ItemCard item={i} label={i.where.at === 'worn' ? i.where.slot : undefined} selected={i.id === selectedId} onSelect={onSelect} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const GROUPS: { name: string; kinds: ItemKind[] }[] = [
  { name: 'Potions and vials', kinds: ['potion'] },
  { name: 'Weapons and ammunition', kinds: ['weapon', 'ranged weapon', 'ammunition'] },
  { name: 'Kits and tools', kinds: ['tool'] },
  { name: 'Gear', kinds: ['gear', 'clothing', 'wondrous item', 'ring', 'armor', 'shield', 'container', 'tattoo', 'mount'] },
  { name: 'Scrolls', kinds: ['scroll'] },
  { name: 'Coins', kinds: ['coin'] },
];

/** Rule warnings the item form shows beside its fields (never blocking). */
function useItemWarnings(selfId: string | null) {
  const { attunedCount, view, live, load } = usePlay();
  const others = attunedCount - (selfId && live.items.find((i) => i.id === selfId)?.attuned ? 1 : 0);
  const max = view.inventory.attunement.max;
  return (d: Record<string, unknown>): Record<string, RuleWarning[] | undefined> => {
    const draft = d as ItemDraft;
    const out: Record<string, RuleWarning[] | undefined> = {};
    if (draft.attunement?.required && draft.attunement.attuned && others >= max)
      out['attunement.attuned'] = [{ id: 'attunement-limit', text: `This makes ${others + 1} attuned items; the limit is ${max}.`, source: 'DMG p. 138' }];
    const self = selfId ? live.items.find((i) => i.id === selfId) : undefined;
    const counts = draft.loc === 'carried' || draft.loc.startsWith('slot:');
    const was = self ? stack(self) : 0;
    const now = counts ? (draft.weight ?? 0) * (draft.qty ?? 0) : 0;
    const wasCounted = self && (self.where.at === 'worn' || self.where.at === 'carried' || self.where.at === 'skin');
    const next = load.carried - (wasCounted ? was : 0) + now;
    if (next > load.capacity) out.weight = [{ id: 'load-over-capacity', text: `Carried load would be ${Math.round(next * 100) / 100} lb of ${load.capacity} lb.`, source: 'PHB p. 176' }];
    return out;
  };
}

/** The picture field of the item form: kept until the form is saved. */
function PictureField({ file, onFile }: { file: File | null; onFile(f: File | null): void }) {
  return (
    <label className="btn isf-pic" data-size="sm" data-tone="paper">
      <Icon name="image" size={12} />
      {file ? `Picture: ${file.name.slice(0, 18)}` : 'Picture (optional)'}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          onFile(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />
    </label>
  );
}

function Detail({ item, onDelete }: { item: ItemView; onDelete(item: ItemView): void }) {
  const { view, live, act, attunedCount } = usePlay();
  const c = useCharacter();
  const record = c.items.find((i) => i.id === item.id);
  const entry = item.term ? lookupTerm(item.term) : undefined;
  const picture = useImages((s) => s.items[item.id]);
  const setPicture = useImages((s) => s.setItem);
  const [editing, setEditing] = useState(false);
  const [count, setCount] = useState(item.qty);
  const warnings = useItemWarnings(item.id);
  const territory = itemTerritory(item);
  useEffect(() => setCount((n) => Math.min(Math.max(1, n), Math.max(1, item.qty))), [item.qty]);
  useEffect(() => {
    setCount(item.qty);
    setEditing(false);
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const places: { label: string; where: Where; key: string }[] = [
    { label: view.inventory.wornLabel, where: whereFor('worn', item) ?? { at: 'carried' as const }, key: 'worn' },
    { label: 'Carried', where: { at: 'carried' as const }, key: 'carried' },
    ...live.items.filter((i) => i.container && i.id !== item.id).map((b) => ({ label: b.name, where: { at: 'container' as const, id: b.id }, key: `container:${b.id}` })),
    ...view.inventory.stashes.map((place) => ({ label: place, where: { at: 'stash' as const, place }, key: `stash:${place}` })),
  ].filter((m) => !same(m.where, item.where));
  const fixed = item.where.at === 'skin';
  const pool = chargesPoolOf(c, item.id);
  const poolMax = pool ? (typeof pool.max === 'number' ? pool.max : (view.pools.find((p) => p.id === pool.id)?.max ?? 0)) : 0;
  const needsAttune = !!record?.attunement?.required;
  const max = view.inventory.attunement.max;
  const part = item.qty > 1 && count < item.qty;
  const move = (where: Where) => {
    if (part) act.command('moveItem', { id: item.id, to: locOf(c, where, record), qty: count });
    else act.moveItem(item.id, where);
  };

  if (editing && record)
    return (
      <motion.div className="detail detail--editing" data-territory={territory ?? undefined} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 560, damping: 40 }}>
        <ItemEditor
          title={`Edit ${item.name}`}
          draft={draftOfItem(c, record)}
          selfId={item.id}
          warnings={warnings}
          commitLabel="Save item"
          onCancel={() => setEditing(false)}
          onCommit={(d, file) => {
            for (const call of callsOfEdit(c, record, d)) act.command(call.name, call.args);
            if (file) void setPicture(item.id, file);
            setEditing(false);
          }}
        />
      </motion.div>
    );

  return (
    <motion.div
      className="detail"
      data-territory={territory ?? undefined}
      role="region"
      aria-label={`${item.name}: details`}
      initial={{ y: '104%' }}
      animate={{ y: 0 }}
      exit={{ y: '104%', transition: { duration: 0.12 } }}
      transition={{ type: 'spring', stiffness: 560, damping: 40 }}
    >
      <div className="detail__head">
        <motion.span layoutId={`item-mark-${item.id}`} className="detail__icon" transition={{ type: 'spring', stiffness: 520, damping: 40 }}>
          <ItemMark item={item} size={picture ? 52 : 30} />
        </motion.span>
        <div className="detail__title">
          <h3 className="detail__name">
            {item.qty > 1 && <span className="detail__qty">{item.qty}</span>}
            {item.term ? (
              <Term k={item.term} quiet>
                {item.name}
              </Term>
            ) : (
              item.name
            )}
          </h3>
          <p className="detail__tags">
            <span>{item.kind}</span>
            {item.rarity && (
              <span className="rarity" data-rarity={item.rarity}>
                {item.rarity}
              </span>
            )}
            {item.attuned && (
              <span className="detail__attuned">
                <Icon name="attune" size={11} /> attuned
              </span>
            )}
            {record?.origin === 'homebrew' && <span>homebrew</span>}
          </p>
        </div>
        <span className="detail__tools">
          <EditButton label={`Edit ${item.name}`} onClick={() => setEditing(true)} />
          <button type="button" className="tool tool--paper detail__close" aria-label="Close item detail" onClick={() => act.selectItem(null)}>
            <Icon name="close" size={11} />
          </button>
        </span>
      </div>

      <dl className="detail__facts">
        <div>
          <dt className="caps">Where</dt>
          <dd>
            {describeWhere(item, live.items)}
            {item.where.at === 'container' && <small>1 action to retrieve</small>}
          </dd>
        </div>
        <div>
          <dt className="caps">Weight</dt>
          <dd>
            {item.weight === undefined ? (
              <span className="detail__none">Not stated</span>
            ) : (
              <>
                {lb(stack(item))}
                {item.qty > 1 && (
                  <small>
                    {item.qty} at {lb(item.weight)}
                  </small>
                )}
              </>
            )}
          </dd>
        </div>
        <div className="detail__qtyfield">
          <dt className="caps">How many</dt>
          <dd>
            <NumberField size="sm" name={`${item.name} quantity`} value={item.qty} min={0} step={1} onCommit={(v) => act.command('setItemQty', { id: item.id, qty: v ?? 0 })} />
          </dd>
        </div>
        {pool && (
          <div>
            <dt className="caps">
              Charges <small>{poolMax ? `back at ${pool.recharge === 'short' ? 'a rest' : pool.recharge === 'long' ? 'a long rest' : pool.recharge}` : ''}</small>
            </dt>
            <dd>
              <Pips name={`${item.name} charges`} max={Math.max(poolMax, pool.cur)} value={pool.cur} territory={territory} onChange={(n) => act.setPool(pool.id, n)} />
            </dd>
          </div>
        )}
      </dl>

      <div className="detail__text">
        {entry ? (
          <>
            <p>
              <Rich text={entry.body} />
            </p>
            {entry.note && (
              <p className="detail__note">
                <Rich text={entry.note} />
              </p>
            )}
          </>
        ) : (
          (item.summary || record?.note) && <p>{plainWords(item.summary ?? record?.note)}</p>
        )}
        {item.weightNote && <p className="detail__source">{item.weightNote}</p>}
      </div>

      <div className="detail__actions">
        {item.use && (
          <Btn tone={territory ?? 'ink'} className="detail__use" disabled={item.qty === 0} onClick={() => act.useItem(item.id)} aria-label={`${item.use.label} ${item.name}${item.use.heal ? ', rolls its healing' : ''}`}>
            {item.use.label}
            {item.use.heal && <small>{healWords(item.use.heal)}</small>}
          </Btn>
        )}
        {needsAttune && (
          <Btn
            tone={item.attuned ? 'arcane' : 'paper'}
            aria-pressed={item.attuned}
            onClick={() => act.command('setAttuned', { id: item.id, attuned: !item.attuned })}
            title={!item.attuned && attunedCount >= max ? `A ${attunedCount + 1}th attuned item bends the limit of ${max} (DMG p. 138); it is allowed.` : undefined}
          >
            <Icon name="attune" size={12} />
            {item.attuned ? 'Attuned' : 'Attune'}
            <small>
              {attunedCount}/{max}
            </small>
          </Btn>
        )}
        <span className="detail__grow" />
        <label className="btn detail__pic" data-size="sm" data-tone="paper">
          <Icon name="image" size={12} />
          {picture ? 'Change picture' : 'Add picture'}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void setPicture(item.id, f);
              e.target.value = '';
            }}
          />
        </label>
        {picture && (
          <Btn size="sm" onClick={() => void setPicture(item.id, null)}>
            Remove picture
          </Btn>
        )}
      </div>

      {!fixed && places.length > 0 && (
        <div className="detail__move" role="group" aria-label={`Move ${item.name}`}>
          <span className="caps">Move</span>
          {item.qty > 1 && (
            <span className="detail__count">
              <NumberField size="sm" name="How many to move" value={count} min={1} max={item.qty} step={1} onCommit={(v) => setCount(Math.max(1, Math.min(item.qty, v ?? item.qty)))} />
              <span className="detail__of">of {item.qty}</span>
              <Btn size="sm" onClick={() => setCount(Math.max(1, Math.floor(item.qty / 2)))} title="Split the stack: move half">
                Half
              </Btn>
            </span>
          )}
          <span className="caps">to</span>
          {places.map((m) => (
            <Btn key={m.key} size="sm" data-move={m.key} onClick={() => move(m.where)}>
              {m.label}
            </Btn>
          ))}
        </div>
      )}
      {/* Delete sits at the drawer's left foot, apart from Close (the only x, top right). Z or the strip takes it back. */}
      <div className="detail__foot">
        <DeleteButton className="detail__delete" label={`Delete ${item.name}`} onClick={() => onDelete(item)}>
          Delete
        </DeleteButton>
      </div>
    </motion.div>
  );
}

const healWords = (h: NonNullable<ItemView['use']>['heal']) =>
  h ? `${h.terms.map((t) => `${t.count}d${t.sides}`).join(' + ')}${h.flat ? ` + ${h.flat}` : ''}` : '';

/** The item form: the kit's RecordForm over the item field list, plus the picture. */
function ItemEditor({
  title,
  draft,
  selfId,
  warnings,
  commitLabel,
  onCommit,
  onCancel,
}: {
  title: string;
  draft: ItemDraft;
  selfId: string | null;
  warnings: (d: Record<string, unknown>) => Record<string, RuleWarning[] | undefined>;
  commitLabel: string;
  onCommit(d: ItemDraft, file: File | null): void;
  onCancel(): void;
}) {
  const c = useCharacter();
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef(file);
  fileRef.current = file;
  const fields = useMemo(() => itemFields(locationOptions(c, selfId ?? undefined)), [c, selfId]);
  return (
    <RecordForm<ItemDraft>
      title={title}
      fields={fields}
      value={draft}
      warnings={warnings}
      recordType="item"
      commitLabel={commitLabel}
      onCancel={onCancel}
      onCommit={(d) => onCommit(d, fileRef.current)}
      footer={<PictureField file={file} onFile={setFile} />}
      className="isf-form"
    />
  );
}

/** The purse: one stepper per coin, the total in gold. */
function Purse() {
  const { act } = usePlay();
  const c = useCharacter();
  const totals = coinTotals(c);
  return (
    <div className="inv-purse" role="group" aria-label="Coins">
      {DENOMINATIONS.map((d) => (
        <span key={d} className="inv-purse__coin" data-coin={d}>
          <span className="inv-purse__die" aria-hidden="true">
            {d}
          </span>
          <NumberField
            size="sm"
            name={`${COIN_WORDS[d]} pieces`}
            value={totals[d]}
            min={0}
            step={1}
            onCommit={(v) => {
              sfx('coin', 0, 0.72);
              act.command('setCoins', { denomination: d, qty: v ?? 0 });
            }}
          />
        </span>
      ))}
      <span className="inv-purse__total">
        <span className="caps">Worth</span>
        <b>{gpValue(totals).toLocaleString('en-US')} gp</b>
      </span>
    </div>
  );
}

export function InventoryPanel() {
  const { view, live, act, load, containerLoad, attunedCount, preview } = usePlay();
  const c = useCharacter();
  const items = live.items;
  const selected = items.find((i) => i.id === live.selectedItemId) ?? null;
  const containers = items.filter((i) => i.container);
  const worn = items.filter((i) => i.where.at === 'worn');
  const skin = items.filter((i) => i.where.at === 'skin');
  const carried = items.filter((i) => i.where.at === 'carried');
  const unplaced = items.filter((i) => i.where.at === 'unplaced');
  const [adding, setAdding] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const tombs = useTombs();
  const addWarnings = useItemWarnings(null);
  const setPicture = useImages((s) => s.setItem);
  const select = (id: string) => act.selectItem(live.selectedItemId === id ? null : id);
  const card = (i: ItemView, label?: string) => (
    <li key={i.id}>
      <ItemCard item={i} label={label} selected={i.id === live.selectedItemId} onSelect={select} />
    </li>
  );
  const after = preview.load ?? load;
  const delta = preview.load ? Math.round((preview.load.carried - load.carried) * 100) / 100 : 0;
  const max = view.inventory.attunement.max;

  const remove = (item: ItemView) => {
    const record = c.items.find((i) => i.id === item.id);
    if (!record) return;
    const copy = JSON.parse(JSON.stringify(record));
    tombs.remove(
      item.name,
      () => {
        act.selectItem(null);
        return act.command('removeItem', { id: item.id }).ok;
      },
      () => act.command('addItem', { item: copy }),
    );
  };

  return (
    <DragDropProvider
      onDragStart={() => {
        document.body.dataset.dragging = 'true';
      }}
      onDragEnd={(e) => {
        delete document.body.dataset.dragging;
        const sid = e.operation.source ? String(e.operation.source.id) : null;
        const tid = e.operation.target ? String(e.operation.target.id) : null;
        act.setPreview(null);
        const item = items.find((i) => i.id === sid);
        const where = tid && item ? whereFor(tid, item) : null;
        if (!e.canceled && item && where && !same(where, item.where)) act.moveItem(item.id, where);
      }}
    >
      <DragWatcher />
      <div className="inv">
        <RuleStrip />
        <div className="inv__load" data-preview={preview.load !== null} data-over={!after.canFly}>
          <div className="inv__load-nums">
            <Term k={view.terms?.load ?? 'load'} quiet>
              <span className="caps">Load carried</span>
            </Term>
            <span className="inv__load-big">
              <Num value={Math.round(after.carried * 10) / 10} className="inv__num" />
              <span className="inv__load-of">/ {load.capacity} lb</span>
            </span>
          </div>
          <div className="inv__load-scale">
            <Scale
              max={load.capacity}
              value={Math.min(load.carried, load.capacity)}
              ghost={preview.load ? Math.min(preview.load.carried, load.capacity) : null}
              ghostTone={after.canFly ? 'good' : 'harm'}
              major={20}
              role="meter"
              aria-label="Carried load"
              aria-valuemin={0}
              aria-valuemax={load.capacity}
              aria-valuenow={load.carried}
            />
            <p className="inv__rule">
              {delta !== 0 ? (
                <b className="inv__delta">
                  {delta > 0 ? `+${delta}` : `−${-delta}`} lb if dropped here: {after.carried} lb
                </b>
              ) : load.carried > load.capacity ? (
                <b className="inv__over">Over capacity by {Math.round((load.carried - load.capacity) * 100) / 100} lb</b>
              ) : (
                view.inventory.flight.rule
              )}
            </p>
          </div>
          <div className="inv__flight">
            <Stamp tone={after.canFly ? 'ochre' : 'verm'} key={String(after.canFly)}>
              {after.canFly ? 'Flight available' : 'Grounded'}
            </Stamp>
            <span className="inv__flight-item">
              <Icon name="wing" size={13} /> {view.inventory.flight.item}
            </span>
          </div>
          <div className="inv__attune" data-territory="arcane" data-over={attunedCount > max}>
            <span className="caps">
              Attuned{' '}
              <b className="inv__attune-n">
                {attunedCount}/{max}
              </b>
            </span>
            <span className="inv__gems" aria-label={`${attunedCount} of ${max} attuned`}>
              {Array.from({ length: Math.max(max, attunedCount) }, (_, i) => (
                <i key={i} className="inv__gem" data-on={i < attunedCount} data-over={i >= max} />
              ))}
            </span>
          </div>
        </div>

        <div className="inv-bar">
          {!adding && (
            <AddButton label="Add an item" onClick={() => setAdding(true)} className="inv-bar__add">
              Add item
            </AddButton>
          )}
          <button
            type="button"
            className="cat-open-btn"
            aria-expanded={shopOpen}
            onClick={() => {
              sfx('click');
              setShopOpen((v) => !v);
            }}
          >
            <Icon name="coin" size={13} />
            <span>{shopOpen ? 'Hide 5e Shop' : '5e Armory & Magic Shop'}</span>
          </button>
          <Purse />
        </div>
        {shopOpen && <ItemShopDrawer onClose={() => setShopOpen(false)} />}
        {adding && (
          <div className="inv-add">
            <ItemEditor
              title="New item"
              draft={blankItemDraft()}
              selfId={null}
              warnings={addWarnings}
              commitLabel="Add item"
              onCancel={() => setAdding(false)}
              onCommit={(d, file) => {
                const id = newId(d.name, c.items.map((i) => i.id), 'item');
                const res = act.command('addItem', { item: itemOfDraft(d, id) });
                if (res.ok) {
                  if (d.charges.max != null) act.command('setItemCharges', { itemId: id, max: d.charges.max, recharge: d.charges.recharge });
                  if (file) void setPicture(id, file);
                  act.selectItem(id);
                }
                setAdding(false);
              }}
            />
          </div>
        )}
        {tombs.count > 0 && <div className="inv-tombs">{tombs.strips}</div>}

        <div className="inv__cols">
          <Zone id="worn" className="inv__col inv__col--worn" label={view.inventory.wornLabel}>
            <header className="zone__head">
              <h3>{view.inventory.wornLabel}</h3>
              <span className="mono">{lb(sum(worn))}</span>
            </header>
            <div className="inv__scroll">
              <Figure items={worn} selectedId={live.selectedItemId} onSelect={select} />
              {skin.length > 0 && (
                <>
                  <h4 className="caps inv__sub">On skin</h4>
                  <ul className="inv__list">{skin.map((i) => card(i))}</ul>
                </>
              )}
            </div>
          </Zone>

          <div className="inv__col inv__col--mid">
            <Zone id="carried" label="Carried">
              <header className="zone__head">
                <h3>Carried</h3>
                <span className="mono">{lb(sum(carried))}</span>
              </header>
              <ul className="inv__list">{carried.map((i) => card(i, i.where.at === 'carried' ? i.where.slot : undefined))}</ul>
              <p className="inv__hint">On your person, not in a slot. Counts toward load.</p>
            </Zone>
            {view.inventory.stashes.map((place) => (
              <Zone key={place} id={`stash:${place}`} label={`Stashed: ${place}`}>
                <header className="zone__head">
                  <h3>Stashed</h3>
                  <span className="zone__place">
                    <Icon name="place" size={11} /> {place}
                  </span>
                </header>
                <ul className="inv__list">{items.filter((i) => i.where.at === 'stash' && i.where.place === place).map((i) => card(i))}</ul>
              </Zone>
            ))}
            <Zone id="unplaced" className="zone--tray" label="Not placed yet">
              <header className="zone__head">
                <h3>Not placed yet</h3>
                <span className="mono">{unplaced.length}</span>
              </header>
              {unplaced.length > 0 ? (
                <>
                  <p className="inv__hint">No location is recorded for these. Drag each to where it is.</p>
                  <ul className="inv__list">{unplaced.map((i) => card(i))}</ul>
                </>
              ) : (
                <p className="inv__hint">Everything has a place.</p>
              )}
            </Zone>
          </div>

          {containers.map((bag) => {
            const inside = items.filter((i) => i.where.at === 'container' && i.where.id === bag.id);
            const now = containerLoad(bag.id);
            const then = preview.containerLoad(bag.id);
            const cap = bag.container?.capacity ?? 0;
            const listed = new Set(GROUPS.flatMap((g) => g.kinds));
            const rest = inside.filter((i) => !listed.has(i.kind));
            return (
              <Zone key={bag.id} id={`container:${bag.id}`} className="inv__col inv__col--bag" label={bag.name}>
                <header className="zone__head">
                  <h3>{bag.name}</h3>
                  <span className="mono" data-over={(then ?? now) > cap}>
                    {Math.round((then ?? now) * 100) / 100} / {cap} lb
                  </span>
                </header>
                <Scale className="inv__bagscale" max={cap || 1} value={Math.min(now, cap)} ghost={then} ghostTone="good" major={100} role="meter" aria-label={`${bag.name} contents`} aria-valuemin={0} aria-valuemax={cap} aria-valuenow={now} />
                <p className="inv__hint">
                  {now > cap ? <b className="inv__over">Over its capacity by {Math.round((now - cap) * 100) / 100} lb. </b> : null}
                  Counts as {lb(bag.weight ?? 0)} whatever is inside. {bag.container?.retrieve}.
                </p>
                <div className="inv__scroll">
                  {GROUPS.map((g) => {
                    const list = inside.filter((i) => g.kinds.includes(i.kind));
                    if (!list.length) return null;
                    return (
                      <div key={g.name}>
                        <h4 className="caps inv__sub">{g.name}</h4>
                        <ul className="inv__list">{list.map((i) => card(i))}</ul>
                      </div>
                    );
                  })}
                  {rest.length > 0 && <ul className="inv__list">{rest.map((i) => card(i))}</ul>}
                  {!inside.length && <p className="inv__hint">Empty. Drag things here.</p>}
                </div>
              </Zone>
            );
          })}
        </div>

        {/* one sheet: it slides in on open and out on close; moving to another item swaps its content in place */}
        <AnimatePresence>{selected && <Detail key="detail" item={selected} onDelete={remove} />}</AnimatePresence>
      </div>
      <DragOverlay dropAnimation={null}>
        {(source) => {
          const item = items.find((i) => i.id === String(source.id));
          return item ? (
            <div className="item item--lifted" data-territory={itemTerritory(item) ?? undefined}>
              <ItemFace item={item} mark="plain" />
            </div>
          ) : null;
        }}
      </DragOverlay>
    </DragDropProvider>
  );
}
