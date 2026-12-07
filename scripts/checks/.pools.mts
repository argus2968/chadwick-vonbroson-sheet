// scratch (Claude's working script; safe to delete)
import { makeDefaultCharacter } from '../../src/model/seed';
const c = makeDefaultCharacter();
for (const r of c.resources) console.log(r.id, '|', r.name, '|', JSON.stringify(r.owner));
