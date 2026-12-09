/**
 * Character Studio Vault, Multi-Format Import/Export, Forge & Launch helpers.
 */
import {
  buildDmMarkdown,
  characterToBuilderDraft,
  createCampaign,
  derive,
  detectFormat,
  draftToForgeSpec,
  forgeCharacter,
  jsonFileName,
  makeDefaultCharacter,
  markdownFileName,
  parseCharacterText,
  portableFileName,
  projectCampaignForViewer,
  setBuilderPortraitResolver,
  type BuilderDraft,
  type Campaign,
  type Character,
  type ImportFormat,
  type ImportSummary,
} from '@chadwick/core';
import { defaultPortraitForClass } from '@chadwick/graphics';
import type { HeroVaultRecord } from '@chadwick/storage';
import { IndexedDbCampaignRepository } from '@chadwick/storage/indexeddb';
import chadwickPortrait from '../../assets/chadwick-portrait.webp';
import type { RoomHostSession, TableClient } from '../../lib/tableClient.svelte';

let portraitWired = false;
export function ensurePortraitResolver(): void {
  if (portraitWired) return;
  portraitWired = true;
  setBuilderPortraitResolver((className) => {
    if (/rogue|assassin/i.test(className)) return defaultPortraitForClass(className) ?? chadwickPortrait;
    return defaultPortraitForClass(className);
  });
}

let sharedRepo: IndexedDbCampaignRepository | null = null;
function getIdbRepo(): IndexedDbCampaignRepository | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!sharedRepo) {
    sharedRepo = new IndexedDbCampaignRepository();
  }
  return sharedRepo;
}

function makeHeroId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 7);
  return `hero-${slug || 'adventurer'}-${Date.now().toString(36)}-${rand}`;
}

export async function saveHeroToVault(
  client: TableClient,
  character: Character,
  existingId?: string | null,
): Promise<{ id: string; character: Character }> {
  let id = existingId?.trim() || makeHeroId(character.identity.name);

  if (!client.isSoloMode && typeof fetch !== 'undefined') {
    try {
      const endpoint = existingId ? `/api/heroes/${encodeURIComponent(id)}` : '/api/heroes';
      const method = existingId ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(existingId ? { character } : { id, character }),
      });
      if (res.ok) {
        const data = (await res.json()) as { id?: string; hero?: { id?: string } };
        id = data.id ?? data.hero?.id ?? id;
      }
    } catch {
      /* fallback cleanly to IndexedDB */
    }
  }

  const idb = getIdbRepo();
  if (idb) {
    await idb.saveHero(id, character);
  }
  await client.refreshCatalogs();
  return { id, character };
}

export async function loadHeroFromVault(
  client: TableClient,
  id: string,
): Promise<Character | null> {
  const idb = getIdbRepo();
  if (idb) {
    try {
      const rec = await idb.getHero(id);
      if (rec?.character) return rec.character;
    } catch {
      /* ignore */
    }
  }
  if (!client.isSoloMode && typeof fetch !== 'undefined') {
    try {
      const res = await fetch(`/api/heroes/${encodeURIComponent(id)}`);
      if (res.ok) {
        const body = (await res.json()) as { character?: Character; hero?: { character?: Character } };
        return body.character ?? body.hero?.character ?? null;
      }
    } catch {
      /* ignore */
    }
  }
  if (id === 'chadwick') {
    const c = makeDefaultCharacter();
    c.identity = { ...c.identity, portrait: chadwickPortrait };
    return c;
  }
  return null;
}

export async function loadHeroDraftForRespec(
  client: TableClient,
  id: string,
): Promise<BuilderDraft | null> {
  ensurePortraitResolver();
  const hero = await loadHeroFromVault(client, id);
  if (!hero) return null;
  return characterToBuilderDraft(hero, id, (cls) => defaultPortraitForClass(cls));
}

export async function duplicateVaultHero(client: TableClient, rec: HeroVaultRecord): Promise<void> {
  const base = await loadHeroFromVault(client, rec.id);
  if (!base) return;
  const copy: Character = {
    ...structuredClone(base),
    identity: {
      ...base.identity,
      name: `${base.identity.name} (Copy)`,
    },
  };
  await saveHeroToVault(client, copy, null);
}

