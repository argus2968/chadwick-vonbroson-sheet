/**
 * QuickHeroSwitcher: Instant 1-click Hero Switcher popover mounted directly in the Arena HUD.
 * Shows active hero mini-portrait + live roster list (HP/AC/Lv) + direct links to Guided Builder,
 * Quick/Freeform Builder, Hero Vault, and Start Menu — plus Alt+[ / Alt+] party cycling hotkeys!
 */
import { useEffect, useRef, useState } from 'react';
import { derivedOf } from '../../export/derived';
import { useRoster } from '../../store/roster';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import { ClassCrestSvg } from './ClassCrests';
import { defaultPortraitFor } from './defaultPortraits';
import { resetArenaTable } from './HeroesVaultModal';
import { useModals } from './modals';
import { useGameNav } from './navigation';

function monogramOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'H';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function QuickHeroSwitcher() {
  const { act, view } = usePlay();
  const entries = useRoster((s) => s.entries);
  const activeId = useRoster((s) => s.activeId);
  const hydrate = useRoster((s) => s.hydrate);
  const syncActive = useRoster((s) => s.syncActive);
  const switchTo = useRoster((s) => s.switchTo);
  const openHeroes = useModals((s) => s.openHeroes);
  const goBuilder = useGameNav((s) => s.goBuilder);
  const goStart = useGameNav((s) => s.goStart);
  const openLevelUp = useGameNav((s) => s.openLevelUp);

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (entries.length === 0) hydrate();
  }, [entries.length, hydrate]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    syncActive();
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Fast Alt+[ / Alt+] instant party cycling right inside the Arena
  useEffect(() => {
    const onCycle = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== '[' && e.key !== ']') return;
      const list = useRoster.getState().entries;
      if (list.length < 2) return;
      e.preventDefault();
      const idx = list.findIndex((x) => x.id === useRoster.getState().activeId);
      const step = e.key === ']' ? 1 : -1;
      const next = list[(Math.max(0, idx) + step + list.length) % list.length];
      if (!next) return;
      sfx('click');
      useRoster.getState().switchTo(next.id);
      resetArenaTable(act.dismissRoll);
    };
    window.addEventListener('keydown', onCycle);
    return () => window.removeEventListener('keydown', onCycle);
  }, [act.dismissRoll]);

  const activeEntry = entries.find((e) => e.id === activeId);
  const activeChar = activeEntry?.character;
  const activePortrait =
    activeChar?.identity.portrait && activeChar.identity.portrait.startsWith('data:image/')
      ? activeChar.identity.portrait
      : defaultPortraitFor(view.identity.name);
  const activeClassId = activeChar?.classes?.[0]?.id ?? 'fighter';

  const pickHero = (id: string) => {
    sfx('click');
    if (id !== activeId) {
      switchTo(id);
      resetArenaTable(act.dismissRoll);
    }
    setOpen(false);
  };

  return (
    <div className="qswitch" ref={rootRef} data-open={open || undefined}>
      <button
        type="button"
        className="qswitch__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Quick switch hero (${view.identity.name}, ${entries.length} in roster)`}
        title="Quick Switch Hero (Alt+[ / Alt+] to cycle party)"
        onClick={() => {
          sfx('click');
          setOpen((v) => !v);
        }}
      >
        <span className="qswitch__ava" aria-hidden="true">
          {activePortrait ? (
            <img src={activePortrait} alt="" />
          ) : (
            <ClassCrestSvg classId={activeClassId} monogram={monogramOf(view.identity.name)} size={28} />
          )}
        </span>
        <span className="qswitch__meta">
          <small className="qswitch__tag">PARTY · {entries.length}</small>
          <span className="qswitch__arrow">
            Switch <Icon name="chevron-down" size={11} />
          </span>
        </span>
      </button>

      {open && (
        <div className="qswitch__pop" role="menu" aria-label="Quick character switcher">
          <header className="qswitch__head">
            <div>
              <span className="qswitch__eyebrow">Quick Switch Roster</span>
              <small>Click any hero to swap instantly · Alt+[ / ] cycles</small>
            </div>
            <div className="qswitch__head-acts">
              <button
                type="button"
                className="qswitch__lvup"
                title="Edit or Respec active hero in the Character Studio"
                onClick={() => {
                  sfx('click');
                  setOpen(false);
                  useGameNav.getState().goEditHero(activeId, 'freeform');
                }}
              >
                <Icon name="feather" size={11} />
                <span>Respec</span>
              </button>
              <button
                type="button"
                className="qswitch__lvup"
                disabled={view.identity.level >= 20}
                onClick={() => {
                  sfx('click');
                  setOpen(false);
                  openLevelUp();
                }}
              >
                <Icon name="spark" size={11} />
                <span>Level Up</span>
              </button>
            </div>
          </header>

          <ul className="qswitch__list">
            {entries.map((entry) => {
              const isActive = entry.id === activeId;
              const ch = entry.character;
              const d = derivedOf(ch);
              const hpPct = Math.max(0, Math.min(100, Math.round((ch.vitals.hp / Math.max(1, d.hp.max)) * 100)));
              const img =
                ch.identity.portrait && ch.identity.portrait.startsWith('data:image/')
                  ? ch.identity.portrait
                  : defaultPortraitFor(ch.identity.name);
              const clsId = ch.classes?.[0]?.id ?? 'fighter';

              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    className="qswitch__row"
                    data-active={isActive || undefined}
                    onClick={() => pickHero(entry.id)}
                  >
                    <span className="qswitch__row-ava" aria-hidden="true">
                      {img ? (
                        <img src={img} alt="" />
                      ) : (
                        <ClassCrestSvg classId={clsId} monogram={monogramOf(ch.identity.name)} size={36} />
                      )}
                    </span>
                    <span className="qswitch__row-body">
                      <span className="qswitch__row-top">
                        <b>{ch.identity.name}</b>
                        {isActive && <em className="qswitch__pill">ACTIVE</em>}
                      </span>
                      <small className="qswitch__row-sub">{entry.summary}</small>
                      <span className="qswitch__row-bar" aria-hidden="true">
                        <i style={{ width: `${hpPct}%` }} />
                      </span>
                    </span>
                    <span className="qswitch__row-nums">
                      <b>
                        {ch.vitals.hp}/{d.hp.max}
                      </b>
                      <small>AC {d.ac.total.total}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <footer className="qswitch__foot">
            <button
              type="button"
              className="qswitch__act qswitch__act--primary"
              onClick={() => {
                sfx('click');
                setOpen(false);
                goBuilder('guided');
              }}
            >
              <Icon name="plus" size={12} />
              <span>Guided Builder</span>
            </button>
            <button
              type="button"
              className="qswitch__act"
              onClick={() => {
                sfx('click');
                setOpen(false);
                goBuilder('freeform');
              }}
            >
              <Icon name="bolt" size={12} />
              <span>Quick Build</span>
            </button>
            <button
              type="button"
              className="qswitch__act"
              onClick={() => {
                sfx('click');
                setOpen(false);
                openHeroes('vault');
              }}
            >
              <Icon name="shield" size={12} />
              <span>Vault</span>
            </button>
            <button
              type="button"
              className="qswitch__act"
              onClick={() => {
                sfx('click');
                setOpen(false);
                goStart();
              }}
            >
              <Icon name="flag" size={12} />
              <span>Title Menu</span>
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
