/**
 * TurnChronicle: First-Class AI-DM Turn Bridge replacing the truncated 1-line receipt tape.
 * - Compact footer pill shows live action chips (or "Ready · Round N") with zero awkward clipping.
 * - Clicking opens the AI-DM Dispatch Popover with the full untruncated turn transcript,
 *   optional 1-line flavor/narration note, 1-click Copy Turn [M], and 1-click Copy Full
 *   AI-DM State Snapshot (HP, Temp, AC, Conc, Spell Slots, Conditions, Active Riders, Foe Tally).
 */
import { useRef, useState } from 'react';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { sfx } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import { RuleNote } from '../play/combat/RuleNote';
import { useTable } from '../table/store';
import { useDismissable } from './primitives';

async function copyClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function TurnChronicle() {
  const { view, live, act, ac, dmText, cloakSuppressedBy } = usePlay();
  const rolling = useTable((s) => s.rolling);
  const round = useTable((s) => s.round);
  const foes = useTable((s) => s.foes);
  const rider = useTable((s) => s.rider);

  const [open, setOpen] = useState(false);
  const [flavor, setFlavor] = useState('');
  const [snapCopied, setSnapCopied] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useDismissable(hostRef, open, () => setOpen(false));

  const lines = rolling && live.turn.lines.length > 0 ? [...live.turn.lines.slice(0, -1), 'Rolling…'] : live.turn.lines;
  const hasTurn = live.tab === 'combat' && lines.length > 0;
  const copied = dmText !== '' && live.copiedText === dmText;

  const buildTurnPayload = () => {
    const base = hasTurn ? lines.join(' | ') : dmText || `Round ${round} · No rolls yet.`;
    const note = flavor.trim();
    return note ? `${note}\n${base}` : base;
  };

  const buildFullSnapshot = () => {
    const turnBody = buildTurnPayload();
    const hpPart = `${live.hp}/${view.vitals.hpMax}${live.tempHp > 0 ? ` (+${live.tempHp} temp)` : ''}`;
    const acTags: string[] = [];
    if (live.shieldUp) acTags.push(`Shield +${view.vitals.shieldSpellBonus}`);
    if (live.cover > 0) acTags.push(`Cover +${live.cover}`);
    if (live.cloakOn && !live.atZero && !cloakSuppressedBy) acTags.push('Cloak ON');
    const acPart = `${ac}${acTags.length ? ` (${acTags.join(', ')})` : ''}`;

    const concName = live.concentration
      ? (view.vitals.concentrationOptions.find((o) => o.id === live.concentration)?.name ??
        (view.spells ?? []).find((s) => s.id === live.concentration)?.name ??
        'Active')
      : 'None';

    const poolSummary = view.pools
      .filter((p) => p.kind === 'slots' || p.kind === 'storage' || p.max <= 5)
      .slice(0, 6)
      .map((p) => `${p.name} ${live.pools[p.id] ?? 0}/${p.max}`)
      .join(' · ');

    const activeConds = [
      ...view.states.conditions.filter((d) => live.conditions.includes(d.id)).map((d) => d.name),
      ...view.states.self.filter((d) => live.states.includes(d.id)).map((d) => d.short ?? d.name),
    ];

    const foeSummary = foes
      .filter((f) => f.damageDealt > 0 || f.defeated || foes.length > 1)
      .map((f) => `${f.name}: ${f.defeated ? 'DOWN' : `${f.damageDealt} dmg`}`)
      .join(', ');

    const meta: string[] = [
      `[${view.identity.name} · R${round}] HP ${hpPart} | AC ${acPart} | Conc: ${concName}`,
    ];
    if (poolSummary) meta.push(`Pools: ${poolSummary}`);
    if (activeConds.length > 0) meta.push(`States: ${activeConds.join(', ')}`);
    if (rider) meta.push(`Armed Rider: ${rider.label} (${rider.dice})`);
    if (foeSummary) meta.push(`Foes: ${foeSummary}`);

    return `${turnBody}\n${meta.join('\n')}`;
  };

  const handleCopyFull = async () => {
    sfx('click');
    const text = buildFullSnapshot();
    await copyClipboard(text);
    setSnapCopied(true);
    window.setTimeout(() => setSnapCopied(false), 1800);
  };

  const handleCopyTurn = async () => {
    sfx('click');
    if (flavor.trim()) {
      await copyClipboard(buildTurnPayload());
      setSnapCopied(true);
      window.setTimeout(() => setSnapCopied(false), 1400);
    } else {
      await act.copyLastRoll();
    }
  };

  return (
    <section
      ref={hostRef}
      className="tline tchron"
      data-copied={copied || snapCopied}
      data-turn={hasTurn || undefined}
      data-open={open || undefined}
      aria-label="For the DM turn chronicle"
    >
      <button
        type="button"
        className="tchron__trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          sfx('click');
          setOpen((v) => !v);
        }}
      >
        <span className="tline__lab">For the DM</span>
        <div className="tchron__chips">
          {hasTurn ? (
            lines.slice(-3).map((l, i) => (
              <span key={i} className="tchron__chip" data-last={i === Math.min(lines.length, 3) - 1 || undefined}>
                {l}
              </span>
            ))
          ) : rolling ? (
            <span className="tchron__placeholder">Rolling…</span>
          ) : dmText ? (
            <span className="tchron__chip" data-last="true">
              {dmText}
            </span>
          ) : (
            <span className="tchron__placeholder">
              {live.tab === 'combat'
                ? `Round ${round} · Ready for AI-DM dispatch (click for state snapshot)`
                : 'Rolls appear here — click to expand AI-DM dispatch'}
            </span>
          )}
        </div>
        <span className="tline__state" role="status">
          {snapCopied
            ? 'Snapshot copied'
            : hasTurn
              ? `${lines.length} ${lines.length === 1 ? 'beat' : 'beats'}`
              : copied
                ? 'Copied'
                : 'Expand'}
        </span>
      </button>

      <button
        type="button"
        className="tline__copy"
        data-done={copied || snapCopied}
        disabled={dmText === '' && !hasTurn}
        aria-keyshortcuts="M"
        aria-label={copied ? 'Copied for the DM. Copy again' : 'Copy latest roll or turn for the DM'}
        onClick={() => void act.copyLastRoll()}
      >
        <Icon name={copied ? 'check' : 'copy'} size={12} />
        {copied ? 'Copied' : 'Copy'}
        <Key>M</Key>
      </button>

      <RuleNote />

      {open && (
        <div className="tchron__pop" role="dialog" aria-label="AI-DM turn receipt and state snapshot">
          <header className="tchron__pop-head">
            <span>AI-DM Dispatch · Round {round}</span>
            <button type="button" className="hud-gear__close" aria-label="Close AI-DM dispatch" onClick={() => setOpen(false)}>
              ×
            </button>
          </header>

          <pre className="tchron__preview">{buildFullSnapshot()}</pre>

          <label className="tchron__note">
            <span>Optional flavor / narration line</span>
            <input
              type="text"
              placeholder="e.g. Vaults behind the pillar and lunges for the flank…"
              value={flavor}
              onChange={(e) => setFlavor(e.target.value)}
            />
          </label>

          <div className="tchron__actions">
            <button type="button" className="tchron__btn" onClick={() => void handleCopyTurn()}>
              <Icon name="copy" size={12} />
              <span>Copy Turn</span>
              <Key>M</Key>
            </button>
            <button type="button" className="tchron__btn tchron__btn--full" onClick={() => void handleCopyFull()}>
              <Icon name={snapCopied ? 'check' : 'copy'} size={12} />
              <span>{snapCopied ? 'Full State Copied!' : 'Copy Turn + Full State Snapshot'}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
