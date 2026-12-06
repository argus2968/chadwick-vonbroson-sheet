import { useDraggable } from '@dnd-kit/react';
import clsx from 'clsx';
import { motion } from 'motion/react';
import type { ItemView } from '../view/types';
import { Icon, itemIcon } from '../icons';
import { useImages } from '../session/images';

export const lb = (n: number) => `${Math.round(n * 100) / 100} lb`;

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
  return (
    <>
      <span className="item__icon">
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
          <span className="item__name" title={item.name}>
            {item.qty > 1 && <span className="item__qty">{item.qty}</span>}
            {item.name}
          </span>
          <i className="lead" />
          <span className="item__wt">{total === null ? '' : lb(total)}</span>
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
              <span className="item__attune">
                <Icon name="attune" size={11} /> attuned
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
    <button ref={ref} type="button" className={clsx('item', fixed && 'item--fixed')} aria-pressed={!!selected} data-dragging={isDragSource} onClick={() => onSelect(item.id)}>
      <ItemFace item={item} label={label} mark={selected ? 'none' : 'shared'} />
    </button>
  );
}
