import { useState, type DragEvent } from 'react';
import clsx from 'clsx';
import { usePlay } from '../view/PlayContext';
import type { ItemView, Where } from '../view/types';
import { Icon, itemIcon } from '../icons';
import { Bar } from '../primitives/Bar';
import { Button } from '../primitives/Button';
import { ItemCard } from '../primitives/ItemCard';
import { Rich } from '../primitives/Tooltip';
import { TERMS } from '../tooltips/terms';
import { describeWhere } from '../session/session';

const lb = (n: number) => `${Math.round(n * 100) / 100} lb`;
const stack = (i: ItemView) => (i.weight ?? 0) * i.qty;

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

const ROW = 37;
const HALF =
  'M45 36V42L27 47Q18 49.500 17 59L13 104L10 150Q8.500 160 10 170L13.500 170L16 151L22 108L25 74L27 118L26 168L27 236L25 312L20 325V330H38V318L40 240L45 176';

function Figure({ items, selectedId, onSelect, dropProps }: { items: ItemView[]; selectedId: string | null; onSelect(id: string): void; dropProps: object }) {
  const rows = SLOTS.map((s) => ({ ...s, item: items.find((i) => i.where.at === 'worn' && i.where.slot === s.slot) })).filter((r) => r.item);
  const height = Math.max(340, rows.length * ROW + 4);
  return (
    <div className="figure" style={{ height }} {...dropProps}>
      <svg className="figure__svg" viewBox={`0 0 92 ${height}`} width="92" height={height} aria-hidden="true">
        <g className="figure__body">
          <ellipse cx="45" cy="23" rx="10" ry="12.500" />
          <path d={HALF} />
          <path d={HALF} transform="translate(90 0) scale(-1 1)" />
        </g>
        {rows.map((r, i) => {
          const y = i * ROW + ROW / 2;
          const on = r.item?.id === selectedId;
          return (
            <g key={r.slot} className="figure__lead" data-on={on}>
              <path d={`M${r.x} ${r.y}L86 ${y}H92`} />
              <circle cx={r.x} cy={r.y} r={on ? 2.800 : 1.800} />
            </g>
          );
        })}
      </svg>
      <ul className="figure__rows">
        {rows.map((r) =>
          r.item ? (
            <li key={r.slot} style={{ height: ROW }}>
              <ItemCard item={r.item} label={r.slot} selected={r.item.id === selectedId} onSelect={onSelect} />
            </li>
          ) : null,
        )}
      </ul>
    </div>
  );
}

const BAG_GROUPS: { name: string; kinds: ItemView['kind'][] }[] = [
  { name: 'Potions and vials', kinds: ['potion'] },
  { name: 'Weapons and ammunition', kinds: ['weapon', 'ranged weapon', 'ammunition'] },
  { name: 'Kits and tools', kinds: ['tool'] },
  { name: 'Gear', kinds: ['gear', 'clothing', 'wondrous item', 'ring', 'armor', 'shield', 'container', 'tattoo', 'mount'] },
  { name: 'Scrolls', kinds: ['scroll'] },
  { name: 'Coins', kinds: ['coin'] },
];

function Detail({ item }: { item: ItemView }) {
  const { live, act } = usePlay();
  const entry = item.term ? TERMS[item.term] : undefined;
  const bag = live.items.find((i) => i.container);
  const moves: { label: string; where: Where; icon: string }[] = [
    { label: 'Carried', where: { at: 'carried' as const }, icon: 'pouch' },
    ...(bag && item.id !== bag.id ? [{ label: bag.name, where: { at: 'container' as const, id: bag.id }, icon: 'bag' }] : []),
    { label: 'Waterdeep stable', where: { at: 'stash' as const, place: 'Waterdeep stable' }, icon: 'place' },
  ].filter((m) => JSON.stringify(m.where) !== JSON.stringify(item.where));
  const fixed = item.where.at === 'skin';
  return (
    <div className="detail">
      <div className="detail__head">
        <span className="detail__icon">
          <Icon name={itemIcon(item.id, item.kind)} size={22} />
        </span>
        <div>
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
        <button type="button" className="detail__close" aria-label="Close item detail" onClick={() => act.selectItem(null)}>
          <Icon name="close" size={12} />
        </button>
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
            {moves.map((m) => (
              <Button key={m.label} size="sm" icon={m.icon} onClick={() => act.moveItem(item.id, m.where)}>
                {m.label}
              </Button>
            ))}
          </span>
        )}
        <Button size="sm" variant="ghost" icon="edit" disabled title="Editing arrives with the data model">
          Edit
        </Button>
      </div>
    </div>
  );
}

