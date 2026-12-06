import { useEffect, type ReactNode } from 'react';
import { DragDropProvider, DragOverlay, useDragOperation, useDroppable } from '@dnd-kit/react';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { usePlay } from '../view/PlayContext';
import type { ItemKind, ItemView, Where } from '../view/types';
import { Icon } from '../icons';
import { Button } from '../primitives/Button';
import { FlapCounter } from '../primitives/Flap';
import { ItemCard, ItemFace, ItemMark, lb } from '../primitives/ItemCard';
import { Scale } from '../primitives/Scale';
import { Stamp } from '../primitives/Stamp';
import { Rich } from '../primitives/Tooltip';
import { TERMS } from '../tooltips/terms';
import { useImages } from '../session/images';
import { describeWhere } from '../session/session';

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

const ROW = 42;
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

function Zone({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const { ref, isDropTarget } = useDroppable({ id });
  return (
    <section ref={ref} className={clsx('zone', className)} data-over={isDropTarget}>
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

function Detail({ item }: { item: ItemView }) {
  const { view, live, act } = usePlay();
  const entry = item.term ? TERMS[item.term] : undefined;
  const picture = useImages((s) => s.items[item.id]);
  const setPicture = useImages((s) => s.setItem);
  const places: { label: string; where: Where; icon: string }[] = [
    { label: view.inventory.wornLabel, where: whereFor('worn', item) ?? { at: 'carried' as const }, icon: 'armor' },
    { label: 'Carried', where: { at: 'carried' as const }, icon: 'pouch' },
    ...live.items.filter((i) => i.container && i.id !== item.id).map((b) => ({ label: b.name, where: { at: 'container' as const, id: b.id }, icon: 'bag' })),
    ...view.inventory.stashes.map((place) => ({ label: place, where: { at: 'stash' as const, place }, icon: 'place' })),
  ].filter((m) => !same(m.where, item.where));
  const fixed = item.where.at === 'skin';
  return (
    <motion.div
      className="detail"
      initial={{ y: 28, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 20, opacity: 0, transition: { duration: 0.1 } }}
      transition={{ type: 'spring', stiffness: 560, damping: 40 }}
    >
      <div className="detail__head">
        <motion.span layoutId={`item-mark-${item.id}`} className="detail__icon" transition={{ type: 'spring', stiffness: 520, damping: 40 }}>
          <ItemMark item={item} size={picture ? 52 : 30} />
        </motion.span>
        <div className="detail__title">
          <h3 className="detail__name">
            {item.qty > 1 && <span className="detail__qty">{item.qty}</span>}
            {item.name}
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
          </p>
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
        </dl>
        <button type="button" className="tool detail__close" aria-label="Close item detail" onClick={() => act.selectItem(null)}>
          <Icon name="close" size={11} />
        </button>
      </div>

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
          item.summary && <p>{item.summary}</p>
        )}
        {item.weightNote && <p className="detail__source">{item.weightNote}</p>}
      </div>

      <div className="detail__actions">
        {item.use && (
          <Button variant="solid" disabled={item.qty === 0} onClick={() => act.useItem(item.id)}>
            {item.use.label}
          </Button>
        )}
        {!fixed && (
          <span className="detail__move">
            <span className="caps">Move to</span>
            {places.map((m) => (
              <Button key={m.label} size="sm" icon={m.icon} onClick={() => act.moveItem(item.id, m.where)}>
                {m.label}
              </Button>
            ))}
          </span>
        )}
        <span className="detail__grow" />
        <label className="btn btn--sm btn--ghost detail__pic">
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
          <Button size="sm" variant="ghost" onClick={() => void setPicture(item.id, null)}>
            Remove picture
          </Button>
        )}
      </div>
    </motion.div>
  );
}

