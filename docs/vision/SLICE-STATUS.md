# Player screen slice: where it stands

Saved 10 Dec 2026. Playable link (private to Charlie): https://claude.ai/artifact/QyyMbxzK6DM8WYpQxmCQZq

## What it is

One fight (the Gilded Anchor tavern), seen from one player's seat, on desktop. The real rules engine
(`@chadwick/core`, copied untouched into `engine-core/`) decides everything. The screen only reads it.

## What works (checked by driving the real page)

- Title screen. The tavern paints in from an engraving. Initiative is rolled with 3D dice.
- Your turn: the stage pushes in, the table rises, a fanned hand of cards (Ready, Attacks, Spells, Bonus,
  Reactions, Items, Moves). Click a card to lift it, or drag it onto a target.
- Targeting: odds, advantage and why, Sneak Attack and why, "you step in first", what the foe can still do.
- The strike: lunge, 3D d20 that lands on the engine's number, hit flash (the figure is line art on paper
  for a heartbeat), damage dice, the number, a trace left on the figure.
- Every damage type has its own response (cut, thrust, blunt shock, fire, lightning, thunder, ice crystals,
  acid holes, poison stain, necrotic veins, radiant burst, psychic split, force rings).
- Reaction window: time holds, a torn strip offers Shield, Uncanny Dodge, Absorb Elements, an ally's
  Protection, or "take the hit", with a burning fuse.
- "Turn a miss": Lucky or Favored by the Gods offered when a roll misses.
- Watching: the stage goes wide, the table drops low and shows your armed reactions.
- Zones: fly up to the balcony and the shot cuts there; the floor fight carries on in a torn scrap pinned
  to the corner. Things you cannot see are a shadow until revealed.
- Undo, death (torn from the page, a pale shape stays), down and death saves, the win card with numbers.
- Full sheet (5 tabs) pulls up over the stage. Quick rolls from the table. Log, party and menu panels.
- "Say what you do": type anything; a stand-in picks a fitting check and narrates (no AI DM is connected).
- Ink mode (menu): every figure becomes a four-tone block print. This is what a creature with no painting
  looks like. Every effect works the same on it.
- Sound: 63 sounds made in code. Levels were set by measurement (`scripts/sound.cjs`), not by ear.

## Checks run

- `npx tsx scripts/sim.ts 20`: 20 of 20 fights finish, no errors.
- `npx svelte-check`: no errors in `src/`.
- `scripts/play.cjs`, `scripts/tour.cjs`, `scripts/finish.cjs`: drive the real page and take screenshots.
- `scripts/fx.cjs`: contact sheet of every damage response.
- The published page starts in the real viewer (title, fonts, styles). The checker has WebGL off, so the
  stage itself was only seen on the local copy.

## Not done, or weak

- Nobody has heard the sound. Levels are measured; character is unjudged.
- Motion was judged from still frames on a slow software renderer, never at real speed on a real GPU.
- The spider-web effect on a restrained figure is thin.
- Pale shapes left by the dead overlap into a muddle after three kills.
- No phone layout (skipped on purpose). No DM screen. No real AI DM.
- Encounter was tuned so the fight is a fight: Captain Brass has 78 HP and +7 to hit, the goblin +6.

## Art

No more character or card art is being made. What is here: 6 figures (3 or 4 poses each), 24 card
pictures, 2 places. Originals are in Charlie's Higgsfield library. About 95 credits were spent.

## Run it

```bash
npm install
```

```bash
npx vite
```

Copy `packages/core/src` from the repo into `slice/engine-core` first (it is not stored here twice).
