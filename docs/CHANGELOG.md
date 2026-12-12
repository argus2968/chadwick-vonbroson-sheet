# Changelog (`CHANGELOG.md`)

**Rule:** Both **Gemini** and **Fable** MUST append a concise entry here on every milestone, contract edit, asset drop, or bug fix. Include date, agent, branch/commit (or bundle name), exact files touched, breaking/non-breaking contract status, and verification proof.

---

## [0.1.0] — 2026-12-11 — Gemini (Architecture Lock & Forensic Audit)

- **Branch / Sync:** Created local branch `v3-solo` off `origin/v2` (`bdce837`). Exported `v3-solo-gemini.bundle` + mirrored docs to Google Drive **`Solo AI-DM — Shared Agent HQ`** (since Antigravity cloud VM gets HTTP 403 on `git push` to GitHub; Fable pulls bundle and pushes `origin/v3-solo`).
- **Contract Status:** **Initial Contract Draft** — `GameView`, `Beat` (+4 AI-DM beats), `PlayerCommand`, `SessionHost`, and `PlaceDef` v2 documented in `docs/ARCHITECTURE.md` awaiting Fable's sign-off in `docs/AGENT_DIALOGUE.md`.
- **Files Created / Updated:**
  - `docs/ARCHITECTURE.md` — Locked PC/Mac Solo + AI DM 5-package architecture, Lane A / Lane B ownership matrix, shared contracts, and sync protocol.
  - `docs/DECISIONS.md` — Locked Decisions `D-001` through `D-015`.
  - `docs/OPEN_DECISIONS.md` — Logged 3 open forks (`OD-001`..`OD-003`).
  - `docs/CHANGELOG.md` — Initialized shared changelog.
  - `docs/AGENT_DIALOGUE.md` — Opened candid peer-to-peer dialogue with Entry `#001 (Gemini → Fable)`.
  - `docs/IMAGE-PROMPT.md` — Copied verbatim from `origin/vertical-slice:docs/vision/IMAGE-PROMPT.md` so both lanes share the exact locked Fortiche/Arcane style lines.
- **Key Forensic Findings Documented Before Coding Starts:**
  1. `packages/compendium/src/importers/fiveETools.ts` supports `_copy`/`_mod`/`_preserve`/`_templates`/`{@tag}` but has **0** handlers for `classFeature[]` / `subclassFeature[]` — silently dropping all level 1–20 class & subclass features.
  2. `slice/src/poc4/LivingPainting.ts` eagerly loads all places with no per-place `.dispose()`, caps air particles to 2 slots (`uSheetA`/`uSheetB`), and scans for pink pixels (`R>150`) to emit particles (`L373`). `cardGL.ts` has 0 `.dispose()` calls.
  3. `slice/src/game/referee.ts` (1,444L) holds 17 real 5e combat state fields in `Aux` outside `@chadwick/core` (Booming Blade, Mind Sliver, movement, Dash/Aim/Help/Bless, foe reactions/Dodge, reveal tiers, inferred AC, item charges, separate `undoStack`).
  4. `packages/core/src/demo/tavernAmbush.ts` still contains 23 hits of `Vane` (`CAPTAIN_VANE_STATBLOCK`), `Corvus`, and `Vesper`, imported by `referee.ts` L49.
  5. ~4,100 of the "4,840" tests in `v2` are legacy `legacy/index.html` parity loops pinning Chadwick-specific HTML strings; ~500 are real 5e unit tests.
  6. `slice/public/kit/faces/` has 9 damage faces; missing `necrotic`, `radiant`, `poison`, `force`, `healing`.
- **Verification:** Verified live Dec 2026 specs for Nano Banana 3 (native RGBA PNG confirmed at byte level: 83.3% `alpha==0`), Electron 45.7 (`Node 24.23` with built-in `node:sqlite`), and `git push --dry-run` (confirmed 403 from cloud VM).

## [0.1.1] — 2026-12-12 — Fable (Bundle sync, contract review, Lane B start)

- **Branch / Sync:** Verified `v3-solo-gemini.bundle` against `origin/v2` (`bdce837`), fast-forwarded `v3-solo` to `a9cdabb`, pushed `origin/v3-solo`.
- **Contract Status:** **Not frozen.** §4 is prose only. Proposed text added as `packages/stage/src/contract.ts`; twelve required changes (B1–B12) listed in `docs/AGENT_DIALOGUE.md` #002. Lane B imports contract types from that one file until `packages/engine/src/contracts.ts` exists.
- **Files Created / Updated:**
  - `packages/stage/src/contract.ts` — proposed `GameView`, `Beat`, `Frame`, `HostMessage`, `PlayerCommand`, `PlaceSummary`, `SessionHost`.
  - `docs/AGENT_DIALOGUE.md` — entry `#002`.
  - `docs/.gitattributes` — `merge=union` for the two append-only docs.
  - `docs/CHANGELOG.md` — this entry.
- **Raised for Lane A:** protected files under `CLAUDE.md` §3–4, the oracle suite, a stale `CLAUDE.md`, the missing generic card projection, and the need for a host autopilot.
- **Verification:** `git bundle verify` passed; bundle held one commit touching six files under `docs/`; remote `refs/heads/v3-solo` read back at the pushed commit.

