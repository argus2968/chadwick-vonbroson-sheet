# Master Art Direction & Implementation Plan — One Artstyle, Four Themes

> **Why this revision matters:** The previous draft made the classic mistake of splitting **Artstyle** across **Themes** — treating *Paper* as "Spider-Verse," *Dark* as "Hades II," *Grimoire* as "Hades I / Art Deco," and *Vellum* as "Mucha." That forces the underlying architecture to stay a neutral, timid CSS skeleton so four unrelated styles can be pasted on top — which is the exact root cause of mean regression.
>
> **Real studios never do that.** *Hades* has **one** unmistakable artstyle (hand-inked Mignola chiaroscuro, sculpted asymmetric frames, acidic rim lights, bold graphic presence), and Tartarus / House of Hades / Crossroads / Olympians are **themes** inside it. *Arcane* has **one** artstyle (visible painterly brushwork + hard-edge final strokes + 2D painted FX over sculpted angular forms), and Piltover vs. Zaun are **themes** inside it. *Spider-Verse* has **one** artstyle (flat color-blocked planes + visible variable-radius halftone shading + ink hatching + plate offsets + stepped beats), and Brooklyn / Noir / Gwen's world are **themes** inside it.
>
> We build **ONE singular, unmistakable Artstyle** across the entire application — and our **Themes** are color worlds, lighting temperatures, typography flavors, and ornamental accents living *inside* that single artstyle.

---

## 1. THE ARTSTYLE (Permanent Across Every Screen & Every Theme)

Someone glancing at **any** screenshot — Arena, 3D Dice roll, Incoming Clash, Card Hand, Hero Vault, Multiclass Forge, or Settings, in **any** theme — must recognize our visual DNA in half a second:

### A. Spatial Architecture & Silhouette (*Hades × Persona 5 × Swiss / Constructivist*)
1. **Zero Polite `1px` CSS Rectangles on Hero Surfaces:** Every major container (Duel Stage, Verdict Plaque, Hero Standee, Encounter Target, Action Cards, Hero Vault & Settings overlays) has a **sculpted silhouette** — subtle tapered trapezoids, crisp oblique corner cuts, thick hand-inked outer contours, and stepped recessed bevels.
2. **Asymmetric Breaking-the-Frame Anchors:** Nameplates, title crowns, corner filigree/brackets, and the **Hero Standee bust** physically cross over container borders (the exact graphic move that makes Zagreus's and Hecate's frames in *Hades I/II* feel forged rather than laid out in CSS).
3. **Violent Scale Contrast on a Calm Swiss Skeleton:**
   - **Swiss Modernist grid owns all variable 5e data** — saves, skills, attack math, spell slots, Forge/Settings form rows stay flush-left, tabular, glare-free, and effortless to read for 4-hour sessions (`≥ 4.5:1` contrast guaranteed).
   - **Constructivist / Persona mass owns the hierarchy** — oversized poster-scale vitals (`HP 70/70`, `AC 21`, `+8 INIT`, `VERDICT TOTAL`), bold directional accent wedges guiding the eye, and **one unified Command Mast** instead of two stacked web-app navbars.
4. **Monumental Character Presence:** Undo the `72px` portrait crush (`milestone6-aaa.css:289`). The Hero Standee commands **`168–204px` vertical bust framing** on desktop with an overlapping asymmetric nameplate and real state reactivity.

### B. Surface, Light & Shadow Craft (*Spider-Verse × Hades × Arcane*)
1. **Banish Smooth Digital Blurs, Vignette Fog & CGI Plastic:** No muddy radial spotlights, no Blinn-Phong glossy metallic shaders, no `exp(-across²)` Gaussian laser tubes, no soft bokeh sparkles, no invisible 3% dot wallpaper.
2. **Visible Physical Shading Mechanics (Everywhere):**
   - **Variable-radius Ben-Day halftone dots** (`Spider-Verse Thresher`) — bold, clearly readable dots that actually scale from chunky ink circles down to pinpricks as light fades into shadow.
   - **Directional thick-to-thin pen/burin ink hatching** (`Spider-Verse Hatcher` × `Hades`) — breaking shadow transitions with real drawn line weight.
   - **Pure pitch-black Mignola chiaroscuro shadow masses** carved hard against **flat, unapologetic color-blocked planes** (*Spider-Noir / Fred Taylor / Hades*).
   - **Visible painterly/print grain & unforgiving hard-edge strokes** (*Arcane*) + **white/ink cutout rims & hard solid offset shadows** lifting foreground focal elements clean off the ground.
   - **Sharp acidic / luminous directional rim highlights** (*Hades II / Arcane*) kissing dark sculpted silhouettes on hover, focus, and active buffs.