export function InventoryPanel() {
  const { view, live, act, load, containerLoad, attunedCount, preview } = usePlay();
  const items = live.items;
  const selected = items.find((i) => i.id === live.selectedItemId) ?? null;
  const containers = items.filter((i) => i.container);
  const worn = items.filter((i) => i.where.at === 'worn');
  const skin = items.filter((i) => i.where.at === 'skin');
  const carried = items.filter((i) => i.where.at === 'carried');
  const unplaced = items.filter((i) => i.where.at === 'unplaced');
  const select = (id: string) => act.selectItem(live.selectedItemId === id ? null : id);
  const card = (i: ItemView, label?: string) => (
    <li key={i.id}>
      <ItemCard item={i} label={label} selected={i.id === live.selectedItemId} onSelect={select} />
    </li>
  );
  const after = preview.load ?? load;
  const delta = preview.load ? Math.round((preview.load.carried - load.carried) * 100) / 100 : 0;

  return (
    <DragDropProvider
      onDragEnd={(e) => {
        const sid = e.operation.source ? String(e.operation.source.id) : null;
        const tid = e.operation.target ? String(e.operation.target.id) : null;
        act.setPreview(null);
        const item = items.find((i) => i.id === sid);
        const where = tid && item ? whereFor(tid, item) : null;
        if (!e.canceled && item && where) act.moveItem(item.id, where);
      }}
    >
      <DragWatcher />
      <div className="inv">
        <div className="inv__load" data-preview={preview.load !== null} data-over={!after.canFly}>
          <div className="inv__load-nums">
            <span className="caps">Load carried</span>
            <span className="inv__load-big">
              <FlapCounter value={Math.round(after.carried)} className="num" />
              <span className="inv__load-of">/ {load.capacity} lb</span>
            </span>
          </div>
          <div className="inv__load-scale">
            <Scale
              max={load.capacity}
              value={Math.min(load.carried, load.capacity)}
              ghost={preview.load ? Math.min(preview.load.carried, load.capacity) : null}
              ghostTone={after.canFly ? 'ink' : 'danger'}
              tone={load.canFly ? 'ink' : 'danger'}
              minor={5}
              major={20}
              numbered={20}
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
              ) : (
                view.inventory.flight.rule
              )}
            </p>
          </div>
          <div className="inv__flight">
            <Stamp tone={after.canFly ? 'buff' : 'danger'} key={String(after.canFly)}>
              {after.canFly ? 'Flight available' : 'Grounded'}
            </Stamp>
            <span className="inv__flight-item">
              <Icon name="wing" size={13} /> {view.inventory.flight.item}
            </span>
          </div>
          <div className="inv__attune">
            <span className="caps">Attunement</span>
            <span className="pips" aria-label={`${attunedCount} of ${view.inventory.attunement.max} attuned`}>
              {Array.from({ length: view.inventory.attunement.max }, (_, i) => (
                <i key={i} className="pip pip--still" data-spent={i >= attunedCount} />
              ))}
            </span>
          </div>
        </div>

        <div className="inv__cols">
          <Zone id="worn" className="inv__col inv__col--worn">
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
            <Zone id="carried">
              <header className="zone__head">
                <h3>Carried</h3>
                <span className="mono">{lb(sum(carried))}</span>
              </header>
              <ul className="inv__list">{carried.map((i) => card(i, i.where.at === 'carried' ? i.where.slot : undefined))}</ul>
              <p className="inv__hint">On your person, not in a slot. Counts toward load.</p>
            </Zone>
            {view.inventory.stashes.map((place) => (
              <Zone key={place} id={`stash:${place}`}>
                <header className="zone__head">
                  <h3>Stashed</h3>
                  <span className="zone__place">
                    <Icon name="place" size={11} /> {place}
                  </span>
                </header>
                <ul className="inv__list">{items.filter((i) => i.where.at === 'stash' && i.where.place === place).map((i) => card(i))}</ul>
              </Zone>
            ))}
            <Zone id="unplaced" className="zone--tray">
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
            return (
              <Zone key={bag.id} id={`container:${bag.id}`} className="inv__col inv__col--bag">
                <header className="zone__head">
                  <h3>{bag.name}</h3>
                  <span className="mono">
                    {then ?? now} / {bag.container?.capacity} lb
                  </span>
                </header>
                <Scale className="inv__bagscale" max={bag.container?.capacity ?? 1} value={now} ghost={then} minor={25} major={100} numbered={100} role="meter" aria-label={`${bag.name} contents`} aria-valuemin={0} aria-valuemax={bag.container?.capacity} aria-valuenow={now} />
                <p className="inv__hint">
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
                </div>
              </Zone>
            );
          })}
        </div>

        <AnimatePresence>{selected && <Detail key={selected.id} item={selected} />}</AnimatePresence>
      </div>
      <DragOverlay dropAnimation={null}>
        {(source) => {
          const item = items.find((i) => i.id === String(source.id));
          return item ? (
            <div className="item item--lifted">
              <ItemFace item={item} mark="plain" />
            </div>
          ) : null;
        }}
      </DragOverlay>
    </DragDropProvider>
  );
}
