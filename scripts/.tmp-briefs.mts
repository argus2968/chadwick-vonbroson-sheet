// scratch: which rulings change a printed number for the default character (kept out of the build)
import { makeDefaultCharacter } from '../src/model/seed.ts';
import { listRulings, previewCommand } from '../src/engine/index.ts';
import { numberChanges } from '../src/ui/panels/sheetNumbers.ts';
const c = makeDefaultCharacter();
for (const r of listRulings(c)) {
  const p = previewCommand(c, 'setRuling', { id: r.id, value: !r.value });
  const ch = p.ok ? numberChanges(c, p.character) : [];
  console.log(r.id, r.value, '|', ch.map((x) => `${x.label} ${x.from}->${x.value}`).join('; '));
}
const h = previewCommand(c, 'setHouseRule', { id: 'maxHpPerLevel', on: false });
console.log('house', h.ok && numberChanges(c, h.character).map((x) => `${x.label} ${x.from}->${x.value}`).join('; '));
