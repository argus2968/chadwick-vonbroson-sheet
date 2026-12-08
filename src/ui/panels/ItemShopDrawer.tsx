/**
 * ItemShopDrawer: Interactive 5e Equipment, Armorer & Magic Item Shop Catalog inside InventoryPanel.
 * Lets players search all 55+ PHB/DMG weapons, armor, shields, adventuring packs, potions, and
 * classic magic items — and either Buy with Gold (auto-deducting GP from purse) or Loot Free
 * (automatically adding both the mechanical Item and playable Arena weapon AttackEntry!).
 */
import { useMemo, useState } from 'react';
import { SHOP_CATALOG, buildItemFromShop, type ShopCategory, type ShopItemEntry } from '../../model/catalog/builder5e';
import { usePlay } from '../view/PlayContext';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { useCharacter } from './isf/shared';
import { coinTotals } from './isf/items';

export function ItemShopDrawer({ onClose }: { onClose(): void }) {
  const { act } = usePlay();
  const c = useCharacter();
  const [cat, setCat] = useState<'all' | ShopCategory>('all');
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const coins = coinTotals(c);
  const gpAvailable = coins.gp ?? 0;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHOP_CATALOG.filter((item) => {
      if (cat !== 'all' && item.category !== cat) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.brief.toLowerCase().includes(q) || item.rarity.includes(q);
    });
  }, [cat, query]);

  const acquire = (entry: ShopItemEntry, payGold: boolean) => {
    if (payGold && entry.costGp > gpAvailable) {
      setFeedback(`Need ${entry.costGp} gp (you have ${gpAvailable} gp). Use "+ Loot" to add without paying.`);
      return;
    }
    const suffix = c.items.some((i) => i.id === entry.id.replace(/^shop-/, '')) ? Date.now().toString(36).slice(-4) : undefined;
    const hasRogue = c.classes?.some((cl) => cl.id === 'rogue') ?? false;
    const { item, attack } = buildItemFromShop(entry, {
      loc: { carried: true },
      attuned: false,
      idSuffix: suffix,
      hasRogue,
    });
    const res = act.command('addItem', { item });
    if (res.ok) {
      if (payGold && entry.costGp >= 1) {
        act.command('addCoins', { delta: { gp: -Math.floor(entry.costGp) } });
      }
      if (attack && !c.attacks.some((a) => a.weapon === item.id)) {
        act.command('add:attacks', { value: attack });
      }
      sfx('coin');
      setFeedback(`${payGold ? `Bought` : `Added`} ${entry.name}${attack ? ' (+ Combat Attack Card)' : ''}!`);
      window.setTimeout(() => setFeedback(null), 3200);
    }
  };

  return (
    <section className="cat-drawer" aria-label="5e Equipment and Magic Item Shop">
      <header className="cat-drawer__head">
        <div>
          <span className="cb-eyebrow">5E ARMORY &amp; MAGIC ITEM CATALOG</span>
          <h3>Equipment Shop · {gpAvailable} gp in Purse</h3>
        </div>
        <button type="button" className="cb-mini" onClick={onClose}>
          <Icon name="close" size={11} /> Close Shop
        </button>
      </header>

      <div className="cat-drawer__bar">
        <input
          type="search"
          className="cb-search"
          placeholder="Search weapons, armor, potions, Cloak of Protection, Bag of Holding…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="cb-chips">
          {([
            ['all', 'All'],
            ['weapon', 'Weapons'],
            ['armor', 'Armor'],
            ['pack', 'Packs'],
            ['potion', 'Potions'],
            ['gear', 'Gear'],
            ['magic', 'Magic'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className="cb-chip" aria-pressed={cat === id} onClick={() => setCat(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="cat-drawer__toast" role="status">
          {feedback}
        </div>
      )}

      <div className="cat-drawer__list">
        {filtered.map((entry) => {
          const canBuy = entry.costGp <= gpAvailable;
          return (
            <div key={entry.id} className="cb-shop-row" data-rarity={entry.rarity}>
              <div className="cb-shop-row__info">
                <b>
                  {entry.name}
                  {entry.rarity !== 'mundane' && <em className="cb-rarity">{entry.rarity}</em>}
                </b>
                <small>{entry.brief}</small>
              </div>
              <div className="cb-shop-row__meta">
                <span>{entry.costGp} gp</span>
                <small>{entry.weight} lb</small>
              </div>
              <div className="cat-drawer__acts">
                <button
                  type="button"
                  className="cb-mini cb-mini--go"
                  disabled={!canBuy}
                  title={canBuy ? `Spend ${entry.costGp} gp from purse` : 'Not enough GP in purse'}
                  onClick={() => acquire(entry, true)}
                >
                  Buy ({entry.costGp} gp)
                </button>
                <button
                  type="button"
                  className="cb-mini"
                  title="Add directly as loot or DM award (0 gp)"
                  onClick={() => acquire(entry, false)}
                >
                  + Loot
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
