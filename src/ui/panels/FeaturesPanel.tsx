/**
 * Panel F: features and the play guide.
 *
 *   Features: class and subclass features, racial traits, feats, background and supernatural gift,
 *   each a record card: where it comes from, what it does in plain words, its rule card, the pools
 *   it owns (spend and restore on the pips), the bonus action it gives (used from the card), and
 *   add / edit / delete with undo. A filter row narrows the kinds.
 *
 *   Play guide: the cards of the character's play guide (`Character.playbook`, texts as stored, with
 *   live numbers filled in), filtered by category; their rule terms open footnote cards.
 *
 * Nothing names a character: groups, pools and cards all come from the store.
 */
import { useMemo, useState } from 'react';
import { usePlay } from '../view/PlayContext';
import { Btn, Pips } from '../primitives/kit';
import { Rich, Term } from '../primitives/Tooltip';
import { tagsOfEffects, territoryOf, territoryOfPool, type Territory } from '../theme/territory';
import { AddButton, DeleteButton, EditButton, FEATURE_FIELDS, RecordForm } from '../edit';
import { FEATURE_GROUPS, featureGroups, playbookView, poolViews } from '../../engine';
import type { Feature, FeatureSourceKind } from '../../model/types';
import { Chips, RECHARGE_WORDS, RuleStrip, Section, newId, plainWords, useCharacter, useTombs } from './isf/shared';

type Kind = FeatureSourceKind | 'all';

interface FeatureDraft extends Record<string, unknown> {
  name: string;
  source: { kind: string; label: string; level: number | null };
  brief: string;
  detail: string;
}

const draftOf = (f: Feature): FeatureDraft => ({ name: f.name, source: { kind: f.source.kind, label: f.source.label, level: f.source.level ?? null }, brief: f.brief, detail: f.detail ?? '' });
const blank = (kind: FeatureSourceKind): FeatureDraft => ({ name: '', source: { kind, label: '', level: null }, brief: '', detail: '' });
const sourceOf = (d: FeatureDraft): Feature['source'] => ({ kind: d.source.kind as FeatureSourceKind, label: d.source.label.trim() || 'Custom', ...(d.source.level != null ? { level: d.source.level } : {}) });

/** A feature's colour territory: what its effects do (healing, wards, spells ...); else plain. */
export const featureTerritory = (f: Feature): Territory | null => territoryOf(tagsOfEffects(f.effects));

/** A play guide category's territory, by the words its id is made of. */
function categoryTerritory(id: string): Territory {
  if (/offen/.test(id)) return 'offence';
  if (/defen/.test(id)) return 'defence';
  if (/heal|support/.test(id)) return 'heal';
  if (/arcan|magic|spell/.test(id)) return 'arcane';
  return 'tempo';
}

