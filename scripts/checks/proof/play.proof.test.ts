/** Reviewer proof: the wizard plays (rolls, casts, rests) through the adapter; records the DM lines. */
import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { createSheetStore, memoryStorage, STORAGE_KEY } from '../../../src/store';
import { createPlayAdapter } from '../../../src/ui/view/adapter';

it('wizard plays', async () => {
  const wiz = readFileSync('docs/design/shots/m3/proof/generic/wizard-label.json', 'utf8');
  const storage = memoryStorage({ [STORAGE_KEY]: wiz });
  const store = createSheetStore({ storage, now: () => 1_000, rng: () => 0.5 });
  const ad = createPlayAdapter({ store, uiStorage: memoryStorage(), rng: () => 0.7, clipboard: { writeText: async () => {} }, now: () => 1_000 });
  const act = ad.actions;
  const c = () => ad.getController();
  const log: unknown[] = [];
  const snap = (what: string) => log.push({ what, dm: c().live.dmLines, refusal: c().live.refusal, warnings: c().live.warnings, pools: c().live.pools, hp: c().live.hp ?? (c().live as any).vitals });
  const fb = c().view.attacks.find((a) => a.name === 'Fire Bolt')!;
  act.roll(fb.toHit!); snap('fire bolt to hit');
  act.rollDamage(fb.id); snap('fire bolt damage');
  act.castSpell('magic-missile', 'slot:wizard-slots-1'); snap('magic missile slot 1');
  act.castSpell('shatter', 'slot:wizard-slots-2'); snap('shatter slot 2');
  act.castSpell('shatter', 'slot:wizard-slots-2'); snap('shatter slot 2 again');
  act.castSpell('shatter', 'slot:wizard-slots-2'); snap('shatter slot 2 none left');
  act.command('scribeScroll', { spell: 'shatter' }); snap('scribe shatter scroll');
  act.damage(25); snap('damage 25');
  act.rollDeathSave(); snap('death save');
  act.heal(5); snap('heal 5');
  act.rest('short'); snap('short rest');
  act.rest('long'); snap('long rest');
  act.command('useFeature', { featureId: 'arcane-recovery' }); snap('useFeature arcane recovery');
  writeFileSync('docs/design/shots/m3/proof/generic/play-report.json', JSON.stringify(log, null, 2));
  ad.destroy();
});
