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
