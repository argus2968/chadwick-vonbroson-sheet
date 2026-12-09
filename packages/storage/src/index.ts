/**
 * `@chadwick/storage` — Pure Browser-Safe Root Barrel.
 *
 * Exports unified repository interfaces, shared helpers, and Zod-validated portable
 * `.campaign.json` / `.hero.json` bundles.
 *
 * ZERO `node:*` imports — safe for direct use in browser bundles (`apps/web`).
 * Use `@chadwick/storage/sqlite` on Node hosts and `@chadwick/storage/indexeddb` in browsers.
 */
export * from './repository';
export * from './portable/bundle';
