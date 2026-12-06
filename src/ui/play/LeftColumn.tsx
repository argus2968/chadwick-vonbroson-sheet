import { usePlay } from '../view/PlayContext';
import { Pool } from '../primitives/Dice';
import { Section } from '../primitives/Section';
import { signed } from '../session/dice';
import { useRoll } from './RollDisc';

/**
 * The reference side of the sheet, set like a timetable: abilities with their saves, passive
 * scores and senses, and all skills. It never changes place. Every number rolls.
 */
export function LeftColumn() {
  const { view, outlook, preview } = usePlay();
  const roll = useRoll();
  return (
    <aside className="col col--left" aria-label="Abilities, saves and skills">
      <Section label="Abilities" meta={`Proficiency ${signed(view.vitals.proficiencyBonus)}`}>
        <table className="abil">
          <thead>
            <tr>
              <th />
              <th>Score</th>
              <th>Check</th>
              <th>Save</th>
            </tr>
          </thead>
          <tbody>
            {view.abilities.map((a) => {
              const save = view.saves.find((s) => s.key === a.key);
              const co = outlook(a.roll);
              const cw = preview.outlook(a.roll);
              const so = save ? outlook(save.roll) : null;
              const sw = save ? preview.outlook(save.roll) : null;
              return (
                <tr key={a.key}>
                  <th scope="row" title={a.name}>
                    {a.key}
                  </th>
                  <td className="abil__score">{a.score}</td>
                  <td>
                    <button type="button" className="abil__roll" data-mode={co.mode} data-would={cw?.mode} aria-label={`${a.name} check, ${signed(a.roll.bonus)}`} title={`${a.name} check ${signed(a.roll.bonus)} (modifier ${signed(a.mod)})`} onClick={(e) => roll(a.roll, e.currentTarget)}>
                      <span className="num">{signed(a.roll.bonus)}</span>
                      {(cw ?? co).pool > 1 && <Pool outlook={cw ?? co} />}
                    </button>
                  </td>
                  <td>
                    {save && so && (
                      <button type="button" className="abil__roll abil__roll--save" data-mode={so.mode} data-would={sw?.mode} aria-label={`${save.name} save, ${signed(save.roll.bonus)}${save.proficient ? ', proficient' : ''}`} onClick={(e) => roll(save.roll, e.currentTarget)}>
                        <i className="rank" data-rank={save.proficient ? 1 : 0} />
                        <span className="num">{signed(save.roll.bonus)}</span>
                        {(sw ?? so).pool > 1 && <Pool outlook={sw ?? so} />}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul className="notes">
          {view.saveNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </Section>

      <Section label="Passive and senses">
        <dl className="lrows">
          {view.vitals.passives.map((p) => (
            <div key={p.label} className="lrow">
              <dt>Passive {p.label}</dt>
              <i className="lead" />
              <dd>{p.value}</dd>
            </div>
          ))}
          {view.vitals.senses.map((s) => (
            <div key={s.name} className="lrow">
              <dt>
                {s.name} <small>{s.source}</small>
              </dt>
              <i className="lead" />
              <dd>{s.range}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section label="Skills" meta={<span className="legend"><i className="rank" data-rank="1" /> proficient <i className="rank" data-rank="2" /> expertise</span>}>
        <div className="skills">
          {view.skills.map((s) => {
            const o = outlook(s.roll);
            const w = preview.outlook(s.roll);
            const shown = w ?? o;
            return (
              <button key={s.name} type="button" className="lrow lrow--roll" data-mode={o.mode} data-would={w?.mode} title={s.use} aria-label={`${s.name}, ${signed(s.roll.bonus)}`} onClick={(e) => roll(s.roll, e.currentTarget)}>
                <i className="rank" data-rank={s.rank} />
                <span className="lrow__name">{s.name}</span>
                <span className="lrow__key">{s.ability}</span>
                <i className="lead" />
                {shown.pool > 1 && <Pool outlook={shown} />}
                <span className="lrow__val">{signed(s.roll.bonus)}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section label="Tools">
        <div className="skills">
          {view.tools.map((t) => (
            <button key={t.name} type="button" className="lrow lrow--roll" aria-label={`${t.name}, ${signed(t.roll.bonus)}`} onClick={(e) => roll(t.roll, e.currentTarget)}>
              <i className="rank" data-rank={1} />
              <span className="lrow__name">{t.name}</span>
              <span className="lrow__key lrow__key--note">{t.note}</span>
              <i className="lead" />
              <span className="lrow__val">{signed(t.roll.bonus)}</span>
            </button>
          ))}
        </div>
      </Section>
    </aside>
  );
}
