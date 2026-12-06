/**
 * Cards computed from the character: a roll's bonus as a sum ("roll:<id>"), any other printed
 * number as a sum ("card:<breakdown id>"), what a state does ("state:<id>") and what an item is
 * ("item:<id>"). Registered with configureTerms in App. Sums and rules text come from src/rules
 * (tooltips/rules.ts); the dice a roll uses right now come from the live state.
 */
import type { PlayController } from '../view/controller';
import type { RollSpec } from '../view/types';
import { poolWords } from '../primitives/kit';
import { describeWhere } from '../session/session';
import { signed } from '../session/dice';
import { rulesCard } from './rules';
import { baseTerms, type TermSource } from './source';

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

export function makeDynamicTerms(get: () => PlayController): TermSource {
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
      if (!card) return undefined;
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
    if (key.startsWith('item:')) {
      const it = live.items.find((i) => i.id === key.slice(5));
      if (!it) return undefined;
      const where = `Where: ${describeWhere(it, live.items)}${it.where.at === 'container' ? ' (1 action to retrieve)' : ''}.`;
      const known = it.term ? baseTerms()[it.term] : undefined;
      if (known) return { ...known, lines: [where] };
      return { title: it.qty > 1 ? `${it.name} × ${it.qty}` : it.name, tag: [it.kind, it.rarity, it.attuned ? 'attuned' : ''].filter(Boolean).join(' · '), body: it.summary ?? '', lines: [where] };
    }
    return undefined;
  };
}
