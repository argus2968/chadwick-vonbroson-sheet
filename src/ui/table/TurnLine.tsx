/**
 * The line for the DM, as a receipt tape under the stage. On his turn it holds what the turn has so
 * far, one entry per thing that happened, the newest at its end; End turn joins them into one line
 * and copies it. Off his turn, and after End turn, it is the exact text a paste gives and whether
 * it is on the clipboard. Copy (M) takes the newest line mid-turn, for asking the DM a question.
 * At rest it is one line; under the pointer or the keyboard it opens to all of it.
 */
import { usePlay } from '../view/PlayContext';
import { Icon } from '../icons';
import { Key } from '../primitives/kit';
import { RuleNote } from '../play/combat/RuleNote';
import { useTable } from './store';

export function TurnLine() {
  const { live, act, dmText } = usePlay();
  const rolling = useTable((s) => s.rolling);
  // while the dice are still landing the newest entry is not printed: the line never tells the total first
  const lines = rolling && live.turn.lines.length > 0 ? [...live.turn.lines.slice(0, -1), 'Rolling…'] : live.turn.lines;
  const turn = live.tab === 'combat' && lines.length > 0;
  const copied = dmText !== '' && live.copiedText === dmText;
  const text = rolling ? 'Rolling…' : dmText || (live.tab === 'combat' ? 'What you do this turn is written here. End turn copies it as one line.' : 'What you roll is written here for the DM.');
  return (
    <section className="tline" data-copied={copied} data-turn={turn || undefined} data-short={(!turn && text.length < 90) || undefined} data-empty={dmText === '' && !turn} aria-label="For the DM" tabIndex={0}>
      <span className="tline__lab">For the DM</span>
      <div className="tline__body">
        {turn ? (
          <ol className="tline__turn" aria-label="This turn so far">
            {lines.map((l, i) => (
              <li key={i} data-last={i === lines.length - 1 || undefined}>
                {l}
              </li>
            ))}
          </ol>
        ) : (
          <pre className="tline__text" aria-label="The text a paste gives">
            {text}
          </pre>
        )}
      </div>
      <span className="tline__state" role="status">
        {turn ? `${lines.length} this turn` : dmText === '' ? '' : copied ? 'On the clipboard' : 'Not copied'}
      </span>
      <button type="button" className="tline__copy" data-done={copied} disabled={dmText === ''} aria-keyshortcuts="M" aria-label={copied ? 'Copied for the DM. Copy again' : 'Copy the newest line for the DM'} onClick={() => void act.copyLastRoll()}>
        <Icon name={copied ? 'check' : 'copy'} size={12} />
        {copied ? 'Copied' : 'Copy'}
        <Key>M</Key>
      </button>
      <RuleNote />
    </section>
  );
}
