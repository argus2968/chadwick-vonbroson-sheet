/**
 * TEST ONLY. A layout stress view for development builds: open the dev server with `?stress` and
 * the sheet renders the real character plus three extra attacks, two extra pools, a longer feature
 * list and one more class on the name plate, so the elastic layout can be checked with more
 * content than this character has. The copies are marked "(test copy)". App.tsx reads the flag only
 * when `import.meta.env.DEV` is true, so production builds never contain or apply it.
 */
import type { PlayController } from '../view/controller';

export function isStress(): boolean {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('stress');
}

export function withStress(c: PlayController): PlayController {
  const v = c.view;
  const acts = v.attacks.filter((a) => a.cost === 'action');
  const attacks = acts.length
    ? [0, 1, 2].map((i) => {
        const a = acts[i % acts.length]!;
        return { ...a, id: `stress-atk-${i}`, name: `${a.name} (test copy ${i + 1})`, notes: [...a.notes, 'A longer note to wrap onto a second line, so the row has to grow with its content.'] };
      })
    : [];
  const pools = v.pools
    .filter((p) => !p.pips)
    .slice(0, 2)
    .map((p, i) => ({ ...p, id: `stress-pool-${i}`, name: `${p.name} (test copy)` }));
  const features = v.features.slice(0, 8).map((f, i) => ({ ...f, name: `${f.name} (test copy ${i + 1})`, term: undefined }));
  const livePools = { ...c.live.pools };
  for (const p of pools) livePools[p.id] = p.max;
  return {
    ...c,
    view: {
      ...v,
      identity: { ...v.identity, classes: [...v.identity.classes, { name: 'Test copy class', level: 1 }] },
      attacks: [...v.attacks, ...attacks],
      pools: [...v.pools, ...pools],
      features: [...v.features, ...features],
    },
    live: { ...c.live, pools: livePools },
  };
}
