/**
 * PartyXpManager: Tabletop Management Dashboard mounted inside CampaignPanel.
 *   1. Live XP & Milestone Progression Tracker (+100/+500/+1000/custom XP award + Ready to Level Up CTA!)
 *   2. Full Saved Party Roster Overview (every hero's HP/AC/Init/Passive Perc/Spell DC + 1-click Switch + Party Long Rest!)
 */
import { useState } from 'react';
import { nextLevelXp, parseXpFromLabel, xpForLevel } from '../../model/catalog/builder5e';
import { derivedOf } from '../../export/derived';
import { useRoster } from '../../store/roster';
import { useSheet } from '../../store/store';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { usePlay } from '../view/PlayContext';
import { ClassCrestSvg } from '../arena/ClassCrests';
import { defaultPortraitFor } from '../arena/defaultPortraits';
import { resetArenaTable } from '../arena/HeroesVaultModal';
import { useGameNav } from '../arena/navigation';

export function PartyXpManager() {
  const { act } = usePlay();
  const character = useSheet((s) => s.character);
  const entries = useRoster((s) => s.entries);
  const activeId = useRoster((s) => s.activeId);
  const switchTo = useRoster((s) => s.switchTo);
  const openLevelUp = useGameNav((s) => s.openLevelUp);
  const goBuilder = useGameNav((s) => s.goBuilder);

  const [awardInput, setAwardInput] = useState('500');
  const [note, setNote] = useState<string | null>(null);

  const curXp = parseXpFromLabel(character.identity.experienceLabel, character.level);
  const floorXp = xpForLevel(character.level);
  const nextXp = nextLevelXp(character.level);
  const readyToLevel = nextXp !== null && curXp >= nextXp;
  const pct =
    nextXp === null
      ? 100
      : Math.max(0, Math.min(100, Math.round(((curXp - floorXp) / Math.max(1, nextXp - floorXp)) * 100)));

  const awardXp = (delta: number) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    sfx('coin');
    const next = Math.max(0, curXp + Math.round(delta));
    act.command('updateIdentity', {
      patch: { experienceLabel: `${next.toLocaleString()} XP · Lv ${character.level}` },
    });
    setNote(`Awarded ${delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()} XP (${next.toLocaleString()} total).`);
    window.setTimeout(() => setNote(null), 3200);
  };

  return (
    <section className="pmgr" aria-label="XP Progression and Party Management">
      {/* XP & Milestone Progression Bar */}
      <div className="pmgr__box">
        <header className="pmgr__head">
          <div>
            <span className="cb-eyebrow">ADVANCEMENT &amp; XP TRACKER</span>
            <h3>
              Level {character.level} · {curXp.toLocaleString()} XP
              {nextXp !== null ? ` / ${nextXp.toLocaleString()} XP` : ' (MAX)'}
            </h3>
          </div>
          <button
            type="button"
            className="cb-btn cb-btn--primary"
            data-ready={readyToLevel || undefined}
            disabled={character.level >= 20}
            onClick={() => {
              sfx('click');
              openLevelUp();
            }}
          >
            <Icon name="spark" size={13} />
            <span>{readyToLevel ? 'Level Up Ready! Open Wizard →' : 'Guided Level Up (+1)'}</span>
          </button>
        </header>

        <div className="pmgr__bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${pct}%` }} data-ready={readyToLevel || undefined} />
        </div>

        <div className="pmgr__xp-ctrls">
          {[100, 300, 500, 1000].map((amt) => (
            <button key={amt} type="button" className="cb-mini" onClick={() => awardXp(amt)}>
              +{amt} XP
            </button>
          ))}
          <div className="pmgr__custom-xp">
            <input
              type="number"
              aria-label="Custom XP award amount"
              value={awardInput}
              onChange={(e) => setAwardInput(e.target.value)}
            />
            <button type="button" className="cb-mini cb-mini--go" onClick={() => awardXp(Number(awardInput) || 0)}>
              Award XP
            </button>
          </div>
          {note && <span className="pmgr__note">{note}</span>}
        </div>
      </div>

      {/* Saved Party Roster Overview */}
      <div className="pmgr__box">
        <header className="pmgr__head">
          <div>
            <span className="cb-eyebrow">PARTY ROSTER OVERVIEW ({entries.length} SAVED)</span>
            <h3>Active Party &amp; Quick Switch</h3>
          </div>
          <div className="cb-inline-acts">
            <button
              type="button"
              className="cb-mini cb-mini--go"
              onClick={() => {
                sfx('click');
                act.closePanel();
                goBuilder('guided');
              }}
            >
              + New Hero
            </button>
          </div>
        </header>

        <div className="pmgr__party">
          {entries.map((entry) => {
            const isActive = entry.id === activeId;
            const ch = entry.character;
            const d = derivedOf(ch);
            const perc = d.skills.perception?.bonus.total ?? 0;
            const img =
              ch.identity.portrait && ch.identity.portrait.startsWith('data:image/')
                ? ch.identity.portrait
                : defaultPortraitFor(ch.identity.name);
            const clsId = ch.classes?.[0]?.id ?? 'fighter';
            const hpPct = Math.max(0, Math.min(100, Math.round((ch.vitals.hp / Math.max(1, d.hp.max)) * 100)));

            return (
              <div key={entry.id} className="pmgr__hero" data-active={isActive || undefined}>
                <span className="pmgr__ava" aria-hidden="true">
                  {img ? <img src={img} alt="" /> : <ClassCrestSvg classId={clsId} size={38} />}
                </span>
                <div className="pmgr__hero-info">
                  <b>
                    {ch.identity.name} {isActive && <em>ACTIVE</em>}
                  </b>
                  <small>{entry.summary}</small>
                  <span className="pmgr__mini-hp" aria-hidden="true">
                    <i style={{ width: `${hpPct}%` }} />
                  </span>
                </div>
                <div className="pmgr__hero-stats">
                  <span>
                    <small>HP</small>
                    <b>
                      {ch.vitals.hp}/{d.hp.max}
                    </b>
                  </span>
                  <span>
                    <small>AC</small>
                    <b>{d.ac.total.total}</b>
                  </span>
                  <span>
                    <small>PP</small>
                    <b>{10 + perc}</b>
                  </span>
                  <span>
                    <small>INIT</small>
                    <b>{d.initiative.bonus.total >= 0 ? `+${d.initiative.bonus.total}` : d.initiative.bonus.total}</b>
                  </span>
                </div>
                <button
                  type="button"
                  className={isActive ? 'cb-mini' : 'cb-mini cb-mini--go'}
                  disabled={isActive}
                  onClick={() => {
                    sfx('click');
                    switchTo(entry.id);
                    resetArenaTable(act.dismissRoll);
                  }}
                >
                  {isActive ? 'Playing' : 'Switch'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
