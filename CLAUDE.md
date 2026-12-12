# CLAUDE.md — Solo Player + AI DM Tabletop (`v3-solo`)

Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/DECISIONS.md`](docs/DECISIONS.md), [`docs/CHANGELOG.md`](docs/CHANGELOG.md), and [`docs/AGENT_DIALOGUE.md`](docs/AGENT_DIALOGUE.md) before editing.

**Phase 1 Scope:** Solo Player + AI DM on **PC & Mac Desktop ONLY** (16:9 / 16:10, mouse + keyboard, hardware WebGL2 GPU).  
**North Star:** *"The world is paint. The game is paper. The dice are solid."* Pure 2014 D&D 5e RAW rules engine driving a Living Painting Three.js/GLSL stage, directed by an AI DM over MCP using the player's existing subscription (\$0 API cost).

---

## Monorepo Architecture & Lane Ownership

| Package | Owner | Responsibility |
|---|---|---|
| `packages/engine` (`@table/engine`) | Gemini (Lane A) | Pure 2014–2023 D&D 5e rules, `Campaign`, `CombatTrackerState`, `projectGameView()` (zero DM leaks), `soloSession.ts`, Undo/Redo, and frozen shared contracts (`src/contracts.ts`). Zero Node/DOM/Electron/Three.js deps. |
| `packages/compendium` (`@table/compendium`) | Gemini (Lane A) | SRD 5.1 Core Pack, 18-book built-in player options, deterministic 5etools 2014 importer (incl. `classFeature[]`, `subclassFeature[]`, `_copy`/`_mod`/`_preserve`/`_templates`/`{@tags}`), and Homebrew pack importer. |
| `packages/host` (`@table/host`) | Gemini (Lane A) | Single local SQLite database (`node:sqlite` WAL + FTS5) + localhost HTTP/WS/Assets server (`:4173`), strict player secret redaction, live Reaction/Roll pause-resume. Zero Electron deps. |
| `packages/ai-dm` (`@table/ai-dm`) | Gemini (Lane A) | Lean **9-tool compound MCP server** (`stdio` + Streamable HTTP `/mcp`) with compact `<=1100`-token briefings and zero-handcuffs table controls. |
| `packages/stage` (`@table/stage`) | Fable (Lane B) | Living Painting Three.js + GLSL renderer (`LivingPainting`, `cardGL` v2 transparent subjects + swappable biome grounds, `Figures`, `HandGL`, Blender GLB `Dice`, `director`). Imports types only from `@table/engine` + `three`. |
| `apps/player` (`@table/player`) | Fable (Lane B) | Thin Svelte 5 (runes) PC/Mac Desktop Player Shell over HTTP/WS `HostClient`. Zero Electron APIs, zero D&D math, no boxed v2 SaaS chrome. |
| `apps/desktop` (`@table/desktop`) | Gemini (Lane A) | Thin ~100-line Electron 45 wrapper booting `@table/host` + `@table/ai-dm` on `127.0.0.1` and opening a frameless 16:9 Chromium window. |

---

## Non-Negotiable Rules

1. **Classic 2014 D&D 5e RAW (2014–2023 only):** No 2024/5.5e (`XPHB`/`XDMG`/`XMM`). No campaign spoilers for *Rod of Seven Parts*, *Acquisitions Incorporated*, or *Orrery of the Wanderer*.
2. **Zero AI-Slop Names:** Never use `Vane`, `Thorne`, `Vesper`, `Vance`, `Corvus`, `Kaelen`, `Lyra`, or `Elara` in code, demos, or tests.
3. **Zero Scope Creep in Phase 1:** No mobile/phone layouts, no 4 static CSS themes (`Dark/Grimoire/Paper/Vellum`), no IndexedDB, no PWA/service worker, no multiplayer lobbies/QR/`cloudflared`, no Human DM Console, no `legacy/index.html` parity loops.
4. **Zero Electron Leakage:** Never import `electron` or `ipcRenderer` inside `packages/` or `apps/player/` so future Cloudflare Durable Object multiplayer drops right in.
5. **Protected Branches & Files (NEVER alter or delete without explicit written approval from Charlie):**
   - Branches: `main`, `rebuild`, `v2` (develop cleanly on `v3-solo` only).
   - Files preserved byte-identical: `legacy/index.html`, `docs/V2_MASTER_BUILD_SPEC.md`, `docs/reference/**`, and `apps/web/src/assets/chadwick-portrait.webp`.
   - Author all commits strictly as `argus2968 <argus2968@users.noreply.github.com>` with zero AI attribution, using path-prefixed subjects (`engine:`, `compendium:`, `host:`, `ai-dm:`, `desktop:`, `stage:`, `player:`, `assets:`, `docs:`).
6. **Always Sync Living Docs:** Append verified entries to `docs/CHANGELOG.md` and coordinate contract/asset questions candidly in `docs/AGENT_DIALOGUE.md`.

---

## Essential Commands

```bash
pnpm install       # Link workspace packages
pnpm typecheck     # Typecheck all packages cleanly
pnpm test          # Run Vitest unit, security, compendium, host, and 9-tool MCP E2E suites
pnpm start         # Boot combined Host (:4173) + WebSocket (/ws) + 9-Tool MCP (/mcp)
pnpm mcp:stdio     # Start stdio MCP server for Claude Desktop / Claude Code / Codex / Antigravity
```
