/**
 * The editing kit lab: every control in every state, on the sheet's own tokens. Values are
 * Chadwick's real defaults (makeDefaultCharacter), held in local state; nothing touches the store.
 * Rule warnings here are written for the lab to show how a warning looks beside its field.
 */
import { useEffect, useState } from 'react';
import { makeDefaultCharacter } from '../../../model/seed';
import type { Item, ProfRank } from '../../../model/types';
import {
  AddButton,
  DeleteButton,
  EditButton,
  EditList,
  NumberField,
  RankToggle,
  RecordForm,
  SelectField,
  TextField,
  ToggleField,
  UndoStrip,
  itemFields,
  onEditEvent,
  type EditEvent,
  type RuleWarning,
} from '..';

const seed = makeDefaultCharacter();

const Spec = ({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) => (
  <section className="lab-spec" data-wide={wide}>
    <h2 className="lab-spec__title">{title}</h2>
    <div className="lab-spec__body">{children}</div>
  </section>
);

type ItemDraft = {
  name: string;
  kind: string;
  qty: number;
  weight: number | null;
  rarity: string;
  loc: string;
  attunement: { required: boolean; attuned: boolean };
  charges: { max: number | null; recharge: string };
  source: string;
  note: string;
};

const locKey = (i: Item): string =>
  'slot' in i.loc ? `slot:${i.loc.slot}` : 'carried' in i.loc ? 'carried' : 'container' in i.loc ? `container:${i.loc.container}` : 'stash' in i.loc ? `stash:${i.loc.stash}` : 'unplaced';

const SLOT_NAMES: [string, string][] = [
  ['main-hand', 'Main hand'],
  ['off-hand', 'Off hand'],
  ['armor', 'Body'],
  ['cloak', 'Shoulders'],
  ['neck', 'Neck'],
  ['finger', 'Finger'],
  ['feet', 'Feet'],
  ['belt', 'Belt'],
  ['pocket', 'Pocket'],
  ['worn', 'Worn'],
  ['skin', 'Skin'],
];
const LOCATIONS = [
  ...SLOT_NAMES.map(([id, label]) => ({ value: `slot:${id}`, label })),
  { value: 'carried', label: 'Carried' },
  ...seed.items.filter((i) => i.container).map((i) => ({ value: `container:${i.id}`, label: i.name })),
  ...seed.places.map((p) => ({ value: `stash:${p.id}`, label: p.name })),
  { value: 'unplaced', label: 'Not placed yet' },
];

const toDraft = (i: Item): ItemDraft => ({
  name: i.name,
  kind: i.kind,
  qty: i.qty,
  weight: i.weight,
  rarity: i.rarity ?? '',
  loc: locKey(i),
  attunement: i.attunement ?? { required: false, attuned: false },
  charges: { max: null, recharge: 'long' },
  source: i.source ?? '',
  note: i.note ?? '',
});

/** Lab-only warnings, to show the look: attuning a fourth item, a negative-weight guess. */
function itemWarnings(attunedElsewhere: number) {
  return (d: Record<string, unknown>): Record<string, RuleWarning[]> => {
    const att = d.attunement as { required?: boolean; attuned?: boolean } | undefined;
    const out: Record<string, RuleWarning[]> = {};
    if (att?.required && att.attuned && attunedElsewhere >= 3)
      out['attunement.attuned'] = [{ text: `A fourth attuned item: the limit is three.`, source: 'DMG p. 138' }];
    return out;
  };
}

export function Lab() {
  const [hp, setHp] = useState(seed.vitals.hp);
  const [weight, setWeight] = useState<number | null>(seed.items.find((i) => i.id === 'shadow-step-boots')?.weight ?? null);
  const [str, setStr] = useState(seed.abilities.STR);
  const [dex, setDex] = useState(seed.abilities.DEX);
  const [name, setName] = useState(seed.identity.name);
  const [flaws, setFlaws] = useState(seed.identity.roleplay.flaws);
  const [dmg, setDmg] = useState('1d8+5 + 2d8');
  const [align, setAlign] = useState(seed.identity.alignment);
  const [recharge, setRecharge] = useState('long');
  const [stealth, setStealth] = useState<ProfRank>(seed.proficiencies.skills.stealth);
  const [athletics, setAthletics] = useState<ProfRank>(seed.proficiencies.skills.athletics);
  const [saveRank, setSaveRank] = useState<ProfRank>(1);
  const [attuned, setAttuned] = useState(true);
  const [items, setItems] = useState<Item[]>(seed.items.filter((i) => 'slot' in i.loc).slice(0, 6));
  const [deleted, setDeleted] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(true);
  const [log, setLog] = useState<EditEvent[]>([]);
  useEffect(() => onEditEvent((e) => setLog((l) => [e, ...l].slice(0, 6))), []);

  const attunedCount = items.filter((i) => i.attunement?.attuned).length;
  const ALIGNMENTS = ['Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'True Neutral', 'Chaotic Neutral', 'Lawful Evil', 'Neutral Evil', 'Chaotic Evil'].map((a) => ({ value: a, label: a }));

  return (
    <main className="lab">
      <header className="lab__head">
        <h1>Editing kit</h1>
        <p>Every control takes a value and an onCommit. Enter commits, Esc puts back, arrows step. Warnings show, never block.</p>
        <ol className="lab__log" aria-label="Last edit events">
          {log.map((e, i) => (
            <li key={i}>
              {e.kind}
              {e.target ? ` · ${e.target}` : ''}
              {e.direction ? ` · ${e.direction > 0 ? '+' : '-'}` : ''}
              {e.warned ? ' · warned' : ''}
            </li>
          ))}
        </ol>
      </header>

      <div className="lab__grid">
        <Spec title="Number · stepper and typing">
          <NumberField label="Hit points" value={hp} onCommit={(v) => setHp(v ?? 0)} min={0} size="lg" />
          <div className="lab-row">
            <NumberField label="Strength" value={str} onCommit={(v) => setStr(v ?? 0)} min={1} max={30} />
            <NumberField
              label="Dexterity"
              value={dex}
              onCommit={(v) => setDex(v ?? 0)}
              min={1}
              max={30}
              warnings={dex > 20 ? [{ text: 'Above 20: ability scores top out at 20 without a magic item.', source: 'PHB p. 173' }] : undefined}
            />
          </div>
          <div className="lab-row">
            <NumberField label="Weight of one" value={weight} onCommit={setWeight} nullable unit="lb" step={0.25} min={0} size="sm" hint="Empty: no source states it" />
            <NumberField label="Disabled" value={3} onCommit={() => {}} size="sm" disabled />
          </div>
        </Spec>

        <Spec title="Text · one line and several">
          <TextField label="Character name" value={name} onCommit={setName} size="lg" required />
          <TextField label="Flaws" value={flaws} onCommit={setFlaws} multiline />
          <TextField
            label="Damage"
            value={dmg}
            onCommit={setDmg}
            mono
            validate={(t) => (/^\s*(\d*d\d+|\d+)(\s*[+-]\s*(\d*d\d+|\d+))*\s*$/i.test(t) ? null : 'Dice like 1d8+3 or 2d6 + 1d4.')}
            hint="Try typing 1d8+x and Enter"
          />
        </Spec>

        <Spec title="Select · list and segmented">
          <SelectField<string> label="Alignment" value={align} options={ALIGNMENTS} onCommit={setAlign} />
          <SelectField<string>
            label="Comes back"
            value={recharge}
            onCommit={setRecharge}
            options={[
              { value: 'short', label: 'Short' },
              { value: 'long', label: 'Long' },
              { value: 'dawn', label: 'Dawn' },
              { value: 'manual', label: 'By hand' },
            ]}
          />
          <SelectField<string> label="Not chosen" value={null} options={ALIGNMENTS} onCommit={setAlign} size="sm" />
        </Spec>

        <Spec title="Rank · none, proficient, expertise">
          <RankToggle label="Stealth" value={stealth} onCommit={setStealth} />
          <RankToggle label="Constitution save" value={saveRank} onCommit={setSaveRank} maxRank={1} labels={['No', 'Proficient', '']} />
          <div className="lab-skillrows">
            <div className="lab-skillrow">
              <RankToggle variant="mark" name="Stealth" value={stealth} onCommit={setStealth} />
              <span>Stealth</span>
              <b>+{4 + stealth * 3 + 1}</b>
            </div>
            <div className="lab-skillrow">
              <RankToggle
                variant="mark"
                name="Athletics"
                value={athletics}
                onCommit={setAthletics}
                warnings={athletics === 2 ? [{ text: 'Expertise without a feature that grants it.', source: 'PHB p. 96' }] : undefined}
              />
              <span>Athletics</span>
              <b>{-1 + athletics * 3 + 1 >= 0 ? '+' : ''}{-1 + athletics * 3 + 1}</b>
            </div>
          </div>
        </Spec>

        <Spec title="Toggle, add, edit, delete">
          <ToggleField label="Attuned" value={attuned} onCommit={setAttuned} />
          <div className="lab-row lab-row--tight">
            <AddButton label="Add item">Add item</AddButton>
            <AddButton label="Add" size="sm" />
            <EditButton label="Edit Shadow-Step Boots" />
            <DeleteButton label="Delete Shadow-Step Boots" />
            <EditButton label="Edit" size="sm" />
            <DeleteButton label="Delete" size="sm" />
          </div>
          {deleted ? (
            <UndoStrip what={deleted} onUndo={() => setDeleted(null)} onExpire={() => setDeleted(null)} ms={600000} />
          ) : (
            <button type="button" className="ek-btn" onClick={() => setDeleted('Silvered Dagger')}>
              Show the undo strip
            </button>
          )}
        </Spec>

        <Spec title="Record form · built from a field list" wide>
          {formOpen ? (
            <RecordForm<ItemDraft>
              title={`Edit ${seed.items.find((i) => i.id === 'ring-of-spell-storing')!.name}`}
              fields={itemFields(LOCATIONS)}
              value={toDraft(seed.items.find((i) => i.id === 'ring-of-spell-storing')!)}
              warnings={itemWarnings(3)}
              recordType="item"
              onCommit={() => setFormOpen(false)}
              onCancel={() => setFormOpen(false)}
            />
          ) : (
            <button type="button" className="ek-btn" onClick={() => setFormOpen(true)}>
              Open the form again
            </button>
          )}
        </Spec>

        <Spec title="Edit list · + / edit / x with undo in place" wide>
          <EditList<Item, ItemDraft>
            items={items}
            noun="item"
            getId={(i) => i.id}
            getLabel={(i) => i.name}
            renderItem={(i) => (
              <span className="lab-item">
                <b>{i.qty > 1 ? `${i.qty} × ` : ''}{i.name}</b>
                <small>{i.weight == null ? '? lb' : `${i.weight * i.qty} lb`}</small>
                {i.attunement?.attuned && <small className="lab-att">attuned</small>}
              </span>
            )}
            rowWarned={(i) => !!i.attunement?.attuned && attunedCount > 3}
            fields={itemFields(LOCATIONS)}
            toDraft={toDraft}
            blank={() => ({ name: '', kind: 'gear', qty: 1, weight: null, rarity: '', loc: 'carried', attunement: { required: false, attuned: false }, charges: { max: null, recharge: 'long' }, source: '', note: '' })}
            warnings={itemWarnings(attunedCount)}
            onAdd={(d) =>
              setItems((list) => [
                ...list,
                { id: `lab-${Date.now()}`, name: d.name, kind: d.kind as Item['kind'], qty: d.qty, weight: d.weight, weightSource: 'user', rarity: null, attunement: d.attunement.required ? d.attunement : null, ck: null, note: d.note || null, source: d.source || null, loc: { carried: true }, effects: [] },
              ])
            }
            onUpdate={(item, d) =>
              setItems((list) => list.map((i) => (i.id === item.id ? { ...i, name: d.name, qty: d.qty, weight: d.weight, note: d.note || null, attunement: d.attunement.required ? d.attunement : null } : i)))
            }
            onRemove={(item) => setItems((list) => list.filter((i) => i.id !== item.id))}
            onRestore={(item, index) => setItems((list) => [...list.slice(0, index), item, ...list.slice(index)])}
          />
        </Spec>
      </div>
    </main>
  );
}
