/**
 * SpellCatalogDrawer: 5e Grimoire Spell Catalog Browser mounted inside SpellsPanel.
 * Allows filtering the expanded multi-book spell catalog by Class, Level, School,
 * Concentration, or search text — and adding any spell (+ its combat AttackEntry)
 * directly to the character's Spellbook in 1 click (undoable with Z!).
 */
import { useMemo, useState } from 'react';
import { EXPANDED_SPELLS, type ExpandedSpellEntry } from '../../model/catalog/expanded5e';
import { resolveCharacterClasses } from '../../engine/levelUp';
import { usePlay } from '../view/PlayContext';
import { Icon } from '../icons';
import { sfx } from '../seams/sound';
import { useCharacter } from './isf/shared';

export function SpellCatalogDrawer({ onClose }: { onClose(): void }) {
  const { act } = usePlay();
  const c = useCharacter();
  const [query, setQuery] = useState('');
  const [lvFilter, setLvFilter] = useState<'all' | number>('all');
  const [myClassesOnly, setMyClassesOnly] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const myClasses = useMemo(() => new Set(resolveCharacterClasses(c).map((cl) => cl.name)), [c]);
  const knownIds = useMemo(() => new Set(c.spells.map((s) => s.id)), [c.spells]);
  const spellStat = resolveCharacterClasses(c).find((cl) => cl.spellcasting)?.spellcasting ?? 'CHA';
  const cantripDice = c.level >= 17 ? 4 : c.level >= 11 ? 3 : c.level >= 5 ? 2 : 1;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXPANDED_SPELLS.filter((sp) => {
      if (myClassesOnly && !sp.classes.some((cl) => myClasses.has(cl))) return false;
      if (lvFilter !== 'all' && sp.level !== lvFilter) return false;
      if (!q) return true;
      return sp.name.toLowerCase().includes(q) || sp.brief.toLowerCase().includes(q) || sp.school.includes(q);
    });
  }, [myClassesOnly, myClasses, lvFilter, query]);

  const learnSpell = (sp: ExpandedSpellEntry) => {
    if (knownIds.has(sp.id)) return;
    const res = act.command('add:spells', {
      value: {
        id: sp.id,
        name: sp.name,
        level: sp.level,
        school: sp.school,
        known: true,
        knownVia: `${[...myClasses][0] ?? 'Spellbook'} (${sp.book})`,
        castingTime: sp.castingTime,
        concentration: sp.concentration,
        components: { v: true, s: true, m: false, material: null },
        meta: `${sp.level === 0 ? 'Cantrip' : `Level ${sp.level}`} ${sp.school} · ${sp.book}`,
        ck: null,
        brief: sp.brief,
        detail: sp.brief,
        origin: 'official',
      },
    });
    if (res.ok) {
      if (sp.attack && !c.attacks.some((a) => a.spell === sp.id)) {
        const dmg = sp.level === 0 ? sp.attack.damage.replace(/^1d/, `${cantripDice}d`) : sp.attack.damage;
        act.command('add:attacks', {
          value: {
            id: `atk-${sp.id}`,
            name: sp.name,
            kind: sp.attack.kind,
            weapon: null,
            spell: sp.id,
            cost: sp.castingTime === 'bonus' ? 'bonus' : sp.castingTime === 'reaction' ? 'reaction' : 'action',
            builtin: null,
            sneak: false,
            elven: false,
            ck: null,
            note: `${sp.attack.range} · ${sp.book}`,
            custom: {
              stat: sp.attack.kind === 'save' ? 'SAVE' : spellStat,
              bonus: 0,
              damage: dmg,
              proficient: true,
              damageTypes: [sp.attack.damageType],
              range: sp.attack.range,
              ...(sp.attack.saveAbility ? { saveAbility: sp.attack.saveAbility } : {}),
            },
            origin: 'official',
          },
        });
      }
      sfx('mod-tick');
      setFeedback(`Added ${sp.name} to your Spellbook${sp.attack ? ' (+ Arena Attack Card)' : ''}!`);
      window.setTimeout(() => setFeedback(null), 3000);
    }
  };

  return (
    <section className="cat-drawer" aria-label="5e Spell Catalog Browser">
      <header className="cat-drawer__head">
        <div>
          <span className="cb-eyebrow">5E MULTI-BOOK GRIMOIRE CATALOG</span>
          <h3>Browse &amp; Learn Spells</h3>
        </div>
        <button type="button" className="cb-mini" onClick={onClose}>
          <Icon name="close" size={11} /> Close Catalog
        </button>
      </header>

      <div className="cat-drawer__bar">
        <input
          type="search"
          className="cb-search"
          placeholder="Search spells (Shield, Fireball, Misty Step, Counterspell, Eldritch Blast)…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="cb-chips">
          <button
            type="button"
            className="cb-chip"
            aria-pressed={myClassesOnly}
            onClick={() => setMyClassesOnly((v) => !v)}
          >
            My Classes Only
          </button>
          <button type="button" className="cb-chip" aria-pressed={lvFilter === 'all'} onClick={() => setLvFilter('all')}>
            All
          </button>
          {[0, 1, 2, 3, 4, 5].map((lv) => (
            <button key={lv} type="button" className="cb-chip" aria-pressed={lvFilter === lv} onClick={() => setLvFilter(lv)}>
              {lv === 0 ? 'Cantrip' : `Lv ${lv}`}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="cat-drawer__toast" role="status">
          {feedback}
        </div>
      )}

      <div className="cat-drawer__list">
        {filtered.map((sp) => {
          const already = knownIds.has(sp.id);
          return (
            <div key={sp.id} className="cb-shop-row">
              <div className="cb-shop-row__info">
                <b>
                  {sp.name}{' '}
                  <em className="cb-rarity">
                    {sp.level === 0 ? 'Cantrip' : `Lv ${sp.level}`} · {sp.school} · {sp.book}
                  </em>
                </b>
                <small>{sp.brief}</small>
              </div>
              <div className="cat-drawer__acts">
                <button
                  type="button"
                  className={already ? 'cb-mini' : 'cb-mini cb-mini--go'}
                  disabled={already}
                  onClick={() => learnSpell(sp)}
                >
                  {already ? 'Known ✓' : '+ Learn'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
