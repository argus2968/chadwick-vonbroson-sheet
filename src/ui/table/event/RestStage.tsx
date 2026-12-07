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
          {scene
            ? live.tab === 'explore'
              ? 'FIELD & SENSES'
              : 'INTRIGUE & PARLEY'
            : `ROUND ${round} · COMBAT ARENA`}
        </span>

        <h3 className="arena-rest__title">
          {scene ? (live.tab === 'explore' ? 'SURVEY THE SCENE' : 'WORK THE ROOM') : 'YOUR TURN'}
        </h3>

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

        {/* Turn Action Beats OR Active Readiness Strip (replaces redundant economy coin row) */}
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

        <div className="rest__drop" data-stage-dock aria-hidden="true">
          <span>
            {scene
              ? 'Click any skill card below, drag it onto the mat, or press its hotkey'
              : 'Click a card, drag onto any foe on the right, or press STRIKE ME [D] when attacked'}
          </span>
        </div>
      </div>
    </div>
  );
}