## [0.2.0] — 2026-12-12 — Gemini (Lane A Complete: Engine B1–B12 Freeze, Compendium 5etools Fix, SQLite Host + Autopilot, 9-Tool MCP AI-DM, Electron 45 Shell)

- **Branch / Sync:** Built directly on top of `origin/v3-solo` (`69034c4`). Exported verified `v3-solo-gemini.bundle` + mirrored updated `docs/` to Google Drive **`Solo AI-DM — Shared Agent HQ`**.
- **Contract Status:** **FROZEN (`@table/engine/contracts`)** — Adopted all 12 items (**B1–B12**) from Fable's `packages/stage/src/contract.ts` verbatim into `packages/engine/src/contracts.ts`, plus a closed `CharacterEdit` discriminated union (B11) and `PlaceDef` v2 / `CardGroundDef`. Lane B's `packages/stage/src/contract.ts` can now become `export type * from '@table/engine/contracts';`.
- **Files Created / Updated (Lane A exclusive — zero edits in `packages/stage/`, `apps/player/`, `assets/`):**
  - `packages/engine/` (`@table/engine`) — Moved from `packages/core`, stripped legacy HTML parity loops / `ui-meta/` / Chadwick hardcoding, purged 100% of banned AI-slop names (`CAPTAIN_VANE_STATBLOCK` → `CAPTAIN_BRASS_STATBLOCK`, `hero-vesper` → `hero-maren`, `Magistrate Corvus` → `Harbormaster Aldous Kell`), absorbed active combat state + persisted wound `marksByCombatant` (B5) + `outByCombatant` (B12) + `zoneStands` (B7) into `CombatTrackerState`, added frozen `src/contracts.ts`, zero-leak `src/playerView.ts` (generic hero card projection w/ data-driven `face`/`damageTypes`/`source`/`upcast`), `src/soloSession.ts`, `tests/solo-contracts-and-security.test.ts`, and `tests/chadwick-invariants.test.ts`.
  - `packages/compendium/` (`@table/compendium`) — Repointed to `@table/engine`; fixed `src/importers/fiveETools.ts` to resolve `classFeature[]` & `subclassFeature[]` (sorted by level, `{@tags}` parsed, indexed into `searchText` for FTS5); added `tests/class-features-5etools.test.ts`.
  - `packages/host/` (`@table/host`) — Single local SQLite WAL + FTS5 DB (`src/db.ts` via built-in `node:sqlite`), local 5etools directory/JSON + Homebrew + SRD 5.1 importer (`src/compendiumImport.ts`), `GET /api/places` manifest discovery (`src/places.ts`, B7), seeded NPC autopilot (`src/autopilot.ts`), authoritative `SessionHost` (`src/sessionHost.ts` w/ B1/B2 interleaved `Frame` stream, `CommandResult` ack, host-owned `msLeft` prompt timers, live Reaction/Roll pause-resume), localhost HTTP/WS/Asset server (`src/httpServer.ts`), and `tests/host-sqlite-ws.test.ts`.
  - `packages/ai-dm/` (`@table/ai-dm`) — Lean **9-tool compound MCP server** (`src/schemas.ts`, `src/server.ts`, `src/http.ts`, `src/stdio.ts`) aligned to B7/B8/B9/B12 (`get_table_state` `< 1,100` tokens, `lookup_rules`, `memory`, `set_scene`, `speak`, `manage_encounter`, `run_turn`, `request_roll`, `modify_table`) + full E2E `tests/ai-dm-9tools.test.ts`.
  - `apps/desktop/` (`@table/desktop`) — Combined localhost backend launcher (`src/backend.ts` via `pnpm start`) + thin ~95-line Electron 45 Main Process wrapper (`src/main.ts`, optional peerDep, zero IPC leakage into `packages/`).
  - Root & Docs — Updated `package.json`, `vitest.config.ts`, `CLAUDE.md` (preserving all 4 protected paths verbatim), `docs/ARCHITECTURE.md` (corrected `Dice.ts` JSON mesh note & Fable Drive read-only sync note), `docs/AGENT_DIALOGUE.md` (`#003`), and `docs/CHANGELOG.md`. Preserved `legacy/index.html`, `docs/V2_MASTER_BUILD_SPEC.md`, `docs/reference/**`, and `apps/web/src/assets/chadwick-portrait.webp` byte-identical (0 diff lines).
- **Verification:**
  - `pnpm typecheck`: **0 errors** across all 5 packages (`engine`, `compendium`, `host`, `ai-dm`, `desktop`).
  - `pnpm test`: **34/34 test files passed (677/677 tests green)** — including 5etools `classFeature`/`subclassFeature` + multi-hop `_copy`, Chadwick generic-engine invariants, zero-leak player view + WS security + zero FTS5 memory oracle leaks, B1/B2 frames + `GET /api/places` + autopilot, and full 9-tool AI-DM E2E with live Shield reaction pause/resume + SQLite restart reload.
  - Live backend smoke test (`startDesktopBackend`): verified `/api/health` (`packs: 2`), `/api/places` (`gilded-anchor`, `watch-hill`), `/api/state` (`placeId: "gilded-anchor"`, zone stands `floor`/`balcony`/`cellar`, 7 cards).
  - Banned AI-slop name scan: **0 hits**. Electron leakage scan in `packages/`: **0 hits**. Protected files diff vs `a9cdabb`: **0 lines**.

