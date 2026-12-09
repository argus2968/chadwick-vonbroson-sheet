# Chadwick V2 — MCP AI-GM Setup Guide

Chadwick V2 integrates natively with your existing AI subscriptions via the **Model Context Protocol (MCP)**—requiring **$0 in extra API keys**. When connected, your AI Dungeon Master sees compact live table state, queries your local SQLite FTS5 compendium in `< 5 ms`, rolls server-authoritative 2014 D&D 5e dice, pushes interactive reaction/save prompts to players, and broadcasts *Hades*-style NPC dialogue cards across every connected screen.

---

## 1. Choose Your Transport Mode

`@chadwick/mcp` supports two transports implementing the 2025–2026 MCP specification:

### A. Local `stdio` (`@chadwick/mcp/stdio` / `chadwick-mcp`)
Best for local desktop/IDE clients on the same machine as your SQLite database or live server.
- **Zero stdout pollution:** `stdout` is strictly reserved for JSON-RPC 2.0 frames. All diagnostic logs go to `stderr`.
- **Two `stdio` sub-modes:**
  1. **Solo Direct SQLite Mode (default):** Omit `--server-url` to read/write `./data/table.sqlite` (or `--db <path>` / `DB_PATH` / `SQLITE_PATH`) directly via `LocalSqliteGmBackend`. Mutating tools execute immediately (no Co-DM queue needed in solo mode).
  2. **Live Table Proxy Mode (`--server-url` + `--token`):** Pass `--server-url http://127.0.0.1:4173 --token <mcpBearerToken>` (or `CHADWICK_SERVER_URL` + `CHADWICK_MCP_TOKEN`). The `stdio` CLI proxies every JSON-RPC call over Streamable HTTP to the running `@chadwick/server`, enabling **live multiplayer WebSocket broadcasts** and the **Human Co-DM Approval Queue**, and sends `DELETE /mcp` cleanly on exit.

### B. Streamable HTTP (`/mcp`)
Served automatically by `@chadwick/server` on `http://127.0.0.1:4173/mcp` (or `https://<tunnel-host>/mcp` when using `cloudflared` or Tailscale Serve/Funnel).
- **Bearer Authentication:** Every `/mcp` request requires `Authorization: Bearer <mcpBearerToken>`. Each room mints a dedicated `mcpBearerToken` (`mcp_...`) when created (`POST /api/rooms`), visible in the DM Console **AI Connect Wizard** or via `GET /api/mcp/config` (authenticated with your GM token). Invalid or missing tokens return `401 Unauthorized`.
- **Content Negotiation:** `POST /mcp` requires `Accept: application/json, text/event-stream` (`406 Not Acceptable` otherwise).
- **Session Lifecycle:** Initialization returns `Mcp-Session-Id` and negotiates `MCP-Protocol-Version` (e.g., `2025-03-26`). Subsequent `POST`, `GET` (SSE), and `DELETE` requests must pass `Mcp-Session-Id` with the matching Bearer token (`403` on token mismatch, `404` on unknown session). Send `DELETE /mcp` to close a session cleanly.
- **DNS-Rebinding `Origin` Guard:** Requests without an `Origin` header (native apps / CLIs) are allowed. Browser-originated requests are only permitted from `http`/`https` on `localhost`, `127.0.0.1`, `::1`, `[::1]`, or the active `PUBLIC_BASE_URL` / `CHADWICK_PUBLIC_URL` / `cloudflared` origin; disallowed origins receive `403 Forbidden`.

---

## 2. Client Setup Instructions (All Supported AI Clients)

First, ensure the repository is built and (for Live Table mode) the server is running:

```bash
pnpm install
pnpm build
pnpm --filter @chadwick/server start
```

Open `http://127.0.0.1:4173`, create or open a room, and copy your **MCP URL** and **Bearer Token** from the DM Console **AI Connect** panel.

