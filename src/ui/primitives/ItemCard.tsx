import { useDraggable } from '@dnd-kit/react';
import clsx from 'clsx';
import { motion } from 'motion/react';
import type { ItemView } from '../view/types';
import { Icon, itemIcon } from '../icons';
import { useImages } from '../view/images';
import { itemTags, territoryOf } from '../theme/territory';
import { useTip } from './Tooltip';

export const lb = (n: number) => `${Math.round(n * 100) / 100} lb`;

/** The colour territory of an item: what using it does, its kind, its attunement (COLOR.md). */
export const itemTerritory = (item: ItemView) => territoryOf(itemTags(item));

/** The mark for an item: its uploaded picture if it has one, otherwise the drawn icon for its kind. */
export function ItemMark({ item, size = 16 }: { item: ItemView; size?: number }) {
  const src = useImages((s) => s.items[item.id]);
  return src ? <img src={src} alt="" width={size} height={size} draggable={false} /> : <Icon name={itemIcon(item.name, item.kind)} size={size} />;
}

interface FaceProps {
  item: ItemView;
  /** Small label before the sub line, e.g. the slot name. */
  label?: string;
  /** 'shared': the mark travels to the item's detail when it opens. 'none': it is there now. */
  mark?: 'shared' | 'plain' | 'none';
}

/** What an item card shows. Used in place and for the copy that follows the pointer while dragging. */
export function ItemFace({ item, label, mark = 'plain' }: FaceProps) {
  const total = item.weight === undefined ? null : item.weight * item.qty;
  // pointing at the mark opens the item's rule card; the row itself stays a drag handle and a press
  const tip = useTip()(item.term);
  return (
    <>
      <span className="item__icon" {...tip}>
        {mark === 'shared' && (
          <motion.span layoutId={`item-mark-${item.id}`} className="item__mark" transition={{ type: 'spring', stiffness: 520, damping: 40 }}>
            <ItemMark item={item} size={16} />
          </motion.span>
        )}
        {mark === 'plain' && (
          <span className="item__mark">
            <ItemMark item={item} size={16} />
          </span>
        )}
      </span>
      <span className="item__text">
        <span className="item__line">
          <span className="item__name">
            {item.qty > 1 && <span className="item__qty">{item.qty}</span>}
            {item.name}
          </span>
          <i className="lead" />
          <span className="item__wt" title={total === null ? 'No source states a weight' : undefined}>
            {total === null ? '— lb' : lb(total)}
          </span>
        </span>
        {(label || item.rarity || item.attuned) && (
          <span className="item__sub">
            {label && <span className="item__slot">{label}</span>}
            {item.rarity && (
              <span className="rarity" data-rarity={item.rarity}>
                {item.rarity}
              </span>
            )}
            {item.attuned && (
              <span className="item__attune" title="Attuned">
                <Icon name="attune" size={11} />
                <span className="item__attune-word">attuned</span>
              </span>
            )}
          </span>
        )}
      </span>
    </>
  );
}

interface Props extends FaceProps {
  selected?: boolean;
  onSelect(id: string): void;
}

/** One item, one card. Drag it to another place; press it to open its detail. */
export function ItemCard({ item, label, selected, onSelect }: Props) {
  const fixed = item.where.at === 'skin';
  const { ref, isDragSource } = useDraggable({ id: item.id, disabled: fixed });
  return (
    <button
      // a fixed item (a tattoo) is not handed to the drag layer at all: it would mark the button
      // aria-disabled, though a press still opens its detail
      ref={fixed ? undefined : ref}
      type="button"
      className={clsx('item', fixed && 'item--fixed')}
      aria-expanded={!!selected}
      data-selected={!!selected}
      aria-label={`${item.qty > 1 ? `${item.qty} ` : ''}${item.name}${label ? `, ${label}` : ''}${item.weight === undefined ? '' : `, ${lb(item.weight * item.qty)}`}`}
      data-item={item.id}
      data-rarity={item.rarity ?? undefined}
      data-territory={itemTerritory(item) ?? undefined}
      data-dragging={isDragSource}
      onClick={() => onSelect(item.id)}
    >
      <ItemFace item={item} label={label} mark={selected ? 'none' : 'shared'} />
    </button>
  );
}
