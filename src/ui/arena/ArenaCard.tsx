/**
 * ArenaCard: Individual collectible-grade tabletop poster card (~166×222px).
 * Extracted from CardHand.tsx for clean architectural modularity.
 * - Distinct archetype framing (weapon, spell, reaction, feature, item, check)
 * - 3-layer procedural poster art keyed on 5e tags + 160Hz cursor tilt & sheen
 * - Full-width tactile option stripes for multi-option features (e.g. Cunning Action:
 *   Dash / Disengage / Hide) eliminating empty dead space while preserving strict HTML validity
 * - Curved Drag-to-Target snapping directly onto any individual foe with full per-foe state swap
 */
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as RPointerEvent,
} from 'react';
import { Key } from '../primitives/kit';
import { Mark, PoolMark } from '../seams/marks';
import { sfx } from '../seams/sound';
import { signed } from '../view/format';
import { usePlay } from '../view/PlayContext';
import type { DamageSpec } from '../view/types';
import { Fn } from '../play/combat/parts';
import { Art, type ArtSpec } from '../table/art';
import { cardLabel, openSources, type CardSource, type TableCard } from '../table/hand';
import { useCardPlay } from '../table/play';
import { switchEncounterFoe, useTable } from '../table/store';
import { useCardDrag } from './TargetRibbon';

const LANE_LABEL = {
  action: 'Action',
  bonus: 'Bonus',
  reaction: 'Reaction',
  free: 'Check',
} as const;

const OPTION_HINTS: Record<string, string> = {
  dash: '2× Speed',
  disengage: 'No OA',
  hide: 'Stealth',
  dodge: 'Disadv vs you',
  help: 'Grant Adv',
};

function optionHintOf(label: string): string | null {
  return OPTION_HINTS[label.trim().toLowerCase()] ?? null;
}

function SourceDots({ s }: { s: CardSource }) {
  const n = Math.min(s.left, 4);
  return (
    <span
      className="acard__src"
      data-kind={s.kind}
      data-blocked={!!s.blocked || undefined}
      title={`${s.label}: ${s.left} left${s.blocked ? ` (${s.blocked})` : ''}`}
    >
      <span className="acard__src-lab">{s.kind === 'slot' ? 'Slot' : s.kind === 'ring' ? 'Ring' : s.label}</span>
      <span className="acard__src-pips">
        {n > 0 ? Array.from({ length: n }, (_, i) => <i key={i} />) : <i data-spent="true" />}
        {s.left > 4 && <em>{s.left}</em>}
      </span>
    </span>
  );
}

function CardDamage({ spec, sneak }: { spec: DamageSpec; sneak: { dice: number; applies: boolean } | null }) {
  return (
    <span className="acard__dmg">
      {spec.terms.map((t, i) => (
        <span key={i} className="acard__die">
          <i className="dg" data-sides={t.sides} aria-hidden="true" />
          <b>
            {t.count}d{t.sides}
            {i === 0 && spec.flat ? signed(spec.flat) : ''}
          </b>
        </span>
      ))}
      {spec.terms.length === 0 && spec.flat !== 0 && <b>{spec.flat}</b>}
      {sneak && (
        <span className="acard__die acard__die--sneak" data-applies={sneak.applies}>
          <i className="dg" data-sides={6} aria-hidden="true" />
          <b>+{sneak.dice}d6</b>
        </span>
      )}
    </span>
  );
}

export type CardArch = 'weapon' | 'spell' | 'reaction' | 'feature' | 'item' | 'check';

export function cardArchetype(card: TableCard): CardArch {
  if (card.group === 'check') return 'check';
  if (card.lane === 'reaction') return 'reaction';
  if (card.level !== null) return 'spell';
  if (card.group === 'attack') return 'weapon';
  if (card.group === 'use') return 'item';
  return 'feature';
}

/** Crisp 1–2 line tactical summary for non-attack, non-multi-option cards so no body is ever blank. */
function cardRuleSummary(card: TableCard): string | null {
  if (card.attack || card.group === 'check') return null;
  if (card.options.length > 0) return null;
  const line = card.lines.find((l) => l.text.trim().length > 0)?.text;
  if (line) return line.replace(/\.$/, '').trim();
  if (card.aside && card.stat) return card.aside;
  if (card.kicker) return card.kicker;
  return null;
}

export interface SurgeInfo {
  label: string;
  tone: 'good' | 'warn';
  onResolve: () => void;
}

