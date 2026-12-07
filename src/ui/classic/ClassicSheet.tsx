/**
 * The classic character sheet: four US Letter pages in the familiar official layout, rendered
 * from the Character and its Derived numbers. On screen it is a live preview; in print it is the
 * only thing on the page (src/styles/print.css).
 *
 *   Page 1  core: identity, abilities, saves, skills, AC / initiative / speed, hit points, hit dice,
 *           death saves, attacks, proficiencies, personality, features in brief
 *   Page 2  features and traits in full, limited uses, defences, the mount
 *   Page 3  spellcasting: cantrips and spells by level, slots, stored spells, items that cast
 *   Page 4  details, equipment by location with weights, coins and load, campaign, notes, level plan
 *
 * Nothing here knows a particular character: lists are as long as the data, and every page
 * shrinks its type until its content fits (useFitPages), so print always gives exactly four pages.
 */
import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ABILITIES, SKILLS } from '../../model/catalog/rules';
import { slotLevelOfPool } from '../../engine/derive';
import { campaignLabel, trackerOf } from '../../engine/panels';
import type { Derived } from '../../engine/types';
import type { Character, Feature, ProfRank, Spell } from '../../model/types';
import {
  COST_LABEL,
  SOURCE_KIND_LABEL,
  SOURCE_KIND_ORDER,
  coinsText,
  capitalize,
  diceText,
  effectsSummary,
  groupItems,
  humanize,
  lb,
  plain,
  rechargeLabel,
  signed,
  sourceText,
  thousands,
  whereLabel,
} from '../../export/text';
import '../../styles/print.css';

export const PAGE_COUNT = 4;
/** Smallest type scale a page may shrink to before it reports that it overflows. */
export const MIN_FIT = 0.62;
/** Largest type scale: a page with room to spare prints a little larger. */
export const MAX_FIT = 1.16;

// ---------------------------------------------------------------------------------------------
// small printed parts
// ---------------------------------------------------------------------------------------------

function Box({ label, className, children, big }: { label: string; className?: string; children: ReactNode; big?: boolean }) {
  return (
    <section className={`cs-box${big ? ' cs-box--big' : ''}${className ? ` ${className}` : ''}`}>
      <div className="cs-box__body">{children}</div>
      <h3 className="cs-box__label">{label}</h3>
    </section>
  );
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="cs-field">
      <div className="cs-field__v">{value || ' '}</div>
      <div className="cs-field__l">{label}</div>
    </div>
  );
}

function Dot({ rank }: { rank: ProfRank | boolean }) {
  const r = rank === true ? 1 : rank === false ? 0 : rank;
  return <i className="cs-dot" data-rank={r} aria-label={r === 2 ? 'expertise' : r === 1 ? 'proficient' : 'not proficient'} />;
}

function Pips({ n, filled }: { n: number; filled: number }) {
  if (n > 24) return <span className="cs-mono">{filled} / {n}</span>;
  return (
    <span className="cs-pips">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} data-on={i < filled} />
      ))}
    </span>
  );
}

function Lines({ text, min = 0 }: { text: string; min?: number }) {
  const t = text.trim();
  return <div className="cs-lines" style={{ minHeight: `${min}em` }}>{t ? t : ' '}</div>;
}

const spellLevelName = (lv: number) => (lv === 0 ? 'Cantrips' : `Level ${lv}`);

function featureText(f: Feature, full: boolean): string {
  const detail = plain(f.detail);
  if (!full) return f.brief || detail;
  if (!detail) return f.brief;
  return detail.toLowerCase().includes(f.brief.toLowerCase().slice(0, 24)) ? detail : `${f.brief} ${detail}`.trim();
}

// ---------------------------------------------------------------------------------------------
// pages
// ---------------------------------------------------------------------------------------------

function Header({ c, d }: { c: Character; d: Derived }) {
  const id = c.identity;
  return (
    <header className="cs-head">
      <div className="cs-head__name">
        <div className="cs-head__nv">{id.name}</div>
        <div className="cs-field__l">Character name</div>
      </div>
      <div className="cs-head__grid">
        <Field label="Class & level" value={`${id.classLabel} (${d.level})`} />
        <Field label="Background" value={id.background} />
        <Field label="Player name" value={id.player} />
        <Field label="Race" value={id.race} />
        <Field label="Alignment" value={id.alignment} />
        <Field label="Experience" value={id.experienceLabel} />
      </div>
    </header>
  );
}