### C. Stylized 3D & 2D-Over-3D WebGL2 Pipeline (*Spider-Verse × Arcane × Hades*)
1. **Stylized NPR 3D Polyhedral Dice ([`diceRenderer.ts`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/gpu/diceRenderer.ts)):**
   - **Quantized 3-step cel/painted lighting bands** (lit face / crisp mid-tone / deep chiaroscuro shadow facet).
   - **Screen-space variable Ben-Day halftone dots + fine ink hatching** rendered directly across shaded dice facets.
   - **Thick hand-inked dark silhouette edge pass + sharp directional acidic rim highlight** along grazing edges.
   - **2-plate chromatic/offset motion smear & stepped "on-twos" micro-cadence** during peak tumble velocity, snapping razor-crisp on landing.
2. **Living Graphic Stage Shader ([`ArenaMatCanvas.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/gpu/ArenaMatCanvas.tsx)):**
   - Replaces the uniform wireframe astrolabe + soft spotlight with **bold architectural flat color-block planes + real GLSL variable-radius rotated (`45°`) Ben-Day halftone light cones + subtle painterly surface grain & engraved geometric sightlines** reacting dynamically to cursor energy, `Advantage`, `Hidden`, `Concentration`, and `Bloodied`.
3. **2D Hand-Inked / Painted Combat VFX ([`GpuFxStage.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/gpu/GpuFxStage.tsx)):**
   - Replaces Gaussian plasma tubes with **hard-edged 2D painted/inked weapon slashes & jagged comic/arcane lightning bolts backed by solid pitch-black offset cast shadows** + dry-brush feathered tails.
   - Replaces soft rings with **chunky expanding variable-dot Ben-Day halftone shockwaves** and **Hades hexagonal light bursts** (Abjuration/Shield).
   - Replaces round glowing bokeh dots with **chalky *Arcane* paint flecks, sharp tapered ink splatters, comic starburst shards, and flat metallic chips**.
4. **State-Reactive Ink Portrait Shader ([`ReactivePortrait.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/gpu/ReactivePortrait.tsx)):**
   - `Cloak ON`: Crisp **2-plate `ChromaShifter` print-plate misregistration** (replacing blurry sine wobble).
   - `Hidden / Unseen`: **Stark pitch-black chiaroscuro + visible tapering halftone edge veil + sharp rim catchlight**.
   - `Concentration`: **Hexagonal rune halo + acidic directional silhouette rim**.
   - `Bloodied / 0 HP`: **Deep Mignola ink contrast + crimson diagonal ink slashes**.

### D. Collectible Card Art Plates ([`CardArtwork.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/CardArtwork.tsx))
- Keep M6's crisp, fast-scanning Swiss tabular bottom half (`+8 TO HIT`, `1d8+5`, `+3d6`) intact.
- Rebuild all 25 universal 5e motifs in the upper art window into **high-contrast inked print plates**: bold diagonal flat color-blocking + **visible variable-dot halftone / hatch shadow gradient** + **stark pitch-black Mignola shadow silhouette** + **cutout rim & sharp acidic highlight** lifting each emblem off the card like a real collectible print.

---

## 2. THE THEMES (Palettes, Moods & Motifs Inside That Single Artstyle)

Every theme renders through **the exact same artstyle above** (same sculpted silhouette grammar, same visible print dots + ink hatching + chiaroscuro + acidic rim light, same inked NPR 3D dice, same 2D painted/inked VFX, same monumental Hero Standee). Switching theme swaps the **world palette, lighting mood, typography voice, and corner motif flavor**:

