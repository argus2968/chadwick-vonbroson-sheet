/**
 * Cards computed from the character: a roll's bonus as a sum ("roll:<id>", the mount's rolls
 * too), any other printed number as a sum ("card:<breakdown id>"; an attack row with no breakdown
 * is described from its fields), what a state does ("state:<id>"), what an item, feature, pool or
 * spell is ("item:<id>", "feature:<id>", "pool:<id>", "spell:<id>": the glossary entry when the
 * record has one, else a card generated from the record's own fields, so a record he makes
 * himself has a card too) and the proficiency bonus. Registered with configureTerms in App. Sums and rules text come from src/rules
 * (tooltips/rules.ts); the dice a roll uses right now come from the live state.
 */
import type { PlayController } from '../view/controller';
import type { RollSpec } from '../view/types';
import { poolWords } from '../primitives/kit';
import { describeWhere, signed } from '../view/format';
import type { Recharge } from '../../model/types';
import { poolMax } from '../../store/commands';
import { plainWords } from './plain';
import { rulesCard, termsCharacter } from './rules';
import { baseTerms, type TermSource, type TipEntry } from './source';

const KIND: Record<RollSpec['kind'], string> = { check: 'Ability check', save: 'Saving throw', skill: 'Skill check', tool: 'Tool check', attack: 'Attack roll', initiative: 'Initiative' };

/** The breakdown card behind a roll: "save:STR" is "save-STR", "skill:Sleight of Hand" is "skill-sleight-of-hand". */
function cardIdOf(spec: RollSpec): string {
  if (spec.id === 'initiative') return 'initiative';
  if (spec.id === 'save:concentration') return 'concentration-save';
  const at = spec.id.indexOf(':');
  const kind = spec.id.slice(0, at);
  const rest = spec.id.slice(at + 1);
  if (kind === 'attack') return `attack-hit-${rest}`;
  if (kind === 'skill') return `skill-${rest.toLowerCase().replace(/ /g, '-')}`;
  return `${kind}-${rest}`;
}

const RECHARGE_WORDS: Record<Recharge, string> = {
  short: 'Comes back on a short or long rest.',
  long: 'Comes back on a long rest.',
  dawn: 'Comes back at dawn.',
  dusk: 'Comes back at dusk.',
  manual: 'Comes back only when set by hand.',
};
const SCHOOL = (s?: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : '');
const COST_WORDS: Record<string, string> = { action: '1 action', bonus: '1 bonus action', reaction: '1 reaction', free: 'Free', object: 'Object interaction', none: 'No action', long: 'Longer than 1 action' };
const homebrew = (o?: string) => (o === 'homebrew' ? 'Homebrew' : '');
const withLevel = (src: { label: string; level?: number }) => (src.level ? `${src.label} ${src.level}` : src.label);

/** A feature record as a card: its glossary entry when it has one, else its own fields. */
function featureCard(id: string): TipEntry | undefined {
  const f = termsCharacter().features.find((x) => x.id === id);
  if (!f) return undefined;
  const known = f.ck ? baseTerms()[f.ck] : undefined;
  const tag = [withLevel(f.source), homebrew(f.origin)].filter(Boolean).join(' · ');
  if (known) return { ...known, tag: known.tag || tag };
  return { title: f.name, tag, body: [plainWords(f.brief), f.detail ?? ''].filter(Boolean).join('<br>') };
}

/** The class line of the name plate, from the live character: level, class label, what each class and subclass gives, hit dice. */
function classesCard(): TipEntry {
  const c = termsCharacter();
  const groups = new Map<string, string[]>();
  for (const f of c.features) {
    if (f.source.kind !== 'class' && f.source.kind !== 'subclass') continue;
    const label = f.source.label.replace(/\s+\d+$/, '');
    groups.set(label, [...(groups.get(label) ?? []), f.name]);
  }
  const dice = (Object.entries(c.vitals.hitDice) as [string, { max: number }][]).filter(([, h]) => h.max > 0).map(([d, h]) => `${h.max}${d}`);
  return {
    title: c.identity.classLabel || `Level ${c.level}`,
    tag: `Character level ${c.level}`,
    body: [...groups.entries()].map(([label, names]) => `<strong>${label}:</strong> ${names.join(', ')}.`).join('<br>') || 'No class features recorded yet.',
    lines: dice.length ? [`Hit dice: ${dice.join(' + ')}.`] : [],
  };
}

