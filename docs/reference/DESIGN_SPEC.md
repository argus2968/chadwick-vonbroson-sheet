# Design Spec (v2) — The Arena: AAA Living D&D 5e Play Surface

> **Why v2 exists:** The first draft cleaned up Milestone 3's bugs, but fell straight back into boxed rectangular web-app thinking — shrinking the hero down to a 68px avatar, keeping a permanent 420px newspaper spreadsheet glued to the right side of a boss fight, and treating cards like bordered UI widgets.
>
> **This revision tears the handcuffs off.** Every single screen pixel earns its place like a shipped AAA game (*Baldur's Gate 3* × *Hearthstone* × *Persona 5* × *Spider-Verse* × *Hades II*), built cleanly on top of the universal 4,790-test 5e engine we already have on disk.

---

## 1. The Core Shift: From "Styled Dashboard" to Living Game Stage

| What Made Earlier Builds Feel Like a Web App | What Makes Milestone 4 Feel Like a Game |
|---|---|
| Rectangular boxed zones (`Header / Body / Sidebar`) | **Asymmetric diagonal print composition** locked to **`100dvh`** — zero vertical page scroll during play, zero empty black caverns at `2560 × 1440` or `1280 × 1400`. |
| Permanent 420px wall-of-text spreadsheet stealing a third of combat | **Arena Mode (default)** gives the stage full dramatic width; **`Tab` (Split Mode)** slides the crisp Swiss Reference Sheet in beside the stage anytime (and auto-docks cleanly on `2560px` widescreen). |
| Dead empty beige square in the center of the screen at rest | **Hero Standee vs. Target Standee Duel Stage** — your character's living presence (reacting visibly to Cloak displacement, Hover boots, Hidden night-wash, Concentration halo, Low HP alarm) facing the Encounter Target across the mat. |
| 23 crushed postage-stamp cards across 3 stacked rows | **One full-size fanned Card Hand (`168 × 230px`)** with layered screenprinted poster art, 160Hz cursor tilt + parallax halftone sheen, **drag-to-target curved arrow** (*Slay the Spire / Hearthstone*), and smart deck tabs that scale cleanly from Lv 1 to Lv 20. |
| Flat 1-icon rectangles + instant text numbers | **BG3-style physical dice resolution in Spider-Verse ink:** flat-ink polyhedral dice tumble & lock → **modifier chips (`+4 DEX`, `+3 PROF`, `+1 RAPIER`) magnetically snap into the total** → golden Fate Coins (`Lucky`, `Favored`, `Inspiration`) rise right beside the die → Hit/Crit fires a stepped impact splash & 5e damage-type cut straight across the Target Standee! |
| Hidden `D` hotkey for enemy turns | **Two-way Duel Stage:** Click **`⚔ STRIKE ME [D]`** right on the Target Standee — the Target lunges forward with its roll, and your **Reaction cards (`Shield`, `Uncanny Dodge`, `Absorb Elements`) physically surge up from your hand** with live outcome banners (`BLOCKS · AC 26` / `HALVES TO 7`) so you slam a reaction directly onto the blow. |
| Palette swaps only across themes | **3 True Visual Skins (`Paper` · `Dark` · `Grimoire`)** — distinct materials, borders, seals, lighting, and typography (with all 5 semantic territories active in every skin). |

---

## 2. Full-Viewport Spatial Architecture (`100dvh` — Zero Gameplay Scroll)

### A. Default: **Arena Mode** (Full Immersion at `1280 × 1400` or `2560 × 1440`)
```text
┌─────────────────────────────────────────────────────────────────────────────────────────────────┬─┐
│ ◢ CHADWICK VONBROSON · Lv7   │ HP [70/70] ████████░░ Dmg Heal │ [21] AC (3-plate drift)  │ [Tab]│ │
│   [⚔ Rapier][🛡 Shield][🧥 Cloak:ON][👢 30ft Hover][+Gear]   │ +8 Init · Conc: None     │ Tools│ │
├─────────────────────────────────────────────────────────────────────────────────────────────────┼─┤
│                                                                                                 │I│
│   ┌─ YOUR PRESENCE ────────┐      ┌─── THE DUEL MAT (CENTER) ───┐      ┌─ ENCOUNTER TARGET ──┐  │ │
│   │  ╔══════════════════╗  │      │                             │      │  ╔═══════════════╗  │  │S│
│   │  ║   HERO STANDEE   ║  │      │  AT REST:                   │      │  ║   TARGET      ║  │  │ │
│   │  ║  (Portrait / CV) ║  │      │   Persona-angled ROUND /    │      │  ║    AC [?]     ║  │  │F│
│   │  ║  Live Aura Tells:║  │      │   YOUR TURN crest +         │      │  ║  (drop card   ║  │  │ │
│   │  ║  • Twin Cloak    ║  │      │   Physical Economy Coins:   │      │  ║   here!)      ║  │  │J│
│   │  ║  • Hover lines   ║  │      │   (● ACT)(▲ BON)(◆ REA)     │      │  ╚═══════════════╝  │  │ │
│   │  ║  • Conc Halo     ║  │      │   [◐ SNEAK ATTACK: READY]   │      │  [Grants Adv 3d20]  │  │L│
│   │  ╚══════════════════╝  │      │                             │      │  [Ally within 5ft]  │  │ │
│   │  [Hidden][Aim][Dodge]  │      │  IN ACTION (Roll / Strike): │      │  [Crowded]          │  │C│
│   │  [+ Condition (K)]     │      │   Card docks → Dice tumble  │      │                     │  │ │
│   │  ── FATE & POOLS ────  │      │   → +4 +3 +1 chips snap in  │      │  ╔═══════════════╗  │  │R│
│   │  (Slots)(Ring)(Lucky)  │      │   → HIT / CRIT / MISS slam  │      │  ║ ⚔ STRIKE ME D ║  │  │e│
│   │  (Favored)(Inspir.)    │      │   → Lucky / Favored rise!   │      │  ╚═══════════════╝  │  │f│
│   └────────────────────────┘      └─────────────────────────────┘      └─────────────────────┘  │ │
│   [1 COMBAT][2 EXPLORE][3 SOCIAL] │ ▍FOR THE DM: Live Comic Caption [COPY M] │ 🎲[P]│[END TURN N]│ │
├─────────────────────────────────────────────────────────────────────────────────────────────────┤ │
│   DECK: [★ READY]  [● ACTIONS 5]  [▲ BONUS 4]  [◆ REACTIONS 4]  [✦ SPELLS 6]  [🎒 BAG & ITEMS]  │ │
│                                                                                                 │ │
│           ╱──────────╲  ╱──────────╲  ┌──────────┐  ╲──────────╱  ╲──────────╱                  │ │
│          │ +1 RAPIER  ││  BOOMING   ││  GREEN-    ││  CUNNING   ││   SHIELD   │                 │ │
│          │   [ART]    ││   BLADE    ││  FLAME     ││   ACTION   ││   [ART]    │                 │ │
│          │  +8 TO HIT ││  +8 TO HIT ││  +8 TO HIT ││ Dash/Dis/  ││   +5 AC    │                 │ │
│          │ 1d8+5 +3d6 ││ 1d8+1d8+3d6││ 1d8+1d8+3d6││    Hide    ││ Slot·Ring  │                 │ │
│           ╲──────────╱  ╲──────────╱  └──────────┘  ╱──────────╲  ╱──────────╲                  │ │
│       (Fanned 168×230px poster cards · 160Hz tilt & halftone sheen · Click OR Drag-to-Target)   │ │
└─────────────────────────────────────────────────────────────────────────────────────────────────┴─┘
```

### B. **Split Sheet Mode (`Tab`) & Widescreen (`2560 × 1440`)**
- Pressing **`Tab`** (or clicking the **`Sheet`** toggle in the HUD) smoothly slides the crisp, independently scrollable **Swiss Reference Sheet** (`Abilities`, `Saves`, `Passives`, `All 18 Skills`, `Tools`, `Pegasus Steed`) into a clean right-hand column (`~350px` at 1280px, `~420px` at 2560px) while the Arena flexes cleanly beside it.
- On **`2560 × 1440` widescreen**, Split Sheet Mode is comfortable **by default** *and* opening any right-edge dossier (`I` Inventory, `S` Spells, `F` Features, `J` Campaign, `L` Levels, `C` Classic Sheet) docks cleanly as a crisp side column — **zero empty black caverns, zero 830px stretched mast, zero squished cards**.
- On **Phone (`≤ 820px`)**: Compact vitals strip + Center Duel Stage + horizontally swipeable Card Hand + bottom bar (`Arena · Sheet · Dossiers`).

---

## 3. Signature AAA Features That Elevate This Beyond Everything Else

### 3.1 The Living Hero Standee (100% Universal 5e Tag-Driven)
Instead of a static square icon or an oversized empty red circle, your **Hero Standee** on the left flank is a living visual read of your character's *current body and state*:
- **Base:** Uploads any custom portrait (cropped crisp inside an angled graphic frame) or renders a bold poster-grade Monogram Crest (`CV`) backed by your class/character accent.
- **Live Physical State Tells (keyed off universal 5e effects, zero Chadwick hardcoding):**
  - **Displacement / Blur / Mirror Image (`cloakOn`):** Two live drifting off-register ink plates (cobalt + vermilion) shimmer behind your Hero Standee and AC Shield — and **violently snap into crisp single-plate register** the millisecond you take damage.
  - **Flight / Hover (`Shadow-Step Boots` / `Fly`):** Crisp graphic elevation rule-lines & subtle weightless float beneath the Standee.
  - **Hidden / Invisible (`unseen`):** The entire Duel Mat drops into a cool ***Spider-Verse* halftone night wash**, your Hero Standee flips to stark **knockout outline ink**, and the audio bus gently muffles high frequencies.
  - **Concentration (`Bless`, `Wall of Force`, etc.):** A slowly rotating geometric spell-school rune ring frames the Hero Standee in Arcane Amethyst, displaying the active spell name; taking damage slams a **`CONCENTRATION CHECK · DC X`** card right onto the Center Mat.
  - **Bloodied / Low HP (`≤ 25%`):** Crimson diagonal hazard slashes frame the Arena edges with a subtle low heartbeat pulse.
  - **Death's Door (`0 HP`):** The entire Center Mat flips into stark high-contrast ink for **Death Saves** (3 Emerald Success seals · 3 Vermilion Failure seals · 1-click Save + Lucky/Favored/Stabilize triggers).

### 3.2 Two-Way Duel Stage & BG3-Style Tactile Resolution
Every turn plays like a tactile tabletop card duel, with **zero eye ping-pong**:
1. **Drag-to-Play *or* Click/Hotkey (`Q W E R...`):**
   - Grab any Attack or Spell card from your fan and drag it upward — a **curved, animated ink targeting ribbon** (*Hearthstone / Slay the Spire*) arcs from the card straight to the **Target Standee** (or snaps to the Center Mat for self-buffs/checks). Target Standee locks on with a crisp crosshair pulse and previews your live roll pool (`3d20↑ Elven Accuracy`) and Sneak Attack verdict (`+3d6 SNEAK READY`).
   - Prefer speed? Just click the card or tap `Q / W / E` — the card flies straight onto the Stage dock in `140ms`.
2. **Synchronized Dice & Magnetic Modifier Addition (BG3 Feel in Print Physics):**
   - Flat-ink polyhedral dice (`d20`, `2d20↑`, `3d20↑`, `2d20↓`) drop and tumble onto the Center Mat.
   - As the kept die locks (dropped dice printing to crisp halftone dots), the bonus chips (**`+4 DEX`**, **`+3 PROF`**, **`+1 RAPIER`**) **snap magnetically into the total** on rapid 60ms stepped beats (`11 → 15 → 18 → 19`) — **single source of truth**, so the displayed total can NEVER disagree with the dice!
   - **Fate Response Window:** If `Lucky`, `Favored by the Gods`, `Inspiration`, or `Clockwork Amulet` can affect this roll, those golden **Fate Coins** physically lift and radiate ochre rays right beside the die. Clicking `Lucky [U]` launches an extra gold die straight onto the mat, updates the total live, and flips 1 Lucky coin spent.
3. **Verdict → Damage → Riders in One Continuous Beat:**
   - Against a known AC: instant **`HIT`** / **`CRITICAL HIT`** / **`MISS`** stamp. Against unknown AC: two giant tactile plates (**`✓ HIT [Enter]`** / **`✗ MISS`**) + quick `AC [V]` field (which automatically narrows the Target's AC bracket!).
   - **`CRITICAL HIT`** triggers a 420ms ***Persona 5 × Spider-Verse* Finishing Beat**: 50ms hit-stop, angled crimson/ochre slab cut, radial speed lines, and **never blocks `Enter`** to roll crit damage immediately.
   - On Damage: Dice burst across the Target Standee with the **5e damage-type graphic slash** (jagged thunder bolt, sweeping flame, psychic spiral, razor piercing arc), damage total pops on the Target Standee (`-46!`), and any **Riders** (`Booming Blade Moved +2d8 [R]`, `Green-Flame Leap +1d8+3 [R]`) pin cleanly beside the result for 1-click triggering.
   - **Direct `FOR THE DM` Comic Caption:** Anchored right along the base of the Duel Mat — builds one crisp, copy-ready summary of the whole turn (auto-copied, 1-click `[M]`), with a **Quick Dice Popover (`🎲 [P]`)** beside it so loose `d4–d100` never sprawl across the floor.
4. **Enemy Turn (`⚔ STRIKE ME [D]`):**
   - Click the crimson button right on the Target Standee (or press `D`).
   - The Target Standee lunges forward, prompting `THEIR ROLL` + `DAMAGE` against your live drifting AC Shield.
   - The Hand automatically switches to **`◆ REACTIONS`** and **every Reaction card that changes the outcome physically surges upward with a live verdict ribbon** (`SHIELD → AC 26 · MISS!`, `UNCANNY DODGE → TAKE 7`, `ABSORB ELEMENTS → RESIST + 1d6`). Click (or drag) `Shield` onto the incoming blow to deflect it with a cobalt hexagonal shockwave!

### 3.3 Procedural Poster-Illustrated Cards (160Hz Tactile Craft)
Every card (`168 × 230px`, zero cramped 60px stamps!) feels like a real printed collectible object:
- **Layered Procedural Poster Art:** Instead of one lonely icon on a flat box, each card composes **3 print layers** strictly from universal 5e tags `(territory, delivery, damageType, school)`:
  1. *Background graphic cut* (bold diagonal wedge, radial burst, arched cathedral frame in Grimoire, or Ben-Day halftone gradient in its Territory ink),
  2. *Hero 2-plate off-register 5e sigil* bleeding boldly across the art window,
  3. *Dynamic 160Hz cursor-reactive sheen* (subtle moving halftone interference pattern in `Paper`/`Dark`, burnished gold-leaf gleam in `Grimoire`).
- **Guaranteed Typography Clarity:** Explicit `word-spacing: 0.08em` and clean line-wrapping rules — words NEVER mash together (`SERPENT SCALE ARMOR`, `BLESSING OF THE RAVEN QUEEN`, `WHEN AN ATTACK HITS YOU`).
- **Hover Lift & Inline Choices:** Hovering lifts the card `+26px`, flattens its fan angle to `0°`, tilts subtly in 3D toward the pointer (`transform` only, 160Hz silky), previews its math on the Center Mat, and reveals 1-click sub-actions directly on the card's upper lip (`Dash · Disengage · Hide` on Cunning Action; `Slot · Ring · Scroll` on Shield; `[?]` rule card trigger).
- **Clean Spent / Stowed Semantics:** Spent cards softly drop `+10px` with diagonal ink hatching and a sharp angled stamp (`USED` / `IN BAG · 1 ACT`), remaining readable and double-clickable to override with a non-blocking rule warning.
- **Smart Hand Deck Tabs (Scales Lv 1 → Lv 20):**
  - **`★ READY`** (curated combat hand: equipped weapon attacks + top ready bonus & reaction moves — always 5–7 full-size cards).
  - **`● ACTIONS`** · **`▲ BONUS`** · **`◆ REACTIONS`** · **`✦ SPELLS`** (with Lv 0–9 filter pills for full casters!) · **`🎒 BAG & ITEMS`**.

### 3.4 First-Class `Explore` and `Social` Stages (Not Afterthoughts)
Switching scenes (`[1] Combat` · `[2] Explore` · `[3] Social`) transforms the Center Arena's atmosphere and staging:
- **`[2] EXPLORE` — Field & Senses Horizon:** Target Standee transforms into a sleek **Senses & Travel Board** (giant live Passive Perception `24` / Insight `16` / Investigation `14`, Blindsight `10ft` + Darkvision `60ft` range arcs, quick Movement/Mount toggle for On Foot / Hover / Pegasus Steed). Your hand fans full-size, clean **Exploration Cards** (`Stealth +11`, `Perception +9 [Adv]`, `Investigation +4`, `Thieves' Tools +8`, `Guidance +1d4`, `Acrobatics`, `Athletics`, `Bag Gear`).
- **`[3] SOCIAL` — Intrigue & Parley Stage:** Target Standee becomes your **Persona & Disguise Dossier** (1-click `Shiftweave` 5-outfit switcher, `Masque Charm` Disguise Self trigger, Languages & Acq Inc credentials). Your hand fans full-size **Social Cards** (`Persuasion +10`, `Deception +7`, `Insight +6`, `Intimidation +4`, `Performance +4`, `Guidance`).

---

## 4. Three True Visual Skins (`Paper` · `Dark` · `Grimoire`)

All 5 Semantic Color Territories are active and distinct in every theme — **Offense (Vermilion/Crimson)**, **Defense (Cobalt/Sapphire)**, **Arcane (Amethyst/Violet)**, **Recovery (Emerald/Green)**, **Signal/Tempo (Ochre/Gold)** — with strict `≥ 4.5:1` contrast everywhere.

| Dimension | **1. Paper** *(Spider-Verse × Persona × 70s Print)* | **2. Dark** *(Nocturne Ink × Hades II)* | **3. Grimoire** *(Illuminated Tome × BG3)* |
|---|---|---|---|
| **Base & Depth** | Clean warm cream `#f2e9d5` stock (texture *only* in ink), crisp `#161412` charcoal slabs | Deep obsidian `#11100f`, layered elevated ink mats `#1c1a18` & `#272421`, sharp subtle keylines | Warm aged vellum `#efe2c4`, deep walnut-leather HUD `#211711`, stitched manuscript borders |
| **Display & Body Type** | **Archivo** ultra-bold condensed + **IBM Plex Mono** | **Archivo** crisp bone-cream `#f5edd9` + **IBM Plex Mono** | **Fraunces / EB Garamond** engraved serifs + **IBM Plex Mono** |
| **Card Framing & Seals** | Bold diagonal poster cuts, comic offset shadows, circular punched cost coins | High-chroma luminous ink plates (`#f25a32`, `#5285ff`, `#b07cff`, `#39c97e`, `#f5b82e`), radiant flat impact cuts | Double-line burnished brass borders (`#be8d2c`), ornate geometric corner notches, **wax-seal** cost medallions, gold-leaf crit bursts |
| **Night / Hidden Wash** | Indigo-charcoal halftone night screen + knockout white hero | Deep midnight velvet veil + violet rim highlight | Candlelit deep indigo-sepia shadow wash |

---

## 5. Expressive 3-Bus Reactive Audio Engine (`src/audio/`)

Replaces the basic 6-beep placeholder with a real **FMOD-inspired Web Audio engine** wired to the store's event bus (`src/ui/view/feedback.ts`), controlled by a sleek HUD **Audio Popover**:
- **3 Independent Buses:** `Master`, `SFX & Foley`, `Ambient / Stems` (Ambient defaults to `0%` / opt-in so it never collides with your Spotify).
- **10-Slot Sample Pack Loader + Rich Procedural Foley Fallback:** Ready to drop trimmed ElevenLabs `.mp3`/`.wav` clips directly into `src/audio/packs/` (`card-lift`, `card-play`, `switch-on`, `switch-off`, `dice-roll`, `mod-tick`, `stamp-hit`, `crit-impact`, `damage-slash`, `shield-block`, `rest-squeegee`) with automatic `±4%` micro-pitch variation and zero-latency pre-decoded buffers.
- **Dynamic Musical Cohesion:**
  - **BG3-style ascending modifier ticks** as `+4`, `+3`, `+1` snap into the roll total.
  - **Turn Combo Pitch Climb:** Sequential combat beats (`Arm → Attack → Hit/Crit → Damage → Rider`) climb smoothly in pitch (`+0`, `+1`, `+2`, `+4` semitones).
  - **State-Reactive Filtering & Ducking:** Smooth low-pass filter sweep when `Hidden` or `≤ 25% HP` / `0 HP`; brief `-6 dB` sidechain ducking on Crits so impacts punch clean.
  - **5e Damage-Tag Sonic Accents:** Distinct layered transients for Thunder, Fire, Psychic, Radiant, Necrotic, Cold, and Piercing.

---

## 6. Architecture, Polish Guarantees & Delivery Plan

### Non-Negotiable Quality Gates (Verified Hands-On Before Delivery)
1. **Clean Stylesheet Rewrite:** Delete the 340 KB stacked override pileup (`table.css`, `table-r1.css`, `table-r2.css`, unused `combat.css`, `stage.css`) and replace with clean modular stylesheets (`tokens.css`, `themes.css`, `arena.css`, `cards.css`, `reference.css`, `panels.css`, `print.css`).
2. **Engine & Rules Parity:** Zero regressions on all `4,790+` Vitest tests and `tsc --noEmit`. Keep Chadwick's house rules (`70 HP` Max-HD, `Shadow-Step Boots`, `76 lb / 266 lb`, existing proficiencies `N2`) intact unless Charlie explicitly toggles a switch in `Campaign → Rulings`.
3. **Every Existing Feature Preserved & Tightened:**
   - All 6 right-edge drawers (`I` Inventory w/ drag-drop, `S` Spells w/ Ring & Scrolls, `F` Features & 12-card Play Guide, `J` Campaign & 7-part Rod Tracker & Rulings, `L` Lv 1–20 Roadmap & Auto-Leveler, `C` 4-page Classic Print Sheet + live AI DM Markdown + JSON/Portable HTML export).
   - `F2` inline editing everywhere + non-blocking Rule Guardrail Warnings.
   - 4-deep nested CK3 footnote cards with `280ms` hover trigger (`OPEN_SLOW_MS = 280`).
4. **Hands-On Visual & Pointer Playthrough Verification:**
   - Play complete turns (Attack → Lucky → Hit/Crit → Damage + Sneak → Rider → Bonus → Enemy Attack → Shield Deflect → End Turn → Rest → Explore → Social → `0 HP` Death Saves → `F2` Edit) in headless Chromium and visually inspect every frame at **`1280 × 1080`**, **`1280 × 1400`**, **`2560 × 1440`**, and **`390 × 844`** across **`Paper`**, **`Dark`**, and **`Grimoire`**.
   - Package single-file offline **`Chadwick - Milestone 4.html`** (`0` console errors, `0` external network requests) and deliver straight to Google Drive + workspace.

### Clean Seam to Phase 2 (Universal Lv 1–20 AI-Native Platform)
- **Unified `ArenaPrompt` Protocol:** The exact same Center Stage slot that runs `Enemy Attacks Me`, `Concentration Save`, and `Death Saves` today is built to accept live incoming prompts from an **AI DM MCP / WebSocket Bridge** tomorrow (*"Make a DC 16 DEX Save against Dragon Breath"*).
- **100% Data-Driven Cards, Standee Tells & Audio Tags:** Adding the full 5e Compendium + Lv 1–20 Character Builder Wizard + Multi-Character Switcher in Phase 2 requires **zero UI rewrites**.
