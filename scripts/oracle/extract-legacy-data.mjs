// Copies the static rule tables out of legacy/index.html, character for character,
// into src/model/catalog/legacy-catalog.json. Run: node scripts/oracle/extract-legacy-data.mjs
// The texts are Charlie's own (already spoiler-checked); nothing is rewritten here.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const html = readFileSync(resolve(root, 'legacy/index.html'), 'utf8');

function grab(name) {
  const re = new RegExp(`const ${name} = ([\\s\\S]*?\\n {6}[\\]}]);`);
  const m = html.match(re);
  if (!m) throw new Error(`legacy constant not found: ${name}`);
  return new Function(`return (${m[1]});`)();
}

const out = {
  _source: 'legacy/index.html (Module 1 constants), extracted verbatim',
  abilities: grab('ABILITIES'),
  skills: grab('DEFAULT_SKILLS'),
  skillGuide: grab('SKILL_GUIDE'),
  selfStates: grab('TACTICAL_STATES'),
  targetStates: grab('TARGET_STATES'),
  conditions: grab('CONDITIONS'),
  roadmap: grab('ROADMAP_LEVELS'),
  defaults: {
    attacks: grab('DEFAULT_ATTACKS'),
    gear: grab('DEFAULT_GEAR'),
    feats: grab('DEFAULT_FEATS'),
    consumables: grab('DEFAULT_CONSUMABLES'),
    features: grab('DEFAULT_FEATURES'),
    cantrips: grab('DEFAULT_CANTRIPS'),
    spellsLv1: grab('DEFAULT_SPELLS_LV1'),
  },
};

const dest = resolve(root, 'src/model/catalog/legacy-catalog.json');
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log(
  `wrote ${dest}: ${out.skills.length} skills, ${out.conditions.length} conditions, ` +
    `${out.selfStates.length} self states, ${out.targetStates.length} target states, ${out.roadmap.length} roadmap rows`,
);
