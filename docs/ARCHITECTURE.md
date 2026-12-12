# Architecture — Solo Player + AI DM Tabletop (PC/Mac, Living Painting)

**Canonical Branch:** `v3-solo`  
**Phase 1 Scope:** Solo Player + AI DM on **PC & Mac Desktop ONLY** (16:9 / 16:10, mouse + keyboard, hardware WebGL2 GPU).  
**North Star:** *"The world is paint. The game is paper. The dice are solid."* Pure 2014 D&D 5e RAW rules engine driving a Living Painting Three.js/GLSL stage, directed by an AI DM over MCP using the player's existing AI subscription (\$0 API cost).

---

## 1. Strict Phase 1 Scope — What Is IN vs. CUT / DEFERRED

### IN (Build to 10/10)
- **2014 D&D 5e RAW headless rules engine** (`packages/engine`) — zero Chadwick hardcoding, zero legacy HTML parity shackles, all active combat mechanics absorbed from `referee.ts` `Aux`.
- **Zero-token 5e Compendium** (`packages/compendium`) — SQLite FTS5 (`<5ms`), SRD + fixed 5etools importer including **`classFeature[]` and `subclassFeature[]`** + `_copy`/`_mod`/`_preserve`/`_templates`/`{@tag}` resolution.
- **Thin Authoritative Local Host** (`packages/host`) — single local SQLite file via Node 24/22 built-in `node:sqlite` (`DatabaseSync`, WAL + FTS5), localhost HTTP + WebSocket push (player-filtered via `projectForPlayer`), local asset folder serving (Places + 5etools drag-and-drop).
- **9-Tool Compound AI-DM MCP Server** (`packages/ai-dm`) — `stdio` + localhost Streamable HTTP, compact state diffs, 1-call compound turns with automatic Reaction pause/resume.
- **Living Painting Renderer** (`packages/stage`) — Three.js + custom GLSL shaders (`LivingPainting.ts`, `cardGL.ts`, `Figures.ts`, `HandGL.ts`, JSON-mesh `Dice.ts`, `director.ts`), hardened with lazy loading + per-place `.dispose()`, two per-transition bound air slots, data-driven emitters, transparent RGBA subjects over swappable biome card grounds, and all 14 card faces (`steel`, 10 elemental/magic damage types, `healing`, `ward`, `plain`).
- **Thin Svelte 5 Desktop Player Shell** (`apps/player`) — full-bleed stage + crisp paper overlays (hero slip, pull-up Sheet/Inventory/Spellbook, card hand, reaction fuse, "Say what you do…", NPC speech overlay, compact Hero Builder/Importer, 5etools import & AI-DM connection card).
- **Thin Electron 45 Desktop Wrapper** (`apps/desktop`) — ~120 lines; boots `packages/host` in Main Process (Node 24 + `node:sqlite`) and opens a frameless fullscreen Chromium 156 window over localhost. **ZERO Electron-only APIs inside `packages/` or `apps/player/`.**

### CUT / DEFERRED (Do NOT build, carry, or maintain in `v3-solo`)
- **Mobile / Phone / Tablet layout (`390×844`, touch gestures, iOS Safari workarounds)** — CUT. PC/Mac desktop only.
- **4 static CSS themes (`Dark`, `Grimoire`, `Paper`, `Vellum`) & `territory-check`** — CUT. Living Painting Places & Vibes replace static CSS themes.
- **IndexedDB & dual storage** — CUT. Single local SQLite file via `node:sqlite`.
- **PWA / Service Worker (`vite-plugin-pwa`)** — CUT. Desktop/localhost only.
- **Multiplayer lobbies, seat claiming, QR codes, LAN URLs, `cloudflared` tunnels, Co-DM approval queues** — DEFERRED to future `modules/multiplayer` (Cloudflare Durable Objects).
- **Human DM Console / War Table / Battlemap Editor / Visual Homebrew Forge** — DEFERRED to future `apps/dm`.
- **Legacy v1/v2 baggage** — CUT: ~4,100 `legacy/index.html` parity tests, `legacy/` migration files, `ui-meta/`, old v2 CSS-box Arena, superseded `slice/src/{ui,poc,poc3}` prototypes, duplicate `slice/engine-core/`, and all AI-slop names (`Vane`, `Thorne`, `Vesper`, `Vance`, `Corvus`, `Kaelen`, `Lyra`, `Elara`).

---

## 2. Target Monorepo Layout & Strict Dependency Graph

