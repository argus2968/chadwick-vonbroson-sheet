# Handoff: Milestone 3 build in progress

Written 2026-12-06 (evening) by the lead session, just before Charlie compacted the chat. A new
context reads this first, then `CLAUDE.md`, then `docs/design/BRIEF-M3.md`.

## STATUS at 06:50 on 2026-12-07 (newest): STOPPED by Charlie

Charlie woke and said "morning. ok. stop. save. commit, and push to github". The overnight loop
(`w9sqdbzjc`, run `wf_3de062a3-e98`) was stopped and everything was committed and pushed:
`origin/rebuild` = `4837a17`. Nothing is running. Wait for his word before starting anything.

- **Last build the lead played by pointer:** commit `dd639d8` (round 1), built 04:51. One full
  turn from the file on disk is 6 clicks, 0 keys, no console errors; 4,790 tests passed.
- **Commit `4837a17` is NOT verified.** The round 2 builder was stopped about 70 minutes into 48
  findings (card faces in `Card.tsx`, stage beats and Hit/Miss verdicts in `Event.tsx` and
  `verdict.ts`, new `src/styles/table-r2.css`, `docs/RULES-REVIEW.md` notes, check scripts). It
  had not reported. Before building on it: `npx tsc --noEmit`, `npx vitest run`,
  `npm run build:single`, `node scripts/smoke-single.mjs`, then a pointer play-through
  (`TABLE_URL=file:///.../dist-single/index.html node scripts/checks/table/r1-turn.mjs --out x`).
- **`preview/` files are older than the table's round 1** (the packaging step never ran).
- **Round 2 critics' findings (the list the builder was working from)** are in the run's journal:
  `node <scratchpad>/crit.mjs wf_3de062a3-e98 "round 2 critic: eye"` (also `hands`, `referee`);
  frames under `docs/design/shots/m3/table-review/`. Verdicts: referee "the rules engine mostly
  holds"; art director "It is not at the bar yet" (0 blockers, 15 majors: empty stage at rest,
  18 of 22 cards too small, no impact when a card lands, no verdict beat on Hit/Miss, turn change
  is a cut, spent cards are grey slabs, Dark is flat); pointer critic "the core loop now plays as
  a game and the Lucky complaint is fixed, but it is not ready for him to wake up to" (blockers:
  Lucky on an attack from Hidden drops Sneak Attack; the empty Off hand slot is a dead click).
- **Open rules point for Charlie (hard rule 5):** M3-Z2 (no death saves after three marks) and
  M3-Z3 (massive damage) are applied on the table without a switch; engine switches
  `luckyFavoredForgetAdvantage` and `healingKeepsDeathSavePips` were not listed on
  `docs/RULES-REVIEW.md` when the referee looked. Check what the stopped builder did there.

## STATUS at 01:55 on 2026-12-07

- The table's first pass is built, checked by the lead (type check clean, 4,787 tests, smoke
  test passes) and committed locally as `c33519d` (not pushed; `origin/rebuild` = `0b7847a`).
  Code in `src/ui/table`; frames in `docs/design/shots/m3/table/`; file
  `preview/Chadwick - Table.html`. The logic is right (play a card, roll on the stage, Lucky
  offered on the roll, Hit or Miss, one line per turn, every thing opens a slip); the look is a
  rough first pass.
- **Running: the overnight loop**, workflow task `w9sqdbzjc`, run `wf_3de062a3-e98` (relaunched at 03:10 with a shorter build step; the first launch spent an hour rewriting old check scripts)
  (`chadwick-m3-table-loop.js`, 3 rounds: build, three critics, one builder; then packaging).
  Journal: `...\subagents\workflows\wf_6890d02c-8cf\journal.jsonl`. Steps 4 and 5 of the plan
  below are what is left for the lead: watch for stalls, then check, commit, push and write
  Charlie the morning note. He asked for frequent build-log updates with frames along the way
  ("pretend im a youtuber ... 'along the way of the build'"): post one whenever a round reports.

## OVERNIGHT PLAN, written about 00:45 on 2026-12-07 (read this, then THE PIVOT)

