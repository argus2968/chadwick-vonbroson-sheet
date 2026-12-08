/**
 * RestStage: Centered atmospheric Arena Crest at rest.
 * Eliminates duplicate economy coins (already live on the Card Hand bar) and replaces dead
 * whitespace with a live Round & Turn Action Chronicle strip + Sneak Attack readiness banner.
 */
import { useFocus } from '../../arena/primitives';
import { usePlay } from '../../view/PlayContext';
import type { TableCard } from '../hand';
import { useTable } from '../store';

export function RestStage({ cards }: { cards: TableCard[] }) {
  const c = usePlay();
  const { live, view } = c;
  const round = useTable((s) => s.round);
  const scene = live.tab !== 'combat';
  const focus = useFocus(cards);
  const sa = !scene && focus?.attack ? c.sneak(focus.attack) : null;
  const dealt = !!sa && live.economy.sneak && live.turn.phase === 'mine';
  const turnLines = live.turn.lines;

  const activeAuras: string[] = [];
  if (live.cloakOn && !live.atZero && !c.cloakSuppressedBy) activeAuras.push('Displaced');
  if (live.shieldUp) activeAuras.push(`Shield +${view.vitals.shieldSpellBonus} AC`);
  if (live.concentration) {
    const cname =
      view.vitals.concentrationOptions.find((o) => o.id === live.concentration)?.name ??
      (view.spells ?? []).find((s) => s.id === live.concentration)?.name;
    if (cname) activeAuras.push(`Conc: ${cname}`);
  }
  if (live.ward) activeAuras.push(view.vitals.ward.name);

  return (
    <div className="ev__main arena arena--rest" data-arena="rest">
      <div className="rest__crest">
        <span className="rest__eyebrow">
          <i className="rest__rule" aria-hidden="true" />
          <span>
            {scene
              ? live.tab === 'explore'
                ? 'FIELD & SENSES'
                : 'INTRIGUE & PARLEY'
              : `ROUND ${round} · COMBAT ARENA`}
          </span>
          <i className="rest__rule" aria-hidden="true" />
        </span>

        <h3 className="arena-rest__title">
          {scene ? (live.tab === 'explore' ? 'SURVEY THE SCENE' : 'WORK THE ROOM') : 'YOUR TURN'}
        </h3>

        <svg className="rest__filigree" viewBox="0 0 260 18" width="220" height="15" aria-hidden="true">
          <line x1="8" y1="9" x2="108" y2="9" stroke="currentColor" strokeWidth="1" opacity="0.55" />
          <line x1="152" y1="9" x2="252" y2="9" stroke="currentColor" strokeWidth="1" opacity="0.55" />
          <polygon points="130,2 140,9 130,16 120,9" fill="none" stroke="currentColor" strokeWidth="1.35" />
          <polygon points="130,5.5 134.5,9 130,12.5 125.5,9" fill="currentColor" />
          <circle cx="113" cy="9" r="1.6" fill="currentColor" opacity="0.7" />
          <circle cx="147" cy="9" r="1.6" fill="currentColor" opacity="0.7" />
        </svg>

        {!scene && sa && focus && (
          <p className="rest__sneak" data-applies={sa.applies && !dealt} data-dealt={dealt || undefined}>
            <b>Sneak Attack</b>
            <em>
              {dealt
                ? 'DEALT'
                : sa.applies
                  ? focus.attack?.sneak?.dice
                    ? `READY · +${focus.attack.sneak.dice}D6`
                    : 'READY'
                  : 'NOT ARMED'}
            </em>
            <small>
              {focus.name}
              {focus.stat ? ` (${focus.stat.value})` : ''}
            </small>
          </p>
        )}

        {/* Turn Action Beats OR Active Readiness Strip */}
        {!scene && turnLines.length > 0 ? (
          <div className="rest__beats" aria-label="Actions taken this turn">
            {turnLines.slice(-4).map((line, i) => (
              <span key={i} className="rest__beat">
                {line}
              </span>
            ))}
          </div>
        ) : !scene && activeAuras.length > 0 ? (
          <div className="rest__auras" aria-label="Active combat readiness">
            {activeAuras.map((a) => (
              <span key={a} className="rest__aura">
                {a}
              </span>
            ))}
          </div>
        ) : null}

        <div className="rest__cue" data-stage-dock aria-hidden="true">
          <span>
            {scene
              ? 'Play or drag any skill card onto the mat · Press hotkeys to roll'
              : 'Play a card · Drag onto a foe to strike · Press STRIKE ME [D] when attacked'}
          </span>
        </div>
      </div>
    </div>
  );
}
