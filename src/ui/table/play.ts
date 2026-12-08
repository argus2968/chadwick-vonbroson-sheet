/**
 * Playing a card. One function for the pointer, a drag and a key: the card leaves the hand for the
 * stage, its token is spent, and the engine resolves it. A card that needs a choice first (which of
 * its options, which source pays) puts the question on the stage and resolves when it is answered.
 *
 * Every change is a registered command or an engine roll through the adapter's actions; nothing
 * here touches the character.
 */
import { punch, reducedMotion } from '../fx';
import { bumpCombo, sfx } from '../seams/sound';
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
/**
 * In one column the stage stands above the hand, so a card played from lower down rolled off
 * screen. When the stage's event is not on screen, it is brought to the top edge first: the roll
 * lands where he can see it. (On the wider layouts the stage is on the first screen: no scroll.)
 */
function bringStageOnScreen(): void {
  const ev = document.querySelector('.ev');
  if (!ev) return;
  const r = ev.getBoundingClientRect();
  if (r.top >= 0 && r.top <= window.innerHeight - 160) return;
  ev.scrollIntoView({ block: 'start', inline: 'nearest' });
}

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
  // the card itself leaves: its place in the hand is empty while it is in the air, and its place on
  // the stage is an empty outline until it lands (the stage's event may be up before it arrives)
  const home = from as HTMLElement;
  home.dataset.flying = 'true';
  const stage = document.querySelector<HTMLElement>('.ev');
  if (stage) stage.dataset.flight = 'true';
  // held poses: a dip and a lean back, the throw on an arc (larger at the top), then the landing
  // in three steps at the size of the dock: over, under, true
  const run = ghost.animate(
    [
      { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
      { transform: 'translate(0, 6px) scale(0.98) rotate(-4deg)', offset: 0.14 },
      { transform: `translate(${dx * 0.3}px, ${dy * 0.3 - 44}px) scale(1.2) rotate(-7deg)`, offset: 0.36 },
      { transform: `translate(${dx * 0.72}px, ${dy * 0.72 - 36}px) scale(${Math.max(s * 1.5, 0.9)}) rotate(5deg)`, offset: 0.62 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s * 1.14}) rotate(-3deg)`, offset: 0.8 },
      { transform: `translate(${dx}px, ${dy + 2}px) scale(${s * 0.95}) rotate(-4deg)`, offset: 0.9 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(-4deg)` },
    ],
    { duration: FLIGHT_MS, easing: 'steps(10, end)', fill: 'forwards' },
  );
  const done = () => {
    ghost.remove();
    delete home.dataset.flying;
    if (stage) delete stage.dataset.flight;
    punch(document.querySelector('[data-stage-dock]') ?? dock, 'slam');
    // the stage takes the weight: its plate jolts and a puff of dots leaves the landing place
    const ev = stage ?? dock.closest<HTMLElement>('.ev');
    if (ev) {
      ev.dataset.jolt = String(Date.now());
      window.setTimeout(() => delete ev.dataset.jolt, 260);
    }
  };
  run.onfinish = done;
  run.oncancel = done;
}

/** The flight's length: the stage starts its own beat when the card has landed. */
export const FLIGHT_MS = 300;

const TOKEN_OF: Record<Lane, 'action' | 'bonus' | 'reaction' | null> = { action: 'action', bonus: 'bonus', reaction: 'reaction', free: null };

/** After a card resolved: its token is spent, if the engine did not already spend it. */
function spendToken(lane: Lane): void {
  const token = TOKEN_OF[lane];
  if (!token) return;
  const { live, act } = playAdapter().getController();
  if (live.tab === 'combat' && !live.economy[token]) act.toggleEconomy(token);
}

/**
 * Runs `work` after the frame that is on its way has been painted: the press is answered on screen
 * (the card dips and leaves) before the engine and the sheet do theirs. Where no frame is coming
 * (a hidden page) it runs after a short wait instead.
 */
function afterPaint(work: () => void): void {
  let ran = false;
  const run = () => {
    if (ran) return;
    ran = true;
    work();
  };
  const fallback = window.setTimeout(run, 80);
  requestAnimationFrame(() => {
    window.clearTimeout(fallback);
    window.setTimeout(run, 0);
  });
}

