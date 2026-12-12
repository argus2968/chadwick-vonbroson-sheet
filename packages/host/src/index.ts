/**
 * `@table/host` — Authoritative Local Solo + AI DM Session Host.
 */

export { SoloTableDb, buildSafeFtsQuery } from './db';
export type { MemoryEntryRow, StoredCampaignSummary, StoredHeroSummary } from './db';
export { ensureSrd51Seeded, importCompendiumPayload, importFiveEToolsFromDisk } from './compendiumImport';
export type { CompendiumImportSummary } from './compendiumImport';
export { discoverPlaces } from './places';
export { stepAutopilotTurns } from './autopilot';
export { SessionHost } from './sessionHost';
export type { HostSubscriber, PendingRollResult, RunMonsterTurnResult, SessionHostOptions } from './sessionHost';
export { startHostHttpServer } from './httpServer';
export type { HostHttpServerOptions, McpHttpHandler, RunningHostServer } from './httpServer';
