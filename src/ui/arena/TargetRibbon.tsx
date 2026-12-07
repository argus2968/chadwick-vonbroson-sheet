/**
 * Curved SVG Drag-to-Target Ribbon (Hearthstone / Slay the Spire feel in Spider-Verse print ink).
 * Driven purely by pointer events without re-rendering the whole Arena — only this lightweight
 * fixed overlay subscribes to cursor coordinates during an active drag.
 */
import { create } from 'zustand';
import type { Territory } from '../theme/territory';

export interface CardDragState {
  active: boolean;
  cardId: string | null;
  label: string;
  territory: Territory | null;
  playable: boolean;
  isAttack: boolean;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  overZone: 'target' | 'stage' | null;
  overFoeId: string | null;
  overFoeName: string | null;
  snapX: number | null;
  snapY: number | null;

  start(opts: {
    cardId: string;
    label: string;
    territory: Territory | null;
    playable: boolean;
    isAttack: boolean;
    startX: number;
    startY: number;
  }): void;
  move(
    curX: number,
    curY: number,
    overZone: 'target' | 'stage' | null,
    snapX?: number | null,
    snapY?: number | null,
    overFoeId?: string | null,
    overFoeName?: string | null,
  ): void;
  end(): void;
}

export const useCardDrag = create<CardDragState>()((set) => ({
  active: false,
  cardId: null,
  label: '',
  territory: null,
  playable: true,
  isAttack: false,
  startX: 0,
  startY: 0,
  curX: 0,
  curY: 0,
  overZone: null,
  overFoeId: null,
  overFoeName: null,
  snapX: null,
  snapY: null,

  start: (opts) =>
    set({
      active: true,
      cardId: opts.cardId,
      label: opts.label,
      territory: opts.territory,
      playable: opts.playable,
      isAttack: opts.isAttack,
      startX: opts.startX,
      startY: opts.startY,
      curX: opts.startX,
      curY: opts.startY,
      overZone: null,
      overFoeId: null,
      overFoeName: null,
      snapX: null,
      snapY: null,
    }),

  move: (curX, curY, overZone, snapX = null, snapY = null, overFoeId = null, overFoeName = null) =>
    set({
      curX,
      curY,
      overZone,
      overFoeId,
      overFoeName,
      snapX,
      snapY,
    }),

  end: () =>
    set({
      active: false,
      cardId: null,
      overZone: null,
      overFoeId: null,
      overFoeName: null,
      snapX: null,
      snapY: null,
    }),
}));

export function TargetRibbon() {
  const drag = useCardDrag();
  if (!drag.active) return null;

  const x1 = drag.startX;
  const y1 = drag.startY;
  const x2 = drag.snapX ?? drag.curX;
  const y2 = drag.snapY ?? drag.curY;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 14) return null;

  // Dynamic upward bow that feels taut and physical like pulling a bowstring or throwing a card
  const lift = Math.min(180, Math.max(48, dist * 0.34));
  const cx1 = x1 + dx * 0.25;
  const cy1 = y1 - lift;
  const cx2 = x1 + dx * 0.78;
  const cy2 = y2 - lift * 0.45;

  const path = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;

  // Tangent angle at the end of the cubic Bezier: derivative at t=1 is 3*(P3 - P2)
  const angleRad = Math.atan2(y2 - cy2, x2 - cx2);
  const angleDeg = (angleRad * 180) / Math.PI;
  const locked = drag.overZone !== null;

  return (
    <div
      className="trib"
      data-territory={drag.territory ?? 'tempo'}
      data-locked={locked || undefined}
      data-playable={drag.playable}
      aria-hidden="true"
    >
      <svg className="trib__svg" width="100%" height="100%">
        {/* Thick graphic ink outline (Spider-Verse print weight) */}
        <path d={path} className="trib__outline" fill="none" />
        {/* Territory core ribbon */}
        <path d={path} className="trib__core" fill="none" />
        {/* Animated energy dashes marching toward the target */}
        <path d={path} className="trib__march" fill="none" />

        {/* Origin anchor ring on the card */}
        <circle cx={x1} cy={y1} r={6} className="trib__origin" />

        {/* Target reticle & arrowhead */}
        <g transform={`translate(${x2.toFixed(1)} ${y2.toFixed(1)})`}>
          {locked && (
            <g className="trib__reticle">
              <circle r={24} className="trib__ring" fill="none" />
              <circle r={15} className="trib__ring-inner" fill="none" />
              <path d="M -30 0 L -18 0 M 18 0 L 30 0 M 0 -30 L 0 -18 M 0 18 L 0 30" className="trib__cross" />
            </g>
          )}
          <g transform={`rotate(${angleDeg.toFixed(1)})`}>
            <polygon points="14,0 -11,-11 -6,0 -11,11" className="trib__head-outline" />
            <polygon points="11,0 -8,-8 -4,0 -8,8" className="trib__head" />
          </g>
        </g>
      </svg>

      {locked && (
        <span
          className="trib__badge"
          style={{ left: `${x2}px`, top: `${Math.max(24, y2 - 40)}px` }}
        >
          {drag.playable
            ? drag.overZone === 'target'
              ? drag.overFoeName
                ? `${drag.label} → ${drag.overFoeName}`
                : `Strike: ${drag.label}`
              : `Play: ${drag.label}`
            : `Inspect: ${drag.label}`}
        </span>
      )}
    </div>
  );
}
