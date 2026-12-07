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
import { useAnyEditing } from '../play/editing/editMode';
import { Rich, Term } from '../primitives/Tooltip';
import { tagsOfEffects, territoryOf, territoryOfPool, type Territory } from '../theme/territory';
import { AddButton, DeleteButton, EditButton, FEATURE_FIELDS, PLAYBOOK_FIELDS, RecordForm } from '../edit';
import { FEATURE_GROUPS, featureGroups, playbookView, poolViews } from '../../engine';
import type { Feature, FeatureSourceKind, PlaybookCard } from '../../model/types';
import { Chips, RECHARGE_WORDS, RuleStrip, Section, newId, plainWords, useCharacter, useTombs } from './isf/shared';

type Kind = FeatureSourceKind | 'all';

interface FeatureDraft extends Record<string, unknown> {
  name: string;
  source: { kind: string; label: string; level: number | null };
  brief: string;
  detail: string;
  /** '' = decided by what the feature does. */
  territory: string;
}

const draftOf = (f: Feature): FeatureDraft => ({ name: f.name, source: { kind: f.source.kind, label: f.source.label, level: f.source.level ?? null }, brief: f.brief, detail: f.detail ?? '', territory: f.territory ?? '' });
const blank = (kind: FeatureSourceKind): FeatureDraft => ({ name: '', source: { kind, label: '', level: null }, brief: '', detail: '', territory: '' });
/** The one-liner: as written, or the first sentence of the rules text, or nothing. */
const briefOf = (d: FeatureDraft): string => d.brief.trim() || (d.detail.trim().match(/^[^.!?\n]*[.!?]?/)?.[0] ?? '').trim();
const sourceOf = (d: FeatureDraft): Feature['source'] => ({ kind: d.source.kind as FeatureSourceKind, label: d.source.label.trim() || 'Custom', ...(d.source.level != null ? { level: d.source.level } : {}) });

/** A feature's colour territory: what its effects do (healing, wards, spells ...); else plain. */
export const featureTerritory = (f: Feature): Territory | null => territoryOf({ ...tagsOfEffects(f.effects), territory: f.territory ?? null });

/** A play guide category's territory, by the words its id is made of. */
function categoryTerritory(id: string): Territory {
  if (/offen/.test(id)) return 'offence';
  if (/defen/.test(id)) return 'defence';
  if (/heal|support/.test(id)) return 'heal';
  if (/arcan|magic|spell/.test(id)) return 'arcane';
  return 'tempo';
}