Charlie has gone to bed. His last words: "k. save and push to repo. then think good and hard at
how you want to do this. then BUILD."; "and of course, BG3 lol"; "like i cant even figure out how
to not use the cloak or not... much less actually take it off"; "the cloak thing was just an
example - in indicator of the larger problem. dont get myopic."; "also... way more visual polish
is needed"; "im hoping youll say something in chat before i go to bed, so i understand you
understand, then i wake up tomorrow and its so fucking glorious i cry tears of joy". The lead
answered him in chat (the table; everything he sees is a thing he can act on; polish judged every
round) and promised: a file to open in the morning and a short honest note (what a turn is now,
what is done, what is not; "if it isn't glorious I'll say so before you find out").

Done: pushed. `origin/rebuild` = `0b7847a` (stages A and B, colour, Grimoire, round 1 fixes, docs).

Running: ONE table builder (Agent tool, Fable, agent id `af4d3b842e2b8d315`; reachable with
SendMessage; brief `docs/design/briefs/M3-table.md` plus two messages with the lines above).
Frames will be in `docs/design/shots/m3/table/`; it copies its build to
`preview/Chadwick - Table.html`.

When it reports (a task notification), the lead:
1. Checks it: `npx tsc --noEmit`, `npx vitest run`, `node scripts/smoke-single.mjs`, and plays it
   by POINTER with a script like the scratchpad `play.mjs` (click a card, click Lucky, click a
   worn item), looking at two or three frames. Judge it the way Charlie clicks, not by key count.
2. Commits locally.
3. Launches the overnight loop:
   `Workflow({ scriptPath: "...\\workflows\\scripts\\chadwick-m3-table-loop.js", args: { rounds: 3,
   state: "<the builder's own report: what a turn is, what is not built, where it still feels
   like a form>" } })`. Each round: build and checks (Opus), three critics in parallel (his hands
   by pointer, an art director, a referee), one builder that fixes and polishes (Fable); then a
   packaging agent writes `preview/Chadwick - Milestone 3.html`, `preview/Chadwick - Table.html`,
   the final frames and the state section of this file.
4. Watches for stalls: every ten minutes, if an agent's transcript (in
   `...\subagents\workflows\<run id>\agent-<id>.jsonl`) has had no write for about 11 minutes,
   stop that agent with TaskStop; the script runs it again by itself.
5. When the loop reports: check the result the same way as step 1, commit, push `rebuild`, and
   write Charlie the morning note with `SendUserFile` (the file and three or four frames).
   Be exact about what is not done.

Do not go back to polishing the old combat zone or to the old proof workflow before he has seen
the table.

## THE PIVOT, about 00:10 on 2026-12-07 (it overrides the plans below)

Charlie used the in-progress build and said, word for word:

- "k, you do that." (to: finish by playing it, then the live DM link as the next milestone) "also,
  i think its important to understand the mechanics and how that can transalte to a good player
  experince... like... stuff being equipped? umm, flow of interaction, clicks, distants, visual
  intuitiveness and design. stuff like that. but... dont limit yourself to just that, and also
  dont forgot the larger longer project either, just laying that out. im interested in knowing
  how you can really take this beyond what has been done in this space before. talk and chat,
  and keep working"
- "k i gotta say it... it feel disconjoined and clunky... its feels like a website from 2010....
  it doesnt feel like the bar i set for you.. i mean shit, i click the luck (1/3) and it
  basically does thing when i make an attack role. There is SO MUCH manual palyer work that needs
  to be done just to get it to work.... and none of it really flows or looks good. im now
  immersed intot he experince like i would be with a game like.. idk the ones i gave earlier.
  hell, even a game like Hearthstone" (he means: clicking Lucky does nothing; he is not immersed).

The lead's reading and answer to him (the lead's, not his): the play screen is a control panel
(the player operates the rules); a game runs the rules and the player makes choices. So the play
area is being rebuilt as a table: the character is a hand of cards (attacks, spells, bonus
actions, reactions, items) paid for with the action, bonus and reaction tokens; equipment decides
the hand; every roll is an event on the table with the things that can change it lighting up
(click the Lucky token and that die rerolls); the sheet asks instead of being configured; one
paste per turn; the reference sheet sits behind it. Baldur's Gate 3's roll screen and hotbar and
Hearthstone's feel are the references, in the ink-print style. Engine, commands, tests, panels,
editing, exports, themes, marks and effects all stay.

