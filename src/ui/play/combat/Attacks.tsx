/**
 * The attacks of the stage. One row per attack, rendered from whatever the character has:
 *
 *   [ to-hit key ][ damage type tile ][ name, range, Sneak Attack, notes ]   [ damage ][ follow-ups ]
 *   '------------------- one press target: roll to hit -------------------'
 *
 * The whole left half is a single button that rolls to hit; it lifts when pointed at and drops
 * when pressed. The rule card opens only from the footnote mark on the row, so the name is never a
 * dead zone and a press never opens a card. A save attack has no d20 of his: its key states the DC
 * and the row rolls the damage. A weapon with more than one way of attacking (melee, thrown) is one
 * row with a switch.
 */
import { useState } from 'react';
import { AttacksEdit } from '../editing/AttacksEdit';
import { usePlay } from '../../view/PlayContext';
import type { AttackView, DamageType } from '../../view/types';
import { Icon } from '../../icons';
import { Mark } from '../../seams/marks';
import { DamageLine, Key, averageOf, useRoll } from '../../primitives/kit';
import { signed } from '../../view/format';
import { attackTags, territoryOf } from '../../theme/territory';
import { Fn, ToHit, attackLabel, outlookSignature, rowKey, type AttackGroup, useLeadOutlook, useStageRows } from './parts';
import { outlookWords, plainNotes } from './words';

/** Notes that only repeat what the row already prints (the range, the save's DC). */
const REPEATS = [/^\d+\s*\/\s*\d+ ft$/i, /^melee \d+ ft$/i, /\bsave dc \d+$/i];
/** Notes about getting the weapon ready: the readiness line says it once, naming where the weapon is. */
const READYING = /\b(draw|drawn|stowed|doff|don|1 action to|in the bag|in a bag|in hand)\b/i;
/** Notes about Sneak Attack: the row's Sneak Attack line says whether it applies now. */
const SNEAKING = /\bsneak attack\b/i;
const cap1 = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
/** One note as a sentence: a capital, one full stop. */
const sentence = (s: string): string => `${cap1(s.replace(/[.\s]+$/, ''))}${/[!?]$/.test(s.trim()) ? '' : '.'}`;