function PageCore({ c, d }: { c: Character; d: Derived }) {
  const p = c.proficiencies;
  const v = c.vitals;
  const otherProfs = [
    p.armor.length ? `Armor: ${p.armor.join(', ')}` : '',
    p.weapons.length ? `Weapons: ${p.weapons.join(', ')}` : '',
    p.tools.length ? `Tools: ${p.tools.map((t) => t.name + (t.rank === 2 ? ' (expertise)' : '')).join(', ')}` : '',
    p.tranceTools.some(Boolean) ? `Today's trance tools: ${p.tranceTools.filter(Boolean).join(', ')}` : '',
    p.languages.length ? `Languages: ${p.languages.join(', ')}` : '',
  ].filter(Boolean);
  const skillOrder = SKILLS.map((s) => d.skills[s.key]).filter(Boolean);
  return (
    <>
      <Header c={c} d={d} />
      <div className="cs-cols cs-cols--core">
        {/* column 1: abilities, saves, skills */}
        <div className="cs-col" data-fit>
          <div className="cs-core1">
            <div className="cs-abilities">
              {ABILITIES.map((a) => (
                <div key={a.key} className="cs-ab">
                  <div className="cs-ab__l">{a.name}</div>
                  <div className="cs-ab__m">{signed(d.abilities[a.key].mod)}</div>
                  <div className="cs-ab__s">{d.abilities[a.key].score}</div>
                </div>
              ))}
            </div>
            <div className="cs-core1__right">
              <div className="cs-pill">
                <span className="cs-pill__v">{v.inspiration ? '●' : ' '}</span>
                <span className="cs-pill__l">Inspiration</span>
              </div>
              <div className="cs-pill">
                <span className="cs-pill__v">{signed(d.proficiencyBonus)}</span>
                <span className="cs-pill__l">Proficiency bonus</span>
              </div>
              <Box label="Saving throws">
                <ul className="cs-list">
                  {ABILITIES.map((a) => {
                    const s = d.saves[a.key];
                    return (
                      <li key={a.key}>
                        <Dot rank={s.proficient} />
                        <b className="cs-mono">{signed(s.bonus.total)}</b> {a.name}
                      </li>
                    );
                  })}
                </ul>
              </Box>
              <Box label="Skills">
                <ul className="cs-list">
                  {skillOrder.map((s) => (
                    <li key={s.skill}>
                      <Dot rank={s.rank} />
                      <b className="cs-mono">{signed(s.bonus.total)}</b> {s.name} <small>({s.ability})</small>
                      {s.roll.mode === 'advantage' && <small className="cs-adv"> adv</small>}
                    </li>
                  ))}
                </ul>
              </Box>
            </div>
          </div>
          <div className="cs-pill cs-pill--wide">
            <span className="cs-pill__v">{d.passives.perception.total}</span>
            <span className="cs-pill__l">Passive Wisdom (Perception)</span>
          </div>
          <div className="cs-pill cs-pill--wide">
            <span className="cs-pill__v">{d.passives.insight.total}</span>
            <span className="cs-pill__l">Passive Insight</span>
            <span className="cs-pill__v">{d.passives.investigation.total}</span>
            <span className="cs-pill__l">Passive Investigation</span>
          </div>
          <Box label="Other proficiencies & languages" className="cs-grow">
            <div className="cs-prose">
              {otherProfs.map((t) => (
                <p key={t}>{t}</p>
              ))}
              {d.tools.length > 0 && (
                <p>
                  Tool checks:{' '}
                  {d.tools.map((t, i) => (
                    <Fragment key={t.id}>
                      {i > 0 && ', '}
                      {t.name} <b className="cs-mono">{signed(t.bonus.total)}</b>
                    </Fragment>
                  ))}
                </p>
              )}
            </div>
          </Box>
        </div>

        {/* column 2: defence, vitals, attacks */}
        <div className="cs-col" data-fit>
          <div className="cs-trio">
            <div className="cs-shield">
              <div className="cs-shield__v">{d.ac.total.total}</div>
              <div className="cs-shield__l">Armor class</div>
            </div>
            <div className="cs-sq">
              <div className="cs-sq__v">{signed(d.initiative.bonus.total)}</div>
              <div className="cs-sq__l">Initiative</div>
            </div>
            <div className="cs-sq">
              <div className="cs-sq__v cs-sq__v--text">{d.movement.text}</div>
              <div className="cs-sq__l">Speed</div>
            </div>
          </div>
          <p className="cs-note">AC: {d.ac.formula} · {d.ac.withShieldSpell} with the Shield spell</p>
          <section className="cs-box cs-hp">
            <div className="cs-hp__max">
              Hit point maximum <b className="cs-mono">{d.hp.effectiveMax}</b>
              {d.hp.effectiveMax !== d.hp.max && <small> (of {d.hp.max})</small>}
            </div>
            <div className="cs-hp__cur">{v.hp}</div>
            <h3 className="cs-box__label">Current hit points</h3>
          </section>
          <section className="cs-box cs-hp cs-hp--temp">
            <div className="cs-hp__cur">{v.temp || ' '}</div>
            <h3 className="cs-box__label">Temporary hit points</h3>
          </section>
          <div className="cs-pair">
            <Box label="Hit dice">
              <div className="cs-small">Total {d.hitDice.totalText}</div>
              <div className="cs-mid cs-mono">{d.hitDice.currentText}</div>
            </Box>
            <Box label="Death saves">
              <div className="cs-ds">
                <span>Successes</span> <Pips n={3} filled={v.deathSaves.successes} />
              </div>
              <div className="cs-ds">
                <span>Failures</span> <Pips n={3} filled={v.deathSaves.failures} />
              </div>
            </Box>
          </div>
          <Box label="Attacks & spellcasting" className="cs-grow">
            <table className="cs-table cs-attacks">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Atk bonus</th>
                  <th>Damage / type</th>
                </tr>
              </thead>
              <tbody>
                {d.attacks.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.name}
                      {a.cost !== 'action' && <small> · {COST_LABEL[a.cost]}</small>}
                    </td>
                    <td className="cs-mono">{a.toHit ? signed(a.toHit.total) : a.saveDc != null ? `DC ${a.saveDc}` : a.hitLabel}</td>
                    <td className="cs-mono">{a.damageLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.sneakAttack.dice > 0 && (
              <p className="cs-note">
                Sneak Attack {d.sneakAttack.dice}d6 (avg {d.sneakAttack.average}), once per turn.
              </p>
            )}
            <p className="cs-note">
              Spell save DC {d.spellcasting.saveDc.total} · spell attack {signed(d.spellcasting.attackBonus.total)} · {d.spellcasting.ability}
            </p>
            {c.campaign.combatNotes.trim() && <Lines text={c.campaign.combatNotes} />}
          </Box>
        </div>

        {/* column 3: personality, features */}
        <div className="cs-col" data-fit>
          <div className="cs-traits">
            <Box label="Personality traits">
              <Lines text={c.identity.roleplay.personality} min={2.4} />
            </Box>
            <Box label="Ideals">
              <Lines text={c.identity.roleplay.ideals} min={2.4} />
            </Box>
            <Box label="Bonds">
              <Lines text={c.identity.roleplay.bonds} min={2.4} />
            </Box>
            <Box label="Flaws">
              <Lines text={c.identity.roleplay.flaws} min={2.4} />
            </Box>
          </div>
          <Box label="Features & traits" className="cs-grow">
            <FeatureList c={c} full={false} />
          </Box>
        </div>
      </div>
    </>
  );
}