export function InventoryPanel() {
  const { view, live, act, load, containerLoad, attunedCount } = usePlay();
  const items = live.items;
  const [over, setOver] = useState<string | null>(null);
  const selected = items.find((i) => i.id === live.selectedItemId) ?? null;
  const bag = items.find((i) => i.container);
  const worn = items.filter((i) => i.where.at === 'worn');
  const skin = items.filter((i) => i.where.at === 'skin');
  const carried = items.filter((i) => i.where.at === 'carried');
  const inBag = bag ? items.filter((i) => i.where.at === 'container' && i.where.id === bag.id) : [];
  const stashed = items.filter((i) => i.where.at === 'stash');
  const unplaced = items.filter((i) => i.where.at === 'unplaced');
  const bagLoad = bag ? containerLoad(bag.id) : 0;
  const sum = (list: ItemView[]) => list.reduce((s, i) => s + stack(i), 0);
  const select = (id: string) => act.selectItem(live.selectedItemId === id ? null : id);

  /** Each column is a drop zone. Dragging is wired; fine placement (slots, splitting stacks) comes with the data model. */
  const zone = (id: string, where: Where | null) => ({
    'data-over': over === id,
    onDragOver: (e: DragEvent) => {
      if (!where) return;
      e.preventDefault();
      setOver(id);
    },
    onDragLeave: () => setOver((o) => (o === id ? null : o)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(null);
      const itemId = e.dataTransfer.getData('text/plain');
      if (where && itemId) act.moveItem(itemId, where);
    },
  });

  const card = (i: ItemView, label?: string) => <ItemCard key={i.id} item={i} label={label} selected={i.id === live.selectedItemId} onSelect={select} />;

  return (
    <div className="inv">
      <div className="inv__load">
        <div className="inv__load-main">
          <div className="inv__load-head">
            <span className="caps">Load</span>
            <span className="inv__load-nums">
              <span className="num">{load.carried}</span>
              <span className="inv__load-of">/ {load.capacity} lb</span>
            </span>
          </div>
          <Bar value={load.carried} max={load.capacity} tone={load.canFly ? 'brass' : 'ox'} ticks label="Carried load" />
        </div>
        <div className="inv__flight" data-ok={load.canFly}>
          <Icon name="wing" size={18} />
          <span>
            <b>{view.inventory.flight.item}</b>
            {load.reason}
          </span>
        </div>
        <div className="inv__attune">
          <span className="caps">Attunement</span>
          <span className="inv__attune-slots" aria-label={`${attunedCount} of ${view.inventory.attunement.max} attuned`}>
            {Array.from({ length: view.inventory.attunement.max }, (_, i) => (
              <i key={i} data-on={i < attunedCount} />
            ))}
            <span className="mono">
              {attunedCount} / {view.inventory.attunement.max}
            </span>
          </span>
        </div>
      </div>

      <div className="inv__cols">
        <section className="inv__col inv__col--worn">
          <header className="inv__col-head">
            <h3>On Chadwick</h3>
            <span className="mono">{lb(sum(worn))}</span>
          </header>
          <div className="inv__scroll">
            <Figure items={worn} selectedId={live.selectedItemId} onSelect={select} dropProps={{}} />
            <h4 className="caps inv__sub">On skin</h4>
            <ul className="inv__list">{skin.map((i) => card(i))}</ul>
          </div>
        </section>

        <section className={clsx('inv__col', 'inv__col--carried')} {...zone('carried', { at: 'carried' })}>
          <header className="inv__col-head">
            <h3>Carried</h3>
            <span className="mono">{lb(sum(carried))}</span>
          </header>
          <div className="inv__scroll">
            <ul className="inv__list">{carried.map((i) => card(i, i.where.at === 'carried' ? i.where.slot : undefined))}</ul>
            <p className="inv__hint">On your person, not in a slot. Counts toward load.</p>
          </div>
        </section>

        {bag && (
          <section className="inv__col inv__col--bag" {...zone('bag', { at: 'container', id: bag.id })}>
            <header className="inv__col-head">
              <h3>{bag.name}</h3>
              <span className="mono">
                {lb(bagLoad).replace(' lb', '')} / {bag.container?.capacity} lb
              </span>
            </header>
            <Bar value={bagLoad} max={bag.container?.capacity ?? 0} tone="brass" label={`${bag.name} contents`} className="inv__bagbar" />
            <p className="inv__hint inv__hint--top">
              Counts as {lb(bag.weight ?? 0)} whatever is inside. {bag.container?.retrieve}.
            </p>
            <div className="inv__scroll">
              {BAG_GROUPS.map((g) => {
                const list = inBag.filter((i) => g.kinds.includes(i.kind));
                if (!list.length) return null;
                return (
                  <div key={g.name}>
                    <h4 className="caps inv__sub">{g.name}</h4>
                    <ul className="inv__list">{list.map((i) => card(i))}</ul>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="inv__col inv__col--else">
          <div className="inv__zone" {...zone('stash', { at: 'stash', place: 'Waterdeep stable' })}>
            <header className="inv__col-head">
              <h3>Stashed</h3>
            </header>
            <h4 className="caps inv__sub">
              <Icon name="place" size={10} /> Waterdeep stable
            </h4>
            <ul className="inv__list">{stashed.map((i) => card(i))}</ul>
          </div>
          {unplaced.length > 0 && (
            <div className="inv__zone inv__tray">
              <header className="inv__col-head">
                <h3>Not placed yet</h3>
              </header>
              <p className="inv__hint inv__hint--top">The old sheet gives these no location. Move each to where it is.</p>
              <ul className="inv__list">{unplaced.map((i) => card(i))}</ul>
            </div>
          )}
        </section>
      </div>

      {selected && <Detail item={selected} />}
    </div>
  );
}