function AttackRow({ group, index, leadSignature }: { group: AttackGroup; index: number; leadSignature: string }) {
  const { act, live, outlook, sneak, preview } = usePlay();
  const roll = useRoll();
  const attack = group.attack;
  const spec = attack.toHit;
  const o = spec ? outlook(spec) : null;
  const would = spec ? preview.outlook(spec) : null;
  const sa = sneak(attack);
  const saWould = preview.sneak(attack);
  const avg = averageOf(attack.damage, attack.sneak && sa?.applies ? attack.sneak.dice : 0);
  const types = [...new Set(attack.damage.terms.map((t) => t.type).filter((t): t is DamageType => !!t))];
  const last = live.lastRoll;
  // after this attack's roll to hit, Enter rolls this damage
  const next = last?.kind === 'd20' && last.spec.attack?.id === attack.id;
  // the row whose roll is on the outcome strip
  const on = next || (last?.kind === 'damage' && last.attackId === attack.id);
  const label = attackLabel(attack);
  const hotkey = rowKey(index);
  const territory = territoryOf(attackTags(attack), 'offence');
  const notes = plainNotes([attack.save?.effect, ...attack.notes].filter(Boolean).join(' · '))
    .filter((n) => !REPEATS.some((re) => re.test(n)))
    .flatMap((n) => n.split(/(?<=[.!?])\s+/))
    .filter((n) => !(attack.readiness && READYING.test(n)) && !(sa && SNEAKING.test(n)))
    .map(sentence);
  // getting a weapon that is not in hand ready: the engine's own sentence, which names where it is
  const ready = attack.readiness ? plainNotes(attack.readiness).map(sentence).join(' ') : attack.where ? `${attack.where}: 1 action to draw.` : null;
  // with a switch for the way of attacking, the range line does not say the way again
  const range = group.modes.length > 1 ? attack.range.replace(/^[A-Za-z]+,\s*/, '') : attack.range;
  // the weapon is named under the spell that rides on it; a plain weapon attack does not say its name twice
  const sub = attack.modeLabel || attack.weapon === attack.name ? null : attack.weapon;
  return (
    <li className="atk" data-row={attack.id} data-territory={territory} data-kind={spec ? 'hit' : 'save'} data-mode={o ? (o.flat10 ? 'flat' : o.mode) : 'none'} data-would={would?.mode} data-next={next} data-on={on}>
      {spec && o ? (
        <button type="button" className="atk__go" data-roll={spec.id} data-row-go aria-keyshortcuts={hotkey} aria-label={`Roll to hit with ${label}, ${signed(spec.bonus)}, ${outlookWords(o)}`} onClick={(e) => roll(spec, e)} />
      ) : (
        <button
          type="button"
          className="atk__go"
          data-row-go
          aria-keyshortcuts={hotkey}
          aria-label={`${label}: the target makes a ${attack.save?.ability ?? ''} save against DC ${attack.save?.dc ?? ''}. Roll the damage for a failed save`}
          onClick={(e) => {
            act.rollDamage(attack.id);
            if (e.detail > 0) e.currentTarget.blur();
          }}
        />
      )}
      {spec && o ? (
        <ToHit bonus={spec.bonus} outlook={o} would={would} hotkey={hotkey} />
      ) : (
        <div className="tohit tohit--save" aria-hidden="true">
          {hotkey && <Key>{hotkey}</Key>}
          <span className="tohit__n">
            <small>DC</small>
            {attack.save?.dc}
          </span>
          <span className="tohit__pool">
            <b>{attack.save?.ability} save</b>
          </span>
        </div>
      )}
      <div className="atk__tile" aria-hidden="true">
        <Mark group="damage" id={types[0]} size={56} tone="spot" className="atk__m1" />
        {types[1] && (
          <span className="atk__m2">
            <Mark group="damage" id={types[1]} size={22} />
          </span>
        )}
      </div>
      <div className="atk__body">
        <div className="atk__l1">
          <h3 className="atk__name">{attack.name}</h3>
          {sub && <span className="atk__weapon">{sub}</span>}
          <Fn k={attack.term} label={label} className="atk__fn" />
        </div>
        <p className="atk__l2">
          {group.modes.length > 1 && (
            <span className="modes" role="radiogroup" aria-label={`${attack.name}: how to attack`}>
              {group.modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  className="modes__m"
                  aria-checked={m.id === attack.id}
                  aria-label={`${attack.name}: ${m.modeLabel}`}
                  onClick={() => m.weaponId && act.setAttackMode(m.weaponId, m.id)}
                >
                  <Mark group="delivery" id={m.delivery} size={13} />
                  {m.modeLabel}
                </button>
              ))}
              {hotkey && (
                <span className="modes__k" aria-hidden="true">
                  <Key>Shift {hotkey}</Key>
                </span>
              )}
            </span>
          )}
          <span className="atk__range">
            {group.modes.length < 2 && <Mark group="delivery" id={attack.delivery} size={14} />}
            {attack.school && <Mark group="school" id={attack.school} size={14} />}
            {range}
          </span>
          {/* the roll bar says how most rows are rolled: a row says its own outlook only when it differs */}
          {o && (o.mode !== 'normal' || o.canceled || o.flat10) && outlookSignature(o) !== leadSignature && (
            <span className="atk__pool" data-mode={o.flat10 ? 'flat' : o.canceled ? 'cancel' : o.mode}>
              {cap1(outlookWords(o))}
            </span>
          )}
          {/* Sneak Attack: the dice on the damage key are lit or struck through, and the roll bar says why for every row, so
              the row prints nothing that comes and goes with the roll mode (a line that came and went moved the rows below) */}
        </p>
        {(notes.length > 0 || ready) && (
          <p className="atk__l3">
            {ready && (
              <span className="atk__where">
                <Icon name="bag" size={10} /> {ready}
              </span>
            )}
            {notes.map((n) => (
              <span key={n}>{n}</span>
            ))}
          </p>
        )}
        {/* what pointing at a switch would change: laid over the row's corner, so a preview never moves a box */}
        {(would || saWould) && (
          <p className="atk__woulds">
            {would && <span className="atk__would">If set: {outlookWords(would)}</span>}
            {saWould && <span className="atk__would">If set: {saWould.reason}</span>}
          </p>
        )}
      </div>
      <div className="atk__dmg">
        <div className="atk__dmain">
          <button type="button" className="dmgbtn plate" data-dmg={attack.id} onClick={() => act.rollDamage(attack.id)} aria-label={`Roll damage for ${label}, average ${avg.toFixed(1)}`}>
            <DamageLine spec={attack.damage} sneak={attack.sneak && sa ? { dice: attack.sneak.dice, applies: sa.applies } : undefined} />
            <span className="dmgbtn__foot">
              <b>{attack.save ? 'Failed save' : 'Damage'}</b>
              <span>avg {avg.toFixed(1)}</span>
              {/* always drawn, shown only when it works: the key appearing must not reflow the foot */}
              <span className="dmgbtn__next" data-on={next} aria-hidden={!next}>
                <Key>Enter</Key>
              </span>
            </span>
          </button>
          <Fn k={`card:attack-damage-${attack.id}`} label={`${label}: damage`} className="atk__dfn" />
        </div>
        {attack.riders?.map((r, i) => (
          <button key={r.id} type="button" className="rider" onClick={() => act.rollRider(attack.id, r.id)} aria-label={`${r.label}: roll`}>
            <span>{r.label}</span>
            <DamageLine spec={r.damage} compact />
            {i === 0 && (
              <span className="rider__key" data-on={on && last?.kind !== 'd20'} aria-hidden={!(on && last?.kind !== 'd20')}>
                <Key>R</Key>
              </span>
            )}
          </button>
        ))}
      </div>
    </li>
  );
}

/** A list longer than this shows its first rows and a key for the rest, so the cards and pools under it stay near the first screen. */
const ROWS_SHOWN = 8;

/** The attack rows of the stage. */
export function Attacks() {
  const rows = useStageRows();
  const { live } = usePlay();
  const { signature } = useLeadOutlook();
  const [all, setAll] = useState(false);
  // the row whose roll is on the strip is always shown, wherever it is in the list
  const last = live.lastRoll;
  const onId = last?.kind === 'd20' ? last.spec.attack?.id : last?.attackId;
  const long = rows.length > ROWS_SHOWN + 1;
  const shown = !long || all ? rows : rows.filter((r, i) => i < ROWS_SHOWN || r.id === onId);
  const more = rows.length - shown.length;
  return (
    <>
      <ul className="atks" aria-label="Attacks">
        {shown.map((r) => (r.group ? <AttackRow key={r.group.key} group={r.group} index={rows.indexOf(r)} leadSignature={signature} /> : null))}
      </ul>
      {long && (
        <button type="button" className="atks__more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show the first ' + ROWS_SHOWN : more + ' more attack' + (more === 1 ? '' : 's') + ' (their keys still roll them)'}
        </button>
      )}
      <AttacksEdit />
    </>
  );
}