function FeatureList({ c, full }: { c: Character; full: boolean }) {
  return (
    <div className="cs-features">
      {SOURCE_KIND_ORDER.map((kind) => {
        const list = c.features.filter((f) => f.source.kind === kind);
        if (!list.length) return null;
        return (
          <div key={kind} className="cs-fgroup">
            <h4 className="cs-sub">{SOURCE_KIND_LABEL[kind]}</h4>
            {list.map((f) => (
              <p key={f.id} className="cs-feat">
                <b>{f.name}</b>
                <small> {sourceText(f.source)}</small>
                {'. '}
                {featureText(f, full)}
                {full && effectsSummary(f.effects, c) && <span className="cs-fx"> [{effectsSummary(f.effects, c)}]</span>}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function PageFeatures({ c, d }: { c: Character; d: Derived }) {
  const m = c.mount;
  return (
    <>
      <div className="cs-strip">
        <span className="cs-strip__name">{c.identity.name}</span>
        <span>Features, traits and limited uses</span>
      </div>
      <div className="cs-cols cs-cols--wide">
        <div className="cs-col" data-fit>
          <Box label="Features & traits, in full" className="cs-grow">
            <FeatureList c={c} full />
          </Box>
        </div>
        <div className="cs-col" data-fit>
          <Box label="Limited uses">
            <table className="cs-table">
              <tbody>
                {d.resources.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>
                      <Pips n={r.max} filled={r.cur} />
                    </td>
                    <td className="cs-small">{rechargeLabel(r.recharge)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
          <Box label="Defences & senses">
            <div className="cs-prose">
              <p>
                <b>Resistances:</b>{' '}
                {d.resistances.length ? d.resistances.map((r) => (r.damage === 'all' ? 'all damage' : capitalize(r.damage)) + (r.temporary ? ' (temporary)' : '')).join(', ') : 'none'}
              </p>
              <p>
                <b>Senses:</b> {d.senses.length ? d.senses.map((s) => `${capitalize(s.sense)} ${s.range} ft`).join(', ') : 'none'}
              </p>
              <p>
                <b>Concentration save:</b> {signed(d.concentrationSave.bonus.total)}
                {d.concentrationSave.roll.mode === 'advantage' ? ' with advantage' : ''} · <b>Death saves:</b> {signed(d.deathSave.bonus.total)}
              </p>
              <p>
                <b>Attunement:</b> {d.attunement.count} / {d.attunement.limit}
                {d.attunement.itemIds.length ? `: ${d.attunement.itemIds.map((iid) => c.items.find((i) => i.id === iid)?.name ?? iid).join(', ')}` : ''}
              </p>
              {d.active.length > 0 && (
                <p>
                  <b>Active now:</b> {d.active.map((a) => a.label).join(', ')}
                </p>
              )}
            </div>
          </Box>
          {m && d.mount && (
            <Box label={m.name}>
              <div className="cs-statblock">
                <p className="cs-small">
                  {m.size} {m.creatureType} · {m.source}
                </p>
                <div className="cs-stats">
                  <span>
                    <b>AC</b> {d.mount.ac}
                  </span>
                  <span>
                    <b>HP</b> {d.mount.hp} / {d.mount.maxHp}
                  </span>
                  <span>
                    <b>Speed</b> {m.speed.walk} ft, fly {m.speed.fly} ft
                  </span>
                </div>
                <p>
                  <b>{m.attack.name}.</b> {signed(m.attack.toHit)} to hit, {diceText(m.attack.damage, m.attack.flat)} {m.attack.damageType}.
                </p>
                {Object.keys(m.saves).length > 0 && (
                  <p>
                    <b>Saves</b>{' '}
                    {Object.entries(m.saves)
                      .map(([k, val]) => `${k} ${signed(val ?? 0)}`)
                      .join(', ')}
                  </p>
                )}
                {m.telepathy && (
                  <p>
                    <b>Telepathy</b> {m.telepathy}
                  </p>
                )}
                {m.sharedSpells.length > 0 && (
                  <p>
                    <b>Shares</b> {m.sharedSpells.map((sid) => c.spells.find((s) => s.id === sid)?.name ?? humanize(sid)).join(', ')}
                  </p>
                )}
              </div>
            </Box>
          )}
          {c.campaign.rulings.length > 0 && (
            <Box label="DM rulings to check" className="cs-grow">
              <ul className="cs-bullets">
                {c.campaign.rulings.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </Box>
          )}
        </div>
      </div>
    </>
  );
}

function SpellRow({ s, d }: { s: Spell; d: Derived }) {
  const cast = d.casting.find((x) => x.spell === s.id);
  const sources = (cast?.sources ?? []).filter((x) => x.kind !== 'at-will');
  return (
    <li className="cs-spell">
      <i className="cs-dot" data-rank={s.known ? 1 : 0} />
      <div>
        <b>{s.name}</b>
        {s.concentration && <small className="cs-tag">C</small>}
        <span className="cs-small"> {s.meta ?? ''}</span>
        {s.brief && <div className="cs-small">{plain(s.brief)}</div>}
        {sources.length > 0 && (
          <div className="cs-small">
            From: {sources.map((x) => `${x.label} (${x.available})${x.components === 'none' ? ', 0 V/S/M' : ''}`).join(' · ')}
          </div>
        )}
      </div>
    </li>
  );
}

function PageSpells({ c, d }: { c: Character; d: Derived }) {
  const known = c.spells.filter((s) => s.known);
  const viaItems = c.spells.filter((s) => !s.known);
  const levels = [...new Set(known.map((s) => s.level))].sort((a, b) => a - b);
  const slotIds = new Set(d.casting.flatMap((x) => x.sources.filter((s) => s.kind === 'slot').map((s) => s.id ?? '')));
  const slots = d.resources.filter((r) => slotIds.has(r.id) || slotLevelOfPool(r) != null);
  const ringItem = d.ring ? c.items.find((i) => i.id === d.ring!.itemId) : null;
  const castingItems = c.items.filter((i) => i.qty > 0 && i.effects.some((e) => e.type === 'cast'));
  return (
    <>
      <div className="cs-spellhead">
        <Field label="Spellcasting" value={c.identity.spellcastingLabel || c.identity.classLabel} />
        <div className="cs-spellhead__stats">
          <div className="cs-sq">
            <div className="cs-sq__v">{d.spellcasting.ability}</div>
            <div className="cs-sq__l">Ability</div>
          </div>
          <div className="cs-sq">
            <div className="cs-sq__v">{d.spellcasting.saveDc.total}</div>
            <div className="cs-sq__l">Spell save DC</div>
          </div>
          <div className="cs-sq">
            <div className="cs-sq__v">{signed(d.spellcasting.attackBonus.total)}</div>
            <div className="cs-sq__l">Spell attack</div>
          </div>
        </div>
      </div>
      <div className="cs-cols cs-cols--two">
        <div className="cs-col" data-fit>
          {levels.length === 0 && <Box label="Spells">No spells known.</Box>}
          {levels.map((lv) => {
            const slotPools = slots.filter((r) => slotLevelOfPool(r) === lv);
            return (
              <Box key={lv} label={spellLevelName(lv)}>
                {slotPools.length > 0 && (
                  <div className="cs-slots">
                    {slotPools.map((r) => (
                      <span key={r.id}>
                        {r.name} <Pips n={r.max} filled={r.cur} />
                      </span>
                    ))}
                  </div>
                )}
                <ul className="cs-spells">
                  {known
                    .filter((s) => s.level === lv)
                    .map((s) => (
                      <SpellRow key={s.id} s={s} d={d} />
                    ))}
                </ul>
              </Box>
            );
          })}
        </div>
        <div className="cs-col" data-fit>
          {d.ring && (
            <Box label={ringItem?.name ?? 'Stored spells'}>
              <div className="cs-slots">
                Spell levels stored <Pips n={d.ring.capacity} filled={d.ring.levelsStored} />
              </div>
              <ul className="cs-bullets">
                {d.ring.spells.map((s) => (
                  <li key={s.spell}>
                    {s.name} (level {s.level}){s.count > 1 ? ` × ${s.count}` : ''}
                  </li>
                ))}
              </ul>
              <p className="cs-small">Spells cast from it need no verbal, somatic or material components.</p>
              {ringItem?.storage?.note && <p className="cs-small">{ringItem.storage.note}</p>}
            </Box>
          )}
          {castingItems.length > 0 && (
            <Box label="Items that cast spells">
              <table className="cs-table">
                <tbody>
                  {castingItems.map((i) => (
                    <tr key={i.id}>
                      <td>
                        {i.qty > 1 ? `${i.qty} × ` : ''}
                        {i.name}
                      </td>
                      <td className="cs-small">{effectsSummary(i.effects.filter((e) => e.type === 'cast'), c)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Box>
          )}
          {viaItems.length > 0 && (
            <Box label="Spells reached only through items">
              <ul className="cs-spells">
                {viaItems.map((s) => (
                  <SpellRow key={s.id} s={s} d={d} />
                ))}
              </ul>
            </Box>
          )}
          <Box label="Spell notes" className="cs-grow">
            <Lines text="" min={3} />
          </Box>
        </div>
      </div>
    </>
  );
}

function PageGear({ c, d }: { c: Character; d: Derived }) {
  const det = c.identity.details;
  const groups = groupItems(c);
  const cp = c.campaign;
  return (
    <>
      <div className="cs-details">
        <div className="cs-head__name">
          <div className="cs-head__nv">{c.identity.name}</div>
          <div className="cs-field__l">Character name</div>
        </div>
        <div className="cs-head__grid">
          <Field label="Age" value={det.age} />
          <Field label="Height" value={det.height} />
          <Field label="Weight" value={d.load.weightText} />
          <Field label="Eyes" value={det.eyes} />
          <Field label="Skin" value={det.skin} />
          <Field label="Hair" value={det.hair} />
        </div>
      </div>
      <div className="cs-cols cs-cols--two">
        <div className="cs-col" data-fit>
          <Box label="Equipment" className="cs-grow">
            <div className="cs-loadline">
              Carried <b className="cs-mono">{lb(d.load.carried)}</b> / {lb(d.load.capacity)} lb
              {!d.load.withinCapacity && <b> · over capacity</b>}
              {d.load.containers.map((b) => (
                <span key={b.id}>
                  {' '}
                  · {b.name} {lb(b.contents)} / {lb(b.capacity)} lb
                </span>
              ))}
            </div>
            {groups.map((g) => (
              <div key={g.key} className="cs-igroup">
                <h4 className="cs-sub">{g.label}</h4>
                <table className="cs-table cs-items">
                  <tbody>
                    {g.items.map((i) => (
                      <tr key={i.id}>
                        <td className="cs-mono cs-qty">{i.qty}</td>
                        <td>
                          {i.name}
                          {g.kind === 'slot' && <small> · {whereLabel(c, i.loc)}</small>}
                          {i.attunement?.attuned && <small className="cs-tag">A</small>}
                        </td>
                        <td className="cs-mono cs-wt">{i.weight == null ? '?' : lb(i.weight * i.qty)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            <p className="cs-small">Weights in lb. ? = no source states a weight. A = attuned.</p>
          </Box>
        </div>
        <div className="cs-col" data-fit>
          <Box label="Coins">
            <div className="cs-coins">
              {['cp', 'sp', 'ep', 'gp', 'pp'].map((den) => {
                const item = c.items.find((i) => i.coin?.denomination === den);
                return (
                  <div key={den} className="cs-coin">
                    <span className="cs-coin__l">{den.toUpperCase()}</span>
                    <span className="cs-coin__v">{item ? thousands(item.qty) : 0}</span>
                  </div>
                );
              })}
            </div>
            <p className="cs-small">
              {coinsText(c)} · {thousands(d.load.totalGp)} gp in all · {lb(d.load.coinWeight)} lb
            </p>
          </Box>
          {(cp.acqRole || cp.acqHq || cp.rodSegments.length > 0) && (
            <Box label="Campaign">
              <div className="cs-prose">
                {(cp.acqRole || cp.acqHq) && (
                  <p>
                    <b>{campaignLabel(cp, 'franchise')}:</b> {cp.acqRole}
                    {cp.acqHq ? ` · ${cp.acqHq}` : ''}
                  </p>
                )}
                {cp.rodSegments.length > 0 && trackerOf(cp) && (
                  <div className="cs-rod">
                    <b>{trackerOf(cp)!.title}</b>
                    <span className="cs-rod__segs">
                      {cp.rodSegments.map((sv, i) => (
                        <i key={i} data-state={sv} title={`${trackerOf(cp)!.segments[i] ?? i + 1}: ${sv === 2 ? 'secured' : sv === 1 ? 'located' : 'unfound'}`}>
                          {i + 1}
                        </i>
                      ))}
                    </span>
                    <small>empty unfound · half located · full secured</small>
                  </div>
                )}
              </div>
            </Box>
          )}
          {c.progression.length > 0 && (
            <Box label="Level plan">
              <table className="cs-table cs-plan">
                <tbody>
                  {c.progression.map((r) => (
                    <tr key={r.level} data-now={r.level === d.level}>
                      <td className="cs-mono">{r.level}</td>
                      <td>{r.classLabel}</td>
                      <td className="cs-mono">{r.hp} HP</td>
                      <td className="cs-mono">{r.sneakDice ? `${r.sneakDice}d6` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Box>
          )}
          <Box label="Notes" className="cs-grow">
            {[cp.sessionNotes, cp.ledger, ...cp.journal.map((j) => `${j.title}: ${j.text}`), ...c.migrationNotes].filter((t) => t.trim()).length ? (
              <div className="cs-prose">
                {[cp.sessionNotes, cp.ledger, ...cp.journal.map((j) => `${j.title}: ${j.text}`), ...c.migrationNotes]
                  .filter((t) => t.trim())
                  .map((t, i) => (
                    <Lines key={i} text={t} />
                  ))}
              </div>
            ) : (
              <Lines text="" min={4} />
            )}
          </Box>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// fitting
// ---------------------------------------------------------------------------------------------

/**
 * Shrinks each page's type (CSS variable --fit) until nothing on it overflows, down to MIN_FIT.
 * Runs on the DOM directly after every render, so it works on screen, offscreen and in print.
 * Pages that still overflow at MIN_FIT get data-overflow="true" (the export check reports them).
 */
function useFitPages(root: React.RefObject<HTMLElement | null>, deps: unknown[]) {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => {
      for (const page of el.querySelectorAll<HTMLElement>('.cs-page')) {
        let scale = MAX_FIT;
        page.style.setProperty('--fit', String(scale));
        const overflowing = () => {
          const inner = page.querySelector<HTMLElement>('.cs-page__inner');
          if (inner && inner.scrollHeight > inner.clientHeight + 1) return true;
          for (const col of page.querySelectorAll<HTMLElement>('[data-fit]')) if (col.scrollHeight > col.clientHeight + 1) return true;
          return false;
        };
        while (overflowing() && scale > MIN_FIT) {
          scale = Math.round((scale - 0.03) * 100) / 100;
          page.style.setProperty('--fit', String(scale));
        }
        page.dataset.fit = String(scale);
        page.dataset.overflow = String(overflowing());
      }
    };
    fit();
    // web fonts change line lengths: fit again once they are in
    let alive = true;
    document.fonts?.ready.then(() => alive && fit());
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// ---------------------------------------------------------------------------------------------

export interface ClassicSheetProps {
  character: Character;
  derived: Derived;
  className?: string;
}

export function ClassicSheet({ character, derived, className }: ClassicSheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  useFitPages(ref, [character, derived]);
  const pages: [string, ReactNode][] = [
    ['core', <PageCore c={character} d={derived} />],
    ['features', <PageFeatures c={character} d={derived} />],
    ['spells', <PageSpells c={character} d={derived} />],
    ['gear', <PageGear c={character} d={derived} />],
  ];
  return (
    <div ref={ref} className={`cs-sheet${className ? ` ${className}` : ''}`}>
      {pages.map(([key, body], i) => (
        <article key={key} className="cs-page" data-page={key} aria-label={`Page ${i + 1} of ${PAGE_COUNT}`}>
          <div className="cs-page__inner">{body}</div>
          <footer className="cs-page__foot">
            <span>{character.identity.name}</span>
            <span>
              Page {i + 1} of {PAGE_COUNT}
            </span>
          </footer>
        </article>
      ))}
    </div>
  );
}
