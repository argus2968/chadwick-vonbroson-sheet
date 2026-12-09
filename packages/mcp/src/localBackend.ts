import type {
  CompendiumEntry,
  CompendiumKind,
  CompendiumPackBundle,
  CompendiumSearchHit,
  CompendiumSearchQuery,
} from '@chadwick/compendium';
import type {
  ActionActor,
  Campaign,
  CampaignCommand,
  DispatchOutcome,
} from '@chadwick/core';
import { createTavernAmbushCampaign, dispatchAction } from '@chadwick/core';
import type {
  CompendiumEntryRef,
  MemorySearchHit,
  MemorySearchQuery,
} from '@chadwick/storage';
import { DEFAULT_SQLITE_PATH, SqliteCampaignRepository } from '@chadwick/storage/sqlite';
import type { GmToolBackend } from './types';

export interface LocalSqliteGmBackendOptions {
  dbPath?: string;
  campaignId?: string;
  seedCompendium?: boolean;
  repo?: SqliteCampaignRepository;
}

export class LocalSqliteGmBackend implements GmToolBackend {
  readonly repo: SqliteCampaignRepository;
  private readonly ownsRepo: boolean;
  private activeCampaignId: string | null;
  private seeded = false;

  constructor(opts: LocalSqliteGmBackendOptions = {}) {
    if (opts.repo) {
      this.repo = opts.repo;
      this.ownsRepo = false;
    } else {
      const dbPath = opts.dbPath || process.env.DB_PATH || process.env.SQLITE_PATH || DEFAULT_SQLITE_PATH;
      this.repo = new SqliteCampaignRepository(dbPath);
      this.ownsRepo = true;
    }
    this.activeCampaignId = opts.campaignId ?? null;
  }

  async ensureInitialized(seedCompendium = true): Promise<void> {
    if (seedCompendium && !this.seeded) {
      await this.repo.seedCoreCompendium();
      this.seeded = true;
    }
  }

  async getCampaign(): Promise<Campaign | null> {
    if (this.activeCampaignId) {
      const c = await this.repo.getCampaign(this.activeCampaignId);
      if (c) return c;
    }
    const list = await this.repo.listCampaigns();
    if (list.length > 0 && list[0]) {
      this.activeCampaignId = list[0].id;
      return this.repo.getCampaign(list[0].id);
    }
    // Bootstrap a default Tavern Ambush campaign if DB has none yet
    const demo = createTavernAmbushCampaign();
    await this.repo.saveCampaign(demo);
    this.activeCampaignId = demo.id;
    return demo;
  }

  async dispatchCommand(command: CampaignCommand, actor: ActionActor = { role: 'ai-gm', name: 'AI-GM' }): Promise<DispatchOutcome> {
    const campaign = await this.getCampaign();
    if (!campaign) {
      throw new Error('No active campaign available.');
    }
    const outcome = dispatchAction(campaign, actor, command);
    if (outcome.ok) {
      await this.repo.saveCampaign(outcome.campaign);
    }
    return outcome;
  }

  async searchCompendium(query: CompendiumSearchQuery): Promise<CompendiumSearchHit[]> {
    await this.ensureInitialized();
    return this.repo.searchCompendium(query);
  }

  async getCompendiumEntry(kind: CompendiumKind, id: string, packId?: string): Promise<CompendiumEntry | null> {
    await this.ensureInitialized();
    return this.repo.getCompendiumEntry(kind, id, packId);
  }

  async getCompendiumEntriesByIds(refs: ReadonlyArray<CompendiumEntryRef>): Promise<CompendiumEntry[]> {
    await this.ensureInitialized();
    return this.repo.getCompendiumEntriesByIds(refs);
  }

  async saveHomebrewPackEntry(
    campaignId: string,
    packId: string,
    entry: CompendiumEntry,
  ): Promise<CompendiumPackBundle | void> {
    await this.repo.upsertCompendiumEntry(
      {
        id: packId,
        name: `${campaignId} Homebrew`,
        sourceFormat: 'homebrew',
        campaignId,
        version: '1.0.0',
      },
      entry,
    );
  }

  async searchCampaignMemory(campaignId: string, query?: MemorySearchQuery): Promise<MemorySearchHit[]> {
    return this.repo.searchCampaignMemory(campaignId, query);
  }

  close(): void {
    if (this.ownsRepo) {
      this.repo.close();
    }
  }
}