What is happening: the polish fixer was stopped. ONE builder (Agent tool, Fable) builds the table
from `docs/design/briefs/M3-table.md`. When it reports, the lead plays it, sends Charlie the file,
and talks with him before anything else is built. The proof workflow and the push wait until the
table feels right to him. Do not polish the old combat zone ("no gamblers fallacy").

## Where the conversation stands at about 23:30 on 2026-12-06

- Charlie looked at the in-progress file, then asked: "can you take a moment of reflection here,
  and let me know how you think its going, honestly, and what is left, and more importantly,
  where you think it should go? be ambitious".
- The lead's answer, in short: the base is real (engine, commands, tests, panels, themes) but it
  is not yet "sit down and it's a joy"; the lead had not played the build himself and ran
  parallel builders with nobody owning the first screen as one composition. Proposal: (1) finish
  the slice by playing it (the lead uses it, one builder at a time on the first screen; target:
  a full exchange in half the key presses and half the eye travel of the old sheet, measured by
  a scripted playthrough; a fresh review round with zero blockers); (2) make the live two-way AI
  DM link the next milestone (a local bridge, the DM sends requests such as "DEX save, DC 15"
  that appear on the sheet as a card and go back by themselves); (3) the sheet stages itself by
  what is happening (your turn, an incoming attack, 0 hit points).
- About 23:50: the lead played the build headless (script `play.mjs` in the scratchpad; frames
  in `docs/design/shots/m3/lead/`). A full exchange is four keys (A, Q, Enter, M), one paired DM
  line, 0 px of row shift, the whole turn on one screen; the death-save widget takes over at 0.
  Faults seen: a label overlap in the roll-mode bar, 207 controls on the first screen, some text
  near 6.5 px. One background fixer (Agent tool, Fable) is finishing the 43 play-screen findings
  plus those three; frames will be in `docs/design/shots/m3/play-fix/`. No fleet is running.
  When it reports: check it (type check, tests, smoke, a look at the frames), commit locally,
  then run `chadwick-m3-finish.js` (proof rounds and packaging) unless Charlie has said
  otherwise by then.
- The lead asked: "Do you want me to finish step 1 that way now and make the live DM link the
  next milestone?" **No answer yet.** His goal hook still says "complete it"; his last explicit
  instruction about the builders was "pause". Until he answers: no builder fleet; the lead plays
  the build himself headless and notes what gets in the way (that is needed either way).

## State at about 22:50 on 2026-12-06

- **Paused by Charlie** ("hey can i check it out. pasue", "NOW"). The workflow `w1pzorp7z` was
  stopped. He has the in-progress file `preview/Chadwick - Milestone 3.html` (built from the
  paused state; type check clean, from-disk smoke test passes). Do not restart builders until he
  says continue; act on whatever he reports first.
- Local commits, none pushed (`origin/rebuild` is still `60717ae`): `4a5e9f3` stage A and colour,
  `f7478d5` stage B, `e8440c2` Grimoire and the first proof round's fixes.
- Done: stage A, colour, stage B (all four tracks, integrated: 4,719 tests, four behaviour suites),
  Grimoire, proof round 1 reviews (six reviewers: 14+ blockers, 43+ majors), and the round 1
  fixes for panels, engine and styles. **Not done:** the play-screen fixes (43 findings, 4
  blockers; the fixer was partway through; the list is saved beside the workflow scripts as
  `play-findings-round1.json`), the second proof round, packaging, the push.
- **To finish:** do NOT resume run `wf_f79b1ec2-632` (its failed Fable builders would run again
  over finished work). Launch `...\workflows\scripts\chadwick-m3-finish.js` instead:
  `Workflow({ scriptPath: <finish.js>, args: { proof: <path of chadwick-m3-proof.js>,
  maxRounds: 2, state: <what is built, plus the play findings list, plus what Charlie said after
  looking> } })`. It runs the proof rounds (build, six reviewers, fixers) and then the packaging
  agent. Then check the result, commit, and push `rebuild` only if every bullet passes.
- A builder can freeze on one shell command (the Grimoire agent did for 46 minutes): if a
  builder's transcript has no write for more than about 11 minutes, stop that agent with
  TaskStop and let the workflow's second run take over.

## State at 19:35 on 2026-12-06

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