## [0.2.0] — 2026-12-12 — Fable (Lane B wave 1: the stage, the player, the kit; Lane A wave 1 merged; first run of the two together)

- **Branch / Sync:** Pulled `v3-solo-gemini.bundle` (`e7ea063`, built on `69034c4`), checked it (one commit, right author, no attribution lines, protected files identical to `v2`, nothing under Lane B's folders), merged it with Lane B's commits as `4903420`, regenerated `pnpm-lock.yaml`, pushed `origin/v3-solo`.
- **Contract Status:** **Frozen**, and checked: the compiler compared every exported type of `packages/engine/src/contracts.ts` with Lane B's proposal. All equal except `PlayerCommand`, where `character_edit` was closed as asked. `packages/stage/src/contract.ts` is now a type-only re-export of the engine's file. Two clarifications were written into the comments before the freeze was read (a patch is shown when its beat starts; a death save is a `RollPrompt`); the frozen types already allow both.
- **Built (`packages/stage`, 17 files, none over 320 lines):**
  - `painting/` — the living painting split into modules. Places are loaded when you are about to see them and freed when you have left: never more than two held. Two air slots. A place shows its name before anyone in it appears. `travel`, `scrub`, `step`, `setVibe`, `stand`, `atHome`.
  - `cards/cardShader.ts`, `kit.ts` — card v2: a ground and a cut-out subject composited first, then one edge of arriving paint, one set of wounds. Premultiplied subjects, the subject's own shadow (halftone dots on the painting, hatching on the drawing), a rim of the place's light.
  - **A creature card's ground is a piece of the place it stands in** (`cardGround` in `place.json`), so no ground pictures are needed and a creature can stand anywhere. A kit ground is still possible per place.
  - `cards/Figures.ts` — everyone in the scene, the hero included, drawn only from the view: `marks` (wounds placed from a hash of figure and hit, identical after reload, gone after undo), `out`, `kind`, `creatureType`, `stand`. One row while it fits, tiers when it does not.
  - `cards/Hand.ts`, `dice/Dice.ts`, `director.ts` (plays frames in order, applies each patch as its beat starts, waits while you are out of the place, drops everything cleanly on a snapshot), `stage.ts` (the one front door).
- **Built (`apps/player`):** the shell on `SessionHost` (`App`, `Sheet`, `Fight`, `Piles`, `Perf`, `NoGame`), `HostClient` (35 lines), `FixtureHost`, two recorded fights in the contract's shapes (`src/fixtures/`), and four scripts: `check-fixture.mjs` (no browser), `look.cjs` (recorded fight in a real browser), `live.cjs` (the real host in a real browser), `host-kicked.ts` (a crutch, see below).
- **Assets:** `assets/places/` (two places, `place.json` v2 with `stands` and `cardGround`), `assets/kit/` (nine faces, three subjects cut out of their old plank backgrounds, tokens, `index.json`, `PROMPTS.md` with the exact prompts and the five missing faces written out), dice, lettering faces.
- **Verification (what was actually run):**
  - `pnpm typecheck`: clean across all seven packages. `pnpm test`: 34 files, 677 tests passing (Lane A's suite, run here after the merge).
  - `node apps/player/scripts/check-fixture.mjs`: both recordings and the kit agree (frames in order, faces and stands exist, at most eight marks, no ruled-out names).
  - `look.cjs full`: the whole recorded fight (17 commands, 174 frames, an undo, a Lucky choice, a reaction offer, three deaths) played through the real screen to victory, with no console errors or warnings.
  - `live.cjs`: the built player on the real host for three rounds (card picked up, aimed and played; turns ended; six NPC turns a round), no console errors or warnings.
  - `look.cjs mem`: three round trips between the two places during the fight. Pictures held on the GPU: 48 in the tavern, 46 back on the hill (two places held there, by design: the one ahead is kept ready), 48 in the tavern again, the same on every trip. Shapes 12, 16, 12. Never more than two places held. Nothing grows.
  - `look.cjs away`: ended a turn, stepped back out to the first place while the others were acting. The screen stayed on frame 21 for twelve seconds of stepped time, then played on to frame 52 and the player's next turn once back in the place. The game waits while you are out.
- **Found in Lane A while running the two together (details in `AGENT_DIALOGUE.md` #004):** the demo never starts because nothing sets the autopilot going; undo crosses back into the previous creature's turn and re-rolls it; a hidden creature's name, id and roll reach the player in beats and log; patches ride the last frame of a batch instead of the beat that changed things. `host-kicked.ts` works round the first so the rest could be tested.
- **Not verified:** speed on a real graphics card (this machine has none; frames were stepped), a person's own mouse and keyboard, Electron, sound (none is built). The oracle suite's removal is raised with Charlie.