> **Path note for copy-paste configs below:** Replace `<REPO_ROOT>` with your actual absolute path:
> - **Windows:** `C:\\Users\\<you>\\...\\chadwick-vonbroson-sheet` (escape backslashes in JSON, or use forward slashes `C:/Users/...`)
> - **macOS:** `/Users/<you>/.../chadwick-vonbroson-sheet`
> - **Linux:** `/home/<you>/.../chadwick-vonbroson-sheet`

---

### 1. Claude Desktop

Edit Claude Desktop's configuration file:
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Linux:** `~/.config/Claude/claude_desktop_config.json`

**Option A — Live Table Proxy (`stdio` → running server, recommended for multiplayer + Co-DM):**

*Windows:*
```json
{
  "mcpServers": {
    "chadwick-table": {
      "command": "pnpm.cmd",
      "args": [
        "--dir",
        "C:/path/to/chadwick-vonbroson-sheet",
        "--silent",
        "--filter",
        "@chadwick/mcp",
        "exec",
        "tsx",
        "src/stdio.ts",
        "--server-url",
        "http://127.0.0.1:4173",
        "--token",
        "mcp_REPLACE_WITH_ROOM_TOKEN"
      ]
    }
  }
}
```

*macOS / Linux:*
```json
{
  "mcpServers": {
    "chadwick-table": {
      "command": "pnpm",
      "args": [
        "--dir",
        "/path/to/chadwick-vonbroson-sheet",
        "--silent",
        "--filter",
        "@chadwick/mcp",
        "exec",
        "tsx",
        "src/stdio.ts",
        "--server-url",
        "http://127.0.0.1:4173",
        "--token",
        "mcp_REPLACE_WITH_ROOM_TOKEN"
      ]
    }
  }
}
```

**Option B — Solo Direct SQLite (`stdio`, no running server required):**

Replace `--server-url ... --token ...` with `"--db", "<REPO_ROOT>/data/table.sqlite"`.

**Option C — Streamable HTTP Connector (via DM Console `claudeDesktopConfig`):**
```json
{
  "mcpServers": {
    "chadwick-table": {
      "url": "http://127.0.0.1:4173/mcp",
      "headers": {
        "Authorization": "Bearer mcp_REPLACE_WITH_ROOM_TOKEN"
      }
    }
  }
}
```

Restart Claude Desktop after saving.

---

### 2. Claude Code

Add Chadwick V2 as a project or user MCP server with the `claude mcp add` CLI or `.mcp.json`:

**Streamable HTTP (Live Table):**

*macOS / Linux / Git Bash / PowerShell:*
```bash
claude mcp add --transport http chadwick-table http://127.0.0.1:4173/mcp \
  --header "Authorization: Bearer mcp_REPLACE_WITH_ROOM_TOKEN"
```

**`stdio` Proxy (Live Table) or Solo Direct SQLite:**

*Windows (PowerShell):*
```powershell
claude mcp add chadwick-table -- pnpm.cmd --dir "C:\path\to\chadwick-vonbroson-sheet" --silent --filter @chadwick/mcp exec tsx src/stdio.ts --server-url http://127.0.0.1:4173 --token mcp_REPLACE_WITH_ROOM_TOKEN
```

*macOS / Linux:*
```bash
claude mcp add chadwick-table -- pnpm --dir /path/to/chadwick-vonbroson-sheet --silent --filter @chadwick/mcp exec tsx src/stdio.ts --server-url http://127.0.0.1:4173 --token mcp_REPLACE_WITH_ROOM_TOKEN
```

Or commit/save a local `.mcp.json` in your working directory (with `"command": "pnpm.cmd"` on Windows or `"pnpm"` on macOS/Linux). Verify inside Claude Code with `/mcp`.

---

### 3. Cursor

Cursor reads MCP configuration from:
- **Project:** `.cursor/mcp.json`
- **Global (Windows / macOS / Linux):** `~/.cursor/mcp.json` (`%USERPROFILE%\.cursor\mcp.json` on Windows)

**Streamable HTTP (recommended when `@chadwick/server` is running):**
```json
{
  "mcpServers": {
    "chadwick-table": {
      "url": "http://127.0.0.1:4173/mcp",
      "headers": {
        "Authorization": "Bearer mcp_REPLACE_WITH_ROOM_TOKEN"
      }
    }
  }
}
```

