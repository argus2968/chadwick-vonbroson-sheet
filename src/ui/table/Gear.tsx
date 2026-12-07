/**
 * What he has on him, as pieces he can press: what is in his hands, what he wears, what is on his
 * skin, the containers he carries. Each piece says in a word what it is doing right now (the cloak
 * is displacing, the boots are flying, the ring holds three spells) and opens its slip: switch its
 * effect off or on, take it off, put it away, use it, with what would change shown first.
 *
 * Made from the items of the store by where they are (a model slot) and what kind of thing they
 * are; nothing here names an item.
 */
import { useEffect, useRef } from 'react';
import type { Item, SlotId } from '../../model/types';
import { useSheet } from '../../store/store';
import { punch } from '../fx';
import { usePlay } from '../view/PlayContext';
import { itemTags, territoryOf } from '../theme/territory';
import type { ItemView } from '../view/types';
import { Art } from './art';
import { pressThing, useTable } from './store';
import { gearArt, gearStatus } from './things';

const ORDER: SlotId[] = ['main-hand', 'off-hand', 'armor', 'cloak', 'neck', 'finger', 'feet', 'pocket', 'worn', 'belt', 'skin'];
const HANDS: SlotId[] = ['main-hand', 'off-hand'];
const bare = (name: string): string => name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();

interface PieceData {
  it: ItemView;
  model: Item;
  slot: SlotId | null;
}

/** A piece's name: the item's own; among several of one name (four tattoos), what tells them apart (the words in brackets). */
function pieceName(p: PieceData, all: PieceData[]): string {
  const stem = (name: string) => name.split(/[:(]/)[0]!.trim();
  const own = stem(p.it.name);
  const rest = p.it.name.slice(own.length).replace(/^[\s:(]+|[)\s]+$/g, '');
  return rest && all.some((q) => q !== p && stem(q.it.name) === own) ? rest : bare(p.it.name);
}

function Piece({ p, name, big }: { p: PieceData; name: string; big?: boolean }) {
  const c = usePlay();
  const open = useTable((s) => s.slip?.kind === 'gear' && s.slip.id === p.it.id);
  const status = gearStatus(c, p.it, p.model);
  const ref = useRef<HTMLButtonElement>(null);
  // the piece answers when what it is doing changes (switched off, armed, taken in hand)
  const was = useRef(status.text);
  useEffect(() => {
    if (was.current === status.text) return;
    was.current = status.text;
    punch(ref.current, status.state === 'off' ? 'shake' : 'pop');
  }, [status.text, status.state]);
  return (
    <li className="gear__slot">
      <button
        ref={ref}
        type="button"
        className="piece"
        data-thing="gear"
        data-size={big ? 'big' : undefined}
        data-state={status.state}
        data-open={open || undefined}
        data-territory={territoryOf(itemTags(p.it)) ?? undefined}
        aria-expanded={open}
        aria-label={`${bare(p.it.name)}: ${status.text}. What it is doing and what you can do with it.`}
        onClick={(e) => pressThing('gear', p.it.id, e.currentTarget)}
      >
        <span className="piece__art" aria-hidden="true">
          <Art art={gearArt(p.it, p.model)} size={big ? 30 : 24} />
        </span>
        <span className="piece__text">
          <span className="piece__name">{name}</span>
          <span className="piece__status">{status.text}</span>
        </span>
      </button>
    </li>
  );
}

export function Gear() {
  const c = usePlay();
  const items = useSheet((s) => s.character.items);
  const { live, view } = c;
  const pieces: PieceData[] = [];
  for (const model of items) {
    const it = live.items.find((i) => i.id === model.id);
    if (!it) continue;
    const slot = 'slot' in model.loc ? model.loc.slot : null;
    if (slot) pieces.push({ it, model, slot });
    else if ('carried' in model.loc && model.container) pieces.push({ it, model, slot: null });
  }
  pieces.sort((a, b) => (a.slot ? ORDER.indexOf(a.slot) : 99) - (b.slot ? ORDER.indexOf(b.slot) : 99));
  const held = pieces.filter((p) => p.slot && HANDS.includes(p.slot));
  const worn = pieces.filter((p) => !p.slot || !HANDS.includes(p.slot));
  if (pieces.length === 0) return null;
  return (
    <section className="gear" aria-label={view.inventory.wornLabel || 'On you'}>
      <div className="gear__row gear__row--hands">
        <span className="cap gear__cap">In hand</span>
        <ul className="gear__list">
          {held.map((p) => (
            <Piece key={p.it.id} p={p} name={pieceName(p, pieces)} big />
          ))}
          {held.length === 0 && <li className="gear__none">Empty hands</li>}
        </ul>
      </div>
      {worn.length > 0 && (
        <div className="gear__row">
          <span className="cap gear__cap">On you</span>
          <ul className="gear__list">
            {worn.map((p) => (
              <Piece key={p.it.id} p={p} name={pieceName(p, pieces)} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
