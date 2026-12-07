/** Defense Shield (3-plate Cloak displacement) + Cover + 1-click Initiative + Movement Mode selector. */
import { useRef, useState } from 'react';
import { Icon } from '../../icons';
import { Num, useRoll } from '../../primitives/kit';
import { useTip } from '../../primitives/Tooltip';
import { PlateSplit } from '../../seams/fx';
import { Mark, PoolMark } from '../../seams/marks';
import { sfx } from '../../seams/sound';
import { signed } from '../../view/format';
import { usePlay } from '../../view/PlayContext';
import { outlookWords } from '../../play/combat/words';
import { useEditing } from '../../play/editing/editMode';
import { AcEdit, SpeedEdit } from '../../play/editing/mastEdits';
import { Pencil } from '../../play/editing/parts';
import { pressThing, useTable } from '../../table/store';
import { useDismissable } from '../primitives';

const SHIELD = 'M2 2H94V52C94 82 70 99 48 110C26 99 2 82 2 52Z';

export function HudDefenseMove() {
  const { view, live, act, ac, speed, preview, outlook, cloakSuppressedBy } = usePlay();
  const roll = useRoll();
  const tip = useTip();
  const editingAc = useEditing('ac');
  const editingMove = useEditing('move');
  const acOpen = useTable((s) => s.slip?.kind === 'ac');
  const [moveOpen, setMoveOpen] = useState(false);
  const moveRef = useRef<HTMLDivElement>(null);

  useDismissable(moveRef, moveOpen, () => setMoveOpen(false));

  const cloakOn = (preview.cloakOn ?? live.cloakOn) && !live.atZero && !cloakSuppressedBy;
  const shieldPreview = preview.ac !== null && !live.shieldUp;
  const init = view.vitals.initiative;
  const initOut = outlook(init);
  const sp = preview.speed ?? speed;
  const curMode = view.vitals.moveModes.find((m) => m.id === live.moveMode) ?? view.vitals.moveModes[0];

  return (
    <div className="hud-def">
      <div className="hud-ac" data-territory="defence" data-cloak={cloakOn ? 'on' : 'off'} data-shield={live.shieldUp ? 'up' : shieldPreview ? 'preview' : 'none'}>
        <button
          type="button"
          className="ac__emblem hud-ac__shield"
          data-thing="ac"
          aria-expanded={acOpen}
          aria-label={`Armor class ${ac}${live.shieldUp ? `, Shield +${view.vitals.shieldSpellBonus}` : ''}. Click for breakdown`}
          onClick={(e) => {
            sfx('click');
            pressThing('ac', 'ac', e.currentTarget);
          }}
          {...tip(view.terms?.ac ?? 'card:ac')}
        >
          <PlateSplit
            active={cloakOn}
            drift={1.6}
            offset={4.5}
            inks={{ stock: 'var(--slab)', spot2: 'var(--cream)', spot: 'var(--plate-1)' }}
            ghost={
              <svg viewBox="-12 -6 124 126" aria-hidden="true">
                <path className="ac__p1" d={SHIELD} />
              </svg>
            }
          >
            <svg viewBox="-12 -6 124 126" aria-hidden="true">
              <defs>
                <clipPath id="hud-ac-clip">
                  <path d={SHIELD} />
                </clipPath>
              </defs>
              <path className="ac__p1" d={SHIELD} />
              <g clipPath="url(#hud-ac-clip)">
                {live.cover > 0 && <rect className="ac__cover" x="0" y={live.cover === 5 ? 74 : 88} width="96" height="40" />}
                <rect className="ac__band" x="0" y="0" width="96" height="24" />
              </g>
            </svg>
            <Num value={ac} className="ac__num" />
          </PlateSplit>
          {shieldPreview && <span className="ac__ghost">{preview.ac}</span>}
        </button>

        <div className="hud-ac__meta">
          <div className="hud-ac__row">
            <span className="hud-ac__cap">AC</span>
            <Pencil section="ac" label="armor class modifiers" onSlab />
          </div>
          <div className="hud-cover" role="radiogroup" aria-label="Cover bonus">
            {([0, 2, 5] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={live.cover === v}
                className="hud-cover__btn"
                title={v === 0 ? 'No cover' : v === 2 ? 'Half cover (+2 AC)' : 'Three-quarters cover (+5 AC)'}
                onClick={() => {
                  sfx('click');
                  act.setCover(v);
                }}
              >
                {v === 0 ? '0' : `+${v}`}
              </button>
            ))}
          </div>
        </div>
        {editingAc && <AcEdit />}
      </div>

      <div className="hud-tempo">
        <button
          type="button"
          className="hud-init"
          data-mode={initOut.mode}
          data-roll={init.id}
          aria-label={`Roll initiative, ${signed(init.bonus)}, ${outlookWords(initOut)}`}
          onClick={(e) => roll(init, e)}
          {...tip(`roll:${init.id}`)}
        >
          <span className="hud-init__val">{signed(init.bonus)}</span>
          <span className="hud-init__meta">
            <b>Init</b>
            {initOut.mode !== 'normal' && <PoolMark pool={initOut.pool} mode={initOut.mode} size={11} />}
          </span>
        </button>

        <div className="hud-move" ref={moveRef} data-zero={sp.zero || undefined}>
          <button
            type="button"
            className="hud-move__btn"
            aria-expanded={moveOpen}
            aria-haspopup="menu"
            aria-label={`Movement: ${sp.value} ${sp.unit}. Click to switch movement mode`}
            onClick={() => {
              sfx('click');
              setMoveOpen((v) => !v);
            }}
          >
            <Mark group="move" id={sp.zero ? 'walk' : (curMode?.type ?? 'walk')} size={13} />
            <b>{sp.value}</b>
            <span>{sp.unit.replace(/ft\s*/i, 'ft ')}</span>
            <Icon name="chevron-down" size={9} />
          </button>
          <Pencil section="move" label="speed" onSlab />
          {moveOpen && (
            <div className="hud-move__menu" role="menu">
              {view.vitals.moveModes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={live.moveMode === m.id}
                  onClick={() => {
                    sfx('click');
                    act.setMoveMode(m.id);
                    setMoveOpen(false);
                  }}
                >
                  <Mark group="move" id={m.type} size={14} />
                  <span>
                    <b>{m.name}</b>
                    <small>{m.note}</small>
                  </span>
                  <em>{m.speed}</em>
                </button>
              ))}
            </div>
          )}
          {editingMove && <SpeedEdit />}
        </div>
      </div>
    </div>
  );
}
