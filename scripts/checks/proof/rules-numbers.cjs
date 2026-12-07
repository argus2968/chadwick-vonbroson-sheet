// Rules lens: compare the default sheet's numbers on screen (button labels dumped by rules-explore.mjs)
// to the old sheet's recorded screen (tests/oracle/fixtures.json, default case).
// Usage: node scripts/checks/proof/rules-explore.mjs > x.txt; node scripts/checks/proof/rules-numbers.cjs x.txt
const fs = require('fs');
const t = fs.readFileSync(process.argv[2], 'utf8');
const f = require('../../../tests/oracle/fixtures.json');
const d = f.cases.find((c) => c.name === 'default').dom;
let bad = 0, n = 0;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const row of d.skills) {
  const m = row.match(/^([+-]\d+) (.+?) \(/); const name = m[2], v = m[1]; n++;
  const g = t.match(new RegExp('\\| ' + esc(name) + ', ([+-]\\d+)'));
  if (!g || g[1] !== v) { bad++; console.log('skill mismatch', name, v, g && g[1]); }
}
const ab = { STR: 'Strength', DEX: 'Dexterity', CON: 'Constitution', INT: 'Intelligence', WIS: 'Wisdom', CHA: 'Charisma' };
for (const [k, row] of Object.entries(d.saves)) {
  n++; const v = row.split(' ')[0]; const g = t.match(new RegExp(ab[k] + ' save, ([+-]\\d+)'));
  if (!g || g[1] !== v) { bad++; console.log('save mismatch', k, v, g && g[1]); }
}
const pairs = [
  ['initiative', /Roll initiative, ([+-]\d+)/, d.ids.btnRollInit.match(/([+-]\d+) Initiative/)[1]],
  ['AC', /Armor class (\d+)\./, d.ids.svgAcNum],
  ["Thieves' Tools", /Thieves' Tools, ([+-]\d+)/, d.ids.valThievesBonus],
  ['Rapier BB to hit', /Roll to hit with Booming Blade, ([+-]\d+)/, d.attacks.find((a) => a.id === 'atk-bb').hit],
  ['Longbow to hit', /Roll to hit with Longbow, ([+-]\d+)/, d.attacks.find((a) => a.id === 'atk-bow').hit],
  ['Dagger to hit', /Roll to hit with Silvered Dagger, melee, ([+-]\d+)/, d.attacks.find((a) => a.id === 'atk-dag').hit],
  ['BB average', /Roll damage for Booming Blade, average ([\d.]+)/, '24.5'],
  ['GFB average', /Roll damage for Green-Flame Blade, average ([\d.]+)/, '24.5'],
  ['Mind Sliver average', /Roll damage for Mind Sliver, average ([\d.]+)/, '7.0'],
  ['Longbow average', /Roll damage for Longbow, average ([\d.]+)/, '8.5'],
];
for (const [name, re, want] of pairs) {
  n++; const g = t.match(re);
  if (!g || g[1] !== want) { bad++; console.log('mismatch', name, 'old', want, 'new', g && g[1]); } else console.log('ok', name, want);
}
console.log('old passives', d.ids.boxPassivePerc, d.ids.valPassIns, d.ids.valPassInv, 'PB', d.ids.boxProfBonus, 'HP', d.ids.inpMaxHp, 'speed', d.ids.inpSpeed);
console.log('compared', n, 'mismatches', bad);
