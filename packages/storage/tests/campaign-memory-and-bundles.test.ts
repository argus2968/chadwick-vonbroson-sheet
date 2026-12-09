import { describe, expect, it } from 'vitest';
import { createTavernAmbushCampaign, dispatchAction, forgeCharacter } from '@chadwick/core';
import type { CompendiumPackBundle } from '@chadwick/compendium';
import {
  CAMPAIGN_BUNDLE_KIND,
  HERO_BUNDLE_KIND,
  exportCampaignBundle,
  exportHeroBundle,
  importCampaignBundle,
  importHeroBundle,
  parseCampaignBundle,
  parseHeroBundle,
} from '@chadwick/storage';
import { SqliteCampaignRepository } from '@chadwick/storage/sqlite';

describe('Campaign Lifecycle, Leak-Free World Memory, Hero Vault, Rooms & Portable Bundles', () => {
  it('enforces strict fail-closed world memory search (includeGmSecrets: false vs true) and campaign_events sync', async () => {
    const repo = new SqliteCampaignRepository(':memory:');
    try {
      let camp = createTavernAmbushCampaign();
      // Dispatch two commands so eventLog + undoCursor are populated, then undo 1 to verify undone flag
      const r1 = dispatchAction(camp, { role: 'gm' }, {
        type: 'chronicle:narrate',
        kind: 'narration',
        visibility: 'party',
        text: 'A lantern shatters above the bar.',
      });
      camp = r1.campaign;
      const r2 = dispatchAction(camp, { role: 'gm' }, {
        type: 'chronicle:narrate',
        kind: 'narration',
        visibility: 'party',
        text: 'Cutthroats vault the balcony.',
      });
      camp = r2.campaign;
      const rUndo = dispatchAction(camp, { role: 'gm' }, { type: 'campaign:undo', steps: 1 });
      camp = rUndo.campaign;

      await repo.saveCampaign(camp);

      const loaded = await repo.getCampaign(camp.id);
      expect(loaded?.id).toBe(camp.id);
      expect(loaded?.eventLog.length).toBe(2);
      expect(loaded?.undoCursor).toBe(1);

      const summaries = await repo.listCampaigns();
      expect(summaries.length).toBe(1);
      expect(summaries[0]?.hasActiveEncounter).toBe(true);
      expect(summaries[0]?.heroCount).toBe(Object.keys(camp.party).length);

      const events = repo.getCampaignEvents(camp.id);
      expect(events.map((e) => ({ seq: e.seq, undone: e.undone }))).toEqual([
        { seq: 1, undone: false },
        { seq: 2, undone: true },
      ]);

      // Security check 1: player/public search MUST NEVER match gmSecrets, gmNotes, GM-only entities, or GM objectives
      const secretProbes = ['false-bottom', 'cask', 'Corvus', 'Sunken Vault', 'bullion', 'cipher'];
      for (const probe of secretProbes) {
        const publicHits = await repo.searchCampaignMemory(camp.id, { query: probe });
        expect(publicHits, `Public search leaked secret probe "${probe}"`).toEqual([]);
      }

      // Security check 2: public NPC hit ranks Brenna #1 and strips gmSecrets from every hit
      const brennaPublic = await repo.searchCampaignMemory(camp.id, { query: 'Brenna' });
      expect(brennaPublic.length).toBeGreaterThanOrEqual(1);
      expect(brennaPublic[0]?.name).toContain('Brenna');
      expect(brennaPublic.every((h) => h.gmSecrets === undefined)).toBe(true);

      // Security check 3: GM search finds both GM-only entities and secrets inside party entities
      const corvusGm = await repo.searchCampaignMemory(camp.id, {
        query: 'Corvus',
        includeGmSecrets: true,
      });
      expect(corvusGm.length).toBeGreaterThanOrEqual(1);
      expect(corvusGm.some((h) => h.gmSecrets && h.gmSecrets.includes('Corvus'))).toBe(true);

      const brennaSecretGm = await repo.searchCampaignMemory(camp.id, {
        query: 'false-bottom',
        includeGmSecrets: true,
      });
      expect(brennaSecretGm.length).toBe(1);
      expect(brennaSecretGm[0]?.gmSecrets).toContain('false-bottom');

      // Delete campaign cleans up memory_fts as well
      expect(await repo.deleteCampaign(camp.id)).toBe(true);
      expect(await repo.getCampaign(camp.id)).toBeNull();
      expect(await repo.searchCampaignMemory(camp.id, { query: 'Brenna', includeGmSecrets: true })).toEqual([]);
    } finally {
      repo.close();
    }
  });

  it('persists Hero Vault records and Multiplayer Rooms/Seats cleanly', async () => {
    const repo = new SqliteCampaignRepository(':memory:');
    try {
      const hero = forgeCharacter({
        name: 'Garrick Ironbound',
        classes: [{ className: 'Fighter', level: 5, subclass: 'Battle Master' }],
        abilities: { STR: 16, DEX: 14, CON: 14, INT: 10, WIS: 12, CHA: 10 },
      });

      const saved = await repo.saveHero('hero-garrick', hero, { portraitUrl: '/portraits/garrick.webp' });
      expect(saved.level).toBe(5);
      expect(saved.portraitUrl).toBe('/portraits/garrick.webp');
      expect((await repo.getHero('hero-garrick'))?.character.identity.name).toBe('Garrick Ironbound');
      expect((await repo.listHeroes()).length).toBe(1);

      const camp = createTavernAmbushCampaign();
      await repo.saveCampaign(camp);

      await repo.createRoom({
        roomCode: 'TAVERN-1',
        campaignId: camp.id,
        gmToken: 'gm-secret-token',
        mcpBearerToken: 'mcp-secret-token',
      });
      await repo.upsertSeat({
        seatCode: 'SEAT-P1',
        roomCode: 'TAVERN-1',
        role: 'player',
        heroId: 'hero-garrick',
        playerName: 'Alex',
        claimedAt: 1700000001000,
      });

      expect((await repo.getRoom('TAVERN-1'))?.gmToken).toBe('gm-secret-token');
      expect((await repo.listSeats('TAVERN-1'))[0]?.heroId).toBe('hero-garrick');
      expect(await repo.setRoomActive('TAVERN-1', false)).toBe(true);
      expect((await repo.getRoom('TAVERN-1'))?.active).toBe(false);
      expect(await repo.deleteSeat('SEAT-P1')).toBe(true);
      expect(await repo.deleteRoom('TAVERN-1')).toBe(true);
      expect(await repo.deleteHero('hero-garrick')).toBe(true);
    } finally {
      repo.close();
    }
  });

  it('validates and round-trips .campaign.json and .hero.json portable bundles before mutating state', async () => {
    const repo = new SqliteCampaignRepository(':memory:');
    try {
      const camp = createTavernAmbushCampaign();
      const hbPack: CompendiumPackBundle = {
        pack: {
          id: 'hb-tavern',
          name: 'Tavern Homebrew',
          sourceFormat: 'homebrew',
          campaignId: camp.id,
          entryCount: 1,
          importedAt: 1700000000000,
        },
        entries: [
          {
            id: 'smuggler-smoke-bomb',
            kind: 'item',
            packId: 'hb-tavern',
            name: 'Smuggler Smoke Bomb',
            source: 'HB',
            sourceTier: 0,
            canonicalSlug: 'smuggler-smoke-bomb',
            summary: 'Uncommon Wondrous · Creates 15-ft smoke cloud',
            rarity: 'uncommon',
            searchText: 'Smuggler Smoke Bomb obscurement smoke',
            data: { id: 'smuggler-smoke-bomb', name: 'Smuggler Smoke Bomb', rarity: 'uncommon' },
          },
        ],
      };

      const campBundle = exportCampaignBundle(camp, hbPack, { exportedAt: 1700000005000 });
      expect(campBundle.kind).toBe(CAMPAIGN_BUNDLE_KIND);

      // Corrupt JSON must fail BEFORE touching repo
      const badCamp = await importCampaignBundle('{not-valid-json', repo);
      expect(badCamp.ok).toBe(false);
      expect(await repo.listCampaigns()).toEqual([]);

      const importedCamp = await importCampaignBundle(JSON.stringify(campBundle), repo);
      expect(importedCamp.ok).toBe(true);
      expect((await repo.getCampaign(camp.id))?.name).toBe(camp.name);
      expect((await repo.getCompendiumEntry('item', 'smuggler-smoke-bomb'))?.sourceTier).toBe(0);

      // Hero bundle round-trip + invalid hero rejection
      const hero = forgeCharacter({
        name: 'Vesper Vale',
        classes: [{ className: 'Rogue', level: 5, subclass: 'Swashbuckler' }],
        abilities: { STR: 10, DEX: 18, CON: 14, INT: 12, WIS: 10, CHA: 14 },
      });
      const heroBundle = exportHeroBundle(hero, {
        heroId: 'hero-vesper',
        portraitUrl: '/portraits/vesper.webp',
        exportedAt: 1700000005000,
      });
      expect(heroBundle.kind).toBe(HERO_BUNDLE_KIND);

      const parsedHeroBundle = parseHeroBundle(JSON.stringify(heroBundle));
      expect(parsedHeroBundle.ok).toBe(true);

      const badHero = parseHeroBundle({ ...heroBundle, hero: { ...hero, schemaVersion: 999 } });
      expect(badHero.ok).toBe(false);
      const badCampParse = parseCampaignBundle({ kind: 'wrong' });
      expect(badCampParse.ok).toBe(false);

      const importedHero = await importHeroBundle(JSON.stringify(heroBundle), repo);
      expect(importedHero.ok).toBe(true);
      if (importedHero.ok) {
        expect(importedHero.record.id).toBe('hero-vesper');
        expect(importedHero.record.portraitUrl).toBe('/portraits/vesper.webp');
        expect(importedHero.record.level).toBe(5);
      }
    } finally {
      repo.close();
    }
  });
});
