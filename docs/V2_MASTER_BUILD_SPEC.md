# V2 Master Build Specification — The AI-Native D&D 5e Tabletop Platform

> **Read this entire document before writing a single line of code.**
> This is an **ambitious, full-platform, end-to-end build specification** designed to take this project from a strong solo character client (`rebuild` branch, Milestone 6) to its complete North Star: a **\$0-cost, self-hosted & offline-capable, multi-device D&D 5e tabletop game platform** with a unified **Player Client**, a full **Dungeon Master Console**, **Live Multiplayer Sync**, a **Full Personal 5e Compendium**, **Persistent Campaign Memory**, and **First-Class Subscription AI-GM Integration via MCP** (Claude, ChatGPT, Gemini/Antigravity) — built cleanly from the ground up with **zero legacy bloat** and **AAA graphic-novel visual craft**.
>
> **Do not build stubs, placeholders, or "MVP skeletons."** Build every subsystem completely, cleanly, and verify every workflow end-to-end with unit tests, live multi-session Playwright + WebGL2 tests, live MCP tool execution tests, and visual screenshot inspection across all 4 themes and mobile.
>
> **Mandatory Reading & Visual Gold Standards (Committed in `docs/reference/`):**
> Before designing or coding the UI/rules, read [`docs/reference/ART_DIRECTION_PLAN.md`](reference/ART_DIRECTION_PLAN.md), [`docs/reference/DESIGN_SPEC.md`](reference/DESIGN_SPEC.md), and [`docs/reference/CHARACTER_CREATOR_AUDIT.md`](reference/CHARACTER_CREATOR_AUDIT.md), and visually inspect the approved reference frames in `docs/reference/screenshots/` (`m6_ad_dark_arena.webp`, `m6_ad_grimoire_arena.webp`, `m6_ad_paper_arena.webp`, `m6_ad_vellum_arena.webp`, `m6_ad_booming_vfx.webp`, `cc2_02_step2_class_roadmap.webp`, `cc2_09_quick_expert_workbench.webp`) via `view_file`. Match or surpass that exact visual bar — never regress to generic web UI.

---

## 1. The North Star & Hard Product Constraints

### What We Are Building
A complete, modern D&D 5e tabletop game designed from the ground up to work seamlessly with AI — playable **solo with an AI Dungeon Master**, **live across devices with friends** (human DM, AI DM, or human DM + AI Co-DM), or **traditionally offline with no AI at all**.