| Theme | Palette & Lighting Mood | Typography Flavor | Ornamental Accent Flavor |
| :--- | :--- | :--- | :--- |
| **`Paper`** *(Daylight Press)* | Warm unbleached cream rag (`#f0e6d0`), stark charcoal ink (`#141210`), bold burnt vermilion, cobalt, acid ochre, emerald & amethyst. High-contrast daylight print. | `Archivo` heavy grotesque + `IBM Plex Mono` | Constructivist angled wedges, print registration ticks, hard black offset shadows. |
| **`Dark`** *(Nocturne Chiaroscuro)* | Pitch-black ink shadows (`#070a12`) + deep midnight indigo-obsidian (`#0e1422` — killing muddy grey-brown!), electric cyan/jade/crimson/amethyst luminous inks & tapering cyan-indigo halftone dots. | `Archivo` crisp bone-cream + `IBM Plex Mono` | Curved pewter crescent & geometric corner filigree, jade/cyan moonstone nodes, sharp acidic rim highlights. |
| **`Grimoire`** *(Forged Gold & Stone)* | Deep forged-iron outer chrome framing **luminous warm alabaster-stone plaques** (`#ede4d0`, like Zagreus's text plate — killing dark-brown espresso SaaS!), chased flat brass bevels, dragon crimson, lapis, forest emerald & amethyst. | `EB Garamond` carved small caps + `Archivo` / `IBM Plex Mono` tabular data | Stepped forged-brass Art Deco bevels, sculpted crimson laurel & spear-pin nameplate crown, wax seals. |
| **`Vellum`** *(Illuminated Daylight Folio)* | Airy alabaster parchment (`#f5efe0`), deep lapis, dragon crimson, forest emerald, antique burnished gold — calm daylight counterpart to Grimoire. | `EB Garamond` small caps + `Archivo` / `IBM Plex Mono` tabular data | Flowing Art Nouveau / Alphonse Mucha botanical corner curves, double-ruled folio borders, wax medallions. |

---

## 3. Concrete 5-Phase Execution Plan

1. **Phase 1 — Unified Sculpted Frame Library & Palette Reset:**
   - Author `src/ui/arena/SculptedFrames.tsx` (hand-crafted inline SVG tapered/notched frame geometry, breaking-the-frame nameplate crowns, and 4-theme corner motifs; zero external network assets).
   - Re-tune [`src/styles/tokens.css`](file:///home/antigravity/chadwick-vonbroson-sheet/src/styles/tokens.css) (`Dark` → midnight ink-obsidian + acidic rim/dot tokens; `Grimoire` → forged ink outer chrome + warm stone reading plaques + chased brass; `Paper` → sharper print-dot & ink contrast) and pass `territory-check.mjs` **4/4**.
   - Consolidate conflicting CSS overrides from `milestone6-aaa.css` & `aaa-craft.css` into a single disciplined art-direction layer (`src/styles/art-direction.css`).
2. **Phase 2 — Spatial Architecture, Scale Contrast & Hero Standee:**
   - Merge [`ArenaHud.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/ArenaHud.tsx) + [`CodexNav.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/CodexNav.tsx) into one cohesive graphic Command Mast (reclaiming ~40px vertical height) with poster-scale `HP`, `AC`, and `INIT`.
   - Restore [`HeroStandee.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/HeroStandee.tsx) to **`168–204px` vertical bust framing** with an asymmetric breaking-the-frame Hero Nameplate, streamline the lower left flank (contextual hover provenance instead of a permanently empty 40px box), and upgrade [`ReactivePortrait.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/gpu/ReactivePortrait.tsx) to crisp `ChromaShifter` + halftone/chiaroscuro state shaders.
3. **Phase 3 — Stylized NPR WebGL2 Shaders (Mat, Dice, Combat VFX):**
   - Rewrite [`ArenaMatCanvas.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/gpu/ArenaMatCanvas.tsx) around visible variable-radius rotated Ben-Day halftone lighting, architectural flat color-blocking, directional ink/burin hatching, and painterly grain (driven by theme tokens, same artstyle across all 4 themes!).
   - Rewrite [`diceRenderer.ts`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/gpu/diceRenderer.ts) into a quantized 3-step cel/painted + screen-space halftone/hatch + thick ink-outlined + acidic-rim 3D shader with 2-plate tumble trails.
   - Rewrite [`GpuFxStage.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/gpu/GpuFxStage.tsx) into hard-edged 2D painted/inked slashes & cast-shadow jagged bolts, variable-dot halftone shockwaves, Hades hex bursts, and chalky ink/paint flecks.
4. **Phase 4 — Collectible Inked Card Plates & Sculpted Verdict Stage:**
   - Rebuild [`CardArtwork.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/CardArtwork.tsx) & [`cards.css`](file:///home/antigravity/chadwick-vonbroson-sheet/src/styles/cards.css) for high-contrast Mignola ink + visible halftone/hatch + cutout-rim + acidic-highlight art plates while preserving razor-clean lower 5e math.
   - Mount the Center Verdict & Incoming Clash ([`DuelArena.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/DuelArena.tsx)) inside our authored sculpted plaque with asymmetric breaking-the-frame headers and stepped verdict stamps.
5. **Phase 5 — Unified Artstyle Across Hero Vault, Forge, Settings & Visual Proof:**
   - Re-skin [`HeroesVaultModal.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/HeroesVaultModal.tsx), [`SettingsModal.tsx`](file:///home/antigravity/chadwick-vonbroson-sheet/src/ui/arena/SettingsModal.tsx), and [`aaa-vault-settings.css`](file:///home/antigravity/chadwick-vonbroson-sheet/src/styles/aaa-vault-settings.css) using the exact same sculpted overlay shell, asymmetric breaking-the-frame banner, visible halftone/hatch header accents, and bold scale contrast (keeping every input calm and effortless).
   - Full verification: `tsc --noEmit`, `npm run build` (`dist/portable.html`), `territory-check.mjs` (4/4), Vitest (0 regressions), and a full Playwright visual audit across all 4 themes + combat beats + Vault + Forge + Settings + mobile `390×844`, side-by-side against our reference frames before updating Google Drive.

---

## 4. Two Quick Decisions Before Executing

1. **Default opening theme:** Should the sheet open on **`Dark`** (midnight indigo-obsidian + acidic cyan/jade/crimson rim + tapering halftone dots), **`Paper`** (warm cream daylight press + charcoal slabs + vermilion), or **`Grimoire`** (forged iron + warm alabaster stone plaques + chased brass)?
2. **Any artstyle boundary to tune before I start?** (For example: love the balance of *visible print dots + ink hatching + sculpted asymmetric frames + acidic rim highlights + inked cel 3D dice + calm Swiss stat rows*, or want any single element pushed harder or dialed back?)
