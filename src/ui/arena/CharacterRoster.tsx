/**
 * CharacterRoster: Multi-Character Switcher & Universal 5e Character Forge inside System Deck.
 * Powered directly by `createBlankCharacter()`, `CLASS_CATALOG`, and `UNIVERSAL_PRESETS` from srd5e.ts.
 */
import { useEffect, useState } from 'react';
import { CLASS_CATALOG } from '../../model/catalog/classes';
import { UNIVERSAL_PRESETS } from '../../model/catalog/srd5e';
import { useRoster } from '../../store/roster';
import { sfx } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import { playAdapter } from '../view/adapter';
import { NO_TARGET } from '../view/adapter/ui';
import { useTable } from '../table/store';

export function CharacterRoster({ onSwitched }: { onSwitched(): void }) {
  const { act } = usePlay();
  const entries = useRoster((s) => s.entries);
  const activeId = useRoster((s) => s.activeId);
  const hydrate = useRoster((s) => s.hydrate);
  const switchTo = useRoster((s) => s.switchTo);
  const createAndSwitch = useRoster((s) => s.createAndSwitch);
  const remove = useRoster((s) => s.remove);

  const [forgeOpen, setForgeOpen] = useState(false);
  const [name, setName] = useState('');
  const [className, setClassName] = useState('Wizard');
  const [level, setLevel] = useState(5);
  const [race, setRace] = useState('Elf');

  useEffect(() => {
    if (entries.length === 0) hydrate();
  }, [entries.length, hydrate]);

  const resetTable = () => {
    const t = useTable.getState();
    t.clearStage();
    t.resetFoes();
    t.setIncoming({ roll: '', damage: '' });
    t.setRider(null);
    t.setTurnFlavor('');
    playAdapter().ui.setState({
      lastRoll: null,
      lastAttack: null,
      engineRoll: null,
      engineSpec: null,
      engineDamage: null,
      dmLines: [],
      turnLog: [],
      turnChain: null,
      phase: 'mine',
      target: { ...NO_TARGET },
      verdicts: {},
      copiedSeq: null,
      copiedText: null,
      ended: null,
      refusal: null,
      warnings: [],
    });
    act.dismissRoll();
    onSwitched();
  };

  const handleForge = (e: React.FormEvent) => {
    e.preventDefault();
    sfx('click');
    createAndSwitch({
      name: name.trim() || `${race} ${className}`,
      className,
      level,
      race: race.trim() || 'Human',
      abilities:
        className === 'Wizard' || className === 'Artificer'
          ? { STR: 8, DEX: 14, CON: 14, INT: 18, WIS: 12, CHA: 10 }
          : className === 'Cleric' || className === 'Druid' || className === 'Ranger'
            ? { STR: 12, DEX: 14, CON: 14, INT: 10, WIS: 18, CHA: 10 }
            : className === 'Warlock' || className === 'Sorcerer' || className === 'Bard'
              ? { STR: 8, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 18 }
              : className === 'Rogue' || className === 'Monk'
                ? { STR: 10, DEX: 18, CON: 14, INT: 12, WIS: 14, CHA: 10 }
                : { STR: 18, DEX: 12, CON: 16, INT: 10, WIS: 12, CHA: 14 },
    });
    setName('');
    setForgeOpen(false);
    resetTable();
  };

  return (
    <div className="sysmenu__sec sysmenu__roster">
      <div className="sysmenu__row-head">
        <span className="sysmenu__cap">Characters</span>
        <button
          type="button"
          className="sysmenu__mini"
          aria-expanded={forgeOpen}
          onClick={() => {
            sfx('click');
            setForgeOpen((v) => !v);
          }}
        >
          {forgeOpen ? 'Close' : '+ New 5e Hero'}
        </button>
      </div>

      <ul className="roster__list">
        {entries.map((entry) => {
          const active = entry.id === activeId;
          return (
            <li key={entry.id} className="roster__item" data-active={active || undefined}>
              <button
                type="button"
                className="roster__pick"
                aria-pressed={active}
                onClick={() => {
                  sfx('click');
                  switchTo(entry.id);
                  resetTable();
                }}
              >
                <b>{entry.name}</b>
                <small>{entry.summary}</small>
              </button>
              {entry.id !== 'primary' && (
                <button
                  type="button"
                  className="roster__rm"
                  aria-label={`Remove ${entry.name}`}
                  onClick={() => {
                    sfx('click');
                    remove(entry.id);
                    resetTable();
                  }}
                >
                  ×
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {forgeOpen && (
        <div className="forge">
          <div className="forge__presets">
            {UNIVERSAL_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className="forge__preset"
                onClick={() => {
                  sfx('click');
                  createAndSwitch(p);
                  setForgeOpen(false);
                  resetTable();
                }}
              >
                <b>{p.name}</b>
                <small>
                  Lv {p.level} {p.className}
                </small>
              </button>
            ))}
          </div>

          <form className="forge__form" onSubmit={handleForge}>
            <input
              type="text"
              className="forge__in"
              placeholder="Character name…"
              aria-label="New character name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="forge__pair">
              <select
                className="forge__sel"
                aria-label="Class"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
              >
                {CLASS_CATALOG.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                className="forge__lv"
                aria-label="Level"
                min={1}
                max={20}
                value={level}
                onChange={(e) => setLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
              />
            </div>
            <div className="forge__pair">
              <input
                type="text"
                className="forge__in"
                placeholder="Race"
                aria-label="Race"
                value={race}
                onChange={(e) => setRace(e.target.value)}
              />
              <button type="submit" className="forge__go">
                Forge
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
