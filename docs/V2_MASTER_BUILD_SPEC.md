# V2 Master Build Specification — The AI-Native D&D 5e Tabletop Platform

> **Read this entire document AND every file in [`docs/reference/`](reference/) before writing a single line of code.**
>
> This is an **ambitious, full-platform, end-to-end build specification** designed to take this project from a strong solo character client (`rebuild` branch, Milestone 6) to its true North Star: a **\$0-cost, self-hosted & offline-capable, multi-device D&D 5e game platform** that feels like *Baldur's Gate 3* × *Hades II* × *Spider-Verse* × *Slay the Spire* — unifying a tactile **Player Client**, a full **Dungeon Master Console**, **Synchronized Live Multiplayer**, a **Full Personal 5e Compendium**, a **Living Campaign World Bible**, and **First-Class Subscription AI-GM Integration via MCP** (Claude, ChatGPT, Gemini/Antigravity).
>
> **Mandatory Reading & Visual Gold Standards (Committed in `docs/reference/`):**
> Before designing or coding any UI or rules, read [`docs/reference/ART_DIRECTION_PLAN.md`](reference/ART_DIRECTION_PLAN.md), [`docs/reference/DESIGN_SPEC.md`](reference/DESIGN_SPEC.md), and [`docs/reference/CHARACTER_CREATOR_AUDIT.md`](reference/CHARACTER_CREATOR_AUDIT.md), and **visually inspect all 7 approved reference frames** in `docs/reference/screenshots/` (`m6_ad_dark_arena.webp`, `m6_ad_grimoire_arena.webp`, `m6_ad_paper_arena.webp`, `m6_ad_vellum_arena.webp`, `m6_ad_booming_vfx.webp`, `cc2_02_step2_class_roadmap.webp`, `cc2_09_quick_expert_workbench.webp`) via `view_file`. **Match or surpass that visual bar everywhere — especially on the brand-new DM Console and NPC Dialogue Stage.**
>
> **Be wildly ambitious in craft and completeness. Do NOT build stubs, placeholders, or "MVP skeletons."** Build every subsystem cleanly, completely, and prove every single workflow live with automated tests, multi-browser Playwright + WebGL2 tests, live MCP AI-GM execution tests, and visual screenshot inspection across all 4 themes and mobile.

---

## 1. The North Star & Hard Product Constraints

### What We Are Building
A complete, modern D&D 5e tabletop game built from the ground up to work seamlessly with AI — playable **solo with an AI Dungeon Master**, **live across devices with friends** (human DM, AI DM, or human DM + AI Co-DM), or **traditionally offline with no AI at all**.

The deterministic TypeScript rules engine owns every rule, roll, stat, spell slot, resource, monster turn, condition timer, and save file inside an electric, game-grade interface — freeing the AI to focus purely on storytelling, living NPCs, improvisation, tactics, and world-building. At the same time, the system **never puts the table in video-game handcuffs**: homebrew, custom gear, house rulings, and 1-click overrides are first-class everywhere.

### Non-Negotiable Constraints
1. **\$0 Forever (Free to Host & Play):**
   - Zero paid cloud hosting required. The host runs a tiny local Node/Bun server (`pnpm start`) backed by **SQLite** on disk.
   - Friends join live from any laptop, iPad, or phone browser (installable as a full-screen **PWA**!) via a **free 1-click Cloudflare Quick Tunnel (`cloudflared`)** or LAN/Tailscale invite URL + QR code — **zero installs for friends**, \$0 forever.
   - Browser-only solo fallback runs locally on **IndexedDB** + portable `.campaign.json` / `.hero.json` export/import.
2. **Subscription-First AI Integration (MCP Is the Centerpiece):**
   - Assume players already pay for **Claude (Pro/Max)**, **ChatGPT (Plus/Pro)**, and/or **Google AI / Antigravity** — never require extra API spending.
   - **MCP (Model Context Protocol)** is the primary live integration:
     - Local `stdio` MCP server for **Claude Desktop**, **Claude Code**, **ChatGPT Desktop / Codex**, and **Antigravity**.
     - Streamable HTTP MCP endpoint (`/mcp`) on the local host + free HTTPS tunnel for remote web connectors.
   - **Multiplayer AI Spectacle:** When the AI calls `narrate()`, `set_scene()`, or `resolve_attack_or_check()`, **every friend's phone/laptop receives live *Hades*-style NPC speaker dialogue cards, atmospheric scene banners, synchronized 3D dice rolls, and interactive reaction/save prompts** — nobody ever stares at a screen-shared chat window!
   - Optional local Ollama / BYOK API and upgraded copy/paste fallback share the exact same GM tool executor as free-lunch bonuses.
