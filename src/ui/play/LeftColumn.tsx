import { usePlay } from '../view/PlayContext';
import { Pool } from '../primitives/Dice';
import { Section } from '../primitives/Section';
import { signed } from '../session/dice';

/** The classic sheet's left side: abilities, saves, skills, passives, tools. Always visible; every row rolls. */
export function LeftColumn() {
  const { view, act, outlook } = usePlay();
  return (
    <aside className="col col--left" aria-label="Abilities, saves and skills">
      <Section label="Abilities" meta={`Proficiency ${signed(view.vitals.proficiencyBonus)}`}>
        <div className="abils">
          {view.abilities.map((a) => (
            <button key={a.key} type="button" className="abil roll" onClick={() => act.roll(a.roll)} title={`${a.name} check ${signed(a.roll.bonus)}`}>
              <span className="caps abil__key">{a.key}</span>
              <span className="num abil__mod">{signed(a.mod)}</span>
              <span className="abil__score">{a.score}</span>
            </button>
          ))}
        </div>
      </Section>

      <Section label="Passive">
        <div className="passives">
          {view.vitals.passives.map((p) => (
            <div key={p.label} className="passive">
              <span className="num passive__num">{p.value}</span>
              <span className="caps">{p.label}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section label="Saving throws">
        <div className="saves">
          {view.saves.map((s) => (
            <button key={s.key} type="button" className="row roll" onClick={() => act.roll(s.roll)}>
              <i className="rank" data-rank={s.proficient ? 1 : 0} aria-label={s.proficient ? 'Proficient' : 'Not proficient'} />
              <span className="row__bonus">{signed(s.roll.bonus)}</span>
              <span className="row__name">{s.name}</span>
            </button>
          ))}
        </div>
        <ul className="notes">
          {view.saveNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </Section>

      <Section label="Skills">
        <div className="skills">
          {view.skills.map((s) => {
            const o = outlook(s.roll);
            return (
              <button key={s.name} type="button" className="row roll" onClick={() => act.roll(s.roll)} title={s.use}>
                <i className="rank" data-rank={s.rank} aria-label={s.rank === 2 ? 'Expertise' : s.rank === 1 ? 'Proficient' : 'Not proficient'} />
                <span className="row__bonus">{signed(s.roll.bonus)}</span>
                <span className="row__name">{s.name}</span>
                {o.pool > 1 && <Pool outlook={o} showLabel={false} />}
                <span className="row__key">{s.ability}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section label="Tools">
        <div className="skills">
          {view.tools.map((t) => (
            <button key={t.name} type="button" className="row roll" onClick={() => act.roll(t.roll)}>
              <i className="rank" data-rank={1} aria-label="Proficient" />
              <span className="row__bonus">{signed(t.roll.bonus)}</span>
              <span className="row__name">{t.name}</span>
              <span className="row__key row__key--note">{t.note}</span>
            </button>
          ))}
        </div>
      </Section>
    </aside>
  );
}
