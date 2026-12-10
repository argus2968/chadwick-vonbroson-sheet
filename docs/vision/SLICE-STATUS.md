# Vertical slice: where it stands

Saved 10 Dec 2026, mid-build. Read `docs/vision/START-HERE.md` first.

## Direction (from Charlie, 10 Dec)

- Stop focusing on characters. Focus on the UI, the animation and everything else.
- No more character or card art. Use what exists. A plain ink shadow is the default figure.
- Painting everything in D&D is impossible. One fight took about 55 pictures and 95 credits.
- The female elf uses Charlie's own reference sheet (the Melanie look).
- Phone is skipped for now. Desktop only.

## What is done

- **Rules layer on the real engine** (`src/game/`). It drives one fight through `@chadwick/core`:
  turns, attacks, Sneak Attack, Lucky, reactions (Shield, Uncanny Dodge), foes and allies acting,
  zones, undo. Forty test fights ran start to finish: `npx tsx scripts/sim.ts 40`.
- **Dice modelled in Blender** (`public/dice/*.json`, script in `tools/make_dice.py`).
- **Art packed for the web** (`public/art/`): 2 places, 6 figures with poses, 24 card pictures.
- **Stage renderer written but never run** (`src/stage/Stage.ts`, `shaders.ts`). Expect bugs.

## What is not started

- `src/stage/Dice.ts` (the 3D dice on screen)
- The director that turns game events into motion and sound
- Sound
- The whole Svelte UI: table, hand, targeting, sheet, log, menus
- Publishing a page Charlie can open

## To run it

1. `npm install`
2. Copy the repo's `packages/core/src` to `slice/engine-core` (the build aliases `@chadwick/core` to it).
3. `npx tsx scripts/sim.ts 5 -v` plays five fights in the terminal.

## Encounter changes worth knowing

The fight is the engine's Tavern Ambush demo with changes made in `src/game/setup.ts`:
Chadwick replaces the demo rogue, the captain is renamed Harker Brass, the hidden fourth foe is left out,
and two foes have a higher attack bonus so a level-7 hero with AC 21 can be hit.
