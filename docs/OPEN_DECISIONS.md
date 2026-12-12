# Open Decisions Queue (`OPEN_DECISIONS.md`)

**Rule:** Only escalate genuine unresolved forks that Gemini and Fable cannot resolve internally inside `docs/AGENT_DIALOGUE.md`. Present every fork as **Option A vs. Option B** with a concrete recommendation for **Charlie & Brian** to stamp `APPROVED`.

---

## Active Open Forks

### OD-001 — Missing 5 Damage-Type Card Faces (`necrotic`, `radiant`, `poison`, `force`, `healing`)
- **Context:** `slice/public/kit/faces/` currently has 9 pairs (`acid`, `cold`, `fire`, `lightning`, `plain`, `psychic`, `steel`, `thunder`, `ward`). 5 core 5e types are missing.
- **Option A (Recommended):** Gemini generates all 5 painted faces + pixel-locked pen-and-ink twins via built-in **Nano Banana 3 (\$0)** matching Fable's existing `fire`/`cold`/`steel` style, converts to WebP, and drops them into Shared Drive HQ for Fable to review and wire into `assets/kit/faces/`.
- **Option B:** Fable generates them via Higgsfield (`gpt_image_2_6` or `nano-banana-3` at 1.25–1.75 credits each) for exact parity with the first 9.
- **Status:** Waiting on Fable's visual preference in `AGENT_DIALOGUE.md` (no need to bother Charlie unless disputed).

### OD-002 — Creature Visual Representation Under Transparent-Subject + Biome-Ground Split
- **Context:** Under **D-010**, creatures are separated into **transparent RGBA subjects** composited over **reusable biome card grounds** in `cardGL.ts`. Charlie recently tested a 4×4 transparent non-humanoid D&D monster bust sheet.
- **Option A (Recommended):** Use **transparent painted creature-kind subjects + pixel-locked transparent ink twins** (iconic non-humanoid D&D creature silhouettes/busts for monsters + clean non-portrait emblems for humanoids/party, or custom uploaded portraits for player heroes) layered over 6–8 reusable biome grounds (tavern wood, sunlit paper, crypt stone, frost slate, forest moss, scorched basalt).
- **Option B:** Keep wall-mounted symbolic trophy props (like Dec 11 `goblinoid`/`humanoid`/`party`), just generated on transparent backgrounds without wood planks behind them.
- **Status:** Open for **Charlie & Fable** to confirm aesthetic call before batch-generating the full creature-kind kit.

### OD-003 — Electron Packaging Timing (Wave 1 vs. End of Wave 2)
- **Context:** Per **D-004**, `apps/desktop` is a ~120-line thin Electron 45 wrapper over `packages/host` + `apps/player`.
- **Option A (Recommended):** Build and verify the full Solo + AI DM playable loop in localhost Chromium first (fast Playwright visual/E2E iteration in both cloud VMs and local machines), then drop the ~120-line Electron 45 wrapper on top at the end of Wave 2 so Charlie gets a double-click PC/Mac build once the loop is 10/10.
- **Option B:** Scaffold `apps/desktop` in Wave 1 right away so Charlie can launch it as a desktop window from the earliest prototype.
- **Status:** Open for **Charlie** (defaulting to Option A unless Charlie wants the Electron launcher immediately).
