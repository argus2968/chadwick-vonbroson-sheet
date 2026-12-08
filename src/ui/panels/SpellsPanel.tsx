/**
 * Panel S: every spell he can cast and every source it can come from.
 *
 *   - the head: spell save DC, spell attack, the slots (pips), concentration (what he holds, drop).
 *   - one card per spell, grouped by level: school, casting time, components, concentration, what
 *     it does in plain words, and one Cast key per source (a slot, the spell-storing item, a scroll,
 *     a tattoo or other item, at will). Each key says what it will spend before it is pressed.
 *     A cantrip with an attack row rolls that row onto the outcome strip.
 *   - the spell-storing item as an object: its levels as a ring of segments, what each holds, cast
 *     one, load one (from a slot or not), refill, and what a rest does to it.
 *   - spell scrolls: cast one, scribe one.
 *   - casting with a weapon and a shield: each spell's components and what covers them, worked out
 *     from the record (War Caster, a named material, an item that casts with no components).
 *   - add, edit and delete a spell.
 * Nothing names a character: every list comes from the view and the store.
 */
import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { usePlay } from '../view/PlayContext';
import type { SpellView } from '../view/types';
import { Btn, Pips } from '../primitives/kit';
import { Term } from '../primitives/Tooltip';
import { Mark } from '../seams/marks';
import { territoryOf, type Territory } from '../theme/territory';
import { AddButton, DeleteButton, EditButton, NumberField, RecordForm, SPELL_FIELDS, ToggleField, type FieldSpec } from '../edit';
import type { Character, Spell, SpellSchool } from '../../model/types';
import { RuleStrip, Section, newId, plainWords, useCharacter, useTombs, RECHARGE_WORDS } from './isf/shared';
import { SpellCatalogDrawer } from './SpellCatalogDrawer';
import { coinTotals } from './isf/items';
import { CONCENTRATION_ROLL_RULES } from '../../engine/rolls/registry';
import { rulingsOf } from '../../engine/rulings';

const SCHOOLS: SpellSchool[] = ['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation'];
const ordinal = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
const LEVEL_WORDS = (n: number) => (n === 0 ? 'Cantrips' : `${ordinal(n)} level`);
const TIME_WORDS: Record<string, string> = { action: '1 action', bonus: '1 bonus action', reaction: '1 reaction', free: 'Free', long: 'Longer than an action', none: 'Not stated' };

export const spellTerritory = (s: Pick<SpellView, 'school' | 'concentration'>): Territory | null => territoryOf({ school: s.school ?? null, concentration: s.concentration }, 'arcane');

const SPELL_FORM: FieldSpec[] = [
  ...SPELL_FIELDS.slice(0, 2),
  { key: 'school', label: 'School', kind: 'select', options: [{ value: '', label: 'Not stated' }, ...SCHOOLS.map((s) => ({ value: s, label: s[0]!.toUpperCase() + s.slice(1) }))], span: 2 },
  ...SPELL_FIELDS.slice(2),
];

interface SpellDraft extends Record<string, unknown> {
  name: string;
  level: number;
  school: string;
  castingTime: string;
  concentration: boolean;
  known: boolean;
  components: { v: boolean; s: boolean; m: boolean; material: string };
  knownVia: string;
  meta: string;
  brief: string;
  detail: string;
}

function draftOfSpell(s: Spell): SpellDraft {
  return {
    name: s.name,
    level: s.level,
    school: s.school ?? '',
    castingTime: s.castingTime ?? '',
    concentration: s.concentration,
    known: s.known,
    components: { v: !!s.components?.v, s: !!s.components?.s, m: !!s.components?.m, material: s.components?.material ?? '' },
    knownVia: s.knownVia ?? '',
    meta: s.meta ?? '',
    brief: s.brief ?? '',
    detail: s.detail ?? '',
  };
}
const blankSpell = (): SpellDraft => ({
  name: '',
  level: 1,
  school: '',
  castingTime: 'action',
  concentration: false,
  known: true,
  components: { v: true, s: true, m: false, material: '' },
  knownVia: '',
  meta: '',
  brief: '',
  detail: '',
});
const orNull = (t: string) => (t.trim() ? t.trim() : null);

