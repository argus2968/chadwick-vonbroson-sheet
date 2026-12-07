// Builds a small non-Chadwick character with registered commands only (a level 3 wizard with one hit die kind) for the panels-fix proof.
import { writeFileSync } from 'node:fs';
import { runOn } from '../../../src/engine/registry';
import { makeDefaultCharacter } from '../../../src/model';
let c = makeDefaultCharacter();
const call = (name: string, args?: unknown) => {
  const r = runOn(c, name, args, { now: 1000, rng: () => 0.5 });
  if (!r.ok) console.error(name, r.error);
  else c = r.character;
};
call('updateIdentity', { patch: { name: 'Ysolde Varn', classLabel: 'Wizard 3 (School of Evocation)', alignment: 'Lawful Neutral' } });
for (const f of [...c.features]) call('remove:features', { id: f.id });
call('add:features', { value: { id: 'arcane-recovery', name: 'Arcane Recovery', source: { kind: 'class', label: 'Wizard', level: 1 }, ck: null, brief: 'Recover spell slots on a short rest.', detail: null, effects: [] } });
writeFileSync(process.argv[2] ?? 'wizard-pf.json', JSON.stringify(c));
console.log('ok', c.identity.name, c.progression.length, JSON.stringify(c.vitals.hitDice));
