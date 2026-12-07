// Prints parts of the play view the adapter builds for the default character, without a browser.
// Usage: node scripts/checks/table/dump-view.mjs [attacks|bonus|reactions|spells|items|pools|boosts|states|hand|all]
import { createServer } from 'vite';

const what = process.argv[2] ?? 'all';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { createPlayAdapter } = await server.ssrLoadModule('/src/ui/view/adapter/index.ts');
  const { createSheetStore, memoryStorage } = await server.ssrLoadModule('/src/store/index.ts');
  const store = createSheetStore({ storage: memoryStorage(), now: () => 1000, rng: () => 0.5 });
  const adapter = createPlayAdapter({ store, uiStorage: memoryStorage(), rng: () => 0.5, clipboard: null, now: () => 1000 });
  const c = adapter.getController();
  const v = c.view;
  const out = {};
  const want = (k) => what === 'all' || what === k;
  if (want('attacks')) out.attacks = v.attacks;
  if (want('bonus')) out.bonusActions = v.bonusActions;
  if (want('reactions')) out.reactions = v.reactions;
  if (want('spells')) out.spells = v.spells;
  if (want('items')) out.items = { quick: v.quickItemIds, items: v.inventory.items.map((i) => ({ id: i.id, name: i.name, kind: i.kind, where: i.where, use: i.use, attuned: i.attuned, tags: i.tags })) };
  if (want('pools')) out.pools = { pools: v.pools, live: c.live.pools, ring: c.live.ringSpells };
  if (want('boosts')) out.rollBoosts = v.rollBoosts;
  if (want('states')) out.states = v.states;
  if (want('hand')) {
    const mod = await server.ssrLoadModule('/src/ui/table/hand.ts').catch(() => null);
    if (mod?.buildHand) out.hand = mod.buildHand(c);
  }
  console.log(JSON.stringify(out, null, 1));
  adapter.destroy();
} finally {
  await server.close();
}