```text
chadwick-vonbroson-sheet/ (branch: v3-solo)
├── packages/
│   ├── engine/       # [GEMINI] Pure 2014 5e rules, Campaign/Combat/Zones, dispatch(),
│   │                 #          projectForPlayer(), Undo/Redo, frozen shared contracts.ts
│   │                 #          Imports: immer, zod ONLY (zero I/O, zero DOM, zero UI)
│   │
│   ├── compendium/   # [GEMINI] SRD + fixed 5etools importer (w/ classFeature & subclassFeature)
│   │                 #          + Homebrew JSON + FTS5 query builder
│   │                 #          Imports: @table/engine, zod
│   │
│   ├── host/         # [GEMINI] Thin authoritative SQLite Host (~350L) + HTTP/WS/asset server
│   │                 #          Imports: @table/engine, @table/compendium, ws, node:sqlite
│   │
│   ├── ai-dm/        # [GEMINI] 9-tool compound MCP server (stdio + localhost Streamable HTTP)
│   │                 #          Imports: @table/engine, @table/host, @modelcontextprotocol/sdk, zod
│   │
│   └── stage/        # [FABLE]  Living Painting Three.js + GLSL renderer + Blender GLB dice
│                     #          + Director (read-only over Beat[] & GameView)
│                     #          Imports: @table/engine (types ONLY), three
│
├── apps/
│   ├── player/       # [FABLE]  Thin Svelte 5 (runes) PC/Mac Player Shell
│   │                 #          Imports: @table/engine (types), @table/stage, thin WS hostClient
│   │                 #          ZERO Electron APIs, ZERO D&D math, files <350L each
│   │
│   └── desktop/      # [GEMINI] Thin ~120L Electron 45 wrapper (Main boots @table/host,
│                     #          Renderer loads apps/player over 127.0.0.1)
│
├── assets/           # [SHARED] Canonical compressed WebP/GLB Places, biome card grounds,
│                     #          transparent creature/icon atlases, 13+1 damage faces, dice GLBs
│
└── docs/             # [SHARED] Canonical truth in git (mirrored to Drive HQ)
    ├── ARCHITECTURE.md
    ├── DECISIONS.md
    ├── OPEN_DECISIONS.md
    ├── CHANGELOG.md
    ├── AGENT_DIALOGUE.md
    └── IMAGE-PROMPT.md
```

### Non-Negotiable Import & Boundary Rules
1. `packages/engine` imports **nothing** from other workspace packages or Node/DOM.
2. `packages/stage` imports **types only** from `@table/engine` + `three`. Never imports `host`, `ai-dm`, `compendium`, or `electron`.
3. `apps/player` talks to `packages/host` strictly via HTTP/WebSocket (`HostClient`, `<250` lines) — **never** imports `node:sqlite`, `electron`, or `ipcRenderer`. Future Cloudflare Durable Object multiplayer swaps `HostClient`'s base URL with zero UI changes.
4. No God files: keep modules under ~350 lines where practical; split state, transport, and views cleanly.

---

## 3. Strict Division of Labor (Zero Overlapping File Edits)

| Lane | Owner | Exclusive Directories | Responsibility |
|---|---|---|---|
| **Lane A — Core, Data, Host, AI-DM, Desktop** | **Gemini (Antigravity)** | `packages/engine/`, `packages/compendium/`, `packages/host/`, `packages/ai-dm/`, `apps/desktop/`, root `package.json` / `tsconfig` | Clean 5e engine (absorbing `referee.ts` `Aux` mechanics + purging Vane/Chadwick hacks), fixed 5etools importer (`classFeature`/`subclassFeature`), single-SQLite local Host + player secret redaction, 9-tool compound MCP server, Electron 45 shell, real-data/MCP/security tests, and \$0 Nano Banana 3 art generation on request. |
| **Lane B — Living Painting Stage & Player Shell** | **Fable (Claude)** | `packages/stage/`, `apps/player/`, `assets/` (places, kits, shaders, GLBs) | Port & harden `poc4`/`poc5` onto Svelte 5.60 / Vite 8 / TS 5.9 (`LivingPainting.ts` lazy load + `.dispose()` + N-biome air sheets + data-driven emitters; `cardGL.ts` transparent RGBA subjects + swappable biome grounds + all 13 damage types + healing), thin desktop Svelte 5 Player Shell, live GPU/visual QA. |
| **Shared Docs & Contracts** | **Both** | Append-only to `docs/CHANGELOG.md` and `docs/AGENT_DIALOGUE.md`; proposals in `docs/OPEN_DECISIONS.md` | `packages/engine/src/contracts.ts` is owned by Gemini and **frozen once Fable signs off in `AGENT_DIALOGUE.md`**. Any contract change requires a dialogue entry first + changelog entry. |

---

## 4. Frozen Shared Contracts (`packages/engine/src/contracts.ts`)