const cap1 = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** Returns the function that plays a card. */
export function useCardPlay(): (card: TableCard, opts?: PlayOptions) => void {
  const { live } = usePlay();
  return (card, opts = {}) => {
    const table = useTable.getState();
    const el = opts.el ?? document.querySelector(`[data-card="${CSS.escape(card.id)}"]`);
    const seq = live.lastRoll?.seq ?? 0;
    // a card that cannot be played: one answer, on the stage: why, the press that would make it
    // playable, and the override. Pressing it again says the same again.
    if (!card.playable && !opts.force) {
      table.openSlip(null);
      table.setAsk({ kind: 'blocked', cardId: card.id });
      sfx('thud', 0, 0.45);
      punch(el, 'shake');
      bringStageOnScreen();
      return;
    }
    bringStageOnScreen();
    table.openSlip(null);
    table.openBag(null);
    const open = openSources(card);
    if (card.options.length > 0 && !opts.option) {
      table.play(card.id, seq);
      table.setAsk({ kind: 'option', cardId: card.id });
      sfx('card-play', 0, 0.7, bumpCombo());
      flyToStage(el);
      return;
    }
    if (open.length > 1 && !opts.sourceId) {
      table.play(card.id, seq);
      table.setAsk({ kind: 'source', cardId: card.id });
      sfx('card-play', 0, 0.7, bumpCombo());
      flyToStage(el);
      return;
    }
    const sourceId = opts.sourceId ?? open[0]?.id ?? card.sources.find((s) => s.left > 0)?.id;
    const asked = table.ask && 'cardId' in table.ask && table.ask.cardId === card.id;
    // the card leaves the hand in the frame of the press; the roll follows it
    if (!asked) {
      sfx('card-play', 0, 0.75, bumpCombo());
      flyToStage(el);
    } else {
      sfx('click', 0, 0.7);
    }
    punch(el, 'press');
    afterPaint(() => resolve(card, opts, sourceId, seq));
  };

  function resolve(card: TableCard, opts: PlayOptions, sourceId: string | undefined, seq: number): void {
    const table = useTable.getState();
    // the sheet as it is now (a frame after the press), not as it was when the hand was drawn
    const { act, view, live } = playAdapter().getController();
    table.play(card.id, seq);
    table.setAsk(null);
    act.setPreview(null);
    const moment = (sub: string) => useMoment.getState().show({ title: card.name, sub, territory: card.territory, rollSeq: playAdapter().getController().live.lastRoll?.seq ?? null });
    /** A card that rolls nothing lands on the stage with what it did and what it cost. */
    const land = (stamp: string, extra: { text: string; tone?: 'good' | 'bad' | 'plain' }[] = []) => {
      const now = playAdapter().getController();
      if ((now.live.lastRoll?.seq ?? 0) !== seq) return;
      if (now.live.refusal) return useTable.getState().tell(card.name, now.live.refusal);
      const src = card.sources.find((s) => s.id === sourceId);
      // his own slot could not pay (inside Silence) and something else did: that is worth a line
      const blocked = card.sources.find((s) => s.blocked && s.kind === 'slot' && s.left > 0 && s.id !== sourceId);
      const lines: { text: string; tone?: 'good' | 'bad' | 'plain' }[] = [];
      const first = card.lines[0]?.text;
      if (first) lines.push({ text: first, tone: 'good' });
      lines.push(...extra);
      if (src) lines.push({ text: `${cap1(src.label)}: ${Math.max(0, src.left - 1)} left.` });
      if (src && blocked?.blocked) lines.push({ text: `${cap1(blocked.label)} could not pay (${blocked.blocked.toLowerCase()}): cast from ${src.label.toLowerCase()} instead.`, tone: 'bad' });
      if (card.uses) lines.push({ text: `${card.uses.name}: ${Math.max(0, card.uses.left - 1)} of ${card.uses.max} left.` });
      useTable.getState().land({ cardId: card.id, title: opts.option ? `${card.name}: ${opts.option}` : card.name, stamp, lines, rollSeq: now.live.lastRoll?.seq ?? null });
      if (card.level !== null || card.territory === 'arcane') useTable.getState().triggerImpact('spell');
    };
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
          // whether it worked is the DM's call: until he answers, Hidden is marked as not confirmed
          const rolled = playAdapter().getController().live.lastRoll;
          if (stealth && rolled?.kind === 'd20') table.setHide({ total: rolled.total });
        }
        land(
          'Used',
          opts.option
            ? [{ text: /dash/i.test(opts.option) ? 'Your movement is doubled this turn.' : /disengage/i.test(opts.option) ? 'Your movement provokes no opportunity attacks this turn.' : `${opts.option}.` }]
            : [],
        );
        break;
      }
      case 'reaction': {
        const acBefore = playAdapter().getController().ac;
        act.castReaction(p.id, sourceId);
        const r = view.reactions.find((x) => x.id === p.id);
        if (r && !r.sources) moment(plainLine(r.effect));
        const acAfter = playAdapter().getController().ac;
        land(r?.sources ? 'Cast' : 'Used', acAfter !== acBefore ? [{ text: `Armor class ${acBefore} → ${acAfter} until your next turn starts.`, tone: 'good' }] : []);
        break;
      }
      case 'reaction-attack':
        act.castReaction(p.id);
        break;
      case 'spell': {
        const was = live.concentration;
        act.castSpell(p.spellId, sourceId ?? 'at-will:');
        const now = playAdapter().getController().live.concentration;
        land('Cast', now && now !== was ? [{ text: was ? 'You concentrate on it now; what you held before has ended.' : 'You concentrate on it now: damage asks for a Constitution save.' }] : []);
        break;
      }
      case 'item':
        act.useItem(p.itemId);
        land('Used', card.qty !== null ? [{ text: `${Math.max(0, card.qty - 1)} left.` }] : []);
        break;
      case 'state':
        if (!live[p.group].includes(p.id)) act.toggleState(p.group, p.id);
        moment(card.lines[0]?.text ?? '');
        land('In effect', [{ text: 'Until your next turn starts.' }]);
        break;
      case 'check':
        act.roll(p.spec);
        break;
    }
    spendToken(card.lane);
  }
}