function spellOfDraft(d: SpellDraft, base: Partial<Spell> & { id: string }): Spell {
  const comps = d.components;
  const noneStated = !comps.v && !comps.s && !comps.m && !comps.material.trim();
  return {
    ...base,
    id: base.id,
    name: d.name.trim(),
    level: Math.max(0, Math.min(9, Math.round(d.level ?? 0))),
    ...(d.school ? { school: d.school as SpellSchool } : { school: undefined }),
    known: d.known,
    knownVia: orNull(d.knownVia),
    castingTime: (d.castingTime || null) as Spell['castingTime'],
    concentration: d.concentration,
    components: noneStated && base.components === null ? null : { v: comps.v, s: comps.s, m: comps.m, material: comps.m ? orNull(comps.material) : null },
    meta: orNull(d.meta),
    ck: base.ck ?? null,
    brief: orNull(d.brief),
    detail: orNull(d.detail),
  } as Spell;
}

/** The patch of the fields a saved form changed (update:spells takes a partial record). */
function patchOf(before: Spell, after: Spell): Partial<Spell> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(after) as (keyof Spell)[]) if (k !== 'id' && JSON.stringify(after[k]) !== JSON.stringify(before[k])) out[k] = after[k] ?? undefined;
  if (before.school && !after.school) out.school = undefined;
  return out as Partial<Spell>;
}

// --------------------------------------------------------------------------------- the head