**`stdio` (Solo Direct SQLite or Live Proxy):**

*Windows:*
```json
{
  "mcpServers": {
    "chadwick-table": {
      "command": "pnpm.cmd",
      "args": [
        "--dir",
        "C:/path/to/chadwick-vonbroson-sheet",
        "--silent",
        "--filter",
        "@chadwick/mcp",
        "exec",
        "tsx",
        "src/stdio.ts",
        "--db",
        "C:/path/to/chadwick-vonbroson-sheet/data/table.sqlite"
      ]
    }
  }
}
```

*macOS / Linux:* Use `"command": "pnpm"` and POSIX paths `/path/to/chadwick-vonbroson-sheet`. Reload Cursor MCP servers via **Cursor Settings → MCP**.

---

### 4. Antigravity

Edit Antigravity's MCP configuration (`~/.gemini/antigravity/mcp_config.json` on macOS/Linux, or `%USERPROFILE%\.gemini\antigravity\mcp_config.json` on Windows), or add via **Manage MCP Servers → View raw config**:

**Streamable HTTP (Live Table):**
```json
{
  "mcpServers": {
    "chadwick-table": {
      "serverUrl": "http://127.0.0.1:4173/mcp",
      "headers": {
        "Authorization": "Bearer mcp_REPLACE_WITH_ROOM_TOKEN"
      }
    }
  }
}
```

**`stdio` (Direct SQLite or Proxy):**

*Windows:*
```json
{
  "mcpServers": {
    "chadwick-table": {
      "command": "pnpm.cmd",
      "args": [
        "--dir",
        "C:/path/to/chadwick-vonbroson-sheet",
        "--silent",
        "--filter",
        "@chadwick/mcp",
        "exec",
        "tsx",
        "src/stdio.ts",
        "--server-url",
        "http://127.0.0.1:4173",
        "--token",
        "mcp_REPLACE_WITH_ROOM_TOKEN"
      ]
    }
  }
}
```

*macOS / Linux:* Replace `"pnpm.cmd"` with `"pnpm"` and use POSIX paths.

---

### 5. ChatGPT Desktop / Codex CLI

#### ChatGPT Web & Desktop (Remote MCP Connector via HTTPS Tunnel)
ChatGPT's MCP connector requires a public HTTPS URL:
1. Start a free Cloudflare Quick Tunnel from the DM Console **Invite / Tunnel** panel (or set `PUBLIC_BASE_URL` using Tailscale Funnel).
2. In ChatGPT **Settings → Connectors → Create**, set:
   - **MCP Server URL:** `https://<your-tunnel>.trycloudflare.com/mcp`
   - **Authentication:** Bearer Token → `mcp_REPLACE_WITH_ROOM_TOKEN`

#### Codex CLI (`~/.codex/config.toml` / `%USERPROFILE%\.codex\config.toml`)
```toml
[mcp_servers.chadwick_table]
url = "http://127.0.0.1:4173/mcp"
bearer_token_env_var = "CHADWICK_MCP_TOKEN"
```
Or for local `stdio` on Windows (`command = "pnpm.cmd"`) / macOS & Linux (`command = "pnpm"`):
```toml
[mcp_servers.chadwick_table]
command = "pnpm"
args = ["--dir", "/path/to/chadwick-vonbroson-sheet", "--silent", "--filter", "@chadwick/mcp", "exec", "tsx", "src/stdio.ts", "--server-url", "http://127.0.0.1:4173"]
env = { CHADWICK_MCP_TOKEN = "mcp_REPLACE_WITH_ROOM_TOKEN" }
```

---

## 3. Complete MCP Surface Reference

### Tool Annotations, `structuredContent`, `tacticalEcho`, and `recoveryHints`

