/**
 * The keys of the combat zone. Each is printed on the control it works. Together with the keys the
 * app already has (Enter rolls damage after an attack roll, R the follow-up, U and G the roll
 * boosts, V the target number, M copy, Z undo, Esc put away) the whole exchange runs without the
 * mouse.
 *
 *   A  advantage           X  disadvantage         (a second press: back to a normal roll)
 *   =  Clockwork Amulet (the d20 counts as 10)     *  spend Inspiration
 *   B  Sneak Attack: Auto, Apply, Hold for later   (Explore and Social: the cantrip that adds a die)
 *   Q W E T Y O   roll row 1 to 6 of the stage     (an attack's roll to hit, a save attack's damage, a check)
 *   7 8 9 4 5 6   roll row 7 to 12, when the character has that many
 *   C  the concentration save, while its prompt is up
 *   Shift + a row key   the other way of attacking with that weapon (melee, thrown)
 *   Up, Down  move along the rows while one has the keyboard; Left, Right change its way of attacking
 *   K  the condition picker    P  the dice pad
 *
 * The listener runs before the app's own (capture), with the same rules: nothing while search is
 * open or a modifier is held; from inside a number field the letter keys still work.
 */
import { useEffect, useRef } from 'react';
import { usePlay } from '../../view/PlayContext';
import type { PlayController } from '../../view/controller';
import { useRollBarPress, useSneakCycle } from './RollBar';
import { useStageRows, type StageRow } from './parts';
import { ROW_KEYS, SPARE_ROW_KEYS } from './words';

interface Now {
  c: PlayController;
  rows: StageRow[];
  pressBar: ReturnType<typeof useRollBarPress>;
  cycleSneak: () => void;
}

const goButton = (row: StageRow): HTMLElement | null => document.querySelector<HTMLElement>(`[data-row="${CSS.escape(row.id)}"] [data-row-go]`);

/** Rolls a row the way its key does: an attack's roll to hit, a save attack's damage, a check. The row takes the keyboard, so Enter is then its damage. */
function rollRow(now: Now, row: StageRow): void {
  goButton(row)?.focus({ preventScroll: true });
  if (row.spec) now.c.act.roll(row.spec);
  else if (row.attack) now.c.act.rollDamage(row.attack.id);
}

/** The next way of attacking with the row's weapon, when it has more than one. */
function nextMode(now: Now, row: StageRow, step = 1): boolean {
  const g = row.group;
  if (!g || g.modes.length < 2 || !g.attack.weaponId) return false;
  const at = g.modes.findIndex((m) => m.id === g.attack.id);
  const next = g.modes[(at + step + g.modes.length) % g.modes.length]!;
  now.c.act.setAttackMode(g.attack.weaponId, next.id);
  return true;
}

export function useCombatKeys(): void {
  const c = usePlay();
  const rows = useStageRows();
  const pressBar = useRollBarPress();
  const cycleSneak = useSneakCycle();
  const ref = useRef<Now>({ c, rows, pressBar, cycleSneak });
  ref.current = { c, rows, pressBar, cycleSneak };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const now = ref.current;
      const { live, act, view } = now.c;
      if (e.ctrlKey || e.metaKey || e.altKey || live.searchOpen || live.pickerOpen || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      const numeric = el instanceof HTMLInputElement && el.inputMode === 'numeric';
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const done = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
        // a number field takes digits only: a letter key acts and gives the field up
        if (typing) el?.blur();
      };

      // the rows: Up and Down walk them while one of them has the keyboard; Left and Right change the weapon's mode
      const onRow = el?.closest<HTMLElement>('[data-row]');
      if (onRow && el?.hasAttribute('data-row-go') && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const at = now.rows.findIndex((r) => r.id === onRow.dataset.row);
        if (at < 0) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          if (!nextMode(now, now.rows[at]!, e.key === 'ArrowRight' ? 1 : -1)) return;
          e.preventDefault();
          // the row is drawn again for the other mode: keep the keyboard on it
          const key = now.rows[at]!.group?.key;
          window.setTimeout(() => {
            const rows = ref.current.rows;
            const again = rows.find((r) => r.group?.key === key);
            if (again) goButton(again)?.focus({ preventScroll: true });
          }, 0);
          return;
        }
        const next = now.rows[at + (e.key === 'ArrowDown' ? 1 : -1)];
        if (!next) return;
        e.preventDefault();
        goButton(next)?.focus();
        return;
      }

      if (typing && !(numeric && e.key.length === 1 && /[a-z=*]/i.test(e.key))) return;
      // typing a count or a digit in a field is the field's
      if (e.key.length !== 1) return;

      // the concentration save while its prompt is up (the key is printed on the prompt's Roll)
      if (key === 'c' && !e.shiftKey && live.concentrationDc !== null) {
        const go = document.querySelector<HTMLElement>('[data-concentration-roll]');
        if (go) {
          done();
          go.click();
          return;
        }
      }
      // a digit is the dice pad's own while the pad has the keyboard (it sets the count)
      const digit = key >= '0' && key <= '9';
      const rowAt = digit && el?.closest('.pad') ? -1 : [...ROW_KEYS, ...SPARE_ROW_KEYS].findIndex((k) => k.toLowerCase() === key);
      if (rowAt >= 0) {
        const row = now.rows[rowAt];
        if (!row) return;
        done();
        if (e.shiftKey) {
          nextMode(now, row);
          return;
        }
        rollRow(now, row);
        return;
      }
      if (e.shiftKey && key !== '*' && key !== '+') return;
      switch (key) {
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
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