/** Keys to each part of the panel. First in the panel, so the key the panel opens on spends nothing. */
function Jump({ parts }: { parts: { id: string; label: string }[] }) {
  return (
    <nav className="spl-jump" aria-label="Parts of the spells panel">
      {parts.map((p) => (
        <button key={p.id} type="button" className="spl-jump__key" onClick={() => document.getElementById(p.id)?.closest('section')?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
          {p.label}
        </button>
      ))}
    </nav>
  );
}

function Head() {
  const { view, live, act } = usePlay();
  const slots = view.pools.filter((p) => p.kind === 'slots');
  const conc = live.concentration;
  const concName = conc ? (view.vitals.concentrationOptions.find((o) => o.id === conc)?.name ?? view.spells?.find((s) => s.id === conc)?.name ?? conc) : null;
  const terms = view.terms;
  return (
    <header className="spl-head">
      <div className="spl-head__stat">
        <Term k={terms?.spellSaveDc ?? 'spell-save-dc'} quiet>
          <span className="spl-head__label">Spell save DC</span>
        </Term>
        <b className="spl-head__big">{view.vitals.spellSaveDc}</b>
      </div>
      <div className="spl-head__stat">
        <Term k={terms?.spellAttack ?? 'spell-attack'} quiet>
          <span className="spl-head__label">Spell attack</span>
        </Term>
        <b className="spl-head__big">{view.vitals.spellAttack >= 0 ? `+${view.vitals.spellAttack}` : view.vitals.spellAttack}</b>
      </div>
      {slots.map((p) => (
        <div key={p.id} className="spl-head__slots" data-territory="arcane">
          <Term k={p.term ?? `pool:${p.id}`} quiet>
            <span className="spl-head__label">{p.name}</span>
          </Term>
          <Pips name={p.name} max={p.max} value={live.pools[p.id] ?? 0} territory="arcane" onChange={(n) => act.setPool(p.id, n)} />
          <span className="spl-head__note">
            {live.pools[p.id] ?? 0} of {p.max} · back at a {RECHARGE_WORDS[p.recharge] ?? p.recharge}
          </span>
        </div>
      ))}
      <div className="spl-head__conc" data-territory="arcane" data-on={!!conc}>
        <Term k={terms?.concentrationSave ?? 'concentration'} quiet>
          <span className="spl-head__label">Concentration</span>
        </Term>
        <span className="spl-head__concname">{concName ?? 'None'}</span>
        {conc ? (
          <Btn size="sm" tone="paper" onClick={() => act.setConcentration(null)}>
            Drop it
          </Btn>
        ) : (
          <span className="spl-head__note">Casting a concentration spell starts it.</span>
        )}
      </div>
    </header>
  );
}

// --------------------------------------------------------------------------------- a spell

/** What pressing a source's Cast key spends, in words. */
function spendWords(src: SpellView['sources'][number], live: ReturnType<typeof usePlay>['live']): string {
  if (src.kind === 'slot') return `spends 1 of ${src.count} slot${src.count === 1 ? '' : 's'}`;
  if (src.kind === 'ring') return `spends ${src.count === 1 ? 'the last stored' : `1 of ${src.count} stored`}`;
  if (src.kind === 'scroll') return `uses 1 of ${src.count} scroll${src.count === 1 ? '' : 's'}`;
  if (src.kind === 'at-will') return 'spends nothing';
  return src.count > 1 && src.count < 1e6 ? `uses 1 of ${src.count}` : src.poolId ? `uses its charge (${live.pools[src.poolId] ?? 0} left)` : 'uses it up';
}
const SOURCE_WORDS: Record<string, string> = { slot: 'Slot', ring: 'Ring', scroll: 'Scroll', item: 'Item', 'at-will': 'At will' };

function SpellCard({ spell, onEdit, onDelete }: { spell: SpellView; onEdit(): void; onDelete(): void }) {
  const { view, live, act } = usePlay();
  const c = useCharacter();
  const record = c.spells.find((s) => s.id === spell.id);
  const territory = spellTerritory(spell);
  const held = live.concentration === spell.id;
  const attackRow = c.attacks.find((a) => a.spell === spell.id && a.cost === 'action');
  const attack = attackRow ? view.attacks.find((a) => a.id === attackRow.id) : undefined;
  // A spell that adds a die to attacks and saves (Bless) and a mount: whether the mount's rolls get
  // it is the table's ruling (§7.15); the card says which is in force and switches it in one press.
  const extra = CONCENTRATION_ROLL_RULES[spell.id]?.extraDie;
  const mountRule = view.mount && extra && (extra.on.includes('attack') || extra.on.includes('save')) ? view.mount : null;
  const mountAdds = !!mountRule && !rulingsOf(c).mountRollsIgnoreBless;
  const mountWord = mountRule ? mountRule.name.split(/\s+/)[0]! : '';
  let brief = plainWords(spell.brief || record?.meta || '');
  if (mountRule && !mountAdds) brief = brief.replace(`You + ${mountWord} add `, 'You add ');
  const sources = spell.sources.filter((s) => s.kind !== 'at-will');
  return (
    <article className="spl-card" data-territory={territory ?? undefined} data-held={held} data-spell={spell.id} aria-label={`${spell.name}, ${spell.level === 0 ? 'cantrip' : `${ordinal(spell.level)} level`}`}>
      <span className="spl-card__mark" aria-hidden="true">
        {spell.school ? <Mark group="school" id={spell.school} size={26} /> : <b>{spell.level}</b>}
      </span>
      <div className="spl-card__main">
        <header className="spl-card__head">
          <h4 className="spl-card__name">
            <Term k={spell.term} quiet>
              {spell.name}
            </Term>
          </h4>
          {record?.origin === 'homebrew' && <span className="spl-card__tag">Homebrew</span>}
          {record && (
            <span className="spl-card__tools">
              <EditButton size="sm" label={`Edit ${spell.name}`} onClick={onEdit} />
              <DeleteButton size="sm" label={`Delete ${spell.name}`} onClick={onDelete} />
            </span>
          )}
        </header>
        <p className="spl-card__facts">
          <span>{spell.level === 0 ? 'Cantrip' : `${ordinal(spell.level)} level`}</span>
          {spell.school && <span>{spell.school}</span>}
          <span>{TIME_WORDS[spell.castingTime] ?? spell.castingTime}</span>
          <span className="spl-card__comp" title="Components">
            {spell.components}
          </span>
          {spell.concentration && (
            <span className="spl-card__conc" data-on={held}>
              {held ? 'Concentrating now' : 'Concentration'}
            </span>
          )}
        </p>
        {brief && <p className="spl-card__brief">{brief}</p>}
        {mountRule && extra && (
          <p className="spl-card__mount" data-on={mountAdds}>
            <span>
              {mountRule.name}: {mountAdds ? `its attack and saves get +${extra.dice.count}d${extra.dice.sides} while you concentrate.` : 'its own rolls leave it out (the table ruling).'}
            </span>
            <Btn size="sm" tone="arcane" aria-pressed={mountAdds} onClick={() => act.command('setRuling', { id: 'mountRollsIgnoreBless', value: mountAdds })}>
              {mountAdds ? 'Leave it out' : `Include ${mountRule.name}`}
            </Btn>
          </p>
        )}
        <div className="spl-card__cast" role="group" aria-label={`Cast ${spell.name}`}>
          {spell.level === 0 && attack && (
            <button
              type="button"
              className="spl-cast"
              data-kind="attack"
              onClick={() => (attack.toHit ? act.roll(attack.toHit) : act.rollDamage(attack.id))}
              aria-label={`Roll ${spell.name}${attack.toHit ? ' to hit' : ' damage'}`}
            >
              <b className="spl-cast__what">{attack.toHit ? `Roll ${attack.hitLabel ?? ''}` : `Roll ${attack.save ? `DC ${attack.save.dc}` : 'damage'}`}</b>
              <small className="spl-cast__cost">spends nothing</small>
            </button>
          )}
          {spell.level === 0 && !attack && spell.concentration && (
            <button type="button" className="spl-cast" data-kind="at-will" onClick={() => act.castSpell(spell.id, 'at-will:')} aria-pressed={held}>
              <b className="spl-cast__what">{held ? 'Holding' : 'Cast'}</b>
              <small className="spl-cast__cost">starts concentration</small>
            </button>
          )}
          {sources.map((src) => {
            const empty = src.count <= 0;
            const label = src.kind === 'item' ? src.label.replace(/^Spellwrought Tattoo:.*/i, 'Tattoo') : SOURCE_WORDS[src.kind];
            return (
              <button
                key={src.id}
                type="button"
                className="spl-cast"
                data-kind={src.kind}
                data-source={src.id}
                data-blocked={!!src.blockedBy}
                disabled={empty}
                onClick={() => act.castSpell(spell.id, src.id)}
                title={[src.blockedBy, src.caveat].filter(Boolean).join(' · ') || undefined}
                aria-label={`Cast ${spell.name} from ${src.label}: ${empty ? 'none left' : spendWords(src, live)}${src.caveat ? `. ${src.caveat}` : ''}${src.blockedBy ? `. ${src.blockedBy}` : ''}`}
              >
                <b className="spl-cast__what">
                  {label}
                  {src.count > 0 && src.count < 1e6 && <span className="spl-cast__n">{src.count}</span>}
                </b>
                <small className="spl-cast__cost">{empty ? 'none left' : spendWords(src, live)}</small>
                {src.caveat && <small className="spl-cast__caveat">{src.caveat.replace(/^In /, 'in ')}</small>}
                {src.blockedBy && <small className="spl-cast__caveat">Bends RAW: {src.blockedBy}</small>}
              </button>
            );
          })}
          {spell.level === 0 && !attack && !spell.concentration && <span className="spl-card__none">At will</span>}
        </div>
      </div>
    </article>
  );
}

// --------------------------------------------------------------------------------- the spell-storing item

function Ring() {
  const { view, live, act } = usePlay();
  const c = useCharacter();
  const ring = view.ring;
  const [pick, setPick] = useState<string | null>(null);
  const [level, setLevel] = useState(1);
  const [fromSlot, setFromSlot] = useState(false);
  if (!ring) return null;
  const item = c.items.find((i) => i.id === ring.itemId);
  const stored = live.ringSpells;
  const used = stored.reduce((s, x) => s + x.level, 0);
  const free = ring.capacity - used;
  const choice = ring.storable.find((s) => s.spell === pick) ?? ring.storable[0];
  const minLevel = choice?.level ?? 1;
  const lvl = Math.max(minLevel, level);
  const pool = view.pools.find((p) => p.id === ring.itemId);
  // the segments of the ring: one per level, coloured by what holds it
  let at = 0;
  const segs = Array.from({ length: Math.max(ring.capacity, used) }, (_, i) => {
    let owner = -1;
    at = 0;
    stored.forEach((s, j) => {
      if (i >= at && i < at + s.level) owner = j;
      at += s.level;
    });
    return { i, owner, over: i >= ring.capacity };
  });
  const n = segs.length;
  const R = 54;
  const arc = (i: number) => {
    const gap = 0.06;
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2 + gap;
    const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2 - gap;
    const p = (a: number, r: number) => `${(64 + Math.cos(a) * r).toFixed(2)} ${(64 + Math.sin(a) * r).toFixed(2)}`;
    return `M${p(a0, R)} A${R} ${R} 0 0 1 ${p(a1, R)} L${p(a1, R - 18)} A${R - 18} ${R - 18} 0 0 0 ${p(a0, R - 18)} Z`;
  };
  const mid = (i: number) => {
    const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2;
    return { x: 64 + Math.cos(a) * (R - 9), y: 64 + Math.sin(a) * (R - 9) };
  };
  return (
    <Section title={<Term k={ring.term} quiet>{ring.name}</Term>} count={`${used} of ${ring.capacity} levels`} territory="arcane" className="spl-ring" id="spl-ring">
      <div className="spl-ring__body">
        <svg className="spl-ring__svg" viewBox="0 0 128 128" role="img" aria-label={`${ring.name}: ${used} of ${ring.capacity} spell levels stored`}>
          <circle cx="64" cy="64" r={R - 9} className="spl-ring__band" />
          {segs.map((s) => {
            const held = s.owner >= 0 ? stored[s.owner] : undefined;
            return (
              <path
                key={s.i}
                d={arc(s.i)}
                className="spl-ring__seg"
                data-on={!!held}
                data-over={s.over}
                onClick={held ? () => act.castSpell(held.spell, `ring:${ring.itemId}`) : undefined}
              >
                <title>{held ? `${held.name}: press to cast it from the ring` : 'Empty level'}</title>
              </path>
            );
          })}
          {segs.map((s) =>
            s.owner >= 0 ? (
              <text key={`t${s.i}`} x={mid(s.i).x} y={mid(s.i).y + 3.6} className="spl-ring__letter">
                {stored[s.owner]!.name[0]}
              </text>
            ) : null,
          )}
          <text x="64" y="62" className="spl-ring__num">
            {free < 0 ? 0 : free}
          </text>
          <text x="64" y="76" className="spl-ring__sub">
            free
          </text>
        </svg>
        <div className="spl-ring__held">
          <ol className="spl-ring__list">
            {stored.map((s, i) => (
              <li key={`${s.spell}-${i}`} className="spl-ring__row">
                <span className="spl-ring__lvl" aria-hidden="true">
                  {s.level}
                </span>
                <span className="spl-ring__name">{s.name}</span>
                <Btn size="sm" tone="arcane" onClick={() => act.castSpell(s.spell, `ring:${ring.itemId}`)} aria-label={`Cast ${s.name} from ${ring.name}, no components`}>
                  Cast
                </Btn>
              </li>
            ))}
            {!stored.length && <li className="spl-ring__empty">Empty. Load a spell below.</li>}
          </ol>
          <p className="spl-ring__rule">
            Cast from the ring: no verbal, somatic or material component. A rest does not refill it; a stored spell stays until it is cast{pool?.recharge === 'manual' ? '' : ` (refills at ${RECHARGE_WORDS[pool?.recharge ?? ''] ?? pool?.recharge})`}.
          </p>
          {item?.storage?.note && <p className="spl-ring__note">{item.storage.note.replace(/^\[|\]$/g, '')}</p>}
        </div>
      </div>
      <div className="spl-ring__load" role="group" aria-label={`Load a spell into ${ring.name}`}>
        <span className="caps">Load</span>
        <span className="spl-ring__picks" role="radiogroup" aria-label="Spell to load">
          {ring.storable.map((s) => (
            <button key={s.spell} type="button" role="radio" aria-checked={choice?.spell === s.spell} className="spl-pick" onClick={() => setPick(s.spell)}>
              {s.name}
            </button>
          ))}
        </span>
        <span className="spl-ring__lvlfield">
          <NumberField size="sm" name="Level to store it at" label="At level" value={lvl} min={minLevel} max={9} step={1} onCommit={(v) => setLevel(Math.max(minLevel, v ?? minLevel))} />
        </span>
        <ToggleField label="Spend a slot" value={fromSlot} onCommit={setFromSlot} words={['No', 'Yes']} />
        <Btn
          tone="arcane"
          disabled={!choice}
          onClick={() => choice && act.storeSpellInRing(choice.spell, lvl, fromSlot)}
          title={free < lvl ? `It has ${Math.max(0, free)} free level${free === 1 ? '' : 's'}; loading this bends its capacity (DMG p. 192). It is allowed.` : undefined}
        >
          Load {choice?.name ?? ''}
          <small>{free < lvl ? 'over capacity' : `${lvl} level${lvl === 1 ? '' : 's'}`}</small>
        </Btn>
        <Btn size="sm" onClick={() => act.command('reloadRing', { itemId: ring.itemId })}>
          Refill to its usual spells
        </Btn>
      </div>
    </Section>
  );
}

// --------------------------------------------------------------------------------- scrolls

function Scrolls() {
  const { act, view } = usePlay();
  const c = useCharacter();
  const scrolls = c.items.filter((i) => i.kind === 'scroll');
  const scribable = c.spells.filter((s) => s.level === 1 && s.known);
  const [pick, setPick] = useState<string | null>(null);
  const choice = scribable.find((s) => s.id === pick) ?? scribable[0];
  const coins = coinTotals(c);
  if (!scrolls.length && !scribable.length) return null;
  return (
    <Section title={<Term k="spell-scrolls" quiet>Spell scrolls</Term>} count={scrolls.reduce((s, i) => s + i.qty, 0)} territory="arcane" id="spl-scrolls" className="spl-scrolls">
      <ul className="spl-scrolls__list">
        {scrolls.map((sc) => {
          const cast = sc.effects.find((e) => e.type === 'cast');
          const spellId = cast && cast.type === 'cast' ? cast.spell : null;
          const spellView = view.spells?.find((s) => s.id === spellId);
          const src = spellView?.sources.find((s) => s.id === `scroll:${sc.id}`);
          return (
            <li key={sc.id} className="spl-scroll" data-territory={spellView ? (spellTerritory(spellView) ?? undefined) : undefined}>
              <span className="spl-scroll__qty">{sc.qty}</span>
              <span className="spl-scroll__name">
                {spellView ? (
                  <Term k={spellView.term} quiet>
                    {spellView.name}
                  </Term>
                ) : (
                  sc.name
                )}
                {src?.caveat && <small>{src.caveat}</small>}
              </span>
              <Btn size="sm" tone="arcane" disabled={!spellId || sc.qty <= 0} onClick={() => spellId && act.castSpell(spellId, `scroll:${sc.id}`)} aria-label={`Cast ${spellView?.name ?? sc.name} from a scroll: uses 1 of ${sc.qty}`}>
                Cast
              </Btn>
            </li>
          );
        })}
      </ul>
      {scribable.length > 0 && (
        <div className="spl-scribe" role="group" aria-label="Scribe a scroll">
          <span className="caps">
            <Term k="spell-scrolls" quiet>
              Scribe
            </Term>
          </span>
          <span className="spl-ring__picks" role="radiogroup" aria-label="Spell to scribe">
            {scribable.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={choice?.id === s.id} className="spl-pick" onClick={() => setPick(s.id)}>
                {s.name}
              </button>
            ))}
          </span>
          <Btn tone="paper" disabled={!choice} onClick={() => choice && act.scribeScroll(choice.id)}>
            Scribe {choice?.name}
            <small>25 gp · has {coins.gp} gp</small>
          </Btn>
          <span className="spl-scribe__rule">1st-level scrolls only: 25 gp and a day of work (XGtE p. 133).</span>
        </div>
      )}
    </Section>
  );
}