3. **Pure D&D 5e (2014 PHB + 2014–2023 Revisions — NO 5.5e / 2024 Rules):**
   - 100% RAW mechanical fidelity across all 2014–2023 sourcebooks.
   - Private/personal use for Charlie and friends (who own all sourcebooks). Build data-driven **Content Packs + Zero-Token Importers** into **SQLite FTS5** so the full 5e library loads in < 2 seconds with **0 LLM tokens burned** and queries in < 5ms without ever exploding AI context windows.
4. **Spatial Combat Scope (Clean Now, Ready for Map Maker Later):**
   - **Build completely now:** **Theater of the Mind** (range bands `Engaged / Near / Far / Distant`, cover `+2/+5`, elevation) AND **Interactive Zone Graphs** (named linked areas like *Tavern Floor ↔ Balcony ↔ Cellar* with terrain/door/hazard links and draggable combatant tokens — visual for humans, crystal-clear for AI DMs).
   - **Defer to future pipeline (keep clean seam only):** Do NOT build a full 5ft grid map maker / fog-of-war / token-art VTT editor yet — define a clean `SpatialState` discriminated union (`'theater' | 'zones' | 'grid'`) in `packages/core` so a future Grid Battlemap module plugs right in with zero rewrites.
5. **Rules Without Handcuffs (80% Automation + 100% Override + Full Undo):**
   - Automate standard 5e math, rolls, turn timers, concentration saves, and resources effortlessly; let GM/players override *anything* in 1 click, backed by an append-only **Event Log with full Undo/Redo**.
6. **Git & Protected Files Hygiene:**
   - **NEVER touch `main` or `legacy/index.html`.**
   - **NEVER overwrite or break branch `rebuild`** (preserved Milestone 6 React checkpoint).
   - Create and build cleanly on a **new branch `v2`** authored strictly as `argus2968 <argus2968@users.noreply.github.com>` with **zero AI attribution** anywhere.

---

## 2. V1 Post-Mortem — Every Hard-Won Lesson the V2 Builder Must NEVER Repeat

Charlie had to steer Milestones 1–6 by hand through painful failures. **Internalize every single one of these so V2 starts at 10/10 instead of relearning them:**

| # | What Went Wrong in V1 (`rebuild`) | Non-Negotiable V2 Rule |
|---|---|---|
| 1 | **Confused Artstyle with Theme:** Tried to make 4 unrelated artstyles across 4 themes, resulting in timid neutral CSS skeletons and muddy dark-brown SaaS panels. | **ONE singular artstyle** (*Spider-Verse* halftones/hatching + *Hades* sculpted frames/chiaroscuro/acidic rims + *Arcane* painterly grain/2D ink VFX + *Swiss* razor-clean tabular data) rendered through **4 palette worlds** (`Dark`, `Paper`, `Grimoire`, `Vellum`). |
| 2 | **27,838-line Global CSS Pileup:** Every milestone layered a new unlayered override stylesheet on top of old ones, causing cascade wars and white button flashes on theme switches (`transition: background`). | **Svelte 5 scoped `<style>` per component.** Global CSS strictly `< 1,000 lines` (`tokens.css` + fonts + reset + print). Zero `svelte-check` unused-CSS warnings. **NEVER** `transition: background` on themed controls! |
| 3 | **105k Lines of Stacked UI Layers & Monolith Files:** Kept 16.6k lines of old M1–M3 UI + 1,700-line adapter underneath M4–M6 Arena, and wrote 1,970-line JSX monoliths duplicating Guided vs. Freeform Creator UI. | **Zero legacy UI adapters.** Clean monorepo with small, focused Svelte 5 components (`< 350 lines` typical) sharing atomic pickers across Guided & Expert Creator. Entire `apps/web` target: **14k–24k clean lines** for Player + Creator + DM Console combined! |
| 4 | **Rules Leaked Into Screen Controls:** Encounter roster, foes, initiative, riders, and card resolution lived inside a UI-only Zustand store (`ui/table/store.ts`) that wiped on refresh and couldn't be driven by a DM or AI. | **100% of game rules, campaign state, encounters, combat resolution, and timers live in pure TS `packages/core`.** `.svelte` components ONLY render projections and dispatch typed commands. |
| 5 | **Silent 5e Rule Bugs:** Missing `d12` hit dice, missing Barbarian/Monk unarmored AC, Lv 1 Variant Human feats silently truncated, skill picker wiping racial proficiencies, stale Warlock invocations after class swap, Fighting Styles/Observant not wired into math, Respec forgetting pure ASIs. | Preserve **every P0/P1/P2 fix** from `rebuild` commit `cc3f62f` (`packages/core` inherits all ~4,800 tests + expand with Campaign/Monster/Encounter/Turn-Clock tests). Every derived number must be auditable! |
| 6 | **Single-Hero Chadwick Tunnel Vision:** Treated one `Character` as the root save object, hid `localStorage` under a 5 MB cap, and dropped encounter state on reload. | **`Campaign` is the root aggregate.** Characters live in a reusable **Hero Vault** linked into campaigns. Persisted in **SQLite (Host)** and **IndexedDB (Solo)** — refreshing never loses a single die, foe, prompt, or whisper. |
| 7 | **Static/Disembodied Dice & Crushed Portrait:** Shrunk hero portraits to 72px icons and spawned dice randomly instead of from the clicked element. | **Monumental `168–204px` Hero Standee** with breaking-the-frame nameplate, and **3D NPR dice launching directly from the clicked card/skill/stat element** (`rollOrigin.ts`) — synchronized across all multiplayer screens! |
| 8 | **Declaring "Done" Without Visual Proof:** Shipped overlapping mobile sticky bars and broken theme states when screenshots weren't inspected. | **Visually inspect EVERY Playwright WebGL2 screenshot via `view_file`** across all 4 themes + mobile `390×844` + simultaneous DM/Player screens before reporting done. |

