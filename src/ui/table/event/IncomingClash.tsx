/**
 * IncomingClash: Head-to-Head VS Incoming Enemy Attack Stage (Hades II × Persona 5 Clash Beat).
 * Replaces the empty-middle top/bottom Incoming form with a centered dramatic collision:
 *   Crimson Enemy Strike Card [Roll + Damage]  ⚡ VS / HITS / DEFLECTED ⚡  Cobalt 3-Plate AC Shield
 * plus live Shield AC preview on hover and glowing reaction response plates directly underneath.
 */
import { directImpact } from '../../fx/director';
import { setRollOriginFromEl } from '../../gpu/rollOrigin';
import { PlaqueCrestAccent } from '../../arena/SculptedFrames';
import { Key } from '../../primitives/kit';
import { sfx } from '../../seams/sound';
import { usePlay } from '../../view/PlayContext';
import type { DefenseOption, PlayController } from '../../view/controller';
import { bySourceCost } from '../hand';
import { useTable } from '../store';
import { Head } from './shared';

const SHIELD_PATH = 'M2 2H94V52C94 82 70 99 48 110C26 99 2 82 2 52Z';

export function answerWords(o: DefenseOption): string {
  if (o.outcome.kind === 'miss') return `${o.note}: it misses`;
  if (o.outcome.kind === 'hit') return `${o.note}: it still hits`;
  return `Take ${o.outcome.amount}`;
}

/** Carries out one answer to the incoming enemy attack on the stage. */
export function useIncoming(): {
  defense: ReturnType<PlayController['defense']>;
  rolled: number | null;
  damage: number | null;
  resolve(optionId: string, sourceId?: string): void;
  clear(): void;
} {
  const { act, defense, view, ac } = usePlay();
  const incoming = useTable((s) => s.incoming);
  const setIncoming = useTable((s) => s.setIncoming);
  const setAsk = useTable((s) => s.setAsk);
  const end = useTable((s) => s.end);
  const rolled = incoming.roll === '' ? null : Number(incoming.roll);
  const damage = incoming.damage === '' ? null : Number(incoming.damage);
  const def = defense(rolled, damage);
  const clear = () => {
    setIncoming({ roll: '', damage: '' });
    setAsk(null);
    act.setPreview(null);
  };
  return {
    defense: def,
    rolled,
    damage,
    clear,
    resolve: (optionId, sourceId) => {
      const o = def.options.find((x) => x.id === optionId);
      if (!o) return;
      act.setPreview(null);
      const row = view.reactions.find((x) => x.id === optionId);
      const source = sourceId ?? o.sources?.find((x) => x.count > 0)?.id ?? row?.sources?.find((x) => x.count > 0 && !x.caveat)?.id;
      if (rolled !== null) {
        act.note(`Attacked: ${rolled} vs AC ${ac}${damage !== null ? `, ${damage} dmg` : ''}${o.usesReaction ? ` · ${o.name} (reaction)` : ''}`);
      }
      act.resolveDefense(optionId, source, damage);
      if (o.outcome.kind === 'hit') return;
      if (o.outcome.kind === 'miss') {
        sfx('deflect', 0, 0.9);
        useTable.getState().triggerImpact('deflect');
        directImpact('deflect');
        end({ stamp: 'DEFLECTED', tone: 'good', text: `${rolled} deflected by ${o.note} (${o.name}).`, roll: rolled, damage });
      } else {
        if (o.usesReaction) {
          sfx('deflect', 0, 0.7);
          useTable.getState().triggerImpact('deflect');
          directImpact('deflect');
        } else {
          directImpact('damage-taken');
        }
        end({
          stamp: `TOOK ${o.outcome.amount}`,
          tone: 'bad',
          text: o.usesReaction
            ? `${o.name}: ${damage} halved to ${o.outcome.amount}.`
            : `${rolled !== null ? `${rolled} hit AC ${ac}. ` : ''}${o.note}.`,
          roll: rolled,
          damage,
        });
      }
      clear();
    },
  };
}