/** A pool of uses: how many are left, what it belongs to, when it comes back. */
function poolCard(id: string): TipEntry | undefined {
  const c = termsCharacter();
  const p = c.resources.find((x) => x.id === id);
  if (!p) return undefined;
  const max = poolMax(c, p);
  const owner = p.owner.kind === 'feature' ? c.features.find((f) => f.id === p.owner.id) : c.items.find((i) => i.id === p.owner.id);
  const known = p.ck ? baseTerms()[p.ck] : undefined;
  const ownerLink = owner ? (p.owner.kind === 'feature' ? `{{feature:${owner.id}|${owner.name}}}` : `{{item:${owner.id}|${owner.name}}}`) : '';
  const brief = owner && 'brief' in owner ? plainWords(owner.brief) : '';
  return {
    title: `${p.name} ${p.cur} / ${max}`,
    tag: ['Limited use', p.max === 'pb' ? 'equals the proficiency bonus' : '', p.die ? `d${p.die}` : '', homebrew(p.origin)].filter(Boolean).join(' · '),
    body: known?.body || [ownerLink ? `Uses of ${ownerLink}.` : '', brief].filter(Boolean).join(' '),
    ...(known?.note ? { note: known.note } : {}),
    lines: [`${p.cur} of ${max} left.`, RECHARGE_WORDS[p.recharge] ?? ''].filter(Boolean),
  };
}

/** A spell: its glossary entry when it has one, else level, school, casting time and its text. */
function spellCard(id: string): TipEntry | undefined {
  const s = termsCharacter().spells.find((x) => x.id === id);
  if (!s) return undefined;
  const lvl = s.level === 0 ? `${SCHOOL(s.school)} cantrip`.trim() : `Level ${s.level}${s.school ? ` ${s.school}` : ''}`;
  const comps = s.components ? [s.components.v && 'V', s.components.s && 'S', s.components.m && (s.components.material ? `M (${s.components.material})` : 'M')].filter(Boolean).join(', ') : 'No components (cast through an item)';
  const facts = [lvl, s.castingTime ? COST_WORDS[s.castingTime] : '', s.concentration ? 'Concentration' : '', homebrew(s.origin)].filter(Boolean).join(' · ');
  const known = s.ck ? baseTerms()[s.ck] : undefined;
  if (known) return { ...known, tag: known.tag || facts, lines: [`Components: ${comps}.`] };
  return { title: s.name, tag: facts, body: [plainWords(s.brief), s.detail ?? ''].filter(Boolean).join('<br>') || (s.knownVia ? `Known through ${s.knownVia}.` : ''), lines: [`Components: ${comps}.`] };
}