---

## 3. What Changes in the Tech Stack vs. What Carries Over Verbatim

**Clarity on the Stack Pivot:** We are **NOT** throwing away our TypeScript rules engine, 5e catalogs, WebGL2 shaders, audio synth, SVG art, or verified 4-theme tokens. All ~33k lines of framework-agnostic crown jewels carry over **verbatim** into `packages/`. Only the bloated 66k-line React/CSS layer is replaced by a razor-clean **Svelte 5 (`runes: true`)** frontend, while adding **SQLite + WebSockets + MCP Server** for the DM Side, Multiplayer, and Subscription AI GM.

| Salvage Verbatim from `rebuild` (`08fe1fc`) | Destination in `v2` |
|---|---|
| `src/engine/**` (44 pure-TS files, ~4,800 Vitest tests) | `packages/core/src/character/engine/` |
| `src/model/**` (`types.ts`, `schema.ts`, `seed.ts`, `upgrade.ts`, `inventory.ts`, `mount.ts`, `templates.ts`) | `packages/core/src/character/model/` |
| `src/model/catalog/**` & `src/rules/**` (13 classes + Lv 1–20 roadmaps, 52 races, 34 BGs, 48 feats, 116+ spells) | `packages/compendium/src/builtin/` |
| `src/ui/gpu/**` (`diceRenderer.ts`, `gl.ts`, `fxBus.ts`, `rollOrigin.ts`, WebGL2 shaders from `ArenaMatCanvas`, `GpuFxStage`, `ReactivePortrait`) | `packages/graphics/src/` (framework-agnostic controllers mounted via Svelte `use:action`) |
| `src/ui/audio/**` (`synth.ts`, `bridge.ts` — 3-bus reactive FMOD-style WebAudio engine) | `packages/graphics/src/audio/` |
| `src/export/importers.ts`, `src/export/markdown.ts` (5-format importer: D&D Beyond, Foundry, Roll20, JSON, Markdown) | `packages/core/src/importers/` |
| `src/ui/builder/portraitGallery.ts`, 25 SVG card motifs (`CardArtwork.tsx`), sculpted frame geometry (`SculptedFrames.tsx`) | `packages/graphics/src/svg/` |
| `src/styles/tokens.css` & `scripts/design/territory-check.mjs` (4/4 verified themes) | `apps/web/src/styles/tokens.css` & `scripts/design/` |
| `docs/reference/**` (Art Direction Plan, Design Spec, Creator Audit, 7 visual reference frames) | Keep intact as gold-standard spec |

**Leave Behind Permanently & Delete on Branch `v2`:** Once the ~33k crown jewels above are extracted into `packages/` and `apps/web/`, **delete the entire old v1 `src/` tree, all 26 legacy CSS files, `*-lab.html`, `preview/Chadwick - Milestone *.html`, and obsolete M1–M3 `docs/design/` & `docs/legacy-maps/` files on branch `v2`** so zero dead v1 weight lingers alongside the clean monorepo. *(All of Milestone 6 remains safely archived on branch `rebuild`, and NEVER touch `main` or `legacy/index.html`.)*

---

## 4. Target Monorepo Architecture (`v2`)

