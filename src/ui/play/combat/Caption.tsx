/**
 * The line for the DM, as the caption box of the outcome: the exact text a paste gives, always in
 * the same place under the sun and the dice, whole (the box keeps the rows of an ordinary exchange
 * and grows for a longer one; nothing is cut or scrolled away). It says whether that text is on the
 * clipboard now, carries the Copy key, and the switch that copies every line as it is written.
 *
 * The ledger is what the strip shows while no roll is on it: the last things that happened.
 */
import { usePlay } from '../../view/PlayContext';
import { Icon } from '../../icons';
import { Key } from '../../primitives/kit';
import { RuleNote } from './RuleNote';

export function Caption() {
  const { live, act, dmText } = usePlay();
  const copied = dmText !== '' && live.copiedText === dmText;
  return (
    <section className="caption" data-copied={copied} data-empty={dmText === ''} aria-label="For the DM">
      <header className="caption__head">
        <span className="caption__lab">For the DM</span>
        <span className="caption__state" role="status">
          {dmText === '' ? 'Nothing to send yet' : copied ? 'On the clipboard' : 'Not on the clipboard'}
        </span>
        <button type="button" className="caption__auto" aria-pressed={live.autoCopy} aria-label={`Copy each line for the DM as it is written: ${live.autoCopy ? 'on' : 'off'}`} onClick={act.toggleAutoCopy}>
          <i aria-hidden="true" />
          Auto-copy {live.autoCopy ? 'on' : 'off'}
        </button>
        <button type="button" className="caption__copy" data-done={copied} disabled={dmText === ''} aria-keyshortcuts="M" aria-label={copied ? 'Copied for the DM. Copy again' : 'Copy for the DM'} onClick={() => void act.copyLastRoll()}>
          <Icon name={copied ? 'check' : 'copy'} size={12} />
          {copied ? 'Copied' : 'Copy'}
          <Key>M</Key>
        </button>
      </header>
      {/* never cut and never scrolled: the box keeps the rows of a whole exchange and grows past them.
          A bent rule is said on a line of its own inside the box, over nothing: the rows the box keeps
          usually hold it, so nothing moves */}
      <div className="caption__body">
        <RuleNote />
        <pre className="caption__text" aria-label="The text a paste gives">
          {dmText || 'Roll, cast, take damage: the line to paste to the DM is written here.'}
        </pre>
      </div>
    </section>
  );
}

/** The last things that happened, newest first: what the strip shows at rest. */
export function Ledger() {
  const { live } = usePlay();
  const lines = live.log.slice(0, 3);
  return (
    <div className="ledger">
      <span className="ledger__lab">
        Last
        {live.undoDepth > 0 && (
          <>
            <Key>Z</Key> <small>takes the newest back</small>
          </>
        )}
      </span>
      {lines.length === 0 ? (
        <p className="ledger__none">Nothing yet. Roll a row with its key, or loose dice from the pad.</p>
      ) : (
        <ol className="ledger__list" aria-label="Last changes">
          {lines.map((l) => (
            <li key={l.seq} data-tone={l.tone}>
              {l.text}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
