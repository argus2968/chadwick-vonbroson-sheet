/**
 * `@chadwick/compendium` — Root Package Barrel.
 *
 * CRITICAL BUNDLE-SIZE GUARDRAIL:
 * This root entrypoint MUST NEVER statically or dynamically import `packages/compendium/data/*.json`
 * or `./srd/data`. The full offline SRD 5.1 Core Pack (~334 monsters, ~319 spells, ~599 items)
 * is exported strictly via the dedicated `@chadwick/compendium/srd-data` subpath so browser apps
 * never bundle SRD JSON into the initial client chunk.
 */
export * from './types';
export * from './search/index';
export * from './builtin/index';
export * from './encounter/balancer';
export * from './importers/fiveETools';
export * from './importers/homebrew';
