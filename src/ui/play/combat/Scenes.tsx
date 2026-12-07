/**
 * The Explore and Social scenes, in the grammar of Combat: the roll bar above, that scene's checks
 * as rows whose whole face rolls (the same key, the same row keys, the same footnote mark), and
 * under them what the scene needs at hand. The outcome lands on the same strip.
 */
import { usePlay } from '../../view/PlayContext';
import type { CheckCard, KitLine } from '../../view/types';
import { Icon } from '../../icons';
import { Mark } from '../../seams/marks';
import { useRoll } from '../../primitives/kit';
import { signed } from '../../view/format';
import { Fn, ToHit, rowKey } from './parts';
import { outlookWords } from './words';

const RANK = ['Not proficient', 'Proficient', 'Expertise'];
const cap1 = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

function CheckRow({ card, index }: { card: CheckCard; index: number }) {
  const { live, outlook, preview } = usePlay();
  const roll = useRoll();
  const o = outlook(card.roll);
  const would = preview.outlook(card.roll);
  const hotkey = rowKey(index);
  const on = live.lastRoll?.kind === 'd20' && live.lastRoll.spec.id === card.roll.id;
  return (
    <li className="chk" data-row={card.roll.id} data-mode={o.mode} data-on={on}>
      <button type="button" className="atk__go" data-roll={card.roll.id} data-row-go aria-keyshortcuts={hotkey} aria-label={`Roll ${card.name}: ${signed(card.roll.bonus)}, ${outlookWords(o)}`} onClick={(e) => roll(card.roll, e)} />
      <ToHit bonus={card.roll.bonus} outlook={o} would={would} hotkey={hotkey} />
      <div className="chk__body">
        <div className="atk__l1">
          <h3 className="atk__name">{card.name}</h3>
          <span className="atk__weapon">
            {card.ability} <i className="rank" data-rank={card.rank} /> {RANK[card.rank]}
          </span>
          <Fn k={card.roll.term} label={card.name} className="atk__fn" />
        </div>
        {(o.mode !== 'normal' || o.canceled) && (
          <p className="atk__l2">
            <span className="atk__pool" data-mode={o.canceled ? 'cancel' : o.mode}>
              {cap1(outlookWords(o))}
            </span>
          </p>
        )}
        {/* a tool's line of use is often just its rank again ("Proficient"): the head already says it */}
        {card.use && card.use.trim().toLowerCase() !== RANK[card.rank]?.toLowerCase() && <p className="atk__l3">{card.use}</p>}
        {would && (
          <p className="atk__woulds">
            <span className="atk__would">If set: {outlookWords(would)}</span>
          </p>
        )}
      </div>
    </li>
  );
}

function Kit({ lines }: { lines: KitLine[] }) {
  const { act, live } = usePlay();
  return (
    <ul className="kit">
      {lines.map((k) => {
        const item = k.itemId ? live.items.find((i) => i.id === k.itemId) : undefined;
        return (
          <li key={k.itemId ?? k.name}>
            <button
              type="button"
              className="kit__row"
              aria-label={`${k.name}: show in the inventory`}
              onClick={() => {
                if (!item) return;
                act.selectItem(item.id);
                act.openPanel('inventory');
              }}
            >
              <b>{k.name}</b>
              <span>{k.detail}</span>
              {k.where && (
                <em>
                  <Icon name="bag" size={10} /> {k.where}: 1 action
                </em>
              )}
            </button>
            <Fn k={k.term} label={k.name} className="kit__fn" />
          </li>
        );
      })}
    </ul>
  );
}

function Checks({ cards }: { cards: CheckCard[] }) {
  return (
    <ul className="chks" aria-label="Checks">
      {cards.map((c, i) => (
        <CheckRow key={c.roll.id} card={c} index={i} />
      ))}
    </ul>
  );
}

export function Explore() {
  const { view } = usePlay();
  return (
    <div className="scene">
      <Checks cards={view.explore.checks} />
      <ExploreNotes />
    </div>
  );
}

/** What the Explore scene keeps at hand under its checks: gear, how he moves, what he senses. */
export function ExploreNotes() {
  const { view, live, act } = usePlay();
  const ex = view.explore;
  return (
      <div className="scene__cols">
        <section>
          <h4 className="lab">Gear</h4>
          <Kit lines={ex.kit} />
        </section>
        <section>
          <h4 className="lab">Movement</h4>
          <div className="moves" role="radiogroup" aria-label="How you move">
            {view.vitals.moveModes.map((m) => (
              <button key={m.id} type="button" role="radio" className="moves__m" aria-checked={live.moveMode === m.id} onClick={() => act.setMoveMode(m.id)}>
                <Mark group="move" id={m.type} size={15} />
                <span>
                  <b>{m.name}</b>
                  <small>{m.note}</small>
                </span>
                <em>{m.speed}</em>
              </button>
            ))}
          </div>
          <h4 className="lab">Senses</h4>
          <dl className="facts">
            {view.vitals.passives.map((p) => (
              <div key={p.label}>
                <dt>Passive {p.label}</dt>
                <dd>{p.value}</dd>
              </div>
            ))}
            {view.vitals.senses.map((s) => (
              <div key={s.name}>
                <dt>
                  {s.name} <small>{s.source}</small>
                </dt>
                <dd>{s.range}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
  );
}

export function Social() {
  const { view } = usePlay();
  return (
    <div className="scene">
      <Checks cards={view.social.checks} />
      <SocialNotes />
    </div>
  );
}

/** What the Social scene keeps at hand under its checks: disguises and papers, languages, standing, character. */
export function SocialNotes() {
  const { view } = usePlay();
  const so = view.social;
  return (
      <div className="scene__cols">
        <section>
          <h4 className="lab">Disguise and papers</h4>
          <Kit lines={so.kit} />
          <h4 className="lab">Languages</h4>
          <p className="scene__text">{so.languages.join(' · ')}</p>
          {(so.role.title || so.role.place) && (
            <>
              <h4 className="lab">Standing</h4>
              <p className="scene__text">
                <b>{so.role.title}</b>
                {so.role.title && so.role.place ? ' · ' : ''}
                {so.role.place}
              </p>
            </>
          )}
        </section>
        <section>
          <h4 className="lab">Character</h4>
          <dl className="traits">
            {so.traits
              .filter((t) => t.text)
              .map((t) => (
                <div key={t.label}>
                  <dt>{t.label}</dt>
                  <dd>{t.text}</dd>
                </div>
              ))}
          </dl>
        </section>
      </div>
  );
}
