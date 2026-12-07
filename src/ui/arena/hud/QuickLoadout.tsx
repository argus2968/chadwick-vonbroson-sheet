/** Single-row interactive equipped loadout strip + "+ Gear (N)" popover for all worn/carried pieces. */
import { useRef, useState } from 'react';
import type { SlotId } from '../../../model/types';
import { useSheet } from '../../../store/store';
import { sfx } from '../../seams/sound';
import { usePlay } from '../../view/PlayContext';
import { bare } from '../../play/combat/words';
import { Art } from '../../table/art';
import { Gear } from '../../table/Gear';
import { pressThing, useTable } from '../../table/store';
import { gearArt, gearStatus } from '../../table/things';
import { useDismissable } from '../primitives';

export function QuickLoadout() {
  const c = usePlay();
  const { live } = c;
  const items = useSheet((s) => s.character.items);
  const openSlipId = useTable((s) => (s.slip?.kind === 'gear' ? s.slip.id : s.slip?.kind === 'slot' ? s.slip.id : null));
  const [gearOpen, setGearOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useDismissable(popRef, gearOpen, () => setGearOpen(false), {
    ignoreClosest: '.slip, .tip',
    canEscape: () => !useTable.getState().slip,
  });

  const bySlot = (slot: SlotId) => {
    const model = items.find((i) => 'slot' in i.loc && i.loc.slot === slot);
    const it = model ? live.items.find((x) => x.id === model.id) : undefined;
    return model && it ? { model, it } : null;
  };

  const mainHand = bySlot('main-hand');
  const offHand = bySlot('off-hand');
  const cloakRec = items.find((i) => 'slot' in i.loc && i.effects.some((x) => x.type === 'special' && x.key === 'cloak-of-displacement'));
  const cloakItem = cloakRec ? live.items.find((x) => x.id === cloakRec.id) : undefined;
  const ringRec = items.find((i) => 'slot' in i.loc && (i.storage || i.kind === 'ring'));
  const ringItem = ringRec ? live.items.find((x) => x.id === ringRec.id) : undefined;

  const totalWorn = items.filter(
    (i) => 'slot' in i.loc || ('carried' in i.loc && (i.container || ['weapon', 'shield', 'armor', 'wondrous', 'ring'].includes(i.kind))),
  ).length;

  return (
    <div className="hud-gear" ref={popRef}>
      <div className="hud-gear__strip">
        {(['main-hand', 'off-hand'] as const).map((slot) => {
          const entry = slot === 'main-hand' ? mainHand : offHand;
          if (!entry) {
            return (
              <button
                key={slot}
                type="button"
                className="gchip gchip--empty"
                data-thing="slot"
                data-open={openSlipId === slot || undefined}
                onClick={(e) => pressThing('slot', slot, e.currentTarget)}
              >
                <span className="gchip__tag">{slot === 'main-hand' ? 'MH' : 'OH'}</span>
                <b>Empty</b>
              </button>
            );
          }
          return (
            <button
              key={slot}
              type="button"
              className="gchip"
              data-thing="gear"
              data-open={openSlipId === entry.model.id || undefined}
              aria-label={`${slot === 'main-hand' ? 'Main hand' : 'Off hand'}: ${bare(entry.it.name)}`}
              onClick={(e) => pressThing('gear', entry.model.id, e.currentTarget)}
            >
              <Art art={gearArt(entry.it, entry.model)} size={14} tone="key" />
              <b>{bare(entry.it.name)}</b>
            </button>
          );
        })}

        {cloakRec && cloakItem && (
          <button
            type="button"
            className="gchip gchip--cloak"
            data-thing="gear"
            data-state={live.cloakOn ? 'on' : 'off'}
            data-open={openSlipId === cloakRec.id || undefined}
            onClick={(e) => pressThing('gear', cloakRec.id, e.currentTarget)}
          >
            <Art art={{ glyph: 'cloak' }} size={13} tone="key" />
            <b>Cloak</b>
            <em>{live.cloakOn ? 'ON' : 'OFF'}</em>
          </button>
        )}

        {ringRec && ringItem && (
          <button
            type="button"
            className="gchip gchip--ring"
            data-thing="gear"
            data-open={openSlipId === ringRec.id || undefined}
            title={bare(ringItem.name)}
            onClick={(e) => pressThing('gear', ringRec.id, e.currentTarget)}
          >
            <Art art={{ glyph: 'ring' }} size={13} tone="key" />
            <b>{bare(ringItem.name).replace(/^Ring of /i, '').replace(/Spell Storing/i, 'Spell Ring')}</b>
            <em>{gearStatus(c, ringItem, ringRec).text.replace(/\s*stored/i, '')}</em>
          </button>
        )}
      </div>

      <button
        type="button"
        className="gchip gchip--more"
        aria-expanded={gearOpen}
        aria-haspopup="dialog"
        onClick={() => {
          sfx('click');
          setGearOpen((v) => !v);
        }}
      >
        <b>+ Gear</b>
        <em>{totalWorn}</em>
      </button>

      {gearOpen && (
        <div className="hud-gear__pop" role="dialog" aria-label="Equipped and carried gear">
          <header className="hud-gear__head">
            <span>Equipped &amp; On You</span>
            <button type="button" className="hud-gear__close" aria-label="Close gear" onClick={() => setGearOpen(false)}>
              ×
            </button>
          </header>
          <Gear />
        </div>
      )}
    </div>
  );
}