function FeatureCard({ feature, edit, onEdit, onDelete }: { feature: Feature; edit: boolean; onEdit(): void; onDelete(): void }) {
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
  const brief = plainWords(feature.brief);
  const presses = pools.length > 0 || !!bonus || !!reaction;
  return (
    <article className="ft-card" data-territory={territory ?? undefined} data-feature={feature.id} data-press={presses || undefined} aria-label={feature.name}>
      <span className="ft-card__lv" aria-hidden="true">
        {feature.source.level ? (
          <>
            <small>Lv</small>
            {feature.source.level}
          </>
        ) : (
          <i />
        )}
      </span>
      <div className="ft-card__text">
        <h4 className="ft-card__name">
          <Term k={term} quiet>
            {feature.name}
          </Term>
        </h4>
        <span className="ft-card__src">
          {feature.source.label}
          {feature.origin === 'homebrew' && <b> · homebrew</b>}
        </span>
        {brief && <p className="ft-card__brief">{brief}</p>}
      </div>
      {presses && (
        <div className="ft-card__use">
          {pools.map((p) => (
            <span key={p.id} className="ft-card__pool" data-territory={poolTerritory(p.id) ?? territory ?? 'tempo'}>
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
      {edit && (
        <span className="ft-card__tools">
          <EditButton size="sm" label={`Edit ${feature.name}`} onClick={onEdit} />
          <DeleteButton size="sm" label={`Delete ${feature.name}`} onClick={onDelete} />
        </span>
      )}
    </article>
  );
}

/** A group band takes the ink most of its features share; plain charcoal when they are mixed or plain. */
function groupTerritory(features: Feature[]): Territory | null {
  const count = new Map<Territory, number>();
  for (const f of features) {
    const t = featureTerritory(f);
    if (t) count.set(t, (count.get(t) ?? 0) + 1);
  }
  const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] * 2 > features.length ? best[0] : null;
}

function Features() {
  const { act } = usePlay();
  const c = useCharacter();
  const [kind, setKind] = useState<Kind>('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<FeatureSourceKind | null>(null);
  const [editOn, setEditOn] = useState(false);
  const sheetEditing = useAnyEditing();
  // pencil and delete only while editing: this panel's own Edit switch, or F2 for the whole sheet
  const edit = editOn || sheetEditing || editing !== null || adding !== null;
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
      if (briefOf(d) !== f.brief) patch.brief = briefOf(d);
      if ((d.detail.trim() || null) !== f.detail) patch.detail = d.detail.trim() || null;
      if ((d.territory ?? '') !== (f.territory ?? '')) patch.territory = d.territory || null;
      if (Object.keys(patch).length) act.command('update:features', { id, patch });
    } else {
      const value: Feature = { id: newId(d.name, c.features.map((f) => f.id), 'feature'), name: d.name.trim(), source: sourceOf(d), ck: null, brief: briefOf(d), detail: d.detail.trim() || null, effects: [], ...(d.territory ? { territory: d.territory as NonNullable<Feature['territory']> } : {}), origin: 'homebrew' };
      act.command('add:features', { value });
    }
  };
  const remove = (f: Feature) => {
    const index = c.features.findIndex((x) => x.id === f.id);
    const copy = JSON.parse(JSON.stringify(f));
    // its pools go with it (remove:features); the fallback restore puts them back too
    const pools = JSON.parse(JSON.stringify(c.resources.filter((r) => r.owner.kind === 'feature' && r.owner.id === f.id)));
    tombs.remove(
      pools.length ? `${f.name} and its ${pools.length === 1 ? 'pool' : 'pools'}` : f.name,
      () => act.command('remove:features', { id: f.id }).ok,
      () => {
        act.command('add:features', { value: copy, index });
        for (const p of pools) act.command('add:resources', { value: p });
      },
    );
  };

  return (
    <div className="ft" data-edit={edit || undefined}>
      <div className="ft__bar">
        <Chips<Kind>
          label="Show"
          value={kind}
          onChange={setKind}
          options={[{ id: 'all', label: 'All', count: c.features.length }, ...FEATURE_GROUPS.filter((g) => groups.some((x) => x.kind === g.kind)).map((g) => ({ id: g.kind as Kind, label: g.label, count: groups.find((x) => x.kind === g.kind)!.features.length }))]}
        />
        <button type="button" className="ft__edit" aria-pressed={editOn || sheetEditing} onClick={() => setEditOn((v) => !v)}>
          {editOn || sheetEditing ? 'Done editing' : 'Edit, add or delete'}
        </button>
      </div>
      {tombs.count > 0 && <div className="inv-tombs">{tombs.strips}</div>}
      {visible.map((g) => (
        <Section
          key={g.kind}
          title={g.label}
          count={g.features.length}
          id={`ft-${g.kind}`}
          className="ft__group"
          territory={groupTerritory(g.features)}
          tools={
            edit &&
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
                <FeatureCard key={f.id} feature={f} edit={edit} onEdit={() => setEditing(f.id)} onDelete={() => remove(f)} />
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

interface CardDraft extends Record<string, unknown> {
  name: string;
  category: string;
  badge: string;
  when: string;
  stepsText: string;
  payoff: string;
  raw: string;
}
const cardDraft = (k: PlaybookCard): CardDraft => ({ name: k.name, category: k.category, badge: k.badge, when: k.when, stepsText: k.steps.join('\n'), payoff: k.payoff, raw: k.raw });
const cardOf = (d: CardDraft): Omit<PlaybookCard, 'id'> => ({
  name: d.name.trim(),
  category: d.category.trim().toLowerCase() || 'solo',
  badge: d.badge.trim(),
  when: d.when.trim(),
  steps: d.stepsText
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean),
  payoff: d.payoff.trim(),
  raw: d.raw.trim(),
});

function Playbook() {
  const { act } = usePlay();
  const c = useCharacter();
  const pb = useMemo(() => playbookView(c), [c]);
  const [cat, setCat] = useState('all');
  const [editOn, setEditOn] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const sheetEditing = useAnyEditing();
  const edit = editOn || sheetEditing;
  const tombs = useTombs();
  const cards = pb.cards.filter((k) => cat === 'all' || k.category === cat);
  const remove = (k: PlaybookCard) => {
    const list = c.playbook ?? [];
    const index = list.findIndex((x) => x.id === k.id);
    const copy = JSON.parse(JSON.stringify(k));
    tombs.remove(
      k.name,
      () => act.command('remove:playbook', { id: k.id }).ok,
      () => act.command('add:playbook', { value: copy, index }),
    );
  };
  return (
    <div className="pb" data-edit={edit || undefined}>
      <div className="ft__bar">
        <Chips<string> label="Category" value={cat} onChange={setCat} options={pb.categories.map((k) => ({ id: k.id, label: k.label, count: k.count, territory: k.id === 'all' ? null : categoryTerritory(k.id) }))} />
        <button type="button" className="ft__edit" aria-pressed={edit} onClick={() => setEditOn((v) => !v)}>
          {edit ? 'Done editing' : 'Edit, add or delete'}
        </button>
      </div>
      {tombs.count > 0 && <div className="inv-tombs">{tombs.strips}</div>}
      <div className="pb__cards">
        {cards.map((k, i) =>
          editing === k.id ? (
            <RecordForm<CardDraft>
              key={k.id}
              title={`Edit ${k.name}`}
              fields={PLAYBOOK_FIELDS}
              value={cardDraft(k.record)}
              className="isf-form pb__form"
              commitLabel="Save"
              onCancel={() => setEditing(null)}
              onCommit={(d) => {
                act.command('update:playbook', { id: k.id, patch: cardOf(d) });
                setEditing(null);
              }}
            />
          ) : (
            <article key={k.id} className="pb-card" data-territory={categoryTerritory(k.category)} data-card={k.id} aria-label={k.name}>
              <header className="pb-card__head">
                <span className="pb-card__no">{String(pb.cards.indexOf(k) + 1 || i + 1).padStart(2, '0')}</span>
                <span className="pb-card__cat">{k.categoryLabel}</span>
                <span className="pb-card__badge">
                  <Rich text={plainWords(k.badge)} />
                </span>
              </header>
              <h4 className="pb-card__name">{k.name}</h4>
              {edit && (
                <span className="pb-card__tools">
                  <EditButton size="sm" label={`Edit ${k.name}`} onClick={() => setEditing(k.id)} />
                  <DeleteButton size="sm" label={`Delete ${k.name}`} onClick={() => remove(k.record)} />
                </span>
              )}
              {k.when && (
                <p className="pb-card__when">
                  <b>When</b> <Rich text={plainWords(k.when)} />
                </p>
              )}
              <ol className="pb-card__steps">
                {k.steps.map((st, j) => (
                  <li key={j}>
                    <Rich text={plainWords(st)} />
                  </li>
                ))}
              </ol>
              {k.payoff && (
                <p className="pb-card__payoff">
                  <Rich text={plainWords(k.payoff)} />
                </p>
              )}
              {k.raw && (
                <p className="pb-card__raw">
                  <Rich text={plainWords(k.raw)} />
                </p>
              )}
            </article>
          ),
        )}
        {adding && (
          <RecordForm<CardDraft>
            title="New play guide card"
            fields={PLAYBOOK_FIELDS}
            value={{ name: '', category: cat === 'all' ? 'offense' : cat, badge: '', when: '', stepsText: '', payoff: '', raw: '' }}
            className="isf-form pb__form"
            commitLabel="Add card"
            onCancel={() => setAdding(false)}
            onCommit={(d) => {
              const value: PlaybookCard = { id: newId(d.name, (c.playbook ?? []).map((x) => x.id), 'card'), ...cardOf(d), origin: 'homebrew' };
              act.command('add:playbook', { value });
              setAdding(false);
            }}
          />
        )}
        {!cards.length && !adding && <p className="ft__empty">No cards in this category.</p>}
      </div>
      {!adding && (
        <AddButton label="Add a play guide card" onClick={() => setAdding(true)}>
          Add card
        </AddButton>
      )}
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
        <button type="button" role="tab" aria-selected={tab === 'playbook'} className="fts__tab" onClick={() => setTab('playbook')}>
          Play guide <b>{count}</b>
        </button>
      </div>
      {tab === 'features' ? <Features /> : <Playbook />}
    </div>
  );
}