export async function forgeAndLaunchHero(
  client: TableClient,
  draft: BuilderDraft,
): Promise<{ id: string; character: Character }> {
  const spec = draftToForgeSpec(draft);
  const character = forgeCharacter(spec);
  const saved = await saveHeroToVault(client, character, draft.editingHeroId);
  const heroId = saved.id;
  const campName = `${character.identity.name}'s Chronicle`;

  if (!client.isSoloMode && typeof fetch !== 'undefined') {
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: campName, party: { [heroId]: character } }),
      });
      if (res.ok) {
        const data = (await res.json()) as { campaign?: Campaign; id?: string };
        const campId = data.campaign?.id ?? data.id;
        if (campId) {
          const camp =
            data.campaign ??
            createCampaign({
              id: campId,
              name: campName,
              party: { [heroId]: character },
            });
          const roomRes = await fetch('/api/rooms', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ campaignId: campId }),
          });
          if (roomRes.ok) {
            const room = (await roomRes.json()) as RoomHostSession;
            try {
              localStorage.setItem(
                'chadwick.hostSession.v2',
                JSON.stringify({ roomCode: room.roomCode, gmToken: room.gmToken, mcpBearerToken: room.mcpBearerToken }),
              );
            } catch {
              /* ignore */
            }
            const joinRes = await fetch(`/api/rooms/${encodeURIComponent(room.roomCode)}/join`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ playerName: character.identity.name, heroId }),
            });
            if (joinRes.ok) {
              const j = (await joinRes.json()) as { seatCode?: string; token?: string };
              const seatTok = j.seatCode ?? j.token ?? room.gmToken;
              // Prime campaignView synchronously BEFORE navigate() flips surface='arena'
              // so frame-0 PlayerArena / CommandMast never falls back to AC 10 while WS connects.
              client.rawCampaign = camp;
              client.campaignView = projectCampaignForViewer(camp, { role: 'player', heroId });
              client.activeHeroId = heroId;
              client.navigate(
                `/play/${encodeURIComponent(room.roomCode)}?token=${encodeURIComponent(seatTok)}&heroId=${encodeURIComponent(heroId)}`,
              );
              return saved;
            }
          }
        }
      }
    } catch {
      /* fallback cleanly to local IndexedDB solo launch */
    }
  }

  const campaign = createCampaign({
    id: `camp-${Date.now().toString(36)}`,
    name: campName,
    party: { [heroId]: character },
  });
  const idb = getIdbRepo();
  if (idb) {
    await idb.saveCampaign(campaign);
  }
  await client.refreshCatalogs();
  await client.loadSoloCampaignById(campaign.id);
  client.activeHeroId = heroId;
  client.surface = 'arena';
  return saved;
}

export interface UniversalImportAttempt {
  ok: boolean;
  format?: ImportFormat;
  formatLabel?: string;
  summary?: ImportSummary;
  character?: Character;
  savedId?: string;
  notes?: string[];
  errors?: string[];
}

export async function importUniversalHero(
  client: TableClient,
  rawText: string,
): Promise<UniversalImportAttempt> {
  const res = parseCharacterText(rawText);
  if (!res.ok) {
    return { ok: false, errors: res.errors };
  }
  const saved = await saveHeroToVault(client, res.character, null);
  return {
    ok: true,
    format: res.format,
    formatLabel: res.formatLabel,
    summary: res.summary,
    character: res.character,
    savedId: saved.id,
    notes: res.notes,
  };
}

export function detectImportFormatLabel(rawText: string): string {
  const fmt = detectFormat(rawText);
  switch (fmt) {
    case 'native':
      return 'Native Schema v3 JSON';
    case 'legacy':
      return 'Legacy Character JSON';
    case 'portable-html':
      return 'Portable Single-File HTML';
    case 'dndbeyond':
      return 'D&D Beyond JSON';
    case 'roll20':
      return 'Roll20 / VTTES JSON';
    case 'foundry':
      return 'Foundry VTT dnd5e JSON';
    case 'markdown':
      return 'Plaintext / Markdown Sheet';
    default:
      return 'Unrecognized Format';
  }
}

export function exportCharacterFile(character: Character, format: 'json' | 'md' | 'html'): void {
  if (typeof document === 'undefined') return;
  let content = '';
  let filename = jsonFileName(character);
  let mime = 'application/json;charset=utf-8';

  if (format === 'json') {
    content = JSON.stringify(character, null, 2);
  } else if (format === 'md') {
    filename = markdownFileName(character);
    mime = 'text/markdown;charset=utf-8';
    content = buildDmMarkdown(character, derive(character), { generatedAt: null });
  } else {
    filename = portableFileName(character);
    mime = 'text/html;charset=utf-8';
    const d = derive(character);
    content = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${character.identity.name}</title></head><body><main><h1>${character.identity.name}</h1><p>${character.identity.race} · ${character.identity.classLabel} · AC ${d.ac.total.total} · HP ${character.vitals.maxHp}</p></main><script id="embedded-character" type="application/json">${JSON.stringify(character).replace(/</g, '\\u003c')}</script></body></html>`;
  }

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function cycleActivePartyHero(client: TableClient, delta: 1 | -1): boolean {
  const partyKeys = Object.keys(client.campaignView?.party ?? {});
  if (partyKeys.length < 2) return false;
  const current = client.activeHeroKey ?? partyKeys[0]!;
  const idx = partyKeys.indexOf(current);
  const nextIdx = (idx + delta + partyKeys.length) % partyKeys.length;
  const nextId = partyKeys[nextIdx];
  if (!nextId || nextId === current) return false;
  client.activeHeroId = nextId;
  return true;
}