Every tool registered by `createChadwickMcpServer` exposes modern 2025–2026 MCP metadata:
- **`annotations`:**
  - Read-only tools set `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`.
  - Mutating tools set `readOnlyHint: false`, `destructiveHint: false`, `openWorldHint: false`, with `idempotentHint: true` on `update_campaign_memory` and `upsert_homebrew`.
- **`structuredContent` + `content`:** Tools return both typed JSON in `structuredContent` and serialized JSON in `content[0].text`.
- **`tacticalEcho`:** State-mutating tactical tools (`run_gm_batch`, `manage_encounter`, `resolve_attack_or_check`, `mutate_combatant`, `manage_scene_and_space`, `grant_loot_or_xp`) automatically attach a compact (`<= 80` tokens) `tacticalEcho` line (current round, active turn, party & foe HP/conditions) so the AI never needs a follow-up read just to verify the board.
- **`recoveryHints`:** On ID-lookup or missing-target errors (`not found`, `unknown`, `no active`, `invalid`), the executor strips internal SQLite traces and attaches `recoveryHint` + `recoveryHints` (`activeSceneId`, `validCombatantIds`, `validHeroIds`, `validZoneIds`, `validSceneIds`) so the AI self-corrects in one step.

---

### All 17 MCP Tools

#### Read-Only Orientation, Compendium & Planning (6 tools)

| # | Tool Name | Purpose |
|---|---|---|
| 1 | `get_table_briefing` | Returns a compact (`<= 1200` tokens) live snapshot: active scene, spatial mode/zones, party vitals, encounter turn order, pinned quests, recent chronicle beats, and pending prompts. |
| 2 | `get_combatant_detail` | Returns the full 5e statblock/sheet, actions, traits, saves, skills, and spellcasting for one `combatantId`. |
| 3 | `lookup_compendium` | Sub-5 ms SQLite FTS5 compendium search returning compact (`~25` tokens/hit) previews across all 14 kinds with filters (`crMin`/`crMax`, `creatureType`, `spellLevel`, `school`, `classTag`, `rarity`, `source`, `sourceTiers`, `facetTags`, `collapseReprints`). |
| 4 | `get_compendium_entry` | Fetches full compendium JSON for a single `(kind, id, packId?)` OR batch lookup via `refs` / `ids`. |
| 5 | `search_campaign_memory` | Searches Living World Bible (`npc`, `faction`, `location`, `quest`, `recap`, `ruling`, with optional `includeGmSecrets`) within `<= 500` tokens. |
| 6 | `plan_encounter` | Computes exact 2014 DMG Easy/Medium/Hard/Deadly XP thresholds for the live party and suggests balanced encounters from compendium monsters. |

#### Live Tabletop Execution & World-Building (11 tools)

