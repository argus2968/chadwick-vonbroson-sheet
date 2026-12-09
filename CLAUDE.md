# CLAUDE.md — Chadwick V2 Workspace Guide & Guardrails

This repository is **Chadwick V2**, a universal 2014 D&D 5e (RAW) multiplayer tabletop platform, living campaign engine, SQLite FTS5 compendium, and MCP AI-GM server.

Read [`docs/V2_MASTER_BUILD_SPEC.md`](docs/V2_MASTER_BUILD_SPEC.md) and [`docs/reference/`](docs/reference/) before making architectural or visual changes.

---

## Monorepo Workspace Architecture (7 Workspace Packages)

| Package | Responsibility |
|---|---|
| `packages/core` (`@chadwick/core`) | Pure ES2023 TypeScript 5e rules engine (`character/engine/`), schema-v4 `Campaign` root (`campaign/`), unified `Combatant`, encounter/duration clocks, `SpatialState` (`theater` \| `zones` \| `grid` seam), `WorldMemory`, two-way prompts & cooperative reactions, append-only event log Undo/Redo, and GM-vs-player role projections. Zero Node/DOM/storage dependencies. |
| `packages/compendium` (`@chadwick/compendium`) | Pure-TS catalog across 14 `CompendiumKind` categories, builtin SRD/player packs, DMG 2014 CR calculator (`estimateMonsterCr`), encounter difficulty balancer, compact `~25`-token summary formatter, zero-token 5etools 2014 importer (`_copy`/`_mod`/`_templates`/`_preserve`), and `chadwick.homebrew` schema importer/exporter. |
| `packages/storage` (`@chadwick/storage`) | Unified `CampaignRepository` over an 11-table **SQLite WAL + FTS5** host database (`packages/storage/src/sqlite/`), **IndexedDB** browser-solo fallback (`indexeddb/`), and portable `.campaign.json` / `.hero.json` bundles. |
| `packages/graphics` (`@chadwick/graphics`) | Framework-agnostic WebGL2 NPR 3D dice (`diceRenderer.ts`, `rollOrigin.ts`), scene-reactive stage shader (`arenaMat.ts`, `gpuFxStage.ts`, `reactivePortrait.ts`), 2D ink combat VFX (`fx/`), sculpted SVG art (`art/`), and the **deferred zero-`AudioContext` typed audio facade** (`audio/index.ts`). |
| `packages/mcp` (`@chadwick/mcp`) | First-class MCP server (`stdio` CLI + Streamable HTTP) exposing 17 GM tools, 3 resources (`table://briefing`, `table://scene`, `table://party`), and 1 prompt (`master_ai_gm_director`) with 2025–2026 `annotations`, `structuredContent`, `tacticalEcho`, `recoveryHints`, and Co-DM gate integration. |
| `packages/server` (`@chadwick/server`) | Authoritative Node HTTP + WebSocket live table server (`:4173`), strict per-socket GM-vs-player projection filtering, `/mcp` Streamable HTTP with Bearer auth & DNS-rebinding `Origin` guard, `CoDmQueueManager`, QR room/seat invites, `CloudflaredTunnelController` + `PUBLIC_BASE_URL` hook, and static PWA serving. |
| `apps/web` (`@chadwick/web`) | **Svelte 5 (`runes: true`) + Vite 8 + PWA** frontend (Start Menu & Lobby, Dual-Mode 5e Character Studio, Player Arena with *Hades*-style NPC Dialogue Stage & 3D dice, Full DM Console). Uses scoped `<style>` per component, self-hosted `@fontsource*` fonts, and 4 palette themes (`dark`, `grimoire`, `paper`, `vellum`). |

---

## Non-Negotiable Rules & Boundaries