```text
chadwick-v2/  (branch `v2`)
├── packages/
│   ├── core/          # Pure TS 5e rules, Campaign root, Unified Combatant (PC+Monster+NPC),
│   │                  # Encounter/Turn/Duration Clock, Spatial (Theater+Zones+Grid seam),
│   │                  # WorldMemory & Relationship Graph, Living Chronicle, Two-Way Prompts,
│   │                  # Cooperative Reactions, Command Dispatcher + Undo/Redo, Role Projections
│   ├── compendium/    # Full SRD 5.1 + 18-book player packs + SQLite FTS5 Search + Zero-Token
│   │                  # Deterministic Pack Importers (5etools JSON, Open5e, D&D Beyond, Homebrew)
│   │                  # + 5e Encounter Difficulty / CR Budget Calculator
│   ├── storage/       # Unified CampaignRepository: SQLite (Host WAL+FTS5) + IndexedDB (Solo)
│   │                  # + Portable `.campaign.json` / `.hero.json` Export/Import
│   ├── graphics/      # Framework-agnostic WebGL2 NPR 3D Dice (with directional roll origins!),
│   │                  # Scene-Reactive Stage Shader, 2D Hand-Inked Combat VFX, Reactive Portrait
│   │                  # Shader, 3-Bus Reactive Audio + Ambient Mood Stems, Sculpted SVG Frames,
│   │                  # 25 Card Art Motifs, 13 Hero Portraits & Procedural NPC Bust Generator
│   ├── mcp/           # First-Class MCP Server (stdio + Streamable HTTP) exposing all 17 GM Tools
│   │                  # + MCP Resources/Prompts (Briefing, FTS5 Search, Compound Turn Batching,
│   │                  # Encounter Balancer, Live NPC Dialogue & Scene Broadcast, Secret Whispers,
│   │                  # Homebrew Forging) + Human Co-DM Approval Gate + Optional Ollama/BYOK/Bridge
│   └── server/        # Authoritative Local/LAN/Tunnel Live Table Server (Node/TS + SQLite +
│                      # WebSockets w/ strict per-socket GM-vs-Player filtering + Synchronized 3D
│                      # Dice Broadcast + Invite Links, Seat Codes & QR + 1-click Free `cloudflared`
│                      # Tunnel + serves PWA `apps/web` & `/mcp`)
├── apps/
│   └── web/           # Svelte 5 (`runes: true`) + Vite 8 + PWA unified game client:
│                      # Start Menu & Campaign Lobby (incl. 1-Click Live Sandbox Demo!) ·
│                      # Dual-Mode 5e Character Studio · Live Player Arena (w/ Hades-Style NPC
│                      # Dialogue Stage, Scene Chapter Banners, Synchronized 3D Dice & Cooperative
│                      # Reaction Surge!) · Full DM Console (Encounter/Initiative Deck, Monster
│                      # Quick-Spawn, Party Telemetry, Zone Board, Interactive World Bible Graph,
│                      # AI Co-DM Live Stream, Visual Homebrew Forge, Pack Importer, AI Connect Wizard)
├── scripts/           # `territory-check.mjs`, Open5e/5etools CLI importer, 1-command launcher,
│                      # Playwright multi-session (DM + Player + Live MCP) WebGL2 visual audit
└── docs/              # V2_MASTER_BUILD_SPEC.md, reference/, MCP_SETUP_GUIDE.md, PACK_FORMAT.md
```

```mermaid
flowchart LR
    subgraph Clients["Game Surfaces (Svelte 5 PWA + WebGL2 — Zero Rules Logic)"]
        P1["Player 1 Browser\nPhone / Tablet / Desktop"]
        P2["Player 2..N Browsers\nSynced 3D Dice & Dialogue"]
        DM["Human DM Console\nFull Encounter + World Bible"]
        AI["Subscription AI GM (MCP)\nClaude / ChatGPT / Antigravity"]
    end

    subgraph Host["Free Local Host ($0 Forever)"]
        WS["Authoritative Room Server\n(WS + GM/Player Wire Projection)"]
        MCP["MCP Server\n(stdio + Streamable HTTP)"]
        TUN["1-Click Free Tunnel\n(cloudflared HTTPS + QR)"]
    end

    subgraph Brain["Single Source of Truth"]
        CORE["packages/core\nPure TS 5e Engine + Campaign/Encounter\nCommand Bus + Event Log/Undo"]
        COMP["packages/compendium\nSQLite FTS5 Full 5e Library\n(SRD + 5etools + Homebrew)"]
        DB["packages/storage\nSQLite on Host / IndexedDB Solo"]
    end

    P1 <-->|Filtered State + Prompts + 3D Dice| TUN
    P2 <-->|Filtered State + Prompts + 3D Dice| TUN
    TUN <--> WS
    DM <-->|Full GM State & Co-DM Queue| WS
    AI <-->|Exact Same GM Tools + Compact Briefing| MCP
    WS --> CORE
    MCP --> CORE
    MCP --> COMP
    WS --> COMP
    CORE <--> DB
```

---

## 5. Signature Next-Gen Features (Be Ambitious — This Should Feel Unprecedented)

Beyond solid table mechanics, V2 delivers **6 jaw-dropping tabletop-meets-video-game experiences** that make playing D&D feel genuinely next-generation:

1. **Hades-Style Live NPC Speaker & Scene Cinema (Powered by MCP `narrate` & `set_scene`):**
   - When the AI DM or Human DM narrates as an NPC (`speaker: "Strahd"`, `mood: "menacing"`), an angled sculpted **NPC Portrait Bust & Expressive Dialogue Stage** animates cleanly onto every connected player's screen (with procedural graphic-novel NPC portraits or uploaded art + mood rim-lighting) — alongside the scrollable **Chronicle Feed**.
   - Scene shifts trigger a brief, dramatic **Chapter/Location Banner** (*"THE YAWNING PORTAL — DUSK"*) and shift the WebGL2 stage lighting temperature & optional ambient sound bed across every device!