export function IncomingClash({ rest }: { rest?: boolean }) {
  const c = usePlay();
  const { ac, live, view, sourceCount, act, preview } = c;
  const incoming = useTable((s) => s.incoming);
  const setIncoming = useTable((s) => s.setIncoming);
  const aftermath = useTable((s) => s.aftermath);
  const rider = useTable((s) => s.rider);
  const setRider = useTable((s) => s.setRider);
  const cloakWhy = useTable((s) => s.cloakWhy);
  const { defense: def, rolled, damage, resolve, clear } = useIncoming();
  const none = def.options.find((o) => o.id === 'none');
  const answers = def.options.filter((o) => o.id !== 'none');
  const spent = live.economy.reaction;
  const typing = incoming.roll !== '' || incoming.damage !== '';
  const cloak = view.vitals.cloak?.name;
  const ended = aftermath && !typing ? aftermath : null;

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    const best = answers.find((o) => o.best && !o.unavailable);
    if (e.shiftKey && best) resolve(best.id);
    else if (none) resolve('none');
    else (e.currentTarget.closest('.ev__main')?.querySelector<HTMLInputElement>('[data-incoming-damage]') ?? e.currentTarget).focus();
  };

  const cloakLine =
    !cloak || live.atZero
      ? null
      : live.cloakOn
        ? { tone: 'good', text: `Attacker rolls with DISADVANTAGE (${cloak})` }
        : {
            tone: 'bad',
            text:
              cloakWhy?.by === 'condition'
                ? `${cloak} suppressed (${cloakWhy.name.toLowerCase()}): attacker rolls normally`
                : `${cloak} offline until your next turn: attacker rolls normally`,
          };

  const previewAc = preview.ac;
  const previewBlocks = previewAc !== null && rolled !== null && rolled < previewAc;
  const verdict = ended
    ? ended.roll == null
      ? 'none'
      : ended.tone === 'good'
        ? 'miss'
        : 'hit'
    : !typing
      ? 'none'
      : previewBlocks
        ? 'miss'
        : (def.verdict ?? 'none');

  const bestDeflect = answers.find((o) => o.outcome.kind === 'miss' && !o.unavailable && !spent);

  return (
    <div className="ev__main arena arena--in" data-arena="incoming">
      <div className="clash__head">
        <span className="arena__crest-pin" aria-hidden="true">
          <PlaqueCrestAccent theme={live.theme} />
        </span>
        <Head title={rest ? 'Their Turn' : 'Incoming Clash'} kind={rest ? 'Enemy Turn' : 'Defend'} />
        {typing && (
          <button type="button" className="inc__clear" onClick={clear} aria-label="Clear the attack">
            Clear <Key>Esc</Key>
          </button>
        )}
      </div>

      <div className="arena__well arena__well--clash">
        {cloakLine && (
          <p className="ev__straps clash__strap">
            <span data-tone={cloakLine.tone}>{cloakLine.text}</span>
          </p>
        )}

        {/* Head-to-Head Centered Clash Arena */}
        <div
          className="clash"
          data-verdict={verdict}
          data-ended={ended ? ended.tone : undefined}
          data-preview-block={previewBlocks || undefined}
        >
          {/* Left: Enemy Strike Plate */}
          <div className="clash__side clash__side--enemy">
            <span className="clash__banner">ENEMY STRIKE</span>
            <div className="clash__inputs">
              <label
                className="clash__field clash__field--roll"
                data-filled={incoming.roll !== '' || (ended?.roll ?? null) !== null || undefined}
              >
                <span className="cap">To Hit</span>
                <input
                  className="clash__num"
                  inputMode="numeric"
                  placeholder={ended?.roll != null ? String(ended.roll) : 'd20'}
                  data-hotkey="d"
                  data-printed={ended?.roll != null || undefined}
                  aria-label="The attack roll against you"
                  value={incoming.roll}
                  onKeyDown={onKey}
                  onChange={(e) => setIncoming({ roll: e.target.value.replace(/\D/g, '').slice(0, 2) })}
                />
                <Key>D</Key>
              </label>

              <label
                className="clash__field clash__field--dmg"
                data-filled={incoming.damage !== '' || (ended?.damage ?? null) !== null || undefined}
              >
                <span className="cap">Damage</span>
                <input
                  className="clash__num"
                  inputMode="numeric"
                  placeholder={ended?.damage != null ? String(ended.damage) : '0'}
                  data-incoming-damage
                  data-printed={ended?.damage != null || undefined}
                  aria-label="The damage of the attack"
                  value={incoming.damage}
                  onKeyDown={onKey}
                  onChange={(e) => setIncoming({ damage: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                />
              </label>
            </div>
          </div>

          {/* Center: Dynamic VS / HITS / DEFLECTED Spark */}
          <div className="clash__spark" data-verdict={verdict}>
            <span className="clash__vs-badge">
              {previewBlocks
                ? 'DEFLECTED!'
                : verdict === 'hit'
                  ? 'HITS!'
                  : verdict === 'miss'
                    ? 'MISSES!'
                    : 'VS'}
            </span>
            {bestDeflect && !previewBlocks && (
              <small className="clash__tip">
                {bestDeflect.name} → {bestDeflect.note} blocks!
              </small>
            )}
          </div>

          {/* Right: Heroic 3-Plate Cobalt AC Shield */}
          <div className="clash__side clash__side--hero" data-stage-dock>
            <span className="clash__banner">YOUR GUARD</span>
            <div className="clash__shield" data-boosted={previewAc !== null || live.shieldUp || undefined}>
              <svg viewBox="-6 -4 108 118" aria-hidden="true">
                <path className="clash__shield-fill" d={SHIELD_PATH} />
                <path className="clash__shield-rim" d={SHIELD_PATH} fill="none" />
              </svg>
              <div className="clash__shield-val">
                <small>AC</small>
                <b>{previewAc ?? ac}</b>
                {previewAc !== null && <em>+{previewAc - ac}</em>}
              </div>
            </div>
          </div>

          {ended && ended.roll != null && (
            <b key={ended.n} className="inc__stamp" data-tone={ended.tone} data-long={ended.stamp.length > 8 || undefined}>
              {ended.stamp}
            </b>
          )}
        </div>

        {/* Response Plates directly below Clash */}
        <div className="arena__foot clash__foot">
          {def.verdict === 'miss' ? (
            <p className="ev__why">
              <span data-tone="good">Clean miss against AC {ac}. Zero damage taken.</span>
            </p>
          ) : answers.length === 0 && !none ? (
            <>
              {ended && (
                <p className="ev__end" data-tone={ended.tone}>
                  {ended.roll == null && <b>{ended.stamp}</b>}
                  <span>{ended.text}</span>
                </p>
              )}
              {rider && rest && (
                <p className="ev__rider">
                  <span>
                    <b>{view.attacks.find((a) => a.id === rider.attackId)?.name ?? 'A follow-up'}</b> is armed on your target. {rider.label}:
                  </span>
                  <button
                    type="button"
                    className="go go--rider"
                    data-territory="offence"
                    aria-keyshortcuts="R"
                    onClick={(e) => {
                      setRollOriginFromEl(e.currentTarget, rider.riderId);
                      act.rollRider(rider.attackId, rider.riderId);
                      setRider(null);
                    }}
                  >
                    <b>Roll {rider.dice}</b>
                    <Key>R</Key>
                  </button>
                </p>
              )}
              {!ended && !rider && (
                <p className="ev__wait">
                  <b>{rest ? 'Enter the enemy roll when attacked.' : 'Type the enemy attack roll and damage above.'}</b>
                  <span>
                    {spent
                      ? 'Your reaction is spent until your next turn.'
                      : 'Reactions surge automatically in your hand and below with live block previews.'}
                  </span>
                </p>
              )}
            </>
          ) : (
            <div
              className="ev__answers"
              role="group"
              aria-label="How to answer it"
              style={{ ['--n' as string]: answers.length + (none && none.outcome.kind === 'take' ? 1 : 0) }}
            >
              {answers.map((o) => {
                const row = view.reactions.find((x) => x.id === o.id);
                const sources = bySourceCost(
                  (row?.sources ?? [])
                    .filter((s) => !s.caveat && !s.blockedBy)
                    .map((s) => ({
                      id: s.id,
                      kind: (s.kind === 'slot' ? 'slot' : 'ring') as 'slot' | 'ring',
                      label: s.label,
                      left: sourceCount(o.id, s.id),
                    })),
                );
                const off = spent || !!o.unavailable;
                return (
                  <span
                    key={o.id}
                    className="answer"
                    data-territory="defence"
                    data-best={o.best || undefined}
                    data-out={o.outcome.kind}
                    data-off={off || undefined}
                    onPointerEnter={() => {
                      if (off) return;
                      if (o.id === 'shield') {
                        act.setPreview({ kind: 'reaction', reactionId: o.id, sourceId: sources[0]?.id ?? 'slot' });
                      } else if (o.outcome.kind === 'take' && o.outcome.amount > 0) {
                        act.setPreview({ kind: 'hp', value: Math.max(0, live.hp + live.tempHp - o.outcome.amount) });
                      }
                    }}
                    onPointerLeave={() => act.setPreview(null)}
                  >
                    <span className="answer__words">
                      <small>{o.name}</small>
                      <b>
                        {off
                          ? (o.unavailable ?? 'Reaction used')
                          : o.outcome.kind === 'take'
                            ? `Take ${o.outcome.amount}`
                            : `${o.note} · ${o.outcome.kind === 'miss' ? 'BLOCKS!' : 'still hits'}`}
                      </b>
                    </span>
                    <span className="answer__pay">
                      {sources.length > 0 ? (
                        sources.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="answer__go"
                            data-territory="arcane"
                            disabled={off || s.left <= 0}
                            onClick={() => resolve(o.id, s.id)}
                            aria-label={`${o.name} from ${s.label.toLowerCase()}: ${s.left} left. ${answerWords(o)}`}
                          >
                            {s.label} <i>{s.left}</i>
                          </button>
                        ))
                      ) : (
                        <button
                          type="button"
                          className="answer__go"
                          disabled={off}
                          onClick={() => resolve(o.id)}
                          aria-label={`${o.name}: use your reaction. ${answerWords(o)}`}
                        >
                          Reaction
                        </button>
                      )}
                    </span>
                  </span>
                );
              })}
              {none && none.outcome.kind === 'take' && (
                <button
                  type="button"
                  className="answer answer--take go--take"
                  data-territory="offence"
                  aria-keyshortcuts="Enter"
                  onPointerEnter={() => {
                    if (none.outcome.kind === 'take' && none.outcome.amount > 0) {
                      act.setPreview({ kind: 'hp', value: Math.max(0, live.hp + live.tempHp - none.outcome.amount) });
                    }
                  }}
                  onPointerLeave={() => act.setPreview(null)}
                  onClick={() => resolve('none')}
                >
                  <span className="answer__words">
                    <small>{none.note}</small>
                    <b>Take {none.outcome.amount}</b>
                  </span>
                  <Key>Enter</Key>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