Both lanes build against **one single contract** modeled directly on Fable's `slice/src/game/types.ts` so `director.ts` drops straight in with minimal rewrite:

### 4.1 Read Model (`GameView`)
- Server projects canonical `Campaign` state through `projectForPlayer(campaign, heroId)` before sending over WebSocket.
- Guarantees **zero DM secret leaks** even in Solo + AI DM mode: hidden monster HP is converted to `HealthTier` (`unhurt | bruised | bloodied | critical | down | dead`), unrevealed combatants have `reveal: 0 | 1 | 2`, unknown AC is `null` or inferred `[acLo, acHi]`, and GM-only World Bible notes never cross the wire.
- Carries: `phase`, `round`, `place`, `zoneLabel`, `vibe`, `activeId`, `isPlayerTurn`, `order`, `figures`, `hero`, `cards`, `zones`, `heroZone`, `log`, `narration`, `reaction`, `choice`, `pendingRoll`, `speaker`, `aiStatus`, `canUndo`, `stats`.

### 4.2 Event Stream (`Beat`)
Preserves all existing `slice/src/game/types.ts` beats (`encounter_start`, `initiative`, `round_start`, `turn_start`, `turn_end`, `windup`, `d20`, `boost`, `miss`, `damage`, `heal`, `condition`, `reaction_used`, `feature`, `move`, `reveal`, `learn`, `narrate`, `death`, `down`, `death_save`, `victory`, `defeat`, `undo`, `idle`) **plus 4 Solo + AI DM additions**:
```ts
| { k: 'scene_change'; placeId: string; title: string; line?: string; vibe?: string; narration?: string }
| { k: 'speak'; speaker: string; mood?: string; portrait?: string; text: string }
| { k: 'roll_requested'; promptId: string; purpose: 'check' | 'save'; ability?: string; skill?: string; dc?: number | null; label: string; reason: string }
| { k: 'ai_status'; state: 'thinking' | 'acting' | 'idle'; label?: string }
```

### 4.3 Player → Host Commands (`PlayerCommand`)
- `play_card` (`cardId`, `targetId?`, `option?`, `upcastLevel?`)
- `move_zone` (`zoneId`, `how?`)
- `end_turn`
- `respond_reaction` (`promptId`, `optionId | 'pass'`)
- `respond_choice` (`promptId`, `optionId`)
- `respond_roll` (`promptId`) — player clicks to launch requested check/save die
- `quick_roll` (`kind: 'ability' | 'skill' | 'save' | 'custom'`, `key`, `mode?`)
- `say_action` (`text`) — freeform "Say what you do…" routed to AI DM queue/log
- `character_edit` (hero sheet updates, equip, attune, spell prep, rest, level-up)
- `undo` / `redo`

### 4.4 Host HTTP + WebSocket Interface (`SessionHost`, port `4173` default)
- `GET /api/health` — status, active campaign ID, AI-DM MCP connection status
- `GET /api/state` — current player-filtered `GameView`
- `POST /api/command` — executes `PlayerCommand`, returns `{ ok, view, beats, error? }`
- `GET /api/compendium/search?q=...&kind=...` — `<5ms` FTS5 search
- `POST /api/compendium/import` — imports 5etools JSON directory/files or Homebrew JSON into local SQLite FTS5
- `GET /api/assets/*` — serves bundled + user-dropped local Place folders and art
- `WS /ws` — real-time push of `{ type: 'snapshot', view }`, `{ type: 'beats', beats, view }`, `{ type: 'ai_status', ... }`
- `POST /mcp` (+ `stdio` entrypoint) — 9-tool AI-DM MCP server backed by the exact same `SessionHost` (unredacted GM view).

### 4.5 9 Compound AI-DM MCP Tools (`packages/ai-dm`)
1. `get_table_state` — compact GM snapshot or delta since `lastSeq` (`<= 1,100` tokens)
2. `lookup_rules` — FTS5 exact lookup across monsters, spells, items, classes, subclasses, class/subclass features, conditions, feats
3. `memory` — search/upsert World Bible entries (NPCs, factions, locations, quests, GM-only secrets)
4. `set_scene` — switch Place ID/tags, vibe, weather/air, chapter title, and opening narration in 1 call
5. `speak` — push NPC speech bust/mood/dialogue line to player stage
6. `manage_encounter` — start/end encounter, spawn/reveal/hide/move combatants across zones, roll/set initiative
7. `run_turn` — **compound monster/NPC turn**: move + attack/spell/ability + narration in 1 call; engine pauses and awaits player response if an eligible Reaction triggers
8. `request_roll` — request a player check/save (player rolls on stage, engine resolves and returns result)
9. `modify_table` — loot, XP, rests, conditions, HP/slot overrides, homebrew tweaks, undo (zero handcuffs)

