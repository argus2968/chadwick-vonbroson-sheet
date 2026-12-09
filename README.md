# Chadwick V2 — AI-Native 2014 D&D 5e Tabletop Platform

**$0-cost, self-hosted, offline-capable multiplayer D&D 5e (2014 RAW) tabletop platform** built with a deterministic TypeScript rules engine, SQLite WAL + FTS5 persistence, WebGL2 non-photorealistic 3D dice & stage shaders, Svelte 5 (`runes: true`) PWA frontend, and first-class **Subscription AI-GM integration via MCP**.

Play **solo with an AI DM**, **live across phones/tablets/laptops with friends** (human DM, AI DM, or Human DM + AI Co-DM), or **offline in-browser** with zero external cloud or API dependencies.

---

## Core Architecture

- **Pure 2014 RAW Rules Engine (`@chadwick/core`):** Classic D&D 5e (2014–2023 sourcebooks; zero 2024/5.5e rules). Owns derived stats, advantage/disadvantage (`2d20` vs `3d20` Elven Accuracy), Sneak Attack, War Caster crits, reactions (*Shield*, *Uncanny Dodge*, *Absorb Elements*, *Counterspell*, *Riposte*), condition & concentration clocks, Theater of the Mind + Zone Graph combat, and an append-only **Event Log with full Undo/Redo** and non-blocking 1-click overrides.
- **Zero-Token SQLite FTS5 Compendium (`@chadwick/compendium` + `@chadwick/storage`):** 14 compendium kinds (`monster`, `spell`, `item`, `class`, `subclass`, `race`, `background`, `feat`, `condition`, `rule`, `invocation`, `metamagic`, `infusion`, `fighting_style`), DMG 2014 CR estimation, encounter XP balancer, and `< 5 ms` FTS5 search with reprint collapsing.
- **Authoritative Live Table Server (`@chadwick/server`):** Node HTTP + WebSockets (`:4173`) with strict per-socket GM-vs-player state projection filtering (players never receive GM secrets, hidden foes, or Co-DM queues), synchronized 3D dice broadcasts, room/seat QR invites, and optional `cloudflared` / Tailscale Serve/Funnel sharing.
- **Subscription-First MCP AI-GM (`@chadwick/mcp`):** Exposes **17 tools**, **3 resources**, and **1 prompt** over both `stdio` and Streamable HTTP (`/mcp`) for Claude Desktop, Claude Code, Cursor, Antigravity, and ChatGPT/Codex—complete with a Human Co-DM `approve` / `edit` / `reject` queue.
- **Unified Artstyle Across 4 Themes (`@chadwick/graphics` + `@chadwick/web`):** One physical ink-print + *Hades*-inspired sculpted frame visual language rendered across **Dark**, **Grimoire**, **Paper**, and **Vellum**, with WebGL2 directional 3D dice and self-hosted offline fonts.

---

## Quickstart

### Prerequisites
- **Node.js** `>= 22.12.0` (LTS)
- **pnpm** `>= 12.0.0` (via Corepack: `corepack enable`)

### Install, Build & Start
```bash
pnpm install
pnpm build
pnpm --filter @chadwick/server start
```

Open **`http://127.0.0.1:4173`** in your browser. Launch the **1-Click Tavern Ambush Sandbox** from the lobby or build your own Level 1–20 hero and campaign.

### Development Mode (Hot-Reload Web + Server)
```bash
pnpm dev
```

---

## Cross-Platform Setup & Remote Play (Windows / macOS / Linux)

Chadwick V2 runs identically on Windows, macOS, and Linux using Node 22+ and `pnpm`. All path handling, SQLite storage (`./data/table.sqlite`), and process management are cross-platform.

### Environment Variables & CLI Flags
- `PORT` / `--port <n>` — HTTP/WebSocket port (default: `4173`)
- `HOST` / `--host <addr>` — Bind address (default: `127.0.0.1`; pass `0.0.0.0` for LAN access)
- `DB_PATH` / `SQLITE_PATH` / `--db <path>` — SQLite database path (default: `./data/table.sqlite`)
- `PUBLIC_BASE_URL` / `CHADWICK_PUBLIC_URL` — Public HTTPS origin for Tailscale Serve/Funnel or reverse proxies (used for QR invite links and `/mcp` `Origin` validation)
- `CLOUDFLARED_BIN` — Optional override path to the `cloudflared` binary

### Sharing With Friends
- **LAN:** Start with `--host 0.0.0.0` and share the LAN invite URL / QR code from the DM Console.
- **Cloudflare Quick Tunnel ($0):** Install `cloudflared` and click **Start Tunnel** in the DM Console (`POST /api/tunnel/start`) to get an instant `https://*.trycloudflare.com` invite & `/mcp` URL.
- **Tailscale Serve / Funnel:** Expose local port `4173` via Tailscale and pass `PUBLIC_BASE_URL=https://your-machine.tailnet.ts.net` when starting `@chadwick/server`.

---

## Optional Local Compendium Import (5etools v2.0.0 2014)

Import a local 5etools `data/` folder directly into SQLite FTS5 with **0 AI tokens** and automatic 2024/5.5e (`XPHB`/`XDMG`/`XMM`/post-`2024-09-01`) exclusion:

```bash
pnpm exec tsx scripts/compendium/import-5etools.ts --dir /path/to/5etools/data --edition 2014
```

Or set `CHADWICK_5ETOOLS_DIR`. See **[`docs/PACK_FORMAT.md`](docs/PACK_FORMAT.md)** for full details on 5etools `_copy`/`_mod`/`_templates`, `chadwick.homebrew` JSON packs, `Effect[]` modifiers, `source_tier`, `canonical_slug`, and SHA-256 `content_hash` deduplication.

---

## Connecting Your AI DM (MCP)

See **[`docs/MCP_SETUP_GUIDE.md`](docs/MCP_SETUP_GUIDE.md)** for exact Windows/macOS/Linux copy-paste configs for **Claude Desktop**, **Claude Code**, **Cursor**, **Antigravity**, and **ChatGPT / Codex**, plus all 17 tools, 3 resources, 1 prompt, and the Co-DM approval queue.

---

## Verification & Test Commands

```bash
# 1. Unit, engine & 2014 oracle parity tests (tests/oracle/fixtures.json via packages/core/tests/oracle.test.ts)
pnpm test

# 2. Typecheck across all 7 workspace packages (incl. svelte-check)
pnpm typecheck

# 3. 4-theme CSS territory & contrast verification (paper, dark, grimoire, vellum)
pnpm check:tokens

# 4. 4-Tier opaque-box E2E + WebGL2 + multiplayer + live MCP test suite
node scripts/e2e/run-e2e.mjs --tier=1
node scripts/e2e/run-e2e.mjs --tier=2
node scripts/e2e/run-e2e.mjs --tier=all

# 5. Playwright spec runner
pnpm test:e2e
```
