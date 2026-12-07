# Handoff: Milestone 3 build in progress

Written 2026-12-06 (evening) by the lead session, just before Charlie compacted the chat. A new
context reads this first, then `CLAUDE.md`, then `docs/design/BRIEF-M3.md`.

## State at 19:35 on 2026-12-06 (newest; read this first)

- Charlie came back, reset his usage (Fable 1%, all models 6%) and set the goal "complete it".
- The Fable limit had run out mid-run: the Fable combat-zone and mast-and-rail builders failed
  and the workflow ran both again on Opus by itself. At 19:35: panels I S F done, panels J L with
  tooltips and search done, mast and rail (second run) done, combat zone (second run) and the
  Grimoire agent still working. Then come stage B integration, two proof rounds, packaging; all
  inside the same workflow run `wf_f79b1ec2-632`.
- The lead waits with `node <scratchpad>\wait.mjs` (prints each builder's summary as it reports).

## State at 18:25 on 2026-12-06

- Local checkpoint commit `4a5e9f3` holds stage A and the colour pass (not pushed;
  `origin/rebuild` is still `60717ae`). Working frames under `docs/design/shots/m3/` are ignored
  by git except `final/`.
- **Running unattended:** the workflow `chadwick-m3-rest.js`, task `w1pzorp7z`, run
  `wf_f79b1ec2-632` (journal in `...\subagents\workflows\wf_f79b1ec2-632\journal.jsonl`). It does
  stage B with the Grimoire agent alongside, then two proof rounds, then packaging. If it died,
  relaunch with the same `scriptPath` and `args` plus `resumeFromRunId: "wf_f79b1ec2-632"` (the
  args are in the launch call in the session transcript; the stage A summary in them can be
  rebuilt from this file and `docs/ADAPTER.md`).
- The colour agent's own verdict, which the stage B briefs act on: the first screen at 1280 still
  reads red first (emerald 0.7%, amethyst 1.1%, vermilion 12.2% of pixels at rest), because the
  to-hit plates are a red wall under the disc and the emerald and amethyst cards sit below the
  fold. Stage B is told to break up the wall and bring bonus-action cards and pools up.
- When the workflow reports: follow "When the workflow reports" below.

## State at 18:00 on 2026-12-06

- **Stage A is finished and checked by the lead:** `npx tsc --noEmit` clean, `npx vitest run`
  4,681 of 4,681, both builds and the from-disk smoke test pass. The play screen runs on the real
  store and engine (`src/ui/view/adapter`, `docs/ADAPTER.md`); the stand-in is gone; the layout is
  elastic (`src/styles/layout.css`); panel C, the exports and the editing kit exist. Nothing is
  committed since `60717ae`.
- **Running:** the colour agent (Fable; brief `docs/design/briefs/M3-colour.md`; frames in
  `docs/design/shots/m3/colour/`). It owns `src/styles` and `src/ui/play` until it reports.
- **Next, the moment it reports:** a local checkpoint commit, frames to Charlie, then ONE unattended
  workflow for everything that is left: `...\workflows\scripts\chadwick-m3-rest.js` (same folder
  as the other scripts). It runs stage B (`chadwick-m3-stage-b.js`) with the Grimoire agent
  alongside, then the proof rounds (`chadwick-m3-proof.js`), then a packaging agent that writes
  `preview/Chadwick - Milestone 3.html`, the frames in three themes
  (`docs/design/shots/m3/final/`) and a bullet-by-bullet check of `BRIEF-M3.md`. Launch:
  `Workflow({ scriptPath: <rest.js>, args: { stageA: <summary of stage A and the colour pass>,
  stageB: <path of stage-b.js>, proof: <path of proof.js>, maxRounds: 2 } })`.
- **Charlie is away** ("im stepping away, make sure it compeles. i wont be here to click yes and
  stuff"). Nobody can answer a permission prompt: no deleting or moving files by shell, no
  retrying a refused call. Fable agents fall back to Opus if they return nothing (his weekly Fable
  meter was at 83% at 17:18; if it runs out, the lead session itself stops until he resets, and
  the workflow carries on with Opus).
- **When the workflow reports:** check its result yourself (type check, tests, the smoke test,
  a look at a few final frames), commit, and push `rebuild` only if every bullet of the brief
  passes; otherwise fix what is open first. Then send Charlie the file and frames.

## Changes after this file was first written (same evening)

- He did not compact after all ("nvm ... all good. do the build."). He set a session goal: "do the
  build. understand my intent, be smart, have taste, impress me. i should sit down and this be a
  joy to use, playing with, edit, etc..." A stop hook holds the session until that is true.
- "skip audio for now. start with the colors... then do the rest. if you need to make more assets,
  do so. if you need to change stuff do so. no gamblers fallacy". So:
  - **Audio is on hold.** The audio track in stage A is stopped as soon as it starts (a watcher on
    the workflow journal reports its agent id). Nothing new is built for sound.
  - **Colours go first.** As soon as the layout track finishes, a colour agent (Fable) gives
    emerald, amethyst, cobalt and vermilion real territory on the real sheet and completes Paper
    and Dark with the three-way theme switch; a second agent then builds Grimoire. Frames go to
    Charlie as soon as the first agent is done. Briefs: `docs/design/briefs/`.
  - **Then the rest:** stage B (script ready:
    `...\workflows\scripts\chadwick-m3-stage-b.js`, beside the stage A script; pass a summary of
    stage A as `args.stageA`), then the proof stage.
  - Assets may be made (not portraits). "No gamblers fallacy": when an approach fails, change it.
- Never mention licences or copyright to him (see the end of this file).

## The goal, in Charlie's words

"Milestone 2's visual direction is finally on the right track, so stop doing isolated visual demos —
I need you to take this all the way to a complete, fully playable, editable, feature-complete build
in one thorough pass. Do not ship "Not built yet" placeholders or stand-in state."

- The acceptance list is `docs/design/BRIEF-M3.md`: both of his messages, word for word. Every
  bullet in it has to pass. Nothing is "done" until it has been checked against the running build.
- Finish line he set: "Verify everything end-to-end (`npm test`, `npm run typecheck`,
  `npm run build`, `npm run build:single`), update `preview/Chadwick - Milestone 3.html` (or final
  build) + fresh screenshots across `Paper`, `Dark`, and `Grimoire`, and push `rebuild` when it is
  genuinely 100% complete."
- The bigger picture (his addendum; first section of `docs/ARCHITECTURE.md`): Chadwick is the
  vertical slice of an AI-native 5e character system for any character. Finish the slice now; no
  level 1 to 20 builder yet; "zero Chadwick-only hacks that we'd have to rip out in Phase 2."
- His last instructions before compacting: "i have resets for fable and claude. JUST BUILD".

## Where the repo stands

- Branch `rebuild`. Last commit `60717ae` (Milestone 2), pushed: `origin/rebuild` = `60717ae`.
  `main` is untouched at `b1d194e` (the live GitHub Pages site still serves the old sheet).
- The working tree holds uncommitted Milestone 3 work from the stage A builders (see below).
- Milestone 2 as he approved it: `preview/Chadwick - Milestone 2.html`, frames in
  `docs/design/shots/m2/`. Its play screen ran on a stand-in controller (`src/ui/session`), which
  stage A replaces with the real store and engine.
- Tests before stage A: 4,437 of 4,494 pass; the 57 failures are all in
  `tests/unit/engine/verify-1.parity.test.ts` (the engine track is classifying each one).

## What is running: stage A

A background workflow, started with the Workflow tool. The session is re-invoked when it finishes.

- Task id `wweubwm5g`, run id `wf_0a686174-8cb`.
- Script (reuse its `COMMON` preamble for later stages):
  `C:\Users\charl\.claude\projects\C--Users-charl-Documents-Projects-chadwick-vonbroson-sheet\b8cd1ffa-9c42-48a0-9426-0c39465bed39\workflows\scripts\chadwick-m3-stage-a-wf_6cd658d4-5d3.js`
- Transcripts and `journal.jsonl` (each agent's actual return value):
  `C:\Users\charl\.claude\projects\C--Users-charl-Documents-Projects-chadwick-vonbroson-sheet\b8cd1ffa-9c42-48a0-9426-0c39465bed39\subagents\workflows\wf_0a686174-8cb`
- An earlier run (`wf_6cd658d4-5d3`, task `wf7p294vl`) was stopped after two minutes and changed
  nothing. Ignore it.
- If the run died (a usage limit, a crash): relaunch with
  `Workflow({ scriptPath: <script>, resumeFromRunId: "wf_0a686174-8cb" })`. Finished agents come
  back from cache; the work they wrote is on disk either way.

Tracks (all Opus, fresh agents with written briefs; three run at a time), each in its own files:

| Track | Builds | Owns |
|---|---|---|
| Engine 1 | `PlayController` from the real store + `derive()`; plain +1 Rapier, Silvered Dagger melee or thrown; roll mode (dis / normal / adv / Clockwork / Inspiration); Sneak Attack auto / apply / hold; dice pad; death saves; Pegasus; rests with hit dice, Dawn and Sunset; spells, Ring, scrolls; term ids for tooltips; command catalogue as data; feedback bus (`src/ui/view/feedback.ts`); the 57 parity cases; `docs/ADAPTER.md` | `src/engine`, `src/store`, `src/model`, `src/legacy`, `src/rules`, `src/ui/view`, `src/ui/session`, `tests/unit` (not `export`), `tests/oracle` |
| Engine 2 (after 1) | every edit as a command (abilities, HP, speed, AC, ranks, attacks, spells, items, feats, features, pools, coins, bio, notes); rule warnings that never block; rulings list with book pages; level preview and apply 7 to 17; campaign tracker; playbook cards as data; import, export, reset | same as engine 1 |
| Layout | no fixed 1280 × 1300 box, no CSS zoom; elastic heights; sizes 960, 1280, 1920, 2560, 820, 390; inserts pinned beside the sheet at 1900+; one column at 820 and under; contrast faults; semantic colour tokens and a first-pass `grimoire` token block; frames in `docs/design/shots/m3/layout/` | `src/ui/play`, `src/styles` (not `print.css`, `edit.css`), `src/App.tsx`, `src/ui/panels/PanelHost.tsx`, `src/ui/seams` (not `sound.ts`), `scripts/shots.mjs`, `docs/design/DESIGN.md` |
| Exports + kit | `src/export` (live DM Markdown), classic 4-page sheet (`src/ui/classic`, `src/styles/print.css`), JSON, portable single-file download, reset, `ClassicPanel.tsx`, and the inline-editing kit (`src/ui/edit`, `edit-lab.html`) | those paths, `scripts/export-check.mjs`, `tests/unit/export` |
| Audio (after exports) | reactive audio engine in `src/audio`: Master / SFX & Foley / Adaptive Music Stems buses, event table with damage-tag layers, state filters, combo pitch, sample-pack loader, better synthesized cues, `docs/AUDIO.md` | `src/audio`, `src/ui/audio`, `src/ui/seams/sound.ts`, `scripts/audio-check.mjs`, `audio-lab.html` |
| Integration (last) | joins the tracks, registers panel C, wires feedback bus to audio, runs typecheck, tests, both builds, headless checks from disk, frames in `docs/design/shots/m3/stage-a/` | any file except `src/ui/dice3d` |

The workflow returns `{ engine: { core, ops }, layout, exportsKit: { exportsKit, audio }, integration }`.
Each report lists `done`, `notDone`, `notVerified`, `needsFromOthers`; the integration report lists
`openFaults` and `visibleFaultsInFrames`.

## What the lead does when stage A reports

1. Read the integration report. An agent's report is a claim, not proof: run `npx tsc --noEmit`,
   `npx vitest run` and `node scripts/smoke-single.mjs` yourself.
2. Look at a few frames (1280 at rest, after a critical hit, 960, 390) and judge them against the
   Milestone 2 frames he approved. The elastic layout must keep the boldness of the composition.
3. Send Charlie frames with `SendUserFile` and a short plain status. He asked for screenshot
   updates along the way.
4. Make a local checkpoint commit (no push; no attribution lines) so each stage has an undo point.
5. Start stage B at once. Do not wait for him.

## Stage B (not started): the screens

Three builders in parallel, file ownership as below, then one integration agent. Charlie has usage
resets and said "JUST BUILD": put Fable (`model: 'fable'`) on the visual tracks.

- **B1 Play screen** (Fable). `BRIEF-M3` section 1 in full: the six attacks with whole-header click
  targets and a separate `[?]` rule-card trigger; to-hit plates visually separated from the disc;
  crisp damage and rider buttons; the roll-mode bar and the Sneak Attack control at the top of the
  attacks stage; the `FOR THE DM` caption, Copy `[M]` and the dice pad inside the outcome strip in
  place of the eight-key banner; follow-ups (`Enter`, `U`, `G`, `R`) in the same zone; only active
  conditions as stamps beside a `+ Condition [K]` popover. Section 5 play widgets: the death-save
  widget at 0 HP, the Pegasus card, the short-rest hit-die roller with Dawn and Sunset triggers.
  Inline editing on the mast and the reference rail with the kit (abilities, max HP, speed, AC
  modifiers, ranks, pools). A non-blocking rule-warning indicator. Effects and audio driven from
  the feedback bus. Owns `src/ui/play`, `mast.css`, `stage.css`, `side.css`.
- **B2 Panels I, S, F.** Inventory keeps drag and drop and gains add, edit, delete and coin and
  supply steppers. Spells: cantrips, 1st-level spells with Cast from slot or Ring, the Ring of
  Spell Storing (view, cast, load, rest refill), scrolls with Scribe Scroll, the War Caster
  component reference. Features and Playbook: class, subclass, racial, feats, supernatural gift
  with add, edit, delete, and the twelve playbook cards with category filters. Owns those panel
  files and their CSS.
- **B3 Panels J, L, tooltips, search.** Campaign and Rulings: the seven-segment tri-state tracker,
  Acq Inc role and HQ, character details, backstory, session notes, and the rulings / house-rule
  switches (default = the old behaviour; he flips them himself; N2 and T6 stay as they are).
  Levels: roadmap 7 to 17 with preview and one-click apply. `PanelHost` with no stubs. Tooltips:
  open delay 280 ms, every term id from the adapter resolves to a card, nested four deep and
  lockable, with a coverage test. Search covers the new records. Owns `PanelHost.tsx`,
  `src/ui/tooltips`, `src/ui/primitives/Tooltip.tsx`, `src/ui/search`, the two panel files.
- **Integration**: as in stage A, plus a pass over every `needsFromOthers`.

## Stage C (not started): colour, themes, proof

- **C1 Colour and themes** (Fable). `BRIEF-M3` section 3: emerald for healing, temp HP, Second
  Wind, potions, restoration, success; amethyst for sorcerer and planar magic, the Ring, the Raven
  Queen teleport, psychic, concentration, attunement; cobalt for defence; vermilion for offence and
  danger. Three complete themes in the switcher: Paper, Dark, Grimoire (aged vellum, dragon
  crimson, forest emerald, amethyst, antique brass, a bundled display serif, engraved rule
  framing; a real tabletop-book feel). State his direction to the agent as intent and strong
  defaults, never as absolute limits.
- **C2 Proof.** Go through `BRIEF-M3` bullet by bullet against the running build, headless: each
  bullet gets pass or fail with evidence. Separate checks for the `CLAUDE.md` rule 4 mechanics, the
  six sizes, the three themes, print = 4 US Letter pages, the exports, undo and redo, reload.
  Fix agents for every failure, then check again until a round finds nothing.
- **Finish.** `npm test`, `npm run typecheck`, `npm run build`, `npm run build:single`; copy
  `dist-single/index.html` to `preview/Chadwick - Milestone 3.html`; smoke-test that file from
  disk; frames in the three themes into `docs/design/shots/m3/`; update `DESIGN.md`, the state
  paragraph of `ARCHITECTURE.md` and `RULES-REVIEW.md`; commit; push with
  `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin rebuild`;
  send him the file and the frames. Then update this file and the project entry in his global
  `CLAUDE.md`.
- `src/ui/session` (the stand-in) is left unused by stage A. Remove it only once nothing imports
  it. A Delete Guard hook asks him before destructive commands; `src/ui/dice3d` is on hold and is
  never deleted or moved.

## Known weak spots carried over from Milestone 2

Explore and Social scenes have less going on than Combat; card text is the old sheet's wording;
the miss, disarm and condition-off effects are thin; arm and cloak-snap read small on a small
control; nobody has listened to the sound.

## How to work with Charlie on this (things he said today)

- Build, do not ask. Answer him first in a real message, then work in the background. Never run
  more than about ten minutes with only status lines. Yes/no questions get the word first.
- Plain words, short, exact numbers. No metaphors.
- Never open a browser window or an app on his PC (he games on it): headless only. Tell him the
  file is ready and let him open it.
- Anything he sees opens on his real character. Sample data is for tests.
- His art direction is intent, not law. Twice today the lead turned it into absolute rules and he
  corrected it. Calm and restrained describe legibility, never the level of ambition.
- Never raise licences, copyright or the SRD. He owns the books; the tool is for his own play. Do
  not limit or gate content on those grounds, in code, docs or briefs.
- Usage: he has resets. Do not hold back or explain model choices on account of the meter.
- Agents: fresh agents with a written brief, never forks of this long chat; file ownership per
  track; a report is a claim until checked.
- Rules: nothing on `docs/RULES-REVIEW.md` is applied by default; N2 (his proficiencies) and T6
  (gear weight, 76 lb) stay; the switches are his to flip in the Rules panel.
- Commits are credited to argus2968 with no AI attribution. Push only `rebuild`, and only when the
  whole list passes. `main` is not touched.
- Never suggest hiring someone or blame the tool. If a result is bad, change the approach.