export function ArenaCard({
  card,
  index,
  count,
  tabbable,
  surge,
  onArrow,
}: {
  card: TableCard;
  index: number;
  count: number;
  tabbable: boolean;
  surge: SurgeInfo | null;
  onArrow(e: KeyboardEvent<HTMLElement>): void;
}) {
  const { act, live, view } = usePlay();
  const play = useCardPlay();
  const lift = useTable((s) => s.lift);
  const setHoverMeta = useTable((s) => s.setHoverMeta);
  const hoverIgnite = useTable((s) => s.hoverIgnite);
  const onStage = useTable((s) => s.played?.cardId === card.id);
  const asked = useTable((s) => !!s.ask && 'cardId' in s.ask && s.ask.cardId === card.id);
  const dragStore = useCardDrag;

  const playSpellId = card.play.kind === 'spell' ? card.play.spellId : null;
  const isConcSpell =
    (playSpellId !== null && !!view.spells?.find((s) => s.id === playSpellId)?.concentration) ||
    /\bconc\b/i.test(card.kicker);

  const slotRef = useRef<HTMLLIElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{ x: number; y: number; active: boolean; id: number; startX: number; startY: number } | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const justDragged = useRef(false);
  const [hovered, setHovered] = useState(false);

  // Guarantee window listeners & global drag datasets are always cleaned up if card unmounts mid-drag
  useEffect(() => () => cleanupDragRef.current?.(), []);

  // Fan geometry: gentle curve across cards when 3+ cards are visible
  const mid = (count - 1) / 2;
  const offset = count > 1 ? index - mid : 0;
  const maxAngle = Math.min(7, count * 1.1);
  const fanRot = count >= 3 ? (offset / Math.max(1, mid)) * maxAngle : 0;
  const fanDrop = count >= 3 ? Math.abs(offset) * Math.abs(offset) * 1.6 : 0;

  const handlePointerMoveCard = (e: RPointerEvent<HTMLLIElement>) => {
    const b = btnRef.current;
    if (!b || dragRef.current?.active || e.pointerType === 'touch') return;
    const r = b.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    const px = nx - 0.5;
    const py = ny - 0.5;
    b.style.setProperty('--ry', `${(px * 14).toFixed(1)}deg`);
    b.style.setProperty('--rx', `${(-py * 10).toFixed(1)}deg`);
    b.style.setProperty('--mx', `${(nx * 100).toFixed(1)}%`);
    b.style.setProperty('--my', `${(ny * 100).toFixed(1)}%`);
  };

  const resetTilt = () => {
    const b = btnRef.current;
    if (!b) return;
    b.style.removeProperty('--ry');
    b.style.removeProperty('--rx');
    b.style.removeProperty('--mx');
    b.style.removeProperty('--my');
  };

  const onDown = (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const b = btnRef.current;
    if (!b) return;
    cleanupDragRef.current?.();
    const r = b.getBoundingClientRect();
    const d = {
      x: e.clientX,
      y: e.clientY,
      active: false,
      id: e.pointerId,
      startX: r.left + r.width / 2,
      startY: r.top + 32,
    };
    dragRef.current = d;
    justDragged.current = false;

    let foeRects: { id: string; name: string; rect: DOMRect }[] = [];
    let tgtRect: DOMRect | null = null;
    let stgRect: DOMRect | null = null;

    const detach = (abort: boolean) => {
      window.removeEventListener('pointermove', onWinMove, true);
      window.removeEventListener('pointerup', onWinUp, true);
      window.removeEventListener('pointercancel', onWinUp, true);
      cleanupDragRef.current = null;
      dragRef.current = null;
      if (abort && d.active) {
        dragStore.getState().end();
        delete document.body.dataset.cardDrag;
        delete document.body.dataset.cardOver;
        delete b.dataset.dragging;
        resetTilt();
      }
    };

    const onWinMove = (ev: PointerEvent) => {
      if (ev.pointerId !== d.id) return;
      const dist = Math.hypot(ev.clientX - d.x, ev.clientY - d.y);
      if (!d.active) {
        if (dist < 10) return;
        d.active = true;
        justDragged.current = true;
        b.dataset.dragging = 'true';
        document.body.dataset.cardDrag = card.playable || !!surge ? 'true' : 'dim';
        sfx('card-lift', 0, 0.55);
        foeRects = [...document.querySelectorAll<HTMLElement>('[data-foe-drop]')].map((el) => ({
          id: el.dataset.foeDrop ?? '',
          name: el.dataset.foeName ?? 'Target',
          rect: el.getBoundingClientRect(),
        }));
        tgtRect = document.querySelector<HTMLElement>('[data-target-drop]')?.getBoundingClientRect() ?? null;
        stgRect = document.querySelector<HTMLElement>('[data-stage-drop]')?.getBoundingClientRect() ?? null;
        dragStore.getState().start({
          cardId: card.id,
          label: card.name,
          territory: card.territory,
          playable: card.playable || !!surge,
          isAttack: !!card.attack,
          startX: d.startX,
          startY: d.startY,
        });
      }

      let overZone: 'target' | 'stage' | null = null;
      let snapX: number | null = null;
      let snapY: number | null = null;
      let overFoeId: string | null = null;
      let overFoeName: string | null = null;

      // Priority 1: Snap directly onto any individual foe card in the Encounter Roster
      for (const foe of foeRects) {
        const fr = foe.rect;
        if (
          ev.clientX >= fr.left - 8 &&
          ev.clientX <= fr.right + 8 &&
          ev.clientY >= fr.top - 4 &&
          ev.clientY <= fr.bottom + 4
        ) {
          overZone = 'target';
          overFoeId = foe.id;
          overFoeName = foe.name;
          snapX = fr.left + fr.width / 2;
          snapY = fr.top + fr.height / 2;
          break;
        }
      }

      // Priority 2: General Encounter Target Flank drop zone
      if (!overZone && tgtRect) {
        if (
          ev.clientX >= tgtRect.left - 18 &&
          ev.clientX <= tgtRect.right + 18 &&
          ev.clientY >= tgtRect.top - 18 &&
          ev.clientY <= tgtRect.bottom + 18
        ) {
          overZone = 'target';
          snapX = tgtRect.left + tgtRect.width / 2;
          snapY = tgtRect.top + Math.min(tgtRect.height * 0.35, 92);
        }
      }

      // Priority 3: Center Duel Mat drop zone
      if (!overZone && stgRect) {
        if (
          ev.clientX >= stgRect.left - 12 &&
          ev.clientX <= stgRect.right + 12 &&
          ev.clientY >= stgRect.top - 12 &&
          ev.clientY <= stgRect.bottom + 18
        ) {
          overZone = 'stage';
          snapX = null;
          snapY = null;
        }
      }

      document.body.dataset.cardOver = overZone ?? 'false';
      dragStore.getState().move(ev.clientX, ev.clientY, overZone, snapX, snapY, overFoeId, overFoeName);
    };

    const onWinUp = (ev: PointerEvent) => {
      if (ev.pointerId !== d.id) return;
      const wasActive = d.active;
      const st = dragStore.getState();
      const overZone = wasActive ? st.overZone : null;
      const overFoeId = wasActive ? st.overFoeId : null;
      detach(true);
      if (!wasActive) return;

      if (overZone) {
        if (overFoeId) {
          // Restore that specific foe's AC/states/rider BEFORE rolling the attack!
          switchEncounterFoe(overFoeId, act, liveRef.current);
        }
        if (surge) {
          sfx('deflect', 0, 0.9);
          surge.onResolve();
        } else {
          play(card, { el: b });
        }
      }
    };

    cleanupDragRef.current = () => detach(true);
    window.addEventListener('pointermove', onWinMove, true);
    window.addEventListener('pointerup', onWinUp, true);
    window.addEventListener('pointercancel', onWinUp, true);
  };

  const o = card.roll?.outlook;
  const mode = o ? (o.flat10 ? 'flat' : o.canceled ? 'cancel' : o.mode) : 'none';
  const isCheck = card.group === 'check';
  const arch = cardArchetype(card);
  const ruleText = cardRuleSummary(card);
  const hero: ArtSpec = card.art.second ? { mark: { group: 'damage', id: card.art.second } } : card.art;
  const corner = card.art.second ? (card.art.mark?.id ?? null) : null;
  const availableSources = openSources(card);
  const showQuickBar = hovered && (card.options.length > 0 || availableSources.length > 1 || card.modes.length > 1);
  const ignited = hoverIgnite && !!card.attack;

  const enterHover = () => {
    setHovered(true);
    lift(card.id);
    setHoverMeta(card.lane !== 'free' ? card.lane : null, isConcSpell);
    if (card.play.kind === 'reaction' && !live.economy.reaction && card.playable) {
      act.setPreview({ kind: 'reaction', reactionId: card.play.id, sourceId: availableSources[0]?.id });
    }
  };

  const leaveHover = () => {
    setHovered(false);
    resetTilt();
    lift(null);
    setHoverMeta(null, false);
    if (card.play.kind === 'reaction') act.setPreview(null);
  };

  return (
    <li
      ref={slotRef}
      className="acard-slot"
      data-hovered={hovered || undefined}
      data-surge={!!surge || undefined}
      data-ignited={ignited || undefined}
      style={
        {
          ['--fan-rot' as string]: `${fanRot.toFixed(2)}deg`,
          ['--fan-drop' as string]: `${fanDrop.toFixed(1)}px`,
          ['--idx' as string]: index,
        } as CSSProperties
      }
      onPointerEnter={(e) => {
        if (e.pointerType === 'touch') return;
        enterHover();
        sfx('card-lift', 0, 0.28);
      }}
      onPointerMove={handlePointerMoveCard}
      onPointerLeave={leaveHover}
    >
      {/* Inline 1-Click Quick-Choice Bar (anchored flush over lifted card header) */}
      {showQuickBar && (
        <div className="acard__quick" role="group" aria-label={`Quick choices for ${card.name}`}>
          {card.options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="acard__qbtn"
              onClick={(e) => {
                e.stopPropagation();
                play(card, { option: opt.id, el: btnRef.current });
              }}
            >
              {opt.label}
            </button>
          ))}
          {card.options.length === 0 &&
            availableSources.length > 1 &&
            availableSources.map((src) => (
              <button
                key={src.id}
                type="button"
                className="acard__qbtn"
                onClick={(e) => {
                  e.stopPropagation();
                  play(card, { sourceId: src.id, el: btnRef.current });
                }}
              >
                {src.kind === 'ring' ? 'Ring' : src.kind === 'slot' ? 'Slot' : src.label} ({src.left})
              </button>
            ))}
          {card.modes.length > 1 && card.attack?.weaponId && (
            <button
              type="button"
              className="acard__qbtn acard__qbtn--mode"
              onClick={(e) => {
                e.stopPropagation();
                sfx('click');
                const at = card.modes.findIndex((m) => m.id === card.attack!.id);
                const next = card.modes[(at + 1) % card.modes.length]!;
                act.setAttackMode(card.attack!.weaponId!, next.id);
              }}
            >
              ⇄ {card.modes.find((m) => m.id !== card.attack!.id)?.modeLabel ?? 'Switch'}
            </button>
          )}
        </div>
      )}

      {/* Incoming Reaction Surge Banner */}
      {surge && (
        <div className="acard__surge" data-tone={surge.tone}>
          {surge.label}
        </div>
      )}

      <button
        ref={btnRef}
        type="button"
        className="acard tcard"
        data-card={card.id}
        data-arch={arch}
        data-territory={card.territory ?? (isCheck ? 'tempo' : undefined)}
        data-lane={card.lane}
        data-group={card.group}
        data-playable={card.playable || !!surge}
        data-dim={surge ? undefined : (card.dimBy ?? undefined)}
        data-stage={onStage || undefined}
        data-asked={asked || undefined}
        data-mode={mode}
        data-check={isCheck || undefined}
        data-ignited={ignited || undefined}
        tabIndex={tabbable ? 0 : -1}
        aria-keyshortcuts={card.hotkey ?? undefined}
        aria-label={`${cardLabel(card)}. ${card.stat ? `${card.stat.value} ${card.stat.label}. ` : ''}${LANE_LABEL[card.lane]}.${!card.playable && !surge ? ` ${card.whyLong ?? card.why ?? ''}` : ''}`}
        onPointerDown={onDown}
        onClick={(e) => {
          if (justDragged.current) {
            justDragged.current = false;
            return;
          }
          if (surge) {
            sfx('deflect', 0, 0.9);
            surge.onResolve();
            return;
          }
          play(card, { el: e.currentTarget });
          if (e.detail > 0) e.currentTarget.blur();
        }}
        onFocus={(e) => {
          if (!e.currentTarget.matches(':focus-visible')) return;
          enterHover();
        }}
        onBlur={() => {
          if (slotRef.current?.matches(':hover')) return;
          leaveHover();
        }}
        onKeyDown={onArrow}
      >
        <i className="acard__under" aria-hidden="true" />
        <span className="acard__shell">
          {/* Layer 1 & 2: Procedural Poster Art Window with archetype foil/sigil trim */}
          <span className="acard__art" aria-hidden="true">
            <i className="acard__cut" />
            <i className="acard__dots" />
            <i className="acard__foil" />
            <i className="acard__sheen" />
            {isCheck ? (
              <span className="acard__skill-crest">
                <b>{card.art.text}</b>
                <small>{card.kicker}</small>
              </span>
            ) : (
              <Art art={hero} size={74} tone="spot" className="acard__sigil" />
            )}
            {corner && (
              <span className="acard__corner-dmg">
                <Mark group="damage" id={corner} size={18} />
              </span>
            )}
            {card.level !== null && card.level > 0 && (
              <span className="acard__lvl" title={`Level ${card.level} spell`}>
                Lv {card.level}
              </span>
            )}
          </span>

          {/* Top-Left Cost Seal */}
          {card.lane !== 'free' && (
            <span className="acard__seal" data-token={card.lane} title={LANE_LABEL[card.lane]} aria-hidden="true">
              <Mark group="action" id={card.lane} size={14} />
            </span>
          )}

          {/* Top-Right Advantage / Hotkey */}
          <span className="acard__top-right">
            {o && mode !== 'normal' && (
              <span className="acard__adv" data-mode={mode} aria-hidden="true">
                {o.flat10 ? <b>10</b> : <PoolMark pool={o.pool} mode={o.mode} size={14} />}
              </span>
            )}
            {card.hotkey && <Key>{card.hotkey}</Key>}
          </span>

          {/* Title Plaque */}
          <span className="acard__plaque">
            <span className="acard__kicker">{isCheck ? card.art.text : card.kicker}</span>
            <b className="acard__name" data-long={card.name.length > 13 || undefined}>
              {card.name}
            </b>
          </span>

          {/* Bottom Stats / Full-Width Multi-Option Stripes / Rules / Resources */}
          <span className="acard__body">
            {card.options.length > 0 && (
              <span className="acard__opt-rows" aria-hidden="true">
                {card.options.slice(0, 3).map((x) => {
                  const hint = optionHintOf(x.label);
                  return (
                    <span key={x.id} className="acard__opt-row">
                      <b>{x.label}</b>
                      <small>{hint ?? 'Choose'}</small>
                    </span>
                  );
                })}
              </span>
            )}

            {(card.stat || card.attack || (card.aside && !card.stat)) && (
              <span className="acard__stats">
                {card.stat && (
                  <span className="acard__stat">
                    <b>{card.stat.value}</b>
                    <small>{card.stat.label}</small>
                  </span>
                )}
                {card.attack ? (
                  <CardDamage
                    spec={card.attack.damage}
                    sneak={
                      card.attack.sneak
                        ? { dice: card.attack.sneak.dice, applies: card.sneak?.applies === true }
                        : null
                    }
                  />
                ) : card.aside && !card.stat ? (
                  <span className="acard__aside">{card.aside}</span>
                ) : null}
              </span>
            )}

            {ruleText && (
              <span
                className="acard__rule"
                data-compact={(!!card.stat && (card.sources.length > 0 || !!card.uses)) || undefined}
              >
                {ruleText}
              </span>
            )}

            {(card.sources.length > 0 || card.uses || card.qty !== null) && (
              <span className="acard__res">
                {card.sources.slice(0, 2).map((s) => (
                  <SourceDots key={s.id} s={s} />
                ))}
                {card.uses && (
                  <span className="acard__src" data-kind="uses">
                    <span className="acard__src-lab">Uses</span>
                    <span className="acard__src-pips">
                      {Array.from({ length: Math.min(card.uses.max, 5) }, (_, i) => (
                        <i key={i} data-spent={i >= card.uses!.left || undefined} />
                      ))}
                    </span>
                  </span>
                )}
                {card.qty !== null && <span className="acard__qty">×{card.qty}</span>}
              </span>
            )}
          </span>

          {/* Dimmed / Spent / Stowed Ribbon */}
          {!card.playable && !surge && card.why && (
            <span className="acard__stamp" data-dim={card.dimBy ?? 'own'}>
              {card.why}
            </span>
          )}
        </span>
      </button>

      {/* CK3 Rule Card Footnote Button */}
      <Fn k={card.term ?? undefined} label={cardLabel(card)} className="acard__fn" />
    </li>
  );
}