function FeatureCard({ feature, onEdit, onDelete }: { feature: Feature; onEdit(): void; onDelete(): void }) {
  const { view, live, act } = usePlay();
  const c = useCharacter();
  const territory = featureTerritory(feature);
  const line = view.features.find((l) => l.id === feature.id);
  const term = line?.term ?? feature.ck ?? `feature:${feature.id}`;
  const pools = poolViews(c).filter((p) => p.owner.kind === 'feature' && p.owner.id === feature.id);
  const bonus = view.bonusActions.find((b) => b.featureId === feature.id);
  const reaction = view.reactions.find((r) => r.id === feature.id);
  const poolTerritory = (id: string) => {
    const vp = view.pools.find((p) => p.id === id);
    return vp ? territoryOfPool(vp, view) : null;
  };
  return (
    <article className="ft-card" data-territory={territory ?? undefined} data-feature={feature.id} aria-label={feature.name}>
      <header className="ft-card__head">
        <h4 className="ft-card__name">
          <Term k={term} quiet>
            {feature.name}
          </Term>
        </h4>
        <span className="ft-card__src">
          {feature.source.label}
          {feature.origin === 'homebrew' && <b> · homebrew</b>}
        </span>
        <span className="ft-card__tools">
          <EditButton size="sm" label={`Edit ${feature.name}`} onClick={onEdit} />
          <DeleteButton size="sm" label={`Delete ${feature.name}`} onClick={onDelete} />
        </span>
      </header>
      <p className="ft-card__brief">{plainWords(feature.brief)}</p>
      {(pools.length > 0 || bonus || reaction) && (
        <div className="ft-card__use">
          {pools.map((p) => (
            <span key={p.id} className="ft-card__pool">
              <Pips name={p.name} max={Math.max(p.max, p.cur)} value={live.pools[p.id] ?? p.cur} territory={poolTerritory(p.id) ?? territory ?? 'tempo'} onChange={(n) => act.setPool(p.id, n)} />
              <small>
                {live.pools[p.id] ?? p.cur}/{p.max} · back at {RECHARGE_WORDS[p.recharge] ?? p.recharge}
              </small>
            </span>
          ))}
          {bonus &&
            (bonus.options?.length ? (
              <span className="ft-card__opts" role="group" aria-label={`${bonus.name}: bonus action`}>
                <span className="ft-card__cost">Bonus action</span>
                {bonus.options.map((o) => (
                  <Btn key={o} size="sm" tone={territory ?? 'tempo'} onClick={() => act.useBonusAction(bonus.id, o)}>
                    {o}
                  </Btn>
                ))}
              </span>
            ) : (
              <Btn size="sm" tone={territory ?? 'tempo'} disabled={!!bonus.poolId && (live.pools[bonus.poolId] ?? 0) <= 0} onClick={() => act.useBonusAction(bonus.id)} aria-label={`Use ${bonus.name} (bonus action)`}>
                Use <small>bonus action</small>
              </Btn>
            ))}
          {reaction && !bonus && <span className="ft-card__cost">Reaction · on the defend block</span>}
        </div>
      )}
    </article>
  );
}