2. **Synchronized Table-Wide 3D Physics Dice & Combat Spectacle:**
   - Every public roll by ANY player or the GM launches physical 3D NPR dice **from the triggering card/stat** on the roller's screen AND broadcasts the exact roll vector/seed/result so **every player at the table watches the same roll tumble and stamp live** with the roller's Hero/Monster crest!
3. **Cooperative Multi-Player Reaction Windows:**
   - When an enemy casts a spell or swings at ANY party member, the engine scans **every connected party hero** for eligible reactions (`Shield`, `Uncanny Dodge`, `Absorb Elements`, `Counterspell`, `Silvery Barbs`, `Cutting Words`, `Sentinel`, `Deflect Missiles`, `Protection`) and physically surges the matching Reaction card on the relevant player's screen with live mechanical verdict banners!
4. **Secret GM Rolls & Whispered-Ink Clue Cards:**
   - Human or AI DM can roll secret Stealth/Perception/Insight checks against real PC passives without revealing numbers, and fire **private whispered clue cards** (*"Only Vex notices the silver latch beneath the mantelpiece..."*) directly to one specific player's screen with a hushed ink-wash cue.
5. **Interactive World Bible & Relationship Graph + 5e Encounter Balancer:**
   - Campaign Memory isn't a dead text box: visualize and filter **NPCs ↔ Factions ↔ Locations ↔ Active Quests ↔ Session Recaps ↔ Table Rulings** cleanly, with 1-click GM-Secret vs. Party-Visible sharing.
   - Built-in **5e Encounter CR/XP Budget Calculator** (Easy / Medium / Hard / Deadly against the live party's exact levels) usable both visually in the DM Console AND via the AI GM's `plan_encounter` tool!
6. **1-Click "Instant Playable Sandbox" + Full Visual Homebrew Forge:**
   - Right on the Start Menu, a **"Launch Live Demo: Tavern Ambush"** button spins up a rich pre-wired campaign (party of 3 diverse Lv 5 heroes, 3 connected spatial zones, active ambush encounter, NPCs, quests, and rulings) so Charlie can test Solo Play, Multi-Device Invite Links, the DM Console, AND Claude/ChatGPT/Antigravity MCP in **10 seconds flat**!
   - Full **Visual Homebrew Forge** inside the DM Console/Vault to craft custom monsters (with live CR estimate), magic items (with real stat modifiers), spells, and subclasses — immediately playable in both Creator & Arena.

---

## 6. Core Domain Specification (`packages/core`)

### 6.1 Campaign-Rooted Aggregate
- **Root:** `Campaign` (`schemaVersion: 4`, `system: 'dnd5e-2014'`, `settings` including house-rule toggles like Flanking, Crunchy Crits, Max-HD/Avg HP, Encumbrance, `aiAutoApprove`, `allowPlayerOverrides`).
- **Hero Vault + Party:** Reusable `Character` templates in a global Vault; active campaign heroes live in `campaign.party[heroId]`.
- **Full 5e Table Mechanics:** Unified `Combatant` (PC, Monster, NPC, Summon, Mount) supporting HP/TempHP/MaxHP, AC + auditable formula breakdown, Cover (`none | half (+2) | three-quarters (+5) | total`), Resistances/Immunities/Vulnerabilities, Exhaustion (Lv 1–6), Death Saves, Grapple/Shove contested checks, Concentration tracking with **automatic Concentration Save prompts (`DC = max(10, floor(dmg/2))`) on damage**, Short/Long Rest ceremony (3D hit-dice spending, Arcane Recovery, Warlock Pact refresh, Song of Rest), and Monster Multiattack / Recharge (`5–6`) / Legendary Actions / Lair Actions (initiative 20).
- **Real Turn & Duration Clock:** Tracks timed effects (`start_of_source_turn`, `end_of_source_turn`, `start_of_target_turn`, `end_of_target_turn`, `concentration`, `manual`), automatically ticking expirations, resetting action/legendary pools, and rolling Recharge on turn transitions.
- **Spatial Model (`SpatialState`):** Full `'theater'` (range bands + cover + elevation) AND `'zones'` (named zone nodes + open/difficult/door/locked/hazard/elevation edges + combatant placements) PLUS clean `'grid'` seam type for the future battlemap project.
- **Unified Command Bus + Undo:** Every state mutation flows through pure `dispatchAction(campaign, actor, command, rng) → { ok, campaign, events, summary }`, logged in `eventLog` for full Undo/Redo and replay.
- **Wire Security (`projectCampaignForViewer`):** Players NEVER receive GM secrets (`gmNotes`, hidden monsters, unrevealed monster HP when hidden/bloodied, secret rolls, GM-only NPC/location secrets, or whispers to other heroes) over WebSockets.

---

## 7. Zero-Token Full 5e Compendium (`packages/compendium`)

> **Never spend subscription AI tokens typing out 5e books.** Use deterministic structured importers into local **SQLite FTS5** (0 AI tokens, < 2s import, < 5ms search).

1. **Built-In Base Packs:**
   - All 18-book 2014–2023 player options ported from `rebuild` (13 classes + Lv 1–20 roadmaps, 52 races, 34 backgrounds, 48 feats, fighting styles, invocations, metamagic, infusions).
   - Full **SRD 5.1 Core JSON Pack** (~320 monsters from Goblin to Tarrasque, ~320 spells Lv 0–9, weapons, armor, gear, magic items, conditions, rules glossary) + `scripts/compendium/sync-open5e.ts` refresh utility.
2. **Deterministic Personal Library Importers (CLI + Drag-and-Drop UI):**
   - **5etools JSON Pack Importer (`importers/fiveETools.ts`):** Deterministically parses personal 5etools JSON (`bestiary-*.json`, `spells-*.json`, `items.json`, `class-*.json`, `races.json`, `feats.json`, `backgrounds.json`), resolves `_copy` inheritance, converts `{@damage ...}`/`{@hit ...}`/`{@dc ...}`/`{@condition ...}`/`{@spell ...}` tags into structured rules data, validates via Zod, and indexes into SQLite FTS5 (**0 AI tokens**).
   - **D&D Beyond Character JSON Importer** (upgraded from `rebuild`) + **Homebrew JSON Pack Importer/Exporter**.
3. **FTS5 Query Engine:** Returns compact 1-line previews (~25 tokens/hit) with filters (`crMin/crMax`, `creatureType`, `spellLevel`, `school`, `classTag`, `rarity`, `source`); full statblocks fetched strictly on demand by `id`.

---

## 8. Subscription-First MCP AI-GM Specification (`packages/mcp`)

Design every tool so **Claude Desktop, Claude Code, ChatGPT Desktop/Codex, and Antigravity** run smooth, vivid, zero-hallucination sessions on existing subscriptions without token waste or lag:

| Tool | Role & Context Protection |
|---|---|
| `get_table_briefing` | Curated **~500–800 token** live tactical & narrative briefing (scene, spatial summary, party vitals/AC/passives/slots/conditions, active encounter initiative & statuses, pinned quests/NPCs, last 8 chronicle beats, pending prompts). |
| `get_combatant_detail` | Deep read of one hero sheet or monster statblock on demand. |
| `lookup_compendium` | Sub-5ms FTS5 search returning compact 1-line hits (~150 tokens). |
| `get_compendium_entry` | Exact RAW statblock/spell/item/rule by `(kind, id)`. |
| `search_campaign_memory` | FTS5 search over NPCs, Locations, Factions, Quests, Session Recaps & Table Rulings (keeps Session #50 as lean as Session #1!). |
| `plan_encounter` | Calculates 5e Easy/Medium/Hard/Deadly XP thresholds for the current party and suggests balanced monster groups from FTS5 compendium! |
| `narrate` | Broadcasts live narration or **Hades-style NPC dialogue** (`text`, `speaker`, `npcId?`, `mood`, `visibility: 'party' \| 'whisper'`, `recipientHeroIds?`) straight to every player's screen! |
| `run_gm_batch` | **Compound Turn Tool:** Executes multiple GM actions + moves + rolls + prompts + narration in **ONE single tool round-trip** (eliminates slow 60-second enemy turns!). |
| `manage_encounter` | Start/end encounter, spawn compendium/custom monsters (auto-numbered, rolled/avg HP), roll/set initiative, advance turn clock, toggle monster HP/AC visibility. |
| `resolve_attack_or_check` | Resolves monster attacks/spells/Multiattack/Legendary Actions with engine RNG, OR pushes live `IncomingAttackPrompt`, `SavingThrowPrompt`, `SkillCheckPrompt`, or `ChoicePrompt` (triggering cooperative player Reaction Surges & 3D dice!). |
| `roll_secret_check` | Secret behind-the-screen GM roll against real PC stats/passives (never leaked to player sockets). |
| `mutate_combatant` | Apply damage/healing/tempHP, timed conditions, cover, exhaustion, rest triggers, slot adjustments, or full GM overrides. |
| `manage_scene_and_space` | Switch/create scene (with chapter banner + mood lighting + ambient hint), switch Theater ↔ Zones, create/link zones, move combatants semantically (`move_toward`, `move_to_zone`, `engage`, `disengage`, `set_cover`). |
| `grant_loot_or_xp` | Award XP, milestone level-ups, coins, or compendium/homebrew items to shared party stash or specific heroes. |
| `update_campaign_memory` | Upsert NPCs (incl. disposition & secrets), Locations, Factions, Quests, Session Recaps, or Table Rulings. |
| `upsert_homebrew` | Forge custom monsters, spells, magic items, or rules live into the campaign's homebrew pack. |
| `undo_last_action` | Reverts the last event(s) cleanly. |

**Transports & UX:**
- Both **`stdio`** (Claude Desktop, Claude Code, ChatGPT Desktop/Codex, Antigravity) AND **Streamable HTTP** (`/mcp` on `packages/server` + bearer token over free `cloudflared` HTTPS tunnel).
- Built-in **MCP Resources & Prompts** (including a **Master AI-GM Director Prompt** teaching crisp pacing, batch turn execution, living NPC voices, and zero fake math).
- **Human Co-DM Approval Gate:** Toggle between **Autonomous AI DM** and **Co-DM Review Queue** (Approve / Edit / Reject queued AI tool calls live in the DM Console!).
- **Built-In "Connect Your AI" Wizard** generating exact 1-click config files/commands for Claude Desktop, Claude Code, ChatGPT Desktop, and Antigravity, plus free-lunch optional Ollama/BYOK and structured Copy/Paste fallback calling the exact same tool executor.

---

## 9. Persistence, Free Hosting & Svelte 5 Frontend (`storage`, `server`, `graphics`, `apps/web`)

### Persistence & Free Live Hosting
- **Host:** `SqliteCampaignRepository` (`./data/table.sqlite`, WAL mode, FTS5 for compendium & memory).
- **Browser Solo:** `IndexedDbCampaignRepository` + 1-click `.campaign.json` / `.hero.json` export/import.
- **Zero-Friction Multiplayer:** Frictionless Invite Link (`https://<tunnel-or-lan>/join/<roomCode>`) + QR code + Seat Codes (GM token vs. Player seat claim/create/import). Built-in 1-click **`cloudflared` Quick Tunnel** controller with clean shutdown.
- **Unified `TableClient`:** Same Svelte 5 UI runs seamlessly over `LocalTableClient` (IndexedDB solo) or `WsTableClient` (live LAN/tunnel multiplayer with auto-reconnect & synchronized 3D dice broadcast).

### Svelte 5 Strict Engineering & Visual Craft (`apps/web`)
- `compilerOptions: { runes: true }` enforced; **ZERO Svelte 4 syntax** (`export let`, `$:`, `<slot>`, legacy stores).
- Global CSS strictly `< 1,000 lines` (`tokens.css` + `fonts.css` + `reset.css` + `print.css`); all screen/component styling scoped inside `.svelte` `<style>` blocks; `svelte-check` must report **0 errors & 0 unused CSS warnings**; `territory-check.mjs` must pass **4/4 themes (`Dark`, `Paper`, `Grimoire`, `Vellum`)**.
- Installable **PWA** (`manifest.webmanifest` + clean mobile `390×844` layout with `0px` horizontal overflow).
- **All 4 Major Game Surfaces Built Completely (Same AAA Artstyle Across Every Surface):**
  1. **Start Menu & Campaign Lobby** (Resume / Create / Join via Room Code / **1-Click Live Tavern Ambush Demo** / Hero Vault / Character Studio / AI Connect Wizard / 4-Theme Switch).
  2. **Unified Dual-Mode 5e Character Creation Studio** (Guided 8-Step + 15-Second Quick Build & Full-Power Expert Workbench sharing atomic Svelte 5 pickers, Lv 1–20 roadmaps, full P0/P1/P2 rules fidelity, Edit/Respec, 5-format Import, 13 Curated Portraits, Live Audited Dossier).
  3. **Live Player Arena** (Unified Command Mast, `168–204px` Hero Standee, WebGL2 Duel Mat + Directional/Synced 3D Dice + 2D Hand-Inked VFX, Hades-Style NPC Dialogue Stage & Scene Banners, Live DM-Pushed Prompts & Cooperative Reaction Surge, Whispered-Ink Clue Cards, Combat/Explore/Social stages, Live Chronicle Feed, Pinnable Split Sheet, 6 Codex Panels incl. Rest Ceremony & Level-Up Wizard).
  4. **Full Dungeon Master Console** (Live Party Telemetry & Prompt Pusher, Encounter & Initiative Command Deck with CR Balancer & Monster Multiattack/Recharge/Legendary controls, Theater/Zones Spatial Board, NPC/Narrator Dialogue & Whisper Director, Sub-5ms FTS5 Compendium Quick-Spawn, Interactive World Bible & Relationship Graph, Visual Homebrew Forge, Live AI Co-DM Dock with Approve/Auto-Run/Undo, Free Tunnel + QR Hosting & 5etools Pack Importer).

---

## 10. Seven Execution Waves (Complete End-to-End Autonomous Delivery)

Execute cleanly in dependency order; **never advance past a wave until its build & test gate passes 100%.** (Ideal for `/teamwork` parallel agents across independent packages/screens!)

1. **Wave 0 — Branch & Workspace Bootstrap:** Branch `v2` off `rebuild`, configure workspaces, TypeScript, Svelte 5 (`runes: true`), `svelte-check`, Vitest, Playwright, PWA manifest.
2. **Wave 1 — `packages/core`:** Extract `src/engine/**`, `src/model/**`, `src/export/importers.ts` (~4,800 tests passing); build Campaign root, Unified Combatant (PC+Monster+NPC), Encounter/Turn/Duration Clock, Cooperative Reactions, Spatial (Theater+Zones+Grid seam), WorldMemory, Command Bus + Undo, Wire Projections + comprehensive unit tests.
3. **Wave 2 — `packages/compendium` + `packages/storage`:** Port 18-book player options + full SRD 5.1 pack + deterministic 5etools/Open5e/DDB/Homebrew importers + SQLite FTS5 search + 5e CR Balancer + `SqliteCampaignRepository` + `IndexedDbCampaignRepository` + portable bundle tests.
4. **Wave 3 — `packages/server` + `packages/mcp`:** Authoritative WS room server with strict GM-vs-Player wire filtering, synchronized 3D dice broadcast, invite links/seat codes/QR, 1-click `cloudflared` tunnel manager, full 17-tool MCP server (`stdio` + Streamable HTTP) + Co-DM approval queue + live automated multi-client (DM + 2 Players + Real MCP Client) combat & persistence integration test!
5. **Wave 4 — `packages/graphics` + Svelte 5 Design System & Lobby:** Extract WebGL2 NPR 3D dice (`rollOrigin.ts`), scene-reactive stage shader, 2D inked VFX, reactive portrait, 3-bus audio, SVG frames/motifs/portraits/procedural NPC busts; wire 4-theme `tokens.css` passing `territory-check.mjs` 4/4; build Lobby (incl. 1-Click Live Demo), Hosting/Tunnel Modal, AI Connect (MCP) Wizard, Settings/Audio.
6. **Wave 5 — Svelte 5 Player Side & Unified Character Creation Studio:** Complete Dual-Mode Character Studio (shared atomic components, full P0/P1/P2 fidelity, Edit/Respec, 5-format import) + Complete Player Arena (Hades-style NPC Dialogue Stage, Scene Banners, Synced 3D Dice, Cooperative Reaction Surge, Whisper Cards, Explore/Social, Split Sheet, 6 Codex Panels, Mobile `390×844`).
7. **Wave 6 & 7 — Svelte 5 Full DM Console + Brutal End-to-End Verification:** Build the complete DM Console (Encounter/Initiative/CR Balancer, Zone Board, Party Telemetry, Compendium Quick-Spawn, World Bible Graph, Visual Homebrew Forge, Live AI Co-DM Dock, Pack Importer), then pass ALL verification gates:
   - `pnpm typecheck` (`tsc --noEmit` + `svelte-check`: **0 errors, 0 unused CSS warnings**).
   - `pnpm test` (100% Vitest pass across every package).
   - `node scripts/design/territory-check.mjs` (**4/4 themes PASS**).
   - **Live Multi-Session Playwright + WebGL2 Audit (`/usr/bin/google-chrome`):** Run real `packages/server` + simultaneous DM Browser + Player Browser + Real MCP AI-GM Client across **all 4 themes (`Dark`, `Paper`, `Grimoire`, `Vellum`) + mobile `390×844`**, proving zero secret leaks on Player socket, synchronized 3D dice, Hades NPC dialogue pop-in, pushed Saving Throw & Incoming Attack triggering Reaction Surge, Zone movement, SQLite reload persistence, and **visually inspect EVERY screenshot via `view_file`** until flawless!
   - Deliver 1-command launcher (`pnpm start`), `docs/MCP_SETUP_GUIDE.md`, `docs/PACK_FORMAT.md`, and clean commits on `v2` strictly as `argus2968 <argus2968@users.noreply.github.com>`.

---

## 11. Hard Anti-Patterns Checklist & Environment Notes
- ❌ **NO** Svelte 4 syntax (`export let`, `$:`, `<slot>`, legacy stores) — `runes: true` only.
- ❌ **NO** global CSS > 1,000 lines or stacked override sheets; **NO** `transition: background` on themed buttons/panels.
- ❌ **NO** 5e math or encounter logic inside `.svelte` files.
- ❌ **NO** sending GM secrets over player WebSockets.
- ❌ **NO** dumping raw books or full logs into MCP outputs.
- ❌ **NO** stubs/placeholders for DM Console, MCP server, Pack Importer, or Multiplayer.
- ❌ **NO** touching `main`, `rebuild`, or `legacy/index.html`, and **NO** AI attribution in commits.
- **VM Playwright Chrome binary:** `/usr/bin/google-chrome` (`--use-gl=angle --use-angle=swiftshader --enable-webgl`).