export function makeDynamicTerms(get: () => PlayController): TermSource {
  /** An attack row the engine has no breakdown card for (a custom row): the card is the row itself. */
  const attackRowCard = (key: string): TipEntry | undefined => {
    const m = /^card:attack-(?:hit|damage)-(.+)$/.exec(key);
    if (!m) return undefined;
    const a = get().view.attacks.find((x) => x.id === m[1]);
    if (!a) return undefined;
    return {
      title: a.name,
      tag: [a.weapon, a.range].filter(Boolean).join(' · '),
      body: plainWords(a.notes.join(' ')),
      ...(a.toHit ? { parts: a.toHit.parts, total: signed(a.toHit.bonus) } : {}),
      lines: [`Damage: ${a.damage.terms.map((t) => `${t.count}d${t.sides}${t.type ? ` ${t.type}` : ''}`).join(' + ')}${a.damage.flat ? ` ${signed(a.damage.flat)}` : ''}.`],
    };
  };
  return (key) => {
    const c = get();
    const { view, live } = c;
    if (key.startsWith('roll:')) {
      const id = key.slice(5);
      const all: { spec: RollSpec; body?: string }[] = [
        ...view.abilities.map((a) => ({ spec: a.roll })),
        ...view.saves.map((s) => ({ spec: s.roll })),
        ...view.skills.map((s) => ({ spec: s.roll, body: s.use })),
        ...view.tools.map((t) => ({ spec: t.roll, body: t.note })),
        ...view.attacks.flatMap((a) => (a.toHit ? [{ spec: a.toHit, body: `${a.weapon}. ${a.range}.` }] : [])),
        { spec: view.vitals.initiative },
        { spec: view.vitals.concentrationSave },
        ...view.explore.checks.map((x) => ({ spec: x.roll, body: x.use })),
        ...(view.mount
          ? [view.mount.attack.toHit, ...view.mount.saves].map((spec) => ({
              spec,
              body: `${view.mount!.name} rolls on its own: his conditions, states and roll mode do not touch it.${view.mount!.sharedSpells.length ? ` While he rides it, it shares ${view.mount!.sharedSpells.join(', ')}.` : ''}`,
            }))
          : []),
      ];
      const hit = all.find((x) => x.spec.id === id);
      if (!hit) return undefined;
      const { spec } = hit;
      const found = rulesCard(cardIdOf(spec));
      // the card is used only when it is the same number the sheet prints
      const card = found && found.value === spec.bonus ? found : undefined;
      return {
        title: `${spec.label} ${signed(spec.bonus)}`,
        tag: `${KIND[spec.kind]} · d20 ${signed(spec.bonus)}`,
        body: card?.body || hit.body || '',
        ...(card?.note ? { note: card.note } : {}),
        parts: card?.parts ?? spec.parts,
        total: signed(spec.bonus),
        lines: [`Rolls now: ${poolWords(c.outlook(spec))}.`],
      };
    }
    if (key.startsWith('card:')) {
      const card = rulesCard(key.slice(5));
      if (!card) return attackRowCard(key);
      return {
        title: `${card.title} ${card.total}`,
        tag: card.tag || 'Where the number comes from',
        body: card.body,
        ...(card.note ? { note: card.note } : {}),
        parts: card.parts,
        total: card.limit !== undefined ? `${card.total} of ${card.limit}` : card.total,
        plainFirst: card.plainFirst,
        ...(card.dice.length ? { lines: card.dice.map((d) => `Dice: ${d}`) } : {}),
      };
    }
    if (key.startsWith('state:')) {
      const id = key.slice(6);
      const groups = [
        ['Condition', 'cond-', view.states.conditions],
        ['Your situation', 'st-', view.states.self],
        ['The target', 'tst-', view.states.target],
      ] as const;
      for (const [tag, pre, defs] of groups) {
        const d = defs.find((x) => x.id === id);
        if (!d) continue;
        const rule = baseTerms()[pre + id];
        return rule ? { ...rule, tag: rule.tag || tag } : { title: d.name, tag, body: d.effect };
      }
      return undefined;
    }
    if (key === 'proficiency-bonus') {
      // built from the live character: the old glossary entry names one character's features
      const pb = view.vitals.proficiencyBonus;
      const ch = termsCharacter();
      const pbPools = ch.resources.filter((r) => r.max === 'pb').map((r) => r.name);
      return {
        title: `Proficiency bonus ${signed(pb)}`,
        tag: 'PHB p. 15, p. 163',
        body: `Added to attack rolls, ability checks and saving throws you are proficient in, and to your spell save DC and spell attack. Expertise adds it twice (${signed(2 * pb)}).${pbPools.length ? ` It is also how many uses you get of ${pbPools.join(', ')}.` : ''}`,
        parts: [{ label: `Character level ${termsCharacter().level}`, value: pb }],
        total: signed(pb),
        lines: ['+2 at levels 1 to 4, +3 at 5 to 8, +4 at 9 to 12, +5 at 13 to 16, +6 at 17 to 20.'],
      };
    }
    if (key === 'identity:classes') return classesCard();
    if (key === 'identity:alignment') {
      const ch = termsCharacter();
      return {
        title: ch.identity.alignment || 'Alignment',
        tag: 'PHB p. 122',
        body: 'Your character’s moral and ethical outlook. It describes how the character tends to act; it does not limit what the character may do.',
      };
    }
    if (key.startsWith('feature:')) return featureCard(key.slice(8));
    if (key.startsWith('pool:')) {
      const id = key.slice(5);
      const own = poolCard(id);
      if (own) return own;
      // a pool the screen makes from something else (a spell-storing item's levels)
      const p = view.pools.find((x) => x.id === id);
      if (!p) return undefined;
      const left = live.pools[p.id] ?? 0;
      const item = live.items.find((i) => p.term === `item:${i.id}` || p.term === i.term);
      return {
        title: `${p.name} ${left} / ${p.max}`,
        tag: ['Limited use', p.note ?? ''].filter(Boolean).join(' · '),
        body: item ? `Held by {{item:${item.id}|${item.name}}}.` : p.note ?? '',
        lines: [`${left} of ${p.max} left.`],
      };
    }
    if (key.startsWith('spell:')) return spellCard(key.slice(6));
    if (key.startsWith('item:')) {
      const it = live.items.find((i) => i.id === key.slice(5));
      if (!it) return undefined;
      const where = `Where: ${describeWhere(it, live.items)}${it.where.at === 'container' ? ' (1 action to retrieve)' : ''}.`;
      const known = it.term ? baseTerms()[it.term] : undefined;
      if (known) return { ...known, lines: [where] };
      return { title: it.qty > 1 ? `${it.name} × ${it.qty}` : it.name, tag: [it.kind, it.rarity, it.attuned ? 'attuned' : ''].filter(Boolean).join(' · '), body: plainWords(it.summary ?? ''), lines: [where] };
    }
    return undefined;
  };
}