The deterministic TypeScript rules engine owns every rule, roll, stat, spell slot, resource, monster turn, condition timer, and save file inside a tactile interface that feels like a real video game (*Baldur's Gate 3* × *Hades II* × *Spider-Verse* × *Slay the Spire*) — freeing the AI to focus purely on storytelling, living NPCs, improvisation, tactics, and running the world. At the same time, the system **never handcuffs the table**: homebrew, custom items, house rulings, and instant GM/player overrides are first-class everywhere.

### Non-Negotiable Constraints
1. **\$0 Forever (Free to Host & Play):**
   - Zero paid cloud SaaS required. The host runs a lightweight local Node/Bun server on their own PC/laptop (1 command or launcher) backed by **SQLite** on disk.
   - Friends join live from any laptop, tablet, or phone browser via a **free 1-click Cloudflare Quick Tunnel (`cloudflared`)** or LAN/Tailscale URL — **zero installs for friends**, zero hosting bills.
   - Solo browser-only fallback uses **IndexedDB** + portable `.campaign.json` / `.hero.json` export/import so data is always 100% owned and never locked in.
2. **Subscription-First AI Integration (MCP Is Essential):**
   - Assume players already have **Claude (Pro/Max)**, **ChatGPT (Plus/Pro)**, and/or **Google AI / Antigravity** subscriptions — do **not** require extra pay-per-token API bills.
   - **MCP (Model Context Protocol)** is the primary live integration:
     - Local `stdio` MCP server for **Claude Desktop**, **Claude Code**, **ChatGPT Desktop / Codex**, and **Antigravity**.
     - Streamable HTTP MCP endpoint on the local host (and over the free HTTPS tunnel) for remote web connectors.
   - **Critical Multiplayer UX Rule:** The AI GM's `narrate()` tool broadcasts formatted narration beats, NPC dialogue, scene transitions, and prompts straight into the in-app **Live Chronicle Feed** on every player's phone/laptop — so friends never stare at a screen-shared chat window even when the AI runs on the host's own subscription.
   - Optional BYOK API / local Ollama adapter and structured copy/paste bridge may hook into the exact same GM tool registry as low-effort extras, **never** at the expense of rock-solid MCP.
3. **Pure D&D 5e (2014 PHB + 2014–2023 Revisions — NO 5.5e / 2024 Rules):**
   - Preserve 100% mechanical fidelity of 2014–2023 5e (PHB, DMG, MM, XGTE, TCOE, VGTM, MTOF, MPMM, FTD, ERLW, SCAG, VRGR, MOT, GGR, BGG, SCoC, etc.).
   - Private/personal use for Charlie and friends (who own all sourcebooks). Build data-driven **Content Packs + Zero-Token Importers** so the full 5e compendium loads into **SQLite FTS5** in seconds with **zero AI token burn** and **zero context-window explosion** during play.
4. **Spatial Combat Scope (Smart Sequencing):**
   - **Build completely now:** **Theater of the Mind** (range bands `Engaged / Near / Far / Distant` + cover/elevation tags) AND **Zone-Based Tactical Graphs** (named connected areas like *Tavern Floor ↔ Balcony ↔ Cellar* with terrain/door/hazard links and combatant placement — effortless for both Human and AI DMs).
   - **Defer to future pipeline (keep clean seam only):** Do **NOT** build a full 5ft grid map maker / fog-of-war / token-art VTT editor in this build — that is its own dedicated project later. Define a clean `SpatialState` discriminated union (`'theater' | 'zones' | 'grid'`) and coordinate hooks in `packages/core` so a future Grid Battlemap module plugs straight in without refactoring.
5. **Rules Without Handcuffs (80% Automation + 100% Override + Undo):**
   - Automate standard 5e math, rolls, turn timers, concentration saves, and resource tracking effortlessly.
   - Let the GM (human or AI) override *any* HP, AC, DC, roll result, slot, condition, or stat in 1 click, backed by an append-only **Event Log with full Undo/Redo**.
6. **Git & Protected Files Hygiene:**
   - **NEVER touch `main` or `legacy/index.html`.**
   - **NEVER overwrite or break branch `rebuild`** (commit `cc3f62f` is the preserved Milestone 6 React checkpoint).
   - Create and work on a **new branch `v2`** branched cleanly for this architecture.
   - Author all commits strictly as `argus2968 <argus2968@users.noreply.github.com>` with **zero AI attribution** anywhere in commit messages or code comments.

---

## 2. Forensics of Branch `rebuild` — What to Salvage vs. What to Leave Behind

Branch `rebuild` (~105k lines across 290 files) accumulated ~66k lines of prototype layering (27 stacked global CSS files totaling 27.8k lines, 16.6k lines of old Milestone 1–3 UI/adapter plumbing, and duplicated creator JSX). **Do NOT copy that debt into `v2`.**

### Salvage & Extract Verbatim (~33k Lines of Verified Crown Jewels)
| Source on `rebuild` | Destination in `v2` | Notes |
|---|---|---|
| `src/engine/**` (44 files, 10.8k lines) | `packages/core/src/character/engine/` | Already 100% pure TS with zero React/DOM imports and ~4,800 Vitest tests. Keep intact! |
| `src/model/**` (`types.ts`, `schema.ts`, `seed.ts`, `upgrade.ts`, `inventory.ts`, `mount.ts`, `templates.ts`) | `packages/core/src/character/model/` | Pure TS + Zod v4 schemas (includes v3 d12 hit dice, unarmored AC, fighting styles, invocations, feats). |
| `src/model/catalog/**` & `src/rules/**` | `packages/compendium/src/builtin/` | 13 classes + canonical Lv 1–20 roadmaps (`classRoadmap5e.ts`), 52 races, 34 backgrounds, 48 feats, 116+ spells, SRD rules text. |
| `src/ui/gpu/**` (`diceRenderer.ts`, `gl.ts`, `fxBus.ts`, `rollOrigin.ts`, shaders from `ArenaMatCanvas.tsx`, `GpuFxStage.tsx`, `ReactivePortrait.tsx`) | `packages/graphics/src/` | Strip the thin React wrappers and expose framework-agnostic mount controllers (`mountArenaMat`, `mountGpuFx`, `mountReactivePortrait`, `DiceStage`) bound in Svelte 5 via `use:action`! |
| `src/ui/audio/**` (`synth.ts`, `bridge.ts`) | `packages/graphics/src/audio/` | 3-bus reactive FMOD-style Web Audio engine (Master / SFX / Ambient). |
| `src/export/importers.ts`, `src/export/markdown.ts` | `packages/core/src/importers/` | 5-format character importer (D&D Beyond, Foundry, Roll20, JSON, Markdown). |
| `src/ui/builder/portraitGallery.ts` & SVG card motifs from `src/ui/arena/CardArtwork.tsx` & `SculptedFrames.tsx` | `packages/graphics/src/svg/` | 13 graphic-novel SVG portraits, 25 inked 5e card motifs, sculpted corner/frame geometry. |
| `src/styles/tokens.css` & `scripts/design/territory-check.mjs` | `apps/web/src/styles/tokens.css` | Exact verified 4-theme palette (`Paper`, `Dark`, `Grimoire`, `Vellum`) passing contrast & colorblind checks 4/4. |

### Leave Behind Permanently (DO NOT Port)
- **ALL 26 other CSS files** in `src/styles/` (`milestone6-aaa.css`, `aaa-craft.css`, `aaa-vault-settings.css`, `art-direction.css`, `game-suite.css`, `creator-studio.css`, etc.) — rewrite clean, scoped `<style>` inside Svelte 5 components!
- **Old Milestone 1–3 UI & adapter plumbing:** `src/ui/table/`, `src/ui/play/`, `src/ui/view/`, `src/ui/edit/`, `src/ui/arena/CharacterRoster.tsx`, `src/legacy/` (keep legacy import support only as a single optional converter function in `packages/core/src/importers/`).
- **Duplicated Creator markup:** In `v2`, Guided 8-Step and Quick/Expert Workbench MUST share the exact same atomic Svelte 5 pickers (`ClassDeck.svelte`, `SpeciesPicker.svelte`, `AbilityAllocator.svelte`, `SkillMatrix.svelte`, `SpellSelector.svelte`, `GearChooser.svelte`, `DossierPreview.svelte`).

### Hard Size & Cleanliness Budget for `apps/web`
- Global CSS: **< 1,000 lines total** (`tokens.css` + `fonts.css` + `reset.css` + `print.css`). Everything else MUST be component-scoped `<style>` inside `.svelte` files.
- Total `apps/web` source (Player Side + Character Studio + DM Console + Modals + Codex): target **12,000–22,000 clean lines** (down from 66,000+ lines of stacked v1 UI/CSS!).

---

## 3. Monorepo Architecture (`v2`)

Use **pnpm workspaces** (or npm workspaces) with strict TypeScript project references and one-way dependency flow:

```text
chadwick-v2/  (on branch `v2`)
├── packages/
│   ├── core/          # Pure TS 5e rules, Campaign root, Unified Combatant, Encounter/Turn Clock,
│   │                  # Spatial (Theater + Zones + Grid seam), WorldMemory, Command Dispatcher,
│   │                  # Event Log/Undo, Role-Filtered View Projections (GM vs Player), Importers
│   ├── compendium/    # Data-driven 5e Pack Schema + SQLite FTS5 Search/Lookup + Built-in SRD 5.1
│   │                  # & 18-book player packs + Zero-Token Importers (5etools, Open5e, Homebrew)
│   ├── storage/       # CampaignRepository interface: SQLite (Host) + IndexedDB (Browser Solo)
│   │                  # + Portable `.campaign.json` / `.hero.json` bundle export/import
│   ├── graphics/      # Framework-agnostic WebGL2 3D NPR Dice (directional roll origins!), Living
│   │                  # Mat Shader, 2D Painted/Inked VFX, Reactive Portrait Shader, 3-Bus Audio,
│   │                  # Sculpted SVG Frames, 25 Card Art Motifs, 13 Curated Hero Portraits
│   ├── mcp/           # First-Class MCP Server (stdio + Streamable HTTP) exposing the exact GM
│   │                  # Tool Suite, Compendium Search, Campaign Memory, Batch Turn Execution &
│   │                  # Live `narrate()` Broadcast + Optional Ollama/BYOK & Copy/Paste bridges
│   └── server/        # Authoritative Local/LAN/Tunnel Live Table Server (Node/TS + SQLite +
│                      # WebSocket Rooms w/ GM-vs-Player wire filtering + Invite Link & Seat Codes
│                      # + 1-click free `cloudflared` tunnel manager + serves `apps/web` & `/mcp`)
├── apps/
│   └── web/           # Svelte 5 (`runes: true`) + Vite 8 unified client:
│                      # Start/Campaign Lobby · Dual-Mode 5e Character Studio · Player Arena ·
│                      # Full DM Console · World Bible · AI Connect Wizard · Hero Vault · 6 Codex Panels
├── scripts/           # Design contrast verifier (`territory-check.mjs`), Open5e/5etools pack CLI,
│                      # 1-command launcher (`start-table`), Playwright E2E multi-session visual audit
└── docs/              # V2_MASTER_BUILD_SPEC.md, MCP_SETUP_GUIDE.md, PACK_FORMAT.md
```

### Data & Authority Flow
```mermaid
flowchart LR
    subgraph Clients["Clients (Zero Rules Logic)"]
        P["Player Browser (Svelte 5 + WebGL2)\nPhone / Tablet / Desktop"]
        DM["Human DM Browser (Svelte 5 + WebGL2)\nDesktop / Tablet"]
        AI["Subscription AI GM (MCP)\nClaude / ChatGPT / Antigravity"]
    end

    subgraph Host["Free Local Host (packages/server + packages/mcp)"]
        WS["Authoritative Room Server\n(WS + GM/Player Wire Projection)"]
        MCP["MCP Server\n(stdio + Streamable HTTP)"]
        TUN["Optional 1-Click Free Tunnel\n(cloudflared HTTPS Invite Link)"]
    end

    subgraph Engine["Single Source of Truth"]
        CORE["packages/core\nPure TS 5e Rules + Campaign/Encounter\nCommand Dispatcher + Event Log"]
        COMP["packages/compendium\nSQLite FTS5 Full 5e Library\n(SRD + 5etools + Homebrew)"]
        DB["packages/storage\nSQLite on Host / IndexedDB Solo"]
    end

    P <-->|Player-Filtered State & Actions| TUN <--> WS
    DM <-->|Full GM State & Actions| WS
    AI <-->|Exact Same GM Tools + Briefing| MCP
    WS --> CORE
    MCP --> CORE
    MCP --> COMP
    WS --> COMP
    CORE <--> DB
```

> **Multiplayer Transport Decision (Important):** Use a **lean, authoritative Node/TypeScript WebSocket Room Server** (`ws` + typed Zod message protocol + `packages/core` directly, OR Colyseus rooms using JSON messages/snapshots *strictly without* duplicating the 5e data model into `@colyseus/schema` classes). Prefer lean `ws` + Express/Hono + SQLite (~400 lines) because D&D is turn-based, zero schema duplication keeps `packages/core` as the single source of truth, and it runs identically in-process for Solo mode (`LocalTableTransport`) and over WebSockets for Live Multiplayer (`RemoteTableTransport`) behind one `TableClient` interface!

---

## 4. Core Domain Specification (`packages/core`)

### 4.1 Campaign-Rooted Aggregate (Fixing the Chadwick Solo Heritage)
`Character` is **NO LONGER** the root object. A **Hero Vault** stores reusable `Character` templates, while **`Campaign`** is the root save unit:

```ts
export interface Campaign {
  schemaVersion: 4;
  id: string;
  name: string;
  system: 'dnd5e-2014';          // Pure 2014 PHB + 2014–2023 revisions
  createdAt: number;
  updatedAt: number;
  settings: {
    houseRules: CampaignRulings; // Flanking, Crit rules, Max-HD/Avg HP, Encumbrance, etc.
    aiAutoApprove: boolean;      // True = AI GM executes directly; False = Human Co-DM approval queue
    allowPlayerOverrides: boolean;
  };
  party: Record<string, Character>;       // Live campaign hero sheets keyed by heroId
  rosterOrder: string[];
  scenes: Record<string, Scene>;
  activeSceneId: string;
  encounter: EncounterState | null;       // Persisted! Never lost on refresh!
  memory: WorldMemory;                    // Persistent NPCs, Locations, Factions, Quests, Recaps, Rulings
  chronicle: ChronicleEntry[];            // Live narrative + mechanical feed synced to all players
  sharedLoot: { coins: CoinPurse; items: InventoryItem[] };
  seats: Record<string, SeatAssignment>;  // Simple room seat codes -> heroId or 'gm'
  eventLog: DomainEvent[];                // Append-only audit log powering Undo/Redo & replay
  undoCursor: number;
}
```

### 4.2 Unified `Combatant` & Real 5e Encounter/Turn Clock
All creatures in combat — **PCs, Monsters, NPCs, Summons, Mounts** — share one combatant model so attacks, saving throws, damage resistance/immunity/vulnerability, conditions, concentration, and AoE resolution run through **one unified engine**:
- **PC Combatant:** Derives AC, saves, attacks, spell DC, speed, passives live from `deriveCharacter(campaign.party[heroId])`.
- **Monster / NPC Combatant:** Instantiated directly from a `CompendiumMonster` statblock (or custom quick-create), supporting:
  - Full 5e statblock fields: `hp`, `maxHp`, `tempHp`, `ac`, `speeds`, `abilities`, `saves`, `skills`, `senses`, `damageResistances`, `damageImmunities`, `damageVulnerabilities`, `conditionImmunities`, `cr`, `xp`, `traits`, `actions`, `bonusActions`, `reactions`, `legendaryActions` (with per-round counter reset at start of monster's turn!), `lairActions` (initiative 20 losing ties), `spellcasting`, `rechargeStates` (auto-rolls `5–6` / `6` recharge at start of monster's turn!).
  - **Visibility Flags:** `hpVisibility: 'hidden' | 'bloodied' | 'exact'`, `acKnown: boolean`, `acBracket: { minMiss?: number; maxHit?: number }`, `hiddenFromPlayers: boolean`, `gmNotes: string`.
- **Real Turn & Duration Clock:**
  - Initiative tracker with deterministic tie-breakers (DEX score, then roll-off / GM order).
  - Tracked timed effects (`durationRounds`, `expiresOn: 'start_of_source_turn' | 'end_of_source_turn' | 'start_of_target_turn' | 'end_of_target_turn' | 'concentration' | 'manual'`).
  - Advancing turns automatically: resets the active combatant's Action/Bonus/Reaction/Movement/Legendary pools, rolls Recharge abilities, expires due effects, ticks death saves / regeneration reminders, and prompts Concentration saves automatically (`DC = max(10, floor(damage / 2))`) whenever a concentrating combatant takes damage!

### 4.3 Interactive Two-Way Prompts (`PendingPrompt`)
Both a **Human DM** and an **AI GM** push live structured prompts directly onto targeted players' Arena stages:
- `IncomingAttackPrompt`: `{ attackerId, attackName, toHitTotal, isCrit, damageFormula, damageType, rolledDamage }` → triggers target player's **Reaction Card Surge** (`Shield`, `Uncanny Dodge`, `Absorb Elements`, `Silvery Barbs`, `Counterspell`, `Deflect Missiles`, `Cutting Words`) with live outcome preview!
- `SavingThrowPrompt`: `{ sourceName, ability, dc, halfOnSuccess, damageFormula?, damageType?, onFailCondition?, targetIds[] }` → pops 1-click Save roll + 3D die on each target player's screen!
- `SkillCheckPrompt`: `{ promptText, skillOrAbility, dc?, contestAgainst?, secretRoll?, targetIds[] }`.
- `InitiativePrompt`: pushes simultaneous Initiative roll prompt to all party members when an encounter begins!
- `ChoicePrompt`: generic DM question (e.g., *"Do you open the iron chest or inspect the lock?"* with optional quick options or freeform reply).

### 4.4 Unified Spatial Model (Theater + Zones Built Now; Grid Seam Ready)
```ts
export type SpatialState =
  | {
      mode: 'theater';
      positions: Record<string, { rangeBand: 'engaged' | 'near' | 'far' | 'distant'; engagedWith: string[]; cover: CoverLevel; elevationFt: number; note?: string }>;
    }
  | {
      mode: 'zones';
      zones: Record<string, { id: string; name: string; description: string; tags: string[]; x: number; y: number }>;
      edges: Array<{ id: string; from: string; to: string; kind: 'open' | 'difficult' | 'door' | 'locked' | 'hazard' | 'elevation'; label?: string }>;
      placements: Record<string, { zoneId: string; engagedWith: string[]; cover: CoverLevel }>;
    }
  | {
      mode: 'grid'; // Clean future seam — map maker / 5ft VTT plugs in here later!
      gridSizeFt: 5;
      widthCells: number;
      heightCells: number;
      mapImageUrl?: string;
      placements: Record<string, { x: number; y: number; sizeCells: number; elevationFt: number }>;
    };
```
- Provide pure helper functions (`areWithinMelee(space, a, b)`, `getSpatialSummaryForAI(space, combatants)`, `moveCombatant(space, id, dest)`) that work across all modes and feed exact positioning into Sneak Attack (`allyWithin5ft`), reach, and AI briefings!

### 4.5 Persistent Campaign Memory (`WorldMemory`)
Structured, queryable, session-spanning memory so neither human DMs nor AI DMs suffer amnesia 20 sessions in:
- `npcs`: name, role, faction, disposition (`hostile | wary | neutral | friendly | allied`), voice/mannerisms, currentLocation, secrets (GM-only), publicFacts, lastSeenSession.
- `locations`: name, region, description, hooks, connectedLocations, secrets (GM-only).
- `quests`: title, status (`rumor | active | completed | failed`), objective, patron, rewards, milestones, notes.
- `factions`: name, goals, standing, keyMembers.
- `recaps`: sessionNumber, title, date, summary, keyEvents[], openThreads[].
- `rulings`: title, ruleText, category, createdAt (table house-rulings remembered forever!).

### 4.6 Unified Command Dispatcher & Strict Wire Projection
- **Every state change** — whether triggered by Player UI, Human DM UI, or AI MCP tool — executes through one pure function:
  `dispatchAction(campaign, actor, command, rng) → { ok, campaign, events, summary } | { ok: false, error }`
- **Strict Role Filtering (`projectCampaignForViewer`):**
  - `role === 'gm'`: receives full `Campaign`.
  - `role === 'player'`: strips `gmNotes`, unrevealed monster HP (converting to `'healthy' | 'bloodied' | 'critical' | 'defeated'` when `hpVisibility === 'bloodied'`), hidden monsters, hidden NPC/location secrets, GM secret rolls, and whispers not addressed to that player. **Secrets never cross the wire to player browsers.**

---

## 5. Compendium Strategy — Zero-Token Full 5e Library (`packages/compendium`)

> **Golden Rule:** NEVER spend Claude/OpenAI/Gemini monthly subscription tokens asking an LLM to re-type D&D books. Use deterministic structured importers + SQLite FTS5 indexing so all of 5e loads in < 2 seconds at **0 AI tokens** and queries in < 5ms during play!

### 5.1 Built-In Base Packs (Ready Out of the Box)
1. **All Player Options from `rebuild`:** All 13 classes (Artificer–Wizard) with canonical Lv 1–20 roadmaps, 52 races, 34 backgrounds, 48 feats, fighting styles, eldritch invocations, metamagic, artificer infusions, starting equipment packs.
2. **Full SRD 5.1 Core Pack (Built-in JSON):** ~320 SRD monsters (Goblin through Adult Red Dragon & Tarrasque), ~320 SRD spells (full Lv 0–9), equipment, weapons, armor, magic items, conditions, and rules glossary.
   - Include a 1-command fetch/build script (`scripts/compendium/sync-open5e.ts`) pulling clean CC-BY-4.0 / OGL structured JSON from Open5e if needed to enrich/refresh the base pack cleanly.

### 5.2 Deterministic Personal Library Importers (0 AI Tokens!)
Provide both a CLI (`pnpm compendium:import <path>`) AND a drag-and-drop **Pack Importer** inside the DM Console / Settings:
1. **5etools JSON Pack Importer (`importers/fiveETools.ts`):**
   - Charlie owns all 5e sourcebooks privately. Dropping any personal 5etools JSON folder/files (`bestiary-*.json`, `spells-*.json`, `items.json`, `class-*.json`, `races.json`, `feats.json`, `backgrounds.json`) parses, resolves `_copy` inheritance, cleans `{@damage ...}` / `{@hit ...}` / `{@dc ...}` / `{@condition ...}` / `{@spell ...}` markup into structured game tags, validates via Zod, and indexes straight into SQLite FTS5!
2. **D&D Beyond Character JSON Importer:** Upgraded from `rebuild`'s `importers.ts`.
3. **Custom Homebrew Pack JSON + Visual Editor + AI `upsert_homebrew` Tool:** Add custom monsters, spells, items, subclasses, or house rules anytime without touching code.

### 5.3 SQLite FTS5 Indexed Search (Context-Window Safe!)
- Index all compendium entries (`monster`, `spell`, `item`, `class`, `subclass`, `race`, `feat`, `background`, `rule`) in SQLite `compendium_fts` with structured filter columns (`cr`, `type`, `school`, `level`, `classTags`, `source`, `rarity`).
- Search returns tiny 1-line previews (~25 tokens each); full statblocks are fetched strictly on demand by `id`.

---

## 6. Subscription-First MCP AI-GM Architecture (`packages/mcp`)

This is the heart of the North Star. Design it so **Claude Desktop, Claude Code, ChatGPT Desktop/Codex, and Antigravity** can run an entire session fluidly on existing subscriptions with **zero math hallucinations**, **minimal token burn**, and **snappy combat pacing**.

### 6.1 Complete GM Tool Surface (Parity With Human DM Console)

| Tool | Purpose | Token-Efficiency Design |
|---|---|---|
| `get_table_briefing` | Returns compact current state: active scene, spatial summary, party vitals/AC/passives/slots/conditions, active encounter initiative & combatants, pinned active quests/NPCs, last 8 chronicle entries, pending player prompts. | **~500–800 tokens max.** Never dumps raw sheets or full campaign logs! |
| `get_combatant_detail` | Fetches full sheet / monster statblock for a specific PC or NPC/monster ID. | On-demand deep read only when needed. |
| `lookup_compendium` | FTS5 search (`kind`, `query`, `filters: { crMin, crMax, level, school, class, source }`, `limit=8`). | Returns compact 1-line hits (~150 tokens). |
| `get_compendium_entry` | Fetches full entry by `(kind, id)`. | Exact RAW stats — zero LLM memory errors. |
| `search_campaign_memory` | FTS5 search over NPCs, Locations, Factions, Quests, Session Recaps, and Table Rulings. | Keeps Session #40 as fast as Session #1! |
| `narrate` | Pushes a formatted narrative beat (`text`, `speaker?`, `mood?`, `visibility: 'party' \| 'whisper'`, `recipientHeroIds?`) straight into the live **Chronicle Feed** on every connected player's screen! | Solves multiplayer visibility for subscription MCP! |
| `run_gm_batch` | **Compound Turn Tool (Anti-Latency!):** Executes an ordered batch of GM actions + optional narration in **ONE round-trip** (e.g., move 3 goblins to cover, roll 3 shortbow attacks, push damage/reaction prompts, advance turn, narrate outcome). | Cuts 60s multi-call enemy turns down to ~3–5s! |
| `manage_encounter` | Start/end encounter, spawn monster(s) from compendium ID (or ad-hoc stats), remove combatant, roll/set initiative, advance turn, toggle monster HP/AC visibility. | Uses real 5e statblocks & turn clock automatically. |
| `resolve_attack_or_check` | Executes a monster/NPC attack, spell, or ability against 1+ targets using engine RNG, OR triggers `IncomingAttackPrompt` / `SavingThrowPrompt` / `SkillCheckPrompt` on player screens! | Triggers players' live Reaction Card Surge & 3D dice! |
| `mutate_combatant` | Apply damage/healing/tempHP, add/remove timed conditions, spend/restore slots/resources, override AC/HP/stats (GM escape hatch!). | Full override flexibility + logged for Undo. |
| `manage_scene_and_space` | Switch/create scene, set atmosphere/lighting, switch spatial mode (`theater` / `zones`), create/link zones, move combatants semantically (`move_toward`, `move_to_zone`, `engage`, `disengage`, `set_cover`). | AI reasons in clear tactical semantics, never raw pixel/grid headaches. |
| `grant_loot_or_xp` | Award XP, milestone level-ups, coins, or compendium/custom items to party stash or specific heroes. | Updates player inventories immediately. |
| `update_campaign_memory` | Upsert NPC, Location, Faction, Quest, Session Recap, or Table Ruling (with GM-only secrets vs party-visible facts). | Persistent memory maintained cleanly every scene. |
| `upsert_homebrew` | Create/update a custom monster, spell, item, feat, or rule directly in the campaign's local homebrew pack. | Instant on-the-fly table improv! |
| `undo_last_action` | Reverts the most recent event(s) cleanly if the AI or GM misclicked. | Zero fear of irreversible mistakes. |

### 6.2 Dual MCP Transports + Co-DM Approval Gate
1. **`stdio` Transport (`packages/mcp/src/stdio.ts`):** Connects over local IPC/HTTP to the running Table Host (or opens SQLite directly for headless solo). Works out-of-the-box with **Claude Desktop**, **Claude Code**, **ChatGPT Desktop / Codex**, and **Antigravity**.
2. **Streamable HTTP Transport (`/mcp` on `packages/server`):** Works on `http://localhost:<port>/mcp` AND over the free `cloudflared` HTTPS tunnel URL (with a generated bearer token) for remote MCP connectors.
3. **Human Co-DM Approval Mode:** When `settings.aiAutoApprove === false`, mutating MCP actions queue visibly in the DM Console's **AI Co-DM Dock** with 1-click **Approve / Edit / Reject** (or flip to **Autonomous AI DM** for instant execution).
4. **Built-In "Connect Your AI" Wizard (`apps/web`):**
   - Auto-generates ready-to-copy configs for **Claude Desktop**, **Claude Code**, **Antigravity**, and **ChatGPT Desktop/Connector**.
   - Includes a 1-click **"Copy Master AI-GM System Prompt"** crafted specifically to make any LLM run crisp, evocative, fast-paced D&D using `get_table_briefing`, `lookup_compendium`, `run_gm_batch`, and `narrate` without rambling or doing fake math!
5. **Free-Lunch Secondary Bridges (Same Tool Schema):**
   - Optional local Ollama / OpenAI-compatible BYOK in-app chat panel (zero extra architecture — calls the exact same `ToolExecutor`).
   - Upgraded 1-click Copy Turn / Paste GM Action Block fallback for plain mobile web chats.

---

## 7. Persistence & Free Live Table Hosting (`packages/storage` + `packages/server`)

### 7.1 Dual Persistence Behind `CampaignRepository`
- **Host / Live Mode (`SqliteCampaignRepository`):** Uses Node's built-in `node:sqlite` or `better-sqlite3` storing a single self-contained `.sqlite` file in `./data/table.sqlite` (WAL mode, transactional saves, full event history, FTS5 tables for both `compendium` and `campaign_memory`). Zero data loss on refresh; handles huge campaigns & portraits effortlessly.
- **Browser-Only Solo Mode (`IndexedDbCampaignRepository`):** Uses `idb` / Dexie in the browser when running the static app without a host server.
- **Portable Ownership Always:** 1-click **Export `.campaign.json` / `.hero.json`** and **Import** works seamlessly between SQLite and IndexedDB.

### 7.2 Free Live Multiplayer & Zero-Friction Invite Links
- **Zero Login / Account Friction:** When a host creates or opens a campaign, the server generates:
  - **Host / GM URL** (contains local/secret `gmToken`).
  - **Player Invite Link** (`https://<tunnel-or-lan>/join/<roomCode>`) — friends open it on their phone/laptop browser, enter a short seat code (or claim an open hero seat / import/create their own character!), and immediately drop into the live Player Arena.
- **Built-In Free Tunnel Manager (`packages/server/src/tunnel.ts`):**
  - Detects `cloudflared` on PATH (with crisp 1-line install hint if absent) and provides a **1-click "Go Live for Friends (Free Tunnel)"** button inside the DM Console / Lobby that spawns `cloudflared tunnel --url http://localhost:<port>`, parses the live `https://*.trycloudflare.com` URL, displays a QR code + 1-click Copy Invite Link, and shuts the tunnel down cleanly when the session ends.
- **Presence & Live Sync:** Real-time connection pills, live dice roll broadcasts (everyone sees 3D dice tumble on screen when a player or GM rolls publicly!), live HP/AC/condition updates, live prompts, and automatic WebSocket reconnect with full state resync.

---

## 8. Art Direction & Svelte 5 Frontend Specification (`packages/graphics` + `apps/web`)

### 8.1 Non-Negotiable Art Direction — One Artstyle, Four Themes
> Preserve and elevate the hard-won visual identity from `ART_DIRECTION_PLAN.md` and `tokens.css`. **Zero generic SaaS dashboards, zero muddy gradients, zero sterile bootstrap tables, zero blurry CGI glow.**

- **One Singular Artstyle Across Every Screen (Lobby, Creator, Player Arena, DM Console, Modals, Codex):**
  - **Silhouette (*Hades I/II × Persona 5 × Constructivist*):** Sculpted oblique corner cuts, thick hand-inked contours, hard solid offset shadows, asymmetric breaking-the-frame nameplates, monumental **`168–204px`** Hero Standee portrait framing, and violent scale contrast (`HP`, `AC`, `INIT`, `VERDICT`) anchored on a razor-clean **Swiss Modernist** tabular data skeleton (`≥ 4.5:1` contrast everywhere).
  - **Shading & Print Craft (*Spider-Verse × Arcane*):** Visible variable-radius Ben-Day halftone dots, directional ink hatching, pitch-black Mignola chiaroscuro shadow masses, flat color-blocked planes, subtle painterly print grain, and sharp acidic directional rim highlights.
  - **Signature WebGL2 & Audio Craft (`packages/graphics`):**
    - **NPR 3D Polyhedral Dice (`diceRenderer.ts`):** Quantized 3-step cel shading + screen-space halftone/hatch + thick ink outlines + **directional launch directly from the originating UI element** (`rollOrigin.ts`)!
    - **Living Graphic Stage (`ArenaMatCanvas`)** reacting to cursor energy, `Advantage`, `Hidden`, `Concentration`, `Bloodied`, and scene mood.
    - **2D Hand-Inked/Painted Combat VFX (`GpuFxStage`):** Hard-edged weapon slashes, cast-shadow jagged bolts, Ben-Day halftone shockwaves, Hades hexagonal Abjuration shields, chalky ink/paint flecks.
    - **3-Bus Reactive Web Audio Engine:** Master / SFX & Foley / Opt-In Ambient with pitch-climbing turn combos and 5e damage-type accents.
- **Four Cohesive Themes Inside That Single Artstyle (Port Exact Tokens from `rebuild/src/styles/tokens.css`):**
  1. **`Dark`** *(Nocturne Chiaroscuro)* — Midnight indigo-obsidian (`#0c101b`), pitch-black ink shadows, electric cyan/jade/crimson/amethyst inks, acidic `#38e8d6` rim highlights. *(Default opening theme or instant toggle!)*
  2. **`Paper`** *(Daylight Press)* — Warm unbleached cream rag (`#efe5cf`), stark charcoal ink (`#191715`), burnt vermilion, cobalt, ochre, emerald, amethyst.
  3. **`Grimoire`** *(Forged Gold & Stone)* — Forged iron outer chrome framing luminous warm alabaster-stone reading plaques, chased brass bevels, carved `EB Garamond` small caps, wax seals.
  4. **`Vellum`** *(Illuminated Daylight Folio)* — Airy alabaster parchment, lapis, dragon crimson, antique gold, Art Nouveau corner filigree.
- **Automated Contrast Gate:** `scripts/design/territory-check.mjs` MUST run in verification and pass **4/4 themes**.
- **Anti-Flash CSS Rule (Hard Lesson from `rebuild`):** NEVER put `transition: background` on themed buttons/cards (causes white mid-transition flashes when switching light ↔ dark themes!). Transition only `transform`, `opacity`, and `border-color`.

### 8.2 Strict Svelte 5 Engineering Guardrails (`apps/web`)
1. Enforce `compilerOptions: { runes: true }` in `svelte.config.js`.
2. Use **ONLY Svelte 5 Runes**: `$state`, `$derived`, `$effect`, `$props`, `$bindable`, `{@render children()}` snippets. **ZERO Svelte 4 syntax** (`export let`, `$:`, `<slot>`, `svelte/store`).
3. **ZERO game rules inside `.svelte` files:** Components render derived projections from `packages/core` and dispatch typed commands to `TableClient`.
4. **Scoped `<style>` everywhere:** Every component owns its own scoped styles referencing CSS variables from `tokens.css`. Zero unused CSS warnings from `svelte-check`.
5. Bind WebGL2 canvases, drag-to-target ribbons, floating popovers, and ResizeObservers cleanly with Svelte `use:action` directives.

### 8.3 Complete Screen Inventory (`apps/web`)
1. **Start Menu & Campaign Lobby:**
   - Open/resume existing SQLite/IndexedDB campaigns, create new campaign (choose Solo + AI GM / Human DM Table / Hybrid Co-DM), join a friend's live room via code/link, jump straight into Hero Vault or Character Creator, 4-theme switcher, Pack Importer quick-access.
2. **Unified Dual-Mode 5e Character Creation Studio:**
   - Full P0/P1/P2 fidelity preserved from `rebuild`: **Guided 8-Step Walkthrough** (`Rules → Class & Level → Species → Story & Skills → Abilities & Feats → Gear → Spells → Review & Audit`) AND **15-Second Quick Auto-Build + Full-Power Expert Workbench**, backed by shared Svelte 5 sub-components, live audited Dossier Rail, Edit/Respec hydration, 5-format Import, 13 curated SVG portraits + custom upload, zero horizontal overflow on `390×844` mobile!
3. **Live Player Arena (Desktop + Tablet + Phone `390×844`):**
   - Unified graphic Command Mast (poster-scale HP, AC, Init, Quick Hero Switcher, Rest, Theme Switch, `Tab` Split Sheet toggle, Codex icons, Settings/Audio).
   - Monumental Hero Standee (`168–204px`) with live state tells (`Cloak`, `Hover`, `Hidden`, `Concentration`, `Bloodied`, `0 HP Death Saves`).
   - Center Duel & Prompt Stage: Drag-to-target curved ink ribbon, 3D dice launching from clicked cards/skills/saves, magnetic modifier chips, Fate Coins (`Lucky`, `Inspiration`, `Favored`), **Live Incoming Prompts pushed by Human or AI DM** (with automatic **Reaction Card Surge**!), Combat / Explore / Social stages, Spatial Zone indicator pill.
   - Collapsible **Live Chronicle & Narration Feed** (shows AI/DM narrative beats, NPC dialogue, public rolls, and private whispers in real time + quick player action/RP note sender!).
   - Fanned Collectible Card Hand (`★ Ready`, `● Actions`, `▲ Bonus`, `◆ Reactions`, `✦ Spells Lv 0–9`, `🎒 Bag`).
   - 6 Codex Drawers: Inventory & Shop, Spellbook, Features & Play Guide, Campaign/Quests/NPCs (party-visible view), Universal Level-Up Wizard, Classic Print Sheet + Export.
4. **Full Dungeon Master Console (`DmConsole`) — First-Class Game Surface:**
   - **Left Rail — Live Party Telemetry:** Every party hero's live portrait, HP bar (1-click +/- damage/heal), AC, Passive Perception/Insight/Investigation, active Concentration, conditions, spell slot pips, connection status, and 1-click **"Push Prompt"** (Save / Check / Incoming Attack / Whisper / Award Item).
   - **Center Stage — Encounter & Spatial Command Deck:**
     - Initiative order bar with 1-click **Next Turn / Round Clock**, active combatant spotlight, auto-ticking effect durations & Recharge rolls.
     - Monster/NPC tactical cards showing exact HP/AC (with 1-click Hidden/Bloodied/Exact visibility toggles!), 1-click attack/Multiattack/spell/Legendary Action execution (launches live 3D dice & pushes Incoming Attack or Save prompts straight onto target players' screens!).
     - Instant toggle between **Encounter Roster**, **Zone Spatial Board** (visual draggable zone cards + edges + drag-and-drop combatant chips + Theater range-band switcher), and **Live Chronicle & Narration Composer** (speak as Narrator or any NPC, whisper to specific players, drop scene/mood changes).
   - **Right Rail — Tabbed DM Toolkit:**
     - **Compendium Quick-Spawn:** Sub-millisecond FTS5 search over Monsters, Spells, Items, Rules — click to inspect statblock or **Spawn into Encounter** (with auto-numbering: *Goblin 1, Goblin 2* and optional rolled vs. average HP).
     - **World Bible & Campaign Memory:** Create/edit/search NPCs, Locations, Factions, Quests, Session Recaps, and Table Rulings (with 1-click GM-Secret vs. Party-Visible toggle).
     - **AI GM & Co-DM Dock:** Live MCP status pill (shows connected Claude/ChatGPT/Antigravity client!), real-time log of every AI tool call, **Autonomous vs. Co-DM Approval Queue** toggle, 1-click Undo, and **"Connect Your AI (MCP)" Wizard** button.
     - **Table Host & Share Drawer:** Local URL, LAN IP, 1-click **Free Cloudflare Tunnel** toggle + QR/Copy Invite Link, Seat Codes manager, Pack Importer (5etools / Homebrew / D&D Beyond), Portable `.campaign.json` Backup/Restore.

---

## 9. Phased Execution Plan (For Autonomous / Team Build in One Go)

Execute strictly in waves — **never move to the next wave until the current wave builds cleanly and passes its automated verification gate.** If running with `/teamwork` or parallel subagents, respect package dependency order (`core` first, then `compendium` + `storage` + `graphics` in parallel, then `server` + `mcp`, then `apps/web` Player + Creator + DM screens in parallel, then full E2E verification).

### Wave 0 — Branch Setup, Planning & Workspace Bootstrap
1. Inspect `rebuild` commit `cc3f62f` to confirm clean starting state; create new branch `v2` (`git checkout -b v2`).
2. Initialize clean monorepo workspace (`package.json` workspaces, `tsconfig.base.json`, Vitest workspace config, Svelte 5 `runes: true` + `svelte-check` in `apps/web`).
3. Verify installed packages (`svelte@5`, `@sveltejs/vite-plugin-svelte`, `svelte-check`, `zod`, `ws`, `@modelcontextprotocol/sdk`, `better-sqlite3` or native `node:sqlite`, `idb`, `gsap`, `vite`).

### Wave 1 — `packages/core` (Single Source of Truth)
1. Port `src/engine/**`, `src/model/**` (core types/schema/seed/upgrade/inventory/mount/templates), and `src/export/importers.ts` verbatim into `packages/core`, ensuring **zero React/DOM imports** and **all existing ~4,800 character engine tests pass**.
2. Build the new **Campaign & Encounter Kernel**:
   - `Campaign`, `Combatant` (PC + Monster + NPC + Summon), `EncounterState` (initiative, turn clock, timed conditions, automatic concentration check prompts, Legendary/Lair/Recharge mechanics).
   - `SpatialState` (full Theater of the Mind + Zone Graph + clean Grid seam).
   - `WorldMemory` + `ChronicleEntry` + `PendingPrompt` (Incoming Attack, Save, Skill Check, Initiative, Choice).
   - Unified pure `dispatchAction()` + append-only `EventLog` + `undo()` / `redo()`.
   - Strict `projectCampaignForViewer()` wire-security projection.
3. **Gate:** `tsc --noEmit` + 100% Vitest pass (all ported 5e character tests + 40+ new Campaign/Encounter/Monster/Spatial/Projection/Undo unit tests).

### Wave 2 — `packages/compendium` + `packages/storage`
1. Build `packages/compendium`:
   - Port all 18-book 2014–2023 player catalogs from `rebuild` + bundle clean full **SRD 5.1 Monsters, Spells, Items, Conditions & Rules** JSON packs (plus `sync-open5e.ts` utility).
   - Implement deterministic **5etools JSON Pack Importer** (`bestiary`, `spells`, `items`, `classes`, `races`, `feats`, `backgrounds`) + Homebrew pack validator — **0 AI tokens**.
   - Build SQLite FTS5 indexer & sub-millisecond `lookupCompendium()` / `getCompendiumEntry()` query engine.
2. Build `packages/storage`:
   - `SqliteCampaignRepository` (WAL mode, transactional campaign + memory FTS5 + hero vault persistence).
   - `IndexedDbCampaignRepository` (offline browser solo persistence).
   - Portable `.campaign.json` & `.hero.json` export/import round-trip.
3. **Gate:** Unit tests proving SRD + 5etools sample pack ingestion, FTS5 sub-10ms search, SQLite persistence across reopen, IndexedDB mock/jsdom round-trip, and `.campaign.json` export/import lossless fidelity.

### Wave 3 — `packages/server` + `packages/mcp` (Live Multiplayer + Subscription AI GM)
1. Build `packages/server`:
   - Authoritative HTTP + WebSocket server serving `apps/web`, REST endpoints (pack import, campaign export/import, health), and live table rooms with GM-token vs. Player-seat auth, automatic reconnection, and **strict per-socket `projectCampaignForViewer()` filtering**.
   - Implement 1-click free **`cloudflared` Quick Tunnel** controller with clean lifecycle teardown.
   - Implement unified `TableClient` interface with `LocalTableClient` (in-browser solo/IndexedDB) and `WsTableClient` (live host/LAN/tunnel).
2. Build `packages/mcp`:
   - Implement all 15 GM Tools (`get_table_briefing`, `get_combatant_detail`, `lookup_compendium`, `get_compendium_entry`, `search_campaign_memory`, `narrate`, `run_gm_batch`, `manage_encounter`, `resolve_attack_or_check`, `mutate_combatant`, `manage_scene_and_space`, `grant_loot_or_xp`, `update_campaign_memory`, `upsert_homebrew`, `undo_last_action`).
   - Support BOTH **`stdio`** (Claude Desktop/Code, ChatGPT Desktop/Codex, Antigravity) AND **Streamable HTTP** (`/mcp` on `packages/server`).
   - Wire Human Co-DM Approval Queue (`aiAutoApprove: false`) vs. Autonomous AI DM (`aiAutoApprove: true`).
   - Add config generators & Master AI-GM System Prompt template + optional Ollama/BYOK & copy/paste bridge sharing the exact same tool executor.
3. **Gate:** End-to-end automated integration test spinning up the real server + 2 WebSocket clients (1 GM, 1 Player) + 1 real MCP Client executing a complete multi-turn combat encounter (`lookup_compendium` → `manage_encounter` spawn Goblin → `run_gm_batch` narrate + attack Player → assert Player socket receives `IncomingAttackPrompt` & `ChronicleEntry` WITHOUT receiving Goblin's secret HP/GM notes → Player fires `Shield` reaction → `undo_last_action` → server restart reloads intact encounter from SQLite!).

### Wave 4 — `packages/graphics` + Svelte 5 Design System & Lobby
1. Extract WebGL2 3D NPR Dice (`diceRenderer.ts` + `rollOrigin.ts`), Living Graphic Stage Shader, 2D Hand-Inked Combat VFX, Reactive Portrait Shader, 3-Bus Reactive Web Audio Engine, Sculpted SVG Frames, 25 Card Art Motifs, and 13 Hero Portraits into `packages/graphics` with clean DOM mount/unmount APIs (`use:action`-ready).
2. Port `tokens.css` (all 4 themes: `Dark`, `Paper`, `Grimoire`, `Vellum`) + `fonts.css` + `territory-check.mjs` into `apps/web`.
3. Build the Svelte 5 application shell, reactive `TableSession` runes state (`$state`/`$derived`), **Start Menu / Campaign Lobby**, **Live Table Hosting & Free Tunnel Modal**, **Connect Your AI (MCP) Wizard**, and **Settings / Audio Modal**.
4. **Gate:** `svelte-check` (0 errors, 0 unused CSS), `territory-check.mjs` **4/4 themes PASS**, Playwright renders Lobby across all 4 themes with 0 console errors.

### Wave 5 — Svelte 5 Player Arena & Unified Dual-Mode Character Creation Studio
1. Build **Dual-Mode 5e Character Creation Studio** with shared Svelte 5 components (Guided 8-Step + 15-Second Quick Build / Expert Workbench, full 2014–2023 rules parity, live audited Dossier Rail, Edit/Respec, 5-format Import, Curated Portraits).
2. Build **Live Player Arena** (`100dvh` desktop + crisp `390×844` mobile):
   - Unified Command Mast, Monumental Hero Standee (`168–204px`), WebGL2 Duel Mat + 3D Dice launching from clicked elements + GPU Combat VFX.
   - Live Incoming Prompts (Enemy Strikes with Reaction Card Surge, Saving Throws, Skill Checks, Initiative) + Drag-to-Target curved ink ribbon + Fanned Collectible Card Hand + Explore & Social stages.
   - Collapsible **Live Chronicle & Narration Feed** + Quick Hero Switcher + Pinnable Split Reference Sheet (`Tab`) + all 6 Codex Drawers (Inventory/Shop, Spells, Features, Campaign Party View, Universal Level-Up Wizard, Classic Print Sheet).
3. **Gate:** `svelte-check` + Vitest + Playwright E2E testing full character creation (Guided + Quick Build + Edit/Respec), combat turn with 3D dice + VFX, reaction surge, mobile `390×844` (`0px` horizontal overflow).

### Wave 6 — Svelte 5 Full DM Console & AI Co-DM Workspace
1. Build **`DmConsole`** in the exact same AAA visual artstyle (all 4 themes!):
   - Live Party Telemetry Rail + 1-click Prompt Pusher (Save / Check / Incoming Attack / Whisper / Loot).
   - Encounter & Initiative Command Deck (turn clock, monster statblock cards, Multiattack / Recharge / Legendary Actions, Hidden/Bloodied/Exact visibility controls).
   - Spatial Control View (Theater of the Mind range bands + interactive Zone Graph editor with draggable zone cards, terrain links, and combatant tokens).
   - Scene & Chronicle Narration Director (Narrator / NPC voice switcher, whispers, rest triggers).
   - Right-Rail Tabbed Toolkit: Sub-millisecond Compendium Search & Monster Spawner, World Bible & Memory Vault (NPCs/Locations/Factions/Quests/Recaps/Rulings), **Live AI Co-DM Dock** (MCP connection indicator, live tool stream, Approve/Reject/Auto-Run, Undo), and 5etools/Homebrew Pack Importer.
2. **Gate:** `svelte-check` + Playwright two-browser-page E2E test (Page A = DM Console, Page B = Player Arena joined via invite link) proving real-time bidirectional sync, secret HP hiding on Player page, live pushed Saving Throw & Incoming Attack prompts triggering Reaction Surge, live Chronicle narration broadcast, and refresh persistence from SQLite!

### Wave 7 — Brutal End-to-End Verification, Visual Audit & Documentation
1. **Automated Suite:**
   - `pnpm typecheck` (`tsc --noEmit` + `svelte-check`) → **0 errors, 0 unused-CSS warnings**.
   - `pnpm test` (Vitest across all packages) → **100% pass**.
   - `node scripts/design/territory-check.mjs` → **4/4 themes PASS**.
   - `pnpm build` → clean production bundle for host server + standalone offline static fallback.
2. **Real Browser + WebGL2 + Live MCP Visual Audit (Playwright using `/usr/bin/google-chrome`):**
   - Launch the real `packages/server`, connect a real MCP test client + DM browser + Player browser (desktop `1440×900` AND mobile `390×844`), and capture screenshots across **ALL 4 themes (`Dark`, `Paper`, `Grimoire`, `Vellum`)**:
     - Campaign Lobby & AI Connect (MCP) Wizard
     - Character Studio (Guided Step + Quick/Expert Workbench + Mobile `390×844`)
     - Player Arena (3D Dice mid-roll from clicked card, GPU Spell VFX, Live DM-Pushed Incoming Attack w/ Reaction Surge, Live AI Narration in Chronicle Feed, Split Sheet, Mobile `390×844`)
     - DM Console (Encounter & Initiative Deck w/ spawned monsters + Party Telemetry, Zone Spatial Board, Compendium FTS5 Search, World Bible / Memory Vault, Live AI Co-DM Dock w/ Approve/Auto-Run)
   - **Visually inspect EVERY screenshot with `view_file`** — fix any contrast, alignment, overflow, clipping, theme-flash, or visual regression bug immediately and re-capture until flawless!
3. **Clean Launcher & Docs:**
   - Provide a 1-command start experience (`pnpm start` / `./start-table.sh`) and write concise `docs/MCP_SETUP_GUIDE.md` (exact Claude Desktop, Claude Code, ChatGPT Desktop, and Antigravity setup instructions) + `docs/PACK_FORMAT.md` (dropping 5etools/homebrew packs).
   - Commit cleanly on `v2` as `argus2968 <argus2968@users.noreply.github.com>` with zero AI attribution.

---

## 10. Hard Anti-Patterns Checklist (Reject Any PR/Edit That Violates These)

- ❌ **NO** Svelte 4 syntax (`export let`, `$:`, `<slot>`, legacy stores) — `runes: true` only.
- ❌ **NO** global CSS override layers piled on top of old files — keep global CSS `< 1,000 lines` and scope everything else inside `.svelte` components.
- ❌ **NO** `transition: background` on themed buttons/panels (causes theme-switch flicker).
- ❌ **NO** 5e math or encounter/initiative rules written inside `.svelte` components — every rule lives in `packages/core`.
- ❌ **NO** sending secret GM data (monster HP when hidden, GM notes, secret rolls, hidden NPCs, unaddressed whispers) over player WebSockets.
- ❌ **NO** dumping raw compendium JSON or multi-session history into MCP tool outputs — always use compact briefings + FTS5 on-demand search.
- ❌ **NO** stubbed/placeholder DM Console, fake WebSocket sync, or mock-only MCP server — every feature must actually run live against real SQLite + real WebSockets + real MCP SDK.
- ❌ **NO** touching `main`, `rebuild`, or `legacy/index.html`, and **NO** AI attribution in commits.

---

## 11. Environment Notes for the Next Agent
- **Repo path:** `/home/antigravity/chadwick-vonbroson-sheet`
- **Preserved Milestone 6 reference branch:** `rebuild` (`cc3f62f`)
- **Playwright Chromium binary on this VM:** `/usr/bin/google-chrome` (pass `executablePath: '/usr/bin/google-chrome'` to `chromium.launch()` with `--use-gl=angle --use-angle=swiftshader --enable-webgl` for WebGL2 screenshots!).
- **Toolchain available:** Node.js 22, pnpm/npm, Python 3.12, `rg`, `jq`, `git`.
