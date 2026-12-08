/**
 * SheetCodex: Unified Character Sheet Codex (Panel C & quick-pin Sheet).
 * Ends the buried split between "Reference Sheet" and "Classic sheet":
 * - Live Sheet & Skills: Abilities, Saving Throws, Passives, all 18 clickable Skills, Mount,
 *   Items at Hand & Features Index (stays live & interactive whether full-stage or pinned open!).
 * - Classic Print & Export: 4-page WotC-style print sheet, AI-DM Markdown, JSON & Portable HTML.
 */
import { useState } from 'react';
import { Icon } from '../icons';
import { Reference } from '../play/Side';
import { sfx } from '../seams/sound';
import { ClassicPanel } from './ClassicPanel';

type SheetMode = 'live' | 'classic';

export function SheetCodex() {
  const [mode, setMode] = useState<SheetMode>('live');

  return (
    <div className="sheet-codex" data-mode={mode}>
      <div className="sheet-codex__bar" role="tablist" aria-label="Character sheet views">
        <button
          type="button"
          role="tab"
          className="sheet-codex__tab"
          aria-selected={mode === 'live'}
          onClick={() => {
            sfx('scroll', 0, 0.72);
            setMode('live');
          }}
        >
          <Icon name="scroll" size={13} />
          <span>Live Skills &amp; Stats</span>
        </button>
        <button
          type="button"
          role="tab"
          className="sheet-codex__tab"
          aria-selected={mode === 'classic'}
          onClick={() => {
            sfx('scroll', 0, 0.72);
            setMode('classic');
          }}
        >
          <Icon name="book" size={13} />
          <span>Classic Print &amp; Export</span>
        </button>
      </div>

      <div className="sheet-codex__body">
        {mode === 'live' ? (
          <div className="sheet-codex__live">
            <Reference foot />
          </div>
        ) : (
          <ClassicPanel />
        )}
      </div>
    </div>
  );
}