// --------------------------------------------------------------------------------- casting with hands full

function hasBehaviour(c: Character, key: string) {
  return c.features.some((f) => f.effects.some((e) => e.type === 'special' && e.key === key));
}

/** Components of each spell he knows and what covers them with a weapon and a shield in hand. */
function Components() {
  const { view } = usePlay();
  const c = useCharacter();
  const warCaster = hasBehaviour(c, 'war-caster');
  const wcFeature = c.features.find((f) => f.effects.some((e) => e.type === 'special' && e.key === 'war-caster'));
  const silence = c.combat.selfStates.includes('silence');
  const rows = c.spells.filter((s) => s.known && s.components);
  const shared = view.mount?.sharedSpells ?? [];
  const ring = view.ring;
  if (!rows.length) return null;
  return (
    <Section title="Casting with a weapon and a shield" territory={null} id="spl-comp" className="spl-comp">
      {silence && <p className="spl-comp__silence">In Silence now: a spell with a verbal component cannot be cast from a slot (PHB p. 275).</p>}
      <table className="spl-comp__table">
        <thead>
          <tr>
            <th scope="col">Spell</th>
            <th scope="col" title="Verbal">
              V
            </th>
            <th scope="col" title="Somatic">
              S
            </th>
            <th scope="col" title="Material">
              M
            </th>
            <th scope="col">With both hands full</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const k = s.components!;
            const notes: string[] = [];
            if (k.s) notes.push(warCaster ? 'somatic covered by War Caster' : 'somatic needs a free hand');
            if (k.m) notes.push(k.material ? `the ${k.material} in hand is the material` : warCaster ? 'material needs a focus or pouch hand' : 'material needs a free hand');
            if (k.v) notes.push(silence ? 'verbal: not in Silence' : 'verbal: speak');
            return (
              <tr key={s.id}>
                <th scope="row">{s.name}</th>
                <td data-on={k.v}>{k.v ? '●' : ''}</td>
                <td data-on={k.s}>{k.s ? '●' : ''}</td>
                <td data-on={k.m}>{k.m ? '●' : ''}</td>
                <td>{notes.join('; ') || 'nothing needed'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="spl-comp__notes">
        {warCaster && wcFeature && (
          <li>
            <Term k={wcFeature.ck ?? `feature:${wcFeature.id}`} quiet>
              <b>{wcFeature.name}</b>
            </Term>
            : somatic components with weapons or a shield in both hands (PHB p. 170).
          </li>
        )}
        {ring && (
          <li>
            <Term k={ring.term} quiet>
              <b>{ring.name}</b>
            </Term>
            : spells cast from it need no components, so Silence does not stop them (DMG p. 141).
          </li>
        )}
        {view.mount && shared.length > 0 && (
          <li>
            <Term k={view.mount.term} quiet>
              <b>{view.mount.name}</b>
            </Term>
            : while mounted, a spell he casts that targets only himself also targets the steed:{' '}
            {shared.map((id) => c.spells.find((s) => s.id === id)?.name ?? id.replace(/-/g, ' ')).join(', ')} (XGtE p. 156).
          </li>
        )}
      </ul>
    </Section>
  );
}

// --------------------------------------------------------------------------------- the panel

export function SpellsPanel() {
  const { view, act } = usePlay();
  const c = useCharacter();
  const spells = view.spells ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const tombs = useTombs();
  const levels = useMemo(() => [...new Set(spells.filter((s) => s.known).map((s) => s.level))].sort((a, b) => a - b), [spells]);
  const viaItems = spells.filter((s) => !s.known);

  const save = (id: string | null, d: SpellDraft) => {
    if (id) {
      const before = c.spells.find((s) => s.id === id);
      if (!before) return;
      const after = spellOfDraft(d, before);
      const patch = patchOf(before, after);
      if (Object.keys(patch).length) act.command('update:spells', { id, patch: JSON.parse(JSON.stringify(patch)) });
    } else {
      const sid = newId(d.name, c.spells.map((s) => s.id), 'spell');
      const value = spellOfDraft(d, { id: sid, ck: null, origin: 'homebrew' });
      act.command('add:spells', { value: JSON.parse(JSON.stringify(value)) });
    }
  };
  const remove = (s: SpellView) => {
    const index = c.spells.findIndex((x) => x.id === s.id);
    const record = c.spells[index];
    if (!record) return;
    const copy = JSON.parse(JSON.stringify(record));
    tombs.remove(
      s.name,
      () => act.command('remove:spells', { id: s.id }).ok,
      () => act.command('add:spells', { value: copy, index }),
    );
  };

  const cardOrForm = (s: SpellView) => {
    const record = c.spells.find((x) => x.id === s.id);
    if (editing === s.id && record)
      return (
        <RecordForm<SpellDraft>
          key={s.id}
          title={`Edit ${s.name}`}
          fields={SPELL_FORM}
          value={draftOfSpell(record)}
          recordType="spell"
          className="isf-form"
          commitLabel="Save spell"
          onCancel={() => setEditing(null)}
          onCommit={(d) => {
            save(s.id, d);
            setEditing(null);
          }}
        />
      );
    return <SpellCard key={s.id} spell={s} onEdit={() => setEditing(s.id)} onDelete={() => remove(s)} />;
  };

  return (
    <div className="spl">
      <Jump
        parts={[
          ...levels.map((lv) => ({ id: `spl-lv-${lv}`, label: LEVEL_WORDS(lv) })),
          ...(viaItems.length ? [{ id: 'spl-items', label: 'Through items' }] : []),
          ...(view.ring ? [{ id: 'spl-ring', label: 'Ring' }] : []),
          { id: 'spl-scrolls', label: 'Scrolls' },
          { id: 'spl-comp', label: 'Components' },
        ]}
      />
      <RuleStrip />
      <Head />
      <div className="spl-cat-bar">
        <button
          type="button"
          className="cat-open-btn"
          aria-expanded={catalogOpen}
          onClick={() => setCatalogOpen((v) => !v)}
        >
          <span>{catalogOpen ? 'Hide 5e Spell Catalog' : '✦ Browse & Learn 5e Spells'}</span>
        </button>
      </div>
      {catalogOpen && <SpellCatalogDrawer onClose={() => setCatalogOpen(false)} />}
      <div className="spl__cols">
        <div className="spl__list">
          {tombs.count > 0 && <div className="inv-tombs">{tombs.strips}</div>}
          {levels.map((lv) => {
            const list = spells.filter((s) => s.known && s.level === lv);
            return (
              <Section key={lv} title={LEVEL_WORDS(lv)} count={list.length} territory="arcane" id={`spl-lv-${lv}`}>
                <div className="spl__cards">{list.map(cardOrForm)}</div>
              </Section>
            );
          })}
          {viaItems.length > 0 && (
            <Section title="Cast through items" count={viaItems.length} territory={null} id="spl-items">
              <div className="spl__cards">{viaItems.map(cardOrForm)}</div>
            </Section>
          )}
          {adding ? (
            <RecordForm<SpellDraft>
              title="New spell"
              fields={SPELL_FORM}
              value={blankSpell()}
              recordType="spell"
              className="isf-form"
              commitLabel="Add spell"
              onCancel={() => setAdding(false)}
              onCommit={(d) => {
                save(null, d);
                setAdding(false);
              }}
            />
          ) : (
            <AddButton label="Add a spell" onClick={() => setAdding(true)}>
              Add spell
            </AddButton>
          )}
        </div>
        <div className={clsx('spl__side')}>
          <Ring />
          <Scrolls />
          <Components />
        </div>
      </div>
    </div>
  );
}