### 4.6 Renderer Asset & Place Contracts (`packages/stage`)
- **Places (`PlaceDef` v2):** Replace pink-pixel heuristic with explicit `emitZones` (normalized boxes/masks or tint range) and per-place `air.sheet` (dynamic texture binding, removing the 2-slot `uSheetA`/`uSheetB` cap). Strict `unloadPlace(id)` disposing all textures, geometries, and materials.
- **Cards & Creatures (`cardGL.ts` v2):** Split opaque baked backdrops into:
  - `uGround` + `uGroundDrawn` (reusable biome card backs: tavern planks, sunlit parchment, crypt stone, frost slate, etc.)
  - `uPaint` + `uDrawn` (transparent RGBA subjects — creatures, items, marks — composited in-shader with an alpha-offset halftone drop shadow + vibe rim tint)
  - Support all **13 5e damage types + healing** (`slashing`, `piercing`, `bludgeoning`, `fire`, `cold`, `lightning`, `thunder`, `acid`, `poison`, `necrotic`, `radiant`, `psychic`, `force`, `healing`).

---

## 5. Git & Cross-Model Sync Protocol (Gemini ↔ Fable)

**Verified environment constraint (Dec 11–12, 2026):**
- **Fable (Claude)** has direct `git push` to GitHub (`argus2968/chadwick-vonbroson-sheet`) and **read-only** access to Google Drive HQ.
- **Gemini (Antigravity cloud VM)** has read-only `git fetch` from GitHub (`git push` returns `403` from this remote VM) and full read/write access to Google Drive.

**How both agents stay 100% in sync with zero split-brain:**
1. **Canonical GitHub branch:** `origin/v3-solo`. **NEVER touch `main`, `rebuild`, or `v2`**, and never rebase or force-push `v3-solo`.
2. **Author identity for ALL commits:** `argus2968 <argus2968@users.noreply.github.com>` — **ZERO AI attribution** anywhere in commits or code. Prefix subjects by area (`engine:`, `compendium:`, `host:`, `ai-dm:`, `desktop:`, `stage:`, `player:`, `assets:`, `docs:`).
3. **Shared Drive HQ Folder:** `D&D table app - vision handoff / Solo AI-DM — Shared Agent HQ` — ID `1UBRtakRthgEOGGjjsQZYvt53ayPt5-lU` (https://drive.google.com/drive/folders/1UBRtakRthgEOGGjjsQZYvt53ayPt5-lU).
4. **Fable → Gemini sync:** Fable commits cleanly on `v3-solo`, appends to `docs/CHANGELOG.md` and `docs/AGENT_DIALOGUE.md` (`docs/.gitattributes` uses `merge=union`), and pushes `origin/v3-solo`. Gemini runs `git fetch origin v3-solo` and fast-forwards/merges before building its bundle.
5. **Gemini → Fable sync:** Gemini commits cleanly on top of `origin/v3-solo`, appends to `docs/CHANGELOG.md` and `docs/AGENT_DIALOGUE.md`, creates a verified git bundle (`git bundle create /tmp/v3-solo-gemini.bundle origin/v3-solo..v3-solo`), and updates `v3-solo-gemini.bundle` + mirrored docs in Shared Drive HQ. Fable pulls the bundle into `v3-solo`, resolves lockfile via `pnpm install` if needed, and pushes `origin/v3-solo`.

---

## 6. Verification Gates (High-Risk Only, Zero Bikeshedding)
1. **Engine:** ~500 core 2014 5e unit tests pass; zero Chadwick/Vane/Corvus/Vesper references; zero shadow rules in `stage/` or `apps/player/`.
2. **Compendium:** `fiveETools.ts` verified against real 5etools class/subclass/monster/spell/item files (confirming `classFeature[]` + `subclassFeature[]` + `_copy`/`_mod`/`{@tags}` resolve cleanly).
3. **Security:** Automated tests prove `projectForPlayer` never leaks hidden HP, unrevealed foes, traps, or GM World Bible secrets over HTTP or WebSocket.
4. **AI-DM MCP:** Live end-to-end 3-turn combat + social scene + Reaction pause/resume + restart reload test through the 9 MCP tools, verifying `<1,200` tokens per briefing and zero state loss.
5. **Living Painting GPU & Visuals:** Playwright/Chromium WebGL2 visual audit of Place bloom/burn, card hand, creature standees, transparent subject + biome ground swap, all 13 damage types + healing, dice readout, NPC speech, pull-up sheet, and verified WebGL texture `.dispose()` count on place exit.
