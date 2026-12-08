/**
 * The keys of the table. Every one is printed on the thing it works; the pointer does all of it
 * too. Together with the keys the app already has (R the follow-up, U and G the roll boosts, M
 * copy, Z undo, 1 2 3 the scenes, the panel letters) a whole turn runs without the mouse.
 *
 *   Q W E T Y O   play the first six cards of the action lane (or the scene's checks)
 *   4 5 6 7       play the bonus lane's cards        8 9   the reaction lane's
 *   Shift + key   the other way of attacking with that weapon (melee, thrown)
 *   arrows        walk the hand while a card has the keyboard; Enter plays it
 *   Enter         the next beat: hit and roll damage, the failed save's damage, take the damage
 *   Backspace     the other answer: it missed, it saved
 *   1 2 3 ...     pick an answer while the stage asks which option or which source
 *   N             end the turn (one line for the DM, copied); then N starts the next one
 *   D             an attack on you: type the roll and the damage
 *   A  X          advantage or disadvantage by hand (a second press: back to what the rules say)
 *   =  *          arm the Clockwork Amulet; spend Inspiration
 *   B             Sneak Attack: use it, hold it, add it anyway     K  every condition and state
 *   C             the concentration save while its prompt is up     P  the dice pad
 *   Esc           one layer per press: a slip, a question, then the result
 *
 * The listener runs before the app's own (capture), with the same rules: nothing while search or
 * the picker is open or a modifier is held; from inside a number field the letter keys still work.
 */
import { useEffect, useRef } from 'react';
import { useModals } from '../arena/modals';
import { setRollOriginFromSelector } from '../gpu/rollOrigin';
import { usePlay } from '../view/PlayContext';
import type { PlayController } from '../view/controller';
import { useRollBarPress, useSneakCycle } from '../play/combat/RollBar';
import type { TableCard } from './hand';
import { useCardPlay } from './play';
import { pressTurn } from './Rail';
import { useTable } from './store';
import { useIncoming } from './Event';

interface Now {
  c: PlayController;
  cards: TableCard[];
  play: ReturnType<typeof useCardPlay>;
  pressBar: ReturnType<typeof useRollBarPress>;
  cycleSneak: () => void;
  incoming: ReturnType<typeof useIncoming>;
}

const focusIncoming = () => window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-hotkey="d"]')?.focus(), 0);

