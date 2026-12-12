/**
 * Place Manifest Discovery (`GET /api/places` -> `PlaceSummary[]`, Contract B7).
 *
 * Reads real `place.json` manifests from `userPlacesDir` and bundled `assetsDir/places`
 * without touching Three.js, plus provides built-in fallback summaries when no disk art is staged.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ALL_VIBES, normalizeVibe, type PlaceSummary, type Vibe } from '@table/engine';

const BUILTIN_PLACES: readonly PlaceSummary[] = [
  {
    id: 'gilded-anchor',
    title: 'The Gilded Anchor',
    line: 'Rain on harbor timber, low lanterns, salt and spilled ale.',
    stands: ['floor', 'balcony', 'cellar'],
    vibes: ['firelit', 'dusk', 'night', 'storm', 'plain'],
  },
  {
    id: 'watch-hill',
    title: 'Watch Hill Overlook',
    line: 'Wind in tall grass above the coast road.',
    stands: ['crest', 'road', 'tree'],
    vibes: ['day', 'dawn', 'dusk', 'fog', 'storm', 'plain'],
  },
];

function parseVibes(raw: unknown): Vibe[] {
  if (!Array.isArray(raw)) return ['plain'];
  const out: Vibe[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const v = normalizeVibe(item);
    if ((ALL_VIBES as readonly string[]).includes(v) && !out.includes(v)) {
      out.push(v);
    }
  }
  return out.length > 0 ? out : ['plain'];
}

function readPlaceDir(baseDir: string, out: Map<string, PlaceSummary>): void {
  const abs = resolve(baseDir);
  if (!existsSync(abs)) return;
  let entries;
  try {
    entries = readdirSync(abs, { withFileTypes: true });
  } catch {
    return;
  }

  for (const ent of entries) {
    if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
    const manifestPath = join(abs, ent.name, 'place.json');
    if (!existsSync(manifestPath)) continue;
    try {
      const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
      const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : ent.name;
      const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : id;
      const line = typeof raw.line === 'string' ? raw.line : '';
      const standsObj =
        (raw.stands && typeof raw.stands === 'object' ? raw.stands : null) ??
        (raw.zones && typeof raw.zones === 'object' ? raw.zones : null);
      const stands = standsObj ? Object.keys(standsObj as Record<string, unknown>) : ['floor'];
      const vibes = parseVibes(raw.vibes ?? (typeof raw.vibe === 'string' ? [raw.vibe] : ['plain']));
      out.set(id, { id, title, line, stands, vibes });
    } catch {
      // Skip malformed manifest
    }
  }
}

export function discoverPlaces(dirs: Array<string | undefined>): PlaceSummary[] {
  const map = new Map<string, PlaceSummary>();
  for (const b of BUILTIN_PLACES) {
    map.set(b.id, { ...b, stands: [...b.stands], vibes: [...b.vibes] });
  }
  // Later dirs override earlier ones; check bundled assets first, userPlacesDir last so user drops win
  for (const d of dirs) {
    if (!d) continue;
    readPlaceDir(d, map);
    readPlaceDir(join(d, 'places'), map);
  }
  return [...map.values()];
}
