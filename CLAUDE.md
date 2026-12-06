# CLAUDE.md — Chadwick VonBroson (Solo 2014 D&D 5e Character Sheet)

This repository is the single-file interactive character sheet, printable 4-page US Letter PDF folio, and AI DM Markdown export for **Chadwick VonBroson** (Player: **Charlie**).

## Hard Rules (NEVER Violate)
1. **Strict Original 2014 D&D 5e RAW ONLY:** Never introduce 2024 / 5.5e / One D&D rules (no Weapon Mastery, no 2024 PHB changes, no 2024 Surprise/Stealth/Grapple changes).
2. **100% Spoiler-Free:** Never include campaign spoilers for *The Rod of Seven Parts*, *Acquisitions Incorporated*, or *Orrery of the Wanderer* (never mention `Spyder-Fiend`, `Vaati`, or `2e dungeon traps`).
3. **Preserve Charlie's Personal Details Permanently:** Never overwrite these defaults or placeholders during refactors:
   - Character Name: `Chadwick VonBroson`
   - Player: `Charlie`
   - Alignment: `Chaotic Good` *(Divine Soul "Law" affinity = planar spark source per XGtE p. 50; never restricts personal alignment)*
   - Details: Age `38`, Height `5'11"`, Body Weight `190` lb (`190 lb (266 lb w/ gear)`), Eyes `Green Hazel`, Skin `Sun Kissed Bronze Tan`, Hair `Dirty Blonde`
   - Flight Gear: **Shadow-Step Boots** (`2 lb`, Uncommon, `0 Attunement`, flat `30' Fly (Hover)` using normal STR cap — fair 1-for-1 sideways trade from DMG *Broom of Flying* dropping its 50' sprint and 1-mile remote recall)
4. **Zero External Runtime URLs:** `index.html` must remain 100% self-contained offline (no CDN scripts, fonts, or images; only `xmlns="http://www.w3.org/2000/svg"` is allowed).
5. **Key 2014 RAW Mechanics Already Enforced (Do Not Regress):**
   - **3d20↑ Elven Accuracy** applies *only* to DEX/INT/WIS/CHA attack rolls; Skills, Tools, Saves, Initiative, and Death Saves use **2d20↑ Regular Advantage**.
   - **War Caster OA Crit** doubles weapon + Booming Blade hit + Sneak Attack dice and **never** doubles Booming Blade movement thunder dice.
   - **Clockwork Amulet (`d20=10`)** preserves Disadvantage (still blocking Sneak Attack).
   - **Solo Ranged Longbow** requires Advantage or `Ally in 5'` for Sneak Attack (no melee Rakish Audacity).
   - **Cloak of Displacement** suppresses on damage OR speed-0 / `Grappled` / `Restrained` / `Incapacitated` / `Paralyzed` / `Petrified` / `Stunned` / `Unconscious` / `Exhaustion >= 5`.
   - **Ring of Spell Storing** spells use `0` V/S/M components (DMG p. 141 + Sage Advice: Silence-proof, immune to *Counterspell*, still share onto *Pegasus*).
   - **Lucky** implements the PHB p. 167 3-die Disadvantage choice; **Pegasus** rolls stay isolated from Chadwick's states/rollMode.

## Repository Layout
- `index.html` — Portable single-file HTML/CSS/JS interactive character sheet (also serves directly on GitHub Pages). Organized into 5 clear sections inside the `<script>` IIFE:
  - **Module 1:** State schema, defaults, migration, and timestamped `_updatedAt` `localStorage` persistence
  - **Module 2:** Pure zero-DOM `computeDerived(state)` engine (exposed on `window.__CHADWICK_APP__`)
  - **Module 3:** 80-key dynamic glossary & lock-safe CK3 tooltip engine
  - **Module 4:** 2014 RAW roll modifier / Sneak Attack / damage / Roll Dock engine
  - **Module 5:** Renderers, full inline CRUD editors, live AI DM Markdown builder, and listeners
- `Chadwick_VonBroson_Solo_Sheet.pdf` — 4-page US Letter PDF generated directly from `index.html` via Chromium Playwright
- `chadwick_vonbroson_solo_llm.md` — Complete AI DM Markdown generated directly from `#txtLlmPreview` in `index.html` (100% parity)
- `scripts/verify_and_build.py` — Automated Playwright verification suite + PDF & Markdown generator

## Standard Edit Workflow
1. Make all changes in `index.html` (source of truth).
2. Run the automated verification and rebuild script:
   ```bash
   python3 scripts/verify_and_build.py
   ```
   This verifies zero JS/network errors, zero external URLs/spoilers, all 80 glossary keys, all 2014 RAW mechanics, Light & Dark Mode contrast, desktop & mobile zero-overflow, and automatically regenerates `Chadwick_VonBroson_Solo_Sheet.pdf` (must stay 4–5 crisp pages) and `chadwick_vonbroson_solo_llm.md`.
3. Commit `index.html`, `Chadwick_VonBroson_Solo_Sheet.pdf`, and `chadwick_vonbroson_solo_llm.md` together so they never drift out of sync.
