import { it } from 'vitest';
import { makeDefaultCharacter } from '../../src/model';
import { derive } from '../../src/engine/derive';
import { buildView } from '../../src/ui/view/adapter/buildView';
import { rulingsOf } from '../../src/engine/rulings';
it('probe', () => {
  const c = makeDefaultCharacter();
  const v = buildView(c, derive(c, rulingsOf(c)), rulingsOf(c));
  console.log(v.features.map((f) => `${f.name} | ${f.brief} | ${f.source} | ${f.term}`).join('\n'));
  console.log(v.reactions.map((f) => `${f.name} | ${f.effect}`).join('\n'));
  console.log(v.bonusActions.map((f) => `${f.name} | ${f.effect}`).join('\n'));
  console.log(c.items.filter((i) => v.quickItemIds.includes(i.id)).map((i) => `${i.name} | ${i.note}`).join('\n'));
  console.log(JSON.stringify(v.terms), JSON.stringify(v.vitals.senses), JSON.stringify(v.vitals.acParts));
  console.log(JSON.stringify(c.proficiencies.languages), JSON.stringify(c.proficiencies.armor), JSON.stringify(c.proficiencies.weapons));
  console.log(JSON.stringify(c.resources.map((r) => [r.id, r.name, r.max, r.recharge, r.owner])));
});