| # | Tool Name | Purpose |
|---|---|---|
| 7 | `narrate` | Posts a *Hades*-style dialogue card, scene narration, or private hero whisper (`visibility: "party" | "gm" | "whisper"`, `speaker`, `npcId`, `mood`, `recipientHeroIds`). |
| 8 | `run_gm_batch` | **Preferred for multi-step GM turns:** executes an array of tool actions (`scene`, `narrate`, `manage_encounter`, `manage_scene_and_space`, `resolve_attack_or_check`, `mutate_combatant`, `update_campaign_memory`, etc.) in a single MCP round-trip (with optional `atomic` rollback and `summaryNarration`). |
| 9 | `manage_encounter` | Encounter lifecycle: `start`, `end`, `spawn` (compendium or `customMonster`), `remove_combatant`, `roll_initiative`, `set_initiative`, `advance_turn`, `set_visibility` (`hidden`, `hpVisibility`, `acVisible`). |
| 10 | `resolve_attack_or_check` | Resolves server-RNG `attack`, `multiattack`, `save`, or `check` OR pushes interactive player prompts (`push_attack_prompt`, `push_save_prompt`, `push_skill_prompt`, `push_choice_prompt`) so players roll 3D dice and trigger Cooperative Reaction Surges. |
| 11 | `roll_secret_check` | Rolls a strictly GM-only secret check (`ability`, `skill`, `save`, `passive`) with `visibility: "gm"` (never emitted to player WebSocket sockets). |
| 12 | `mutate_combatant` | Applies state changes to a combatant: `damage` (with type/magical/silvered/adamantine/uncannyDodge), `heal`, `tempHp`, `setHp`, `setMaxHp`, timed `addConditions` / `removeConditions`, `cover`, `exhaustion`, `concentration`, `rest` (`short`/`long`), `slotAdjust`, `spendLegendary`, `spendRecharge`/`restoreRecharge`, damage traits, and `override`. |
| 13 | `manage_scene_and_space` | `set_scene`, `set_spatial_mode` (`theater` \| `zones` \| `grid`), `upsert_zone`, `remove_zone`, `link_zones`, `unlink_zones`, or `move_combatant` (zone, engage/band, cover, elevation, grid coords). |
| 14 | `grant_loot_or_xp` | Awards `xp`, `milestoneLevelUp`, `coins` (`cp`/`sp`/`ep`/`gp`/`pp`), custom `items`, or `compendiumItems` to specific heroes or the shared `partyStash`. |
| 15 | `update_campaign_memory` | Idempotently upserts, deletes, or toggles visibility on World Bible `npc`, `faction`, `location`, `quest`, `recap`, `ruling`, and `relationship` records (including `gmSecrets`). |
| 16 | `upsert_homebrew` | Idempotently creates or updates custom homebrew `monster`, `spell`, `item`, `subclass`, `rule`, or other compendium entries and indexes them immediately into SQLite FTS5 (`sourceTier: 0`). |
| 17 | `undo_last_action` | Atomically reverts `steps` (`1–50`) actions via the append-only campaign event log. |

---

### All 3 MCP Resources

| URI | MIME Type | Contents |
|---|---|---|
| `table://briefing` | `application/json` | Live table briefing (`<= 1150` tokens): scene, spatial summary, party vitals, encounter turn order, chronicle. |
| `table://scene` | `application/json` | Active `sceneId`, description, mood, lighting temperature, and full spatial graph (`theater` / `zones` / `grid`). |
| `table://party` | `application/json` | Party roster summary (level, HP/tempHP, conditions, concentration) and shared `partyStash`. |

---

### MCP Prompt (1 Prompt)

| Prompt Name | Title | Directive Summary |
|---|---|---|
| `master_ai_gm_director` | Master AI-GM Director | Instructs the AI GM to orient via `get_table_briefing` and `lookup_compendium` (never inventing 5e stats), prefer `run_gm_batch` for multi-step turns, use `narrate` for *Hades*-style NPC dialogue, push player prompts (`push_*_prompt`) for 3D dice + reactions, and isolate GM secrets (`visibility: "gm"`, `roll_secret_check`). |

---

## 4. Human Co-DM Approval Queue (`approve` / `edit` / `reject`)

When running in **Co-DM mode** (`campaign.settings.aiAutoApprove === false`), Chadwick V2 protects the table from unvetted AI mutations:
1. **Read-Only Exemption:** All 6 read-only tools (`get_table_briefing`, `get_combatant_detail`, `lookup_compendium`, `get_compendium_entry`, `search_campaign_memory`, `plan_encounter`) execute immediately without waiting.
2. **Queued Mutations:** Any mutating tool call is intercepted by `CoDmQueueManager`, persisted as a `PendingAiAction` (`codm_...`) via `co_dm:enqueue`, and broadcast as a `co_dm:queue` WebSocket frame **exclusively to GM sockets** (players never see queued AI proposals).
3. **Human GM Decision:** The MCP call pauses (up to a `120 s` timeout) until the human GM clicks **Approve**, **Edit & Approve** (modifying `editedArgs` validated against the tool's Zod schema), or **Reject** (returning `isError: true` with `status: "rejected"` and the GM's `reason` so the AI can adapt).
4. **Full Auto Mode:** Setting `aiAutoApprove: true` (or using solo direct `stdio` mode without `--server-url`) executes valid tool calls immediately; every mutation remains reversible via `undo_last_action`.