function Features() {
  const { act } = usePlay();
  const c = useCharacter();
  const [kind, setKind] = useState<Kind>('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<FeatureSourceKind | null>(null);
  const tombs = useTombs();
  const groups = featureGroups(c);
  const shown = FEATURE_GROUPS.filter((g) => kind === 'all' || g.kind === kind).map((g) => ({ ...g, features: groups.find((x) => x.kind === g.kind)?.features ?? [] }));
  const visible = shown.filter((g) => g.features.length || kind === g.kind || adding === g.kind);

  const save = (id: string | null, d: FeatureDraft) => {
    if (id) {
      const f = c.features.find((x) => x.id === id);
      if (!f) return;
      const patch: Record<string, unknown> = {};
      if (d.name.trim() !== f.name) patch.name = d.name.trim();
      const src = sourceOf(d);
      if (JSON.stringify(src) !== JSON.stringify(f.source)) patch.source = src;
      if (d.brief.trim() !== f.brief) patch.brief = d.brief.trim();
      if ((d.detail.trim() || null) !== f.detail) patch.detail = d.detail.trim() || null;
      if (Object.keys(patch).length) act.command('update:features', { id, patch });
    } else {
      const value: Feature = { id: newId(d.name, c.features.map((f) => f.id), 'feature'), name: d.name.trim(), source: sourceOf(d), ck: null, brief: d.brief.trim(), detail: d.detail.trim() || null, effects: [], origin: 'homebrew' };
      act.command('add:features', { value });
    }
  };
  const remove = (f: Feature) => {
    const index = c.features.findIndex((x) => x.id === f.id);
    const copy = JSON.parse(JSON.stringify(f));
    tombs.remove(
      f.name,
      () => act.command('remove:features', { id: f.id }).ok,
      () => act.command('add:features', { value: copy, index }),
    );
  };

  return (
    <div className="ft">
      <Chips<Kind>
        label="Show"
        value={kind}
        onChange={setKind}
        options={[{ id: 'all', label: 'All', count: c.features.length }, ...FEATURE_GROUPS.filter((g) => groups.some((x) => x.kind === g.kind)).map((g) => ({ id: g.kind as Kind, label: g.label, count: groups.find((x) => x.kind === g.kind)!.features.length }))]}
      />
      {tombs.count > 0 && <div className="inv-tombs">{tombs.strips}</div>}
      {visible.map((g) => (
        <Section
          key={g.kind}
          title={g.label}
          count={g.features.length}
          id={`ft-${g.kind}`}
          tools={
            adding !== g.kind && (
              <AddButton size="sm" label={`Add to ${g.label}`} onClick={() => setAdding(g.kind)}>
                Add
              </AddButton>
            )
          }
        >
          <div className="ft__cards">
            {g.features.map((f) =>
              editing === f.id ? (
                <RecordForm<FeatureDraft>
                  key={f.id}
                  title={`Edit ${f.name}`}
                  fields={FEATURE_FIELDS}
                  value={draftOf(f)}
                  recordType="feature"
                  className="isf-form ft__form"
                  commitLabel="Save"
                  onCancel={() => setEditing(null)}
                  onCommit={(d) => {
                    save(f.id, d);
                    setEditing(null);
                  }}
                />
              ) : (
                <FeatureCard key={f.id} feature={f} onEdit={() => setEditing(f.id)} onDelete={() => remove(f)} />
              ),
            )}
            {adding === g.kind && (
              <RecordForm<FeatureDraft>
                title={`New: ${g.label.toLowerCase()}`}
                fields={FEATURE_FIELDS}
                value={blank(g.kind)}
                recordType="feature"
                className="isf-form ft__form"
                commitLabel="Add"
                onCancel={() => setAdding(null)}
                onCommit={(d) => {
                  save(null, d);
                  setAdding(null);
                }}
              />
            )}
          </div>
        </Section>
      ))}
      {kind === 'all' && !adding && (
        <AddButton label="Add a feature, trait or feat" onClick={() => setAdding('feat')}>
          Add feat or feature
        </AddButton>
      )}
    </div>
  );
}

function Playbook() {
  const c = useCharacter();
  const pb = useMemo(() => playbookView(c), [c]);
  const [cat, setCat] = useState('all');
  const cards = pb.cards.filter((k) => cat === 'all' || k.category === cat);
  return (
    <div className="pb">
      <Chips<string> label="Category" value={cat} onChange={setCat} options={pb.categories.map((k) => ({ id: k.id, label: k.label, count: k.count, territory: k.id === 'all' ? null : categoryTerritory(k.id) }))} />
      <div className="pb__cards">
        {cards.map((k, i) => (
          <article key={k.id} className="pb-card" data-territory={categoryTerritory(k.category)} data-card={k.id} aria-label={k.name}>
            <header className="pb-card__head">
              <span className="pb-card__no">{String(pb.cards.indexOf(k) + 1 || i + 1).padStart(2, '0')}</span>
              <span className="pb-card__cat">{k.categoryLabel}</span>
              <span className="pb-card__badge">
                <Rich text={k.badge} />
              </span>
            </header>
            <h4 className="pb-card__name">{k.name}</h4>
            <p className="pb-card__when">
              <b>When</b> <Rich text={k.when} />
            </p>
            <ol className="pb-card__steps">
              {k.steps.map((s, j) => (
                <li key={j}>
                  <Rich text={s} />
                </li>
              ))}
            </ol>
            <p className="pb-card__payoff">
              <Rich text={k.payoff} />
            </p>
            <p className="pb-card__raw">
              <Rich text={k.raw} />
            </p>
          </article>
        ))}
        {!cards.length && <p className="ft__empty">No cards in this category.</p>}
      </div>
    </div>
  );
}

export function FeaturesPanel() {
  const c = useCharacter();
  const [tab, setTab] = useState<'features' | 'playbook'>('features');
  const count = c.playbook?.length ?? 0;
  return (
    <div className="fts">
      <RuleStrip />
      <div className="fts__tabs" role="tablist" aria-label="Features or play guide">
        <button type="button" role="tab" aria-selected={tab === 'features'} className="fts__tab" onClick={() => setTab('features')}>
          Features <b>{c.features.length}</b>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'playbook'} className="fts__tab" onClick={() => setTab('playbook')} disabled={!count && tab !== 'playbook'}>
          Play guide <b>{count}</b>
        </button>
      </div>
      {tab === 'features' ? <Features /> : <Playbook />}
    </div>
  );
}