### 1. Classic 2014 D&D 5e Rules Scope (2014–2023 Only)
- **Strict 2014 RAW:** PHB/DMG/MM 2014 plus 2014–2023 supplements (*Xanathar's*, *Tasha's*, *VGM*, *MTF*, *FTD*, *MPMM*, *Eberron*, *Strixhaven*, *Acquisitions Incorporated*, etc.). **No 2024 / 5.5e rules** (`XPHB`, `XDMG`, `XMM`, Weapon Mastery, 2024 Surprise/Stealth/Grapple changes).
- **Spoiler-free:** Never include campaign spoilers for *The Rod of Seven Parts*, *Acquisitions Incorporated*, or *Orrery of the Wanderer* (never mention `Spyder-Fiend`, `Vaati`, or `2e dungeon traps`).
- **80% Automation + 100% Override + Full Undo:** Rules guardrails warn without blocking; GM/players can override any value, backed by append-only event log Undo/Redo.
- **Oracle-Locked Character & Engine Invariants:** Preserve Chadwick VonBroson's personal details (`Chaotic Good`, age `38`, `5'11"`, `190 lb` body weight, `Green Hazel` eyes, `Sun Kissed Bronze Tan` skin, `Dirty Blonde` hair, *Shadow-Step Boots* 2 lb hover fly 30 ft, max hit die at every level house rule) and every mechanic verified by `packages/core/tests/oracle.test.ts` against `tests/oracle/fixtures.json` (3d20 Elven Accuracy only on DEX/INT/WIS/CHA attacks; War Caster crit excludes Booming Blade movement dice; Clockwork Amulet preserves disadvantage; Longbow Sneak Attack rules; Cloak of Displacement suppression; Ring of Spell Storing zero V/S/M; Lucky 3-dice disadvantage; Pegasus roll isolation; nat 20/1 only on attacks & death saves).

### 2. Svelte 5, CSS & WebGL2 Graphics Discipline
- **Rules stay in `@chadwick/core`:** `.svelte` components only render projections and dispatch typed commands—never embed 5e combat math or encounter state exclusively inside UI stores.
- **Scoped CSS + `< 1,000` global CSS lines:** Keep global CSS (`apps/web/src/styles/`) strictly under `1,000` lines (`tokens.css`, `fonts.css`, reset/print). Use component-scoped `<style>` blocks, zero `svelte-check` unused-CSS warnings, and **never** use `transition: background` on themed controls.
- **Offline self-hosted fonts & assets:** Never reference `fonts.googleapis.com`, `fonts.gstatic.com`, `cdn.jsdelivr`, or `unpkg.com`. Verify all 4 themes with `pnpm check:tokens` (`scripts/design/territory-check.mjs` with zero positional path args).
- **WebGL2 graphics + Zero-`AudioContext` deferred audio facade:** Keep GPU shaders (`arenaMat`, `diceRenderer`, `gpuFxStage`, `reactivePortrait`) cleanly mounted via Svelte actions. Keep `packages/graphics/src/audio/index.ts` as a **zero-`AudioContext`** typed 3-bus facade (`master`, `sfx`, `ambient` defaulting to `0`, no WebAudio synth/stem playback or autoplay errors) until Charlie explicitly requests live audio.

### 3. Portrait & Asset Boundary
- **Preserve `apps/web/src/assets/chadwick-portrait.webp` verbatim.**
- **Zero AI-generated images.** Hero portraits use sculpted monogram frames + user image uploads; cards, class crests, enemy standees, and NPCs use deterministic sculpted SVG art (`packages/graphics/src/art/`).

### 4. Git Hygiene & Protected Branches / Docs
- **NEVER touch `main` or `legacy/index.html`.**
- **NEVER overwrite or break branch `rebuild`** (Milestone 6 React checkpoint).
- Develop V2 cleanly on branch **`v2`**, authored strictly as `argus2968 <argus2968@users.noreply.github.com>` with **zero AI attribution lines** in commits or code.
- **Protected Spec & Visual References:** Do NOT alter or delete `docs/V2_MASTER_BUILD_SPEC.md` or anything under `docs/reference/**` (including the 7 reference screenshots).
- Keep the project outside OneDrive (OneDrive corrupts `node_modules`).

---

## Essential Commands

```bash
pnpm install                          # Install workspace dependencies
pnpm build                            # Build all workspace packages & apps/web
pnpm typecheck                        # Typecheck TS + svelte-check across all packages
pnpm test                             # Vitest suite (core, oracle parity, compendium, storage, mcp, server)
pnpm check:tokens                     # Verify 4-theme CSS tokens & contrast (paper/dark/grimoire/vellum)
pnpm --filter @chadwick/server start  # Start live host server on http://127.0.0.1:4173
pnpm dev                              # Concurrent watch mode for @chadwick/server + @chadwick/web
node scripts/e2e/run-e2e.mjs --tier=1 # Run Tier 1 opaque-box verification (incl. T1-A7 docs check)
```
