/** Reviewer proof: rule cards read for the wizard character (no browser). */
import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { setTermsCharacter, rulesTerms } from '../../../src/ui/tooltips/rules';
import { parseCharacter } from '../../../src/model/schema';

it('cards for the wizard', () => {
  const raw = JSON.parse(readFileSync('docs/design/shots/m3/proof/generic/wizard.json', 'utf8'));
  const p = parseCharacter(raw);
  if (!p.ok) throw new Error('bad wizard');
  setTermsCharacter(() => p.character);
  const t = rulesTerms() as Record<string, { title?: string; plain?: string; raw?: string; tag?: string }>;
  const keys = ['proficiency-bonus', 'multiclass-breakdown', 'alignment-law', 'hp-breakdown', 'card:spell-dc', 'card:spell-attack', 'card:max-hp-phb', 'card:ac', 'card:initiative', 'spellcasting', 'sneak-attack', 'trance'];
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const e = t[k];
    out[k] = e ? { title: e.title, tag: e.tag, text: String(e.plain ?? '').replace(/<[^>]+>/g, '').slice(0, 300), raw: String(e.raw ?? '').replace(/<[^>]+>/g, '').slice(0, 200) } : '(not in base terms)';
  }
  writeFileSync('docs/design/shots/m3/proof/generic/tooltips-report.json', JSON.stringify(out, null, 2));
});