export function useTableKeys(cards: TableCard[]): void {
  const c = usePlay();
  const play = useCardPlay();
  const pressBar = useRollBarPress();
  const cycleSneak = useSneakCycle();
  const incoming = useIncoming();
  const ref = useRef<Now>({ c, cards, play, pressBar, cycleSneak, incoming });
  ref.current = { c, cards, play, pressBar, cycleSneak, incoming };
  useEffect(() => {
    // a control that got the keyboard from a pointer press is not pressed again by Enter: after
    // clicking a chip, Enter is still the stage's next beat
    let pointerEl: Element | null = null;
    const onDown = (e: PointerEvent) => {
      pointerEl = (e.target as Element | null)?.closest('button, a, [role="button"], [tabindex]') ?? null;
    };
    const onFocusIn = (e: FocusEvent) => {
      if (e.target !== pointerEl) pointerEl = null;
    };
    const onKey = (e: KeyboardEvent) => {
      const now = ref.current;
      const { live, act, view } = now.c;
      if (useModals.getState().open) return;
      if (e.ctrlKey || e.metaKey || e.altKey || live.searchOpen || live.pickerOpen || e.defaultPrevented) return;
      const table = useTable.getState();
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      const numeric = el instanceof HTMLInputElement && el.inputMode === 'numeric';
      const inDialog = !!el?.closest('[role="dialog"], .insert, .restsheet');
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const done = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (typing) el?.blur();
      };

      if (e.key === 'Escape') {
        // one layer per press: a slip, then a question on the stage
        // a rule card that is open closes first (its own listener takes this press)
        if (document.querySelector('.tip')) return;
        if (table.slip) {
          done();
          table.openSlip(null);
          return;
        }
        if (table.ask) {
          done();
          table.setAsk(null);
          if (table.ask.kind === 'incoming') table.setIncoming({ roll: '', damage: '' });
          return;
        }
        if (!live.panel && live.lastRoll) table.clearStage();
        return;
      }
      if (inDialog) return;
      if (typing && !(numeric && e.key.length === 1 && /[a-z=*]/i.test(e.key))) return;

      const ask = table.ask;
      const askCard = ask && 'cardId' in ask ? now.cards.find((k) => k.id === ask.cardId) : undefined;
      const onControl = !!el && el !== document.body && (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button' || el.getAttribute('role') === 'slider');
      const last = live.lastRoll;
      const attackRoll = last?.kind === 'd20' && last.spec.kind === 'attack' && last.spec.attack ? last : null;

      if (e.key === 'Enter') {
        // a control that has the keyboard (by Tab or the arrows) is pressed by Enter itself
        if (onControl && el !== pointerEl && el?.matches(':focus-visible')) return;
        if (ask?.kind === 'save' && askCard?.attack) {
          done();
          setRollOriginFromSelector('.go--hit, [data-stage-dock]', 'damage');
          table.setAsk(null);
          return act.rollDamage(askCard.attack.id);
        }
        if (ask?.kind === 'incoming') {
          const none = now.incoming.defense.options.find((o) => o.id === 'none');
          if (none) {
            done();
            now.incoming.resolve('none');
          }
          return;
        }
        if (ask) return;
        if (attackRoll && !attackRoll.nat1 && live.verdict?.result !== 'miss') {
          done();
          setRollOriginFromSelector('.go--hit, [data-stage-dock]', 'damage');
          if (!live.verdict) act.judge('hit');
          return act.rollDamage(attackRoll.spec.attack!.id);
        }
        return;
      }
      if (e.key === 'Backspace') {
        if (typing) return;
        if (ask?.kind === 'save') {
          done();
          table.setAsk(null);
          if (!live.economy.action) act.toggleEconomy('action');
          return;
        }
        if (attackRoll && !attackRoll.nat20 && !attackRoll.nat1 && live.verdict?.result !== 'miss') {
          done();
          return act.judge('miss');
        }
        return;
      }
      if (e.key.length !== 1) return;

      // a question on the stage: the digits pick an answer
      if (askCard && (ask?.kind === 'option' || ask?.kind === 'source') && /^[1-9]$/.test(key)) {
        const i = Number(key) - 1;
        if (ask.kind === 'option' && askCard.options[i]) {
          done();
          return now.play(askCard, { option: askCard.options[i]!.id });
        }
        const s = ask.kind === 'source' ? askCard.sources[i] : undefined;
        if (s && s.left > 0 && !s.blocked) {
          done();
          return now.play(askCard, { sourceId: s.id });
        }
        return;
      }

      // a digit is the dice pad's own while the pad has the keyboard (it sets the count)
      const digit = key >= '0' && key <= '9';
      const card = digit && el?.closest('.pad') ? undefined : now.cards.find((k) => k.hotkey?.toLowerCase() === key);
      if (card) {
        done();
        if (e.shiftKey) {
          // the other way of attacking with the weapon
          if (card.modes.length > 1 && card.attack?.weaponId) {
            const at = card.modes.findIndex((m) => m.id === card.attack!.id);
            act.setAttackMode(card.attack.weaponId, card.modes[(at + 1) % card.modes.length]!.id);
          }
          return;
        }
        return now.play(card);
      }
      if (e.shiftKey && key !== '*' && key !== '+') return;
      switch (key) {
        case 'n':
          if (live.tab !== 'combat') return;
          done();
          if (live.fate?.kind === 'dead') return;
          pressTurn(live.turn.phase === 'theirs', act);
          return;
        case 'd':
          done();
          if (table.ask?.kind !== 'incoming' && !(live.turn.phase === 'theirs' && !live.lastRoll && !table.ask)) table.setAsk({ kind: 'incoming' });
          focusIncoming();
          return;
        case 'a':
          done();
          return now.pressBar('adv');
        case 'x':
          done();
          return now.pressBar('dis');
        case '=':
          if (live.rollBar.options.find((o) => o.id === 'clockwork')?.absent) return;
          done();
          return now.pressBar('clockwork');
        case '*':
          done();
          return now.pressBar('inspiration');
        case 'b': {
          done();
          if (live.tab === 'combat') return now.cycleSneak();
          const g = view.explore.guidance;
          if (!g.term) return;
          return act.setConcentration(live.concentration === g.id ? null : g.id);
        }
        case 'c':
          if (live.concentrationDc !== null) {
            const go = document.querySelector<HTMLElement>('[data-concentration-roll]');
            if (go) {
              done();
              go.click();
            }
          }
          return;
        case 'k':
          done();
          return act.setPickerOpen(true);
        case 'p': {
          const die = document.querySelector<HTMLElement>('[data-pad-die][tabindex="0"]') ?? document.querySelector<HTMLElement>('[data-pad-die]');
          if (!die) return;
          done();
          die.focus();
          return;
        }
        default:
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('focusin', onFocusIn, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('focusin', onFocusIn, true);
    };
  }, []);
}
