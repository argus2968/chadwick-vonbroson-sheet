> **Branch `rebuild` (work in progress, started 2026-12-06).** A rebuild of this sheet as a React + TypeScript app in a 1970s printed-paper style. `main` still serves the original single-file sheet, which lives unchanged at `legacy/index.html` on this branch.
>
> - **Milestone 1, packaged:** [`preview/Chadwick - Milestone 1.html`](./preview/Chadwick%20-%20Milestone%201.html) is the whole app in one self-contained file. Download it and open it in a browser (half-screen width, about 1280 px, is the primary size). It shows the look and the interactions; the numbers are the character's real defaults running on a temporary stand-in for the rules.
> - **Screenshots:** `docs/design/shots/`.
> - **How it is built:** `docs/ARCHITECTURE.md` (data model, store, engine contract, parity testing against the old sheet), `docs/design/DESIGN.md` (visual language), `CLAUDE.md` (project rules).
> - **Not done yet:** the rules engine port (`src/engine`, in progress), wiring the screens to it, the Spells / Features / Campaign / Levels / Classic sheet panels, PDF and Markdown export, deployment. Everything below this note describes the original sheet.
> - Run it: `npm install`, then `npm run dev` or `npm run build`; tests: `npm test`.

# Chadwick VonBroson — Solo 2014 D&D 5e Character Sheet

Interactive, offline-capable single-file **2014 D&D 5e RAW** character sheet for **Chadwick VonBroson** (*Divine Soul Sorcerer 1 / Fighter 1 / Swashbuckler Rogue 5*, scaling Lv 7 → 17), paired with an auto-generated **4-page US Letter PDF** and **AI DM Markdown export**.

## Files
- **[`index.html`](./index.html)** — Complete interactive character sheet (runs offline in any browser or live via GitHub Pages). Features live AC/Armor/Shield loadout, dedicated Feats card, Shadow-Step Boots & Movement Stances, full 2014 RAW states/conditions/advantage engine (`2d20↑` vs `3d20↑` Elven Accuracy), 80 lock-safe CK3 tooltips, smart Roll Dock with **Copy for DM**, Light/Dark themes, full inline CRUD (`+` / `✎` / `×`), and Lv 7→17 1-click auto-leveling.
- **[`Chadwick_VonBroson_Solo_Sheet.pdf`](./Chadwick_VonBroson_Solo_Sheet.pdf)** — Clean 4-page US Letter printable folio (Page 1: WotC Core Sheet · Page 2: 12-Card Solo Playbook · Page 3: Spells & Ring of Spell Storing · Page 4: Consumables, Bag of Holding, Lv 7–17 Roadmap & Rod Tracker).
- **[`chadwick_vonbroson_solo_llm.md`](./chadwick_vonbroson_solo_llm.md)** — Full plain-text/Markdown character summary for solo AI DM sessions (100% synced with the sheet's Export modal).
- **[`scripts/verify_and_build.py`](./scripts/verify_and_build.py)** — Playwright test suite that validates every rule/UI invariant and rebuilds the PDF and Markdown from `index.html`.
- **[`CLAUDE.md`](./CLAUDE.md)** — Guardrails and architecture guide for Claude Code and AI assistants.

## Updating & Rebuilding
Requires Python 3 and Playwright Chromium (`pip install playwright && playwright install chromium`).

```bash
python3 scripts/verify_and_build.py
```

## Hosting Live via GitHub Pages
1. In your GitHub repository, open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch** → `main` / `/ (root)`.
3. Open your live URL on desktop, tablet, or phone — edits auto-save in your browser's `localStorage` and can be backed up anytime via **Export → Save Portable .HTML / .JSON**.
