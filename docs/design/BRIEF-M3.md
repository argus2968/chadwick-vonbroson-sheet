# Milestone 3 brief: Charlie's words, 2026-12-06

This is Charlie's message after he opened Milestone 2, kept exactly as he sent it. It is the
acceptance list for Milestone 3. Where it and an older design note disagree, this wins.

---

Milestone 2’s visual direction is finally on the right track, so stop doing isolated visual demos — **I need you to take this all the way to a complete, fully playable, editable, feature-complete build in one thorough pass.** Do not ship `"Not built yet"` placeholders or stand-in state.

Here is everything that is still broken, confusing, half-baked, or missing that must be solved together:

### 1. Fix the Confusing Combat & Attack UX (Stop the 4-Corner Eye Ping-Pong)
- **Add missing weapon attacks & clean weapon modes:** Right now there is NO plain `+1 Rapier` attack (if I'm in `Silence` or don't want a blade cantrip, I literally can't swing my Rapier!) and no melee `Silvered Dagger` option alongside Thrown. Include plain **+1 Rapier** (`1d8+5`), **Booming Blade**, **Green-Flame Blade**, **Mind Sliver**, **Longbow**, and **Silvered Dagger (Melee or Thrown)**.
- **Fix click targets & visual camouflage on attacks:** Clicking only the far-left number is unintuitive, and the vermilion `+8` stem blends straight into the vermilion `CV` sun above it so the buttons disappear. Separate the attack to-hit controls visually from the sun (contrast/border/plate flip), make the **entire attack header/left half** roll to-hit cleanly (with a dedicated `[?]` / hover footnote trigger for the rule card so clicking the attack name isn't a dead zone), and keep the right-side Damage + Rider buttons high-contrast (`avg` text is currently 2.3:1 dark-on-black — make it crisp).
- **Fix the Roll Mode → Sneak Attack → Roll → DM Receipt flow so it reads top-to-bottom in ONE zone:**
  1. Put a prominent **Roll Mode bar (`Disadvantage` · `Normal` · `Advantage` · `Clockwork d20=10` · `Spend Inspiration`)** and an explicit **Sneak Attack control (`Auto` / `Apply 3d6` / `Hold for later`)** **directly at the top of the Attacks stage** — NOT buried down at the bottom of the `TARGET` grid!
  2. Put the **live `FOR THE DM` caption box + Copy `[M]` + Quick Dice Pad (`d4–d100`)** right inside/under the **Outcome Strip** next to the sun (replace that redundant 8-hotkey cheat-sheet banner that sits there at rest) so Roll → Dice → Follow-up (`Enter` Damage / `U` Lucky / `G` Favored / `R` Rider) → DM Line all live in one glance instead of 1,200px apart.
  3. Collapse the 16 microscopic `CONDITIONS` chips: show **only active conditions** as bold inline stamps next to a chunky `+ Condition [K]` button/popover. Fix disabled `UNDO` and HP `Amount` dark-on-dark contrast.

### 2. Kill the Fixed `1280 × 1300` CSS `zoom` Trap (`Sheet.tsx`)
- Scaling a rigid `1280 × 1300` box via CSS `zoom` crushes text to ~7px on 1080p/DPI-scaled half-screens, leaves 610px of dead empty margin on 2560px full-screen, clips `FOR THE DM` vertically, and will shatter the moment a character has more attacks, spells, or pools.
- Keep the bold diagonal mast + graphic stage + tight reference rail architecture, **but make vertical heights elastic** so lists grow naturally without overflowing fixed pixel coordinates, support **pinning inserts side-by-side on wide screens (`≥1900px`)**, and include a usable **narrow/phone single-column fallback (`≤820px`)**.

### 3. Rebalance Color Territory + Add a 3rd "Traditional Fantasy" Theme (`Grimoire`)
- Right now 95% of the screen is just Red + Ochre + Black because Green and Purple are trapped inside tiny marks:
  - Give **Emerald Green** real UI territory: Healing, Temp HP, Second Wind, Potions, Restoration, Pass/Success.
  - Give **Arcane Amethyst / Violet** real UI territory: Sorcerer/Planar magic, Ring of Spell Storing, Raven Queen shadow-teleport, Psychic, Concentration, Attunement.
  - Keep **Cobalt** for Armor/Abjuration Defense (`AC`, `Shield`, `Absorb Elements`) and **Vermilion** for Offense/Damage/Danger.
- **Ship 3 complete themes in the theme switcher (`Paper` · `Dark` · `Grimoire`):**
  - `Paper`: Bold 1970s/Constructivist/Spider-Verse graphic print on warm stock.
  - `Dark`: Deep matte charcoal/obsidian nocturne print.
  - `Grimoire` (Traditional D&D Fantasy): Illuminated warm aged vellum, deep dragon-crimson, forest emerald, arcane amethyst, burnished antique brass/gold accents, classic display-serif headers (bundled offline), and engraved rule framing — zero cheesy AI slop, genuine high-craft tabletop book feel.

### 4. Wire the Real Engine (`src/engine` + `src/store`) & Full Inline Customization (CRUD)
- Replace `useSessionController()`’s stand-in state with the **real `src/store` + `src/engine` adapter** (finish resolving the remaining parity test items; keep `N2` proficiencies and `T6` 76 lb weight intact per `CLAUDE.md`, and expose the `RULES-REVIEW.md` switches cleanly in a Rules/House-Rules panel so I can toggle RAW vs. House Rule myself!).
- **Full 5e Customization & Inline Editing (`+` / `✎` / `×`):** I must be able to edit ability scores, max HP, speed, AC modifiers, skill/tool proficiency & expertise ranks, add/edit/delete custom attacks, spells, items (including weight, container, attunement, charges), feats, features, resource pools, coins, character bio/details, and notes — with live engine recalculation and undo/redo (`Z`).

### 5. Finish All Missing CK3 Tooltips, Play Widgets & All 6 Panels + Exports
- **CK3 Tooltips everywhere (`OPEN_SLOW_MS` → `280ms`, not `700ms`):** `700ms` feels broken. Wire every attack (`Green-Flame Blade`, `Mind Sliver`, `Silvered Dagger`, `+1 Rapier`), every skill, every feat/feature/trait (`War Caster`, `Fey Ancestry`, `Shadow-Step Boots`, `Pegasus`), every item, condition, and derived stat (`AC`, `Initiative`, `Passives`, `Spell DC`, `Load`, `Checks`, `Saves`) into nested 4-deep lockable cards.
- **Missing Core 5e Play Widgets:**
  - **Death Saves (`0 HP`):** Automatic prominent Death Save widget when at `0 HP` (roll death save with Stone +1 / Blessing +1, Lucky & Favored by the Gods hooks, Nat 20 → 1 HP, Nat 1 → 2 fails, manual pip clicks).
  - **Pegasus (`Find Greater Steed`) card:** Expandable/accessible mount tracker (`59/59 HP`, AC `12` / `17` w/ mounted *Shield*, Hooves attack, saves w/ shared *Bless*).
  - **Short Rest Hit-Die Roller:** Roll `d8 / d10 / d6 + CON` per die spent during Short Rest (plus Dawn/Sunset reset triggers for Clockwork Amulet & Masque Charm).
- **Complete All 6 Right-Edge Panels (Zero `"Not built yet"` stubs):**
  - `I` **Inventory:** Keep drag-and-drop + add `+ Add Item` / `✎ Edit` / `× Delete` + coin & supply steppers.
  - `S` **Spells:** Cantrips, 1st-level spells (Cast buttons spending Slot or Ring), interactive **Ring of Spell Storing** (`5/5` levels: view/cast/load spells + Rest refill), **Spell Scrolls** (`Shield`, `Absorb Elements`, `Bless` + Scribe Scroll), and Sword+Shield War Caster component reference.
  - `F` **Features & Playbook:** Class/Subclass features, Racial traits, Feats, Supernatural Gift (`+` / `✎` / `×`), AND the **12 Solo Combat & Intrigue Playbook combo cards** with category filters.
  - `J` **Campaign & Rulings:** **7-segment Rod of Seven Parts tri-state tracker**, Acq Inc Role/HQ, Character Details, Backstory & Session Notes, and interactive **DM Rulings / RAW switches**.
  - `L` **Levels:** Full **Lv 7 → 17 Roadmap & 1-click Auto-Leveler** (previewing & applying any level 7–17 cleanly in the store).
  - `C` **Classic Sheet & Exports:** Live **4-page WotC/Classic printable sheet** (`@media print` clean 4-page US Letter PDF), **live AI DM Markdown generator** (preview, 1-click Copy, `.md` download), **JSON Export/Import**, **Portable single-file `.html` download**, and **Reset to Defaults** (2-click safety).

Verify everything end-to-end (`npm test`, `npm run typecheck`, `npm run build`, `npm run build:single`), update `preview/Chadwick - Milestone 3.html` (or final build) + fresh screenshots across `Paper`, `Dark`, and `Grimoire`, and push `rebuild` when it is genuinely 100% complete.

---

## Addendum, sent a few minutes later the same day (kept exactly as he sent it)

One critical piece of context so you make the right architectural calls while building this pass (record this in `CLAUDE.md` and `docs/ARCHITECTURE.md` too):

**Chadwick is ONLY the vertical-slice prototype.**
What we are actually building next is a **complete, AAA GoTY-quality, AI-native D&D 5e Character System** — a full D&D Beyond killer with **zero paywalls, zero locked content, 100% free access to all books/content, and first-class homebrew.**

Here is what this vertical slice has to grow into without a rewrite:
1. **Universal Lv 1–20 Character Builder & Maintenance:** Any player will be able to easily build, level (1–20), multiclass, customize, and play *any* character — any class, subclass, race, background, spell list, inventory, or custom homebrew.
2. **Direct Two-Way AI DM Integration & Zero-Friction Onboarding:**
   - An AI DM will plug directly into this character system via a live command/state bridge (MCP / REST / WebSocket).
   - A player can use the visual builder, **or** just describe the character they want to the AI, **or** upload any character sheet/doc/notes and have the AI construct the whole character automatically — and both the AI DM and the player can adjust anything live during play.
3. **Configurable Rulesets + Non-Blocking Rule Guardrails (Never Handcuffs):**
   - Campaign rules and table rulings are configurable.
   - The engine keeps calculations honest to the active ruleset, **and when a player or AI manually overrides a stat, proficiency, attunement cap, slot, or rule, it never blocks them — it allows the override and surfaces a clean, non-blocking rule warning** explaining what bends RAW.
4. **AAA Reactive Audio Engine Seam:**
   - Because this is aiming for genuine GoTY production value (*Hades II / Persona 5* tier), keep the audio seam (`src/ui/seams/sound.ts` / `src/audio/`) architected as a real event- and state-reactive audio system (ready for `Master` / `SFX & Foley` / `Adaptive Music Stems` buses, ElevenLabs foley packs, pitch-climbing combo chains, state-driven filters like `Hidden` / `Low HP`, and 5e damage-tag impact layers — not hardcoded UI component beeps).

**How to apply this right now:**
Stay focused on finishing **100% of the Chadwick vertical slice** in the prompt I just sent (don't derail into building the full Lv 1–20 multi-class wizard UI yet), **but** make sure every store command, schema, CRUD editor, rule-warning hook, elastic layout zone, theme token, and audio/FX seam is built cleanly for that exact platform — zero Chadwick-only hacks that we’d have to rip out in Phase 2.
