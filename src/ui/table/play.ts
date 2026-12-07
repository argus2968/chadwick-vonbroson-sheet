/**
 * Playing a card. One function for the pointer, a drag and a key: the card leaves the hand for the
 * stage, its token is spent, and the engine resolves it. A card that needs a choice first (which of
 * its options, which source pays) puts the question on the stage and resolves when it is answered.
 *
 * Every change is a registered command or an engine roll through the adapter's actions; nothing
 * here touches the character.
 */
import { punch, reducedMotion } from '../fx';
import { playAdapter } from '../view/adapter';
import { usePlay } from '../view/PlayContext';
import { useMoment } from '../play/combat/moment';
import { plainLine } from '../play/combat/words';
import { openSources, type Lane, type TableCard } from './hand';
import { rectOf, useTable } from './store';

export interface PlayOptions {
  /** The option picked (Cunning Action: Hide). */
  option?: string;
  /** The source that pays (a slot, the ring). */
  sourceId?: string;
  /** Play it although the table says it cannot be played now. */
  force?: boolean;
  /** The card's element, for the flight to the stage. */
  el?: Element | null;
}

/** The card leaves the hand: a copy of it flies to the stage's dock in held poses and lands with a jolt. */
export function flyToStage(from: Element | null | undefined): void {
  const dock = document.querySelector('[data-stage-dock]');
  if (!from || !dock || reducedMotion()) return;
  const a = from.getBoundingClientRect();
  const b = dock.getBoundingClientRect();
  if (a.width < 1 || b.width < 1) return;
  const ghost = from.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('id');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.classList.add('tcard--ghost');
  Object.assign(ghost.style, { position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, margin: '0', zIndex: '60', pointerEvents: 'none', transform: 'none' });
  (document.querySelector('.app') ?? document.body).appendChild(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const s = Math.min(b.width / a.width, b.height / a.height);
  const run = ghost.animate(
    [
      { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
      { transform: `translate(${dx * 0.12}px, ${dy * 0.12 - 26}px) scale(1.14) rotate(-7deg)`, offset: 0.22 },
      { transform: `translate(${dx * 0.7}px, ${dy * 0.7 - 30}px) scale(${(1 + s) / 2}) rotate(5deg)`, offset: 0.7 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(0deg)` },
    ],
    { duration: 230, easing: 'steps(7, end)', fill: 'forwards' },
  );
  const done = () => {
    ghost.remove();
    punch(dock, 'slam');
  };
  run.onfinish = done;
  run.oncancel = done;
}

/** The flight's length: the stage starts its own beat when the card has landed. */
export const FLIGHT_MS = 230;

const TOKEN_OF: Record<Lane, 'action' | 'bonus' | 'reaction' | null> = { action: 'action', bonus: 'bonus', reaction: 'reaction', free: null };

/** After a card resolved: its token is spent, if the engine did not already spend it. */
function spendToken(lane: Lane): void {
  const token = TOKEN_OF[lane];
  if (!token) return;
  const { live, act } = playAdapter().getController();
  if (live.tab === 'combat' && !live.economy[token]) act.toggleEconomy(token);
}

/** Returns the function that plays a card. */
export function useCardPlay(): (card: TableCard, opts?: PlayOptions) => void {
  const { act, view, live } = usePlay();
  return (card, opts = {}) => {
    const table = useTable.getState();
    const el = opts.el ?? document.querySelector(`[data-card="${CSS.escape(card.id)}"]`);
    // a card that cannot be played: the table says why once; a second press plays it anyway
    if (!card.playable && !opts.force && table.refused?.cardId !== card.id) {
      table.refuse(card.id, card.whyLong ?? card.why ?? 'It cannot be played now.');
      punch(el, 'shake');
      // a weapon that is not in hand: its own slip opens beside the card, with drawing it as one press
      if (card.attack?.ready === false && card.itemId && el) table.openSlip({ kind: 'gear', id: card.itemId, rect: rectOf(el) });
      return;
    }
    const open = openSources(card);
    if (card.options.length > 0 && !opts.option) {
      table.play(card.id);
      table.setAsk({ kind: 'option', cardId: card.id });
      flyToStage(el);
      return;
    }
    if (open.length > 1 && !opts.sourceId) {
      table.play(card.id);
      table.setAsk({ kind: 'source', cardId: card.id });
      flyToStage(el);
      return;
    }
    const sourceId = opts.sourceId ?? open[0]?.id ?? card.sources.find((s) => s.left > 0)?.id;
    const asked = table.ask && 'cardId' in table.ask && table.ask.cardId === card.id;
    if (!asked) flyToStage(el);
    table.play(card.id);
    table.setAsk(null);
    act.setPreview(null);
    const moment = (sub: string) => useMoment.getState().show({ title: card.name, sub, territory: card.territory, rollSeq: playAdapter().getController().live.lastRoll?.seq ?? null });
    const p = card.play;
    switch (p.kind) {
      case 'attack': {
        const a = view.attacks.find((x) => x.id === p.attackId);
        if (a?.toHit) act.roll(a.toHit);
        break;
      }
      case 'save-attack':
        table.setAsk({ kind: 'save', cardId: card.id, attackId: p.attackId });
        return;
      case 'bonus': {
        const b = view.bonusActions.find((x) => x.id === p.id);
        act.useBonusAction(p.id, opts.option);
        if (b && !b.heal) moment(opts.option ?? plainLine(b.effect).replace(/^bonus action(?:\s*\([^)]*\))?:\s*/i, ''));
        // hiding is a Dexterity (Stealth) check (PHB p. 177): the table rolls it, the DM says whether it beat their Perception
        if (opts.option && /hide/i.test(opts.option)) {
          const stealth = view.skills.find((s) => /^stealth$/i.test(s.name));
          if (stealth) act.roll(stealth.roll);
        }
        break;
      }
      case 'reaction': {
        act.castReaction(p.id, sourceId);
        const r = view.reactions.find((x) => x.id === p.id);
        if (r && !r.sources) moment(plainLine(r.effect));
        break;
      }
      case 'reaction-attack':
        act.castReaction(p.id);
        break;
      case 'spell':
        act.castSpell(p.spellId, sourceId ?? 'at-will:');
        break;
      case 'item':
        act.useItem(p.itemId);
        break;
      case 'state':
        if (!live[p.group].includes(p.id)) act.toggleState(p.group, p.id);
        moment(card.lines[0]?.text ?? '');
        break;
      case 'check':
        act.roll(p.spec);
        break;
    }
    spendToken(card.lane);
  };
}
