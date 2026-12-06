import type { ItemView } from '../view/types';
import { Icon, itemIcon } from '../icons';

const lb = (n: number) => `${Math.round(n * 100) / 100} lb`;

interface Props {
  item: ItemView;
  /** Small label before the sub line, e.g. the slot name. */
  label?: string;
  selected?: boolean;
  onSelect(id: string): void;
}

/** One item, one card: name, quantity, weight, rarity, attunement. Draggable between locations. */
export function ItemCard({ item, label, selected, onSelect }: Props) {
  const total = item.weight === undefined ? null : item.weight * item.qty;
  const movable = item.where.at !== 'skin';
  return (
    <button
      type="button"
      className="item"
      aria-selected={selected}
      draggable={movable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', item.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onSelect(item.id)}
    >
      <span className="item__icon">
        <Icon name={itemIcon(item.id, item.kind)} size={15} />
      </span>
      <span className="item__text">
        <span className="item__name">
          {item.qty > 1 && <span className="item__qty">{item.qty}</span>}
          {item.name}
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
              </span>
            )}
          </span>
        )}
      </span>
      <span className="item__wt">
        {total === null ? '' : lb(total)}
        {item.qty > 1 && item.weight !== undefined && <small>{lb(item.weight)} each</small>}
      </span>
    </button>
  );
}
