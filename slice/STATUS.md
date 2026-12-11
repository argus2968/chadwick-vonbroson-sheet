# The living painting (current, 10 Dec 2026)

Link: https://claude.ai/artifact/NwJPBxyKQKKxudssCcYoT8 (private).
Code: `src/poc4/` (the painting), `src/poc5/` (the game on top), `public/places/` (two places). Entry: `index.html` loads `src/poc5/main.ts`.

## The rule

The world is paint. The game is paper. A place is a painting that is alive. Everything that belongs to the game
(your sheet, your cards, the creatures, the offers, the turn order) is paper laid over it. The dice are the one solid thing.

## What it is

- **A place is a folder.** `public/places/<id>/place.json` plus painted layers (far to near), a real pen drawing of each layer,
  and something for the air (a sheet of petals, or `@embers` drawn in code). Nothing in the code knows which place it is showing.
- **The scroll is the paint.** Position 0 is a place as a pen drawing, 1 is it painted, 2 is the next place as a drawing, 3 is that
  painted. The picture follows the scroll and stops when the scroll stops.
- **Two edges**, chosen per place in `place.json` (`edge.kind`):
  - `bloom` (Watch Hill): water first, then a pale first wash with a dark tide line and drops that land ahead, then the paint
    dragged on with a dry brush.
  - `burn` (The Gilded Anchor): the drawing is a sheet of paper lying over the painting. It toasts, scorches, chars and burns away
    from the lanterns outward, with a rim that glows where it is alight.
- **The air is real.** One flock of petals or embers in a wind simulation. Scrolling makes a gust. The pointer stirs it.
- **The place name stands inside the picture**, behind the near layer, in outline until the paint reaches it.
- **Your character is a sheet of paper.** A slip at the bottom left (name, hit points, armour, the three marks you spend).
  Pull it up for the whole sheet; the world falls back to ink while you read.
- **Your hand is paper cards** with one ink mark each, drawn in code from the card's damage type. Tabs: Ready, Attacks, Spells,
  Bonus, Reactions, Items, Moves.
- **Creatures are paper slips standing in the room** (`src/poc5/Figures.ts`). One ink mark for the kind of creature, size from
  its size, colour from its side. Unseen is a pencil guess, seen is inked, and the colour standing in it is how alive it is.
  A dead one burns away with the place's burnt edge. No creature has a picture.
- **The dice** (`src/poc5/Dice.ts`) roll across the painting and land on what the rules already rolled.
- **The fight runs on the rules engine** through `src/game/referee.ts`, unchanged. `src/poc5/director.ts` only shows what the
  engine reports. Pick a card, pick a slip, the card crosses the room, dice, number, blot of that colour on the slip.
  Other turns play themselves; when you can react you are offered paper slips with a fuse. "Say what you do…" is on the screen.

## Added 11 Dec 2026

- **Creature cards** (the cards standing in the room, one per enemy or ally; earlier notes call them "slips") are now small
  living paintings: a real painting and a real pen drawing per KIND of creature, in `public/kit/kinds/` (`humanoid`,
  `goblinoid`, `party` so far; other kinds borrow `humanoid` until theirs is made). They arrive as drawings and paint in with
  the room's own edge. Lettering and the stroke of side colour are drawn in code.
- **Damage is on the card, and it is red.** No enemy shows hit points. Every hit bleeds and leaves the mark of its kind:
  a blade slits, a point punches a hole, a blow crumples, thunder rings, fire burns a hole, radiance bleaches one, cold frosts,
  acid eats, poison seeps, lightning brands, rot blackens, the mind pulls the picture out of true. Corners tear off as it
  nears zero. It dies by what killed it: burnt, cut in two, or eaten away. All in `src/poc5/Figures.ts`, no pictures.
- **A foreground piece** hangs in front of the tavern (`near.webp`, `near_ink.jpg`): ropes, net, lantern. It sways and gives
  the flat painting depth. This is the first piece of a shared kit: the same piece can hang in front of any dockside place.
- **The dice**: one big roll in the middle, everything else steps back, the die rocks before it settles, and the sum is built
  up in order under it.
- **While you are asked to react, or read your sheet, the room goes back to its drawing** by its own edge, cards included.
- **You can scroll back out of the room.** The fight waits (`director.gate`) and is there when you scroll back in.
- The fight's clock now follows the painting's frames (`director.clock`), so a stepped capture shows exactly what a player sees.
- **Your hand of cards** is drawn in the picture with the same card as the creatures (`src/poc5/HandGL.ts`, shared drawing code
  in `src/poc5/cardGL.ts`). Nine pairs of pictures in `public/kit/faces/` cover every card, by its kind of damage. A card
  rests as a pen drawing, paints in when you reach for it, and when played crosses the room and is destroyed by its own kind
  of damage. `Hand.svelte` is now only the words over the hand (Ready, Attacks, Spells…).
- Checks: `node scripts/v10.cjs <tag>` is the card lab (every kind of damage, worn states, three deaths, the drawing state).
  `v11` is the roll and the react offer on their own. `v12` steps back out of the fight to the hill and in again and checks
  the fight waited. `v13` is your hand at rest, reached for, held, aimed and played.

## What art costs (from the credit record)

A big picture is 2 credits, a small one 1.25, about 2 minutes each. A place like Watch Hill (3 depth layers) is 8 pictures,
about 15 credits. A place like the tavern (painting + pen drawing) is 2 pictures, 4 credits. A foreground piece is 2 pictures,
4 credits. A creature kind is 2 small pictures, 2.5 credits. 200 tavern-style places + 25 foreground pieces + 15 creature
kinds is about 940 credits. Not yet solved: lights and standing spots are placed by hand per place; places made on the fly
need an online AI DM spending credits; places are 2 to 4 MB each.

## How it scales

- A new place: a folder with a `place.json`, layers, pen drawings, and where things stand (`zones`: a line across the picture
  for each zone the rules know).
- A new edge: one more branch in the layer shader, named in `place.json`.
- A new creature, spell or item: nothing. Marks come from creature kind and damage type.

## Checked

- `npx vite build` passes.
- `node scripts/v7.cjs <tag> 9` drives the real page through a whole fight: 5 of my turns, kills, a reaction offer, a choice
  offer (Lucky), other creatures' turns, victory. No page errors.
- `node scripts/v6.cjs <tag> <positions>` holds the scroll at fixed positions for stills of both edges.

## Not checked, or weak

- Seen only as stills from a software renderer. Not seen at full speed, and sound not heard.
- The roll readout beside the dice has not been seen in a still (timing in the capture script).
- The tavern is one flat layer: no depth, nothing in front.
- Creature slips do not show who is fighting whom. Zones other than floor and balcony are not drawn.
- Phone not done.

## Art made for it (Higgsfield credits, no money)

Watch Hill: sky, hills, tree, petals, and a pen drawing of sky, hills and tree. The Gilded Anchor: a pen drawing of the room
(the painting is the earlier tavern picture). Originals are on Drive, not in git.

# The lit table: proof of the look (earlier, kept)

Saved 10 Dec 2026. Playable link (private to Charlie): https://claude.ai/artifact/FRn6UULFXEYyVVg5ymBkjg

This replaces the painted-character screen below as the direction for the look. It has no character art at all.

## What it is

One fight at one table, seen from your seat, drawn as a single lit 3D scene (`src/poc3/`). The same rules
engine decides everything; the screen only reads it.

- A lantern throws real shadows across a painted walnut table. The tavern is a painting far behind it.
- Your character is a slip of paper: name, hit points, armour, what you have left. Your three tokens
  (action, bonus action, reaction) lie on it and turn over when spent. Blows burn and cut the paper.
- Your hand is a fan of cards. Each card's face comes from its damage type, and the card shows that
  element before you play it (a burnt corner, a blade's nick, slices that slip). Played, it is destroyed
  by that element: burnt up, cut in two, burst in rings, sliced apart.
- Every creature is a standing cloth banner. Colour is its side, the sigil is its creature type, the size
  is its creature size, the name is painted on once it has been seen. Health is how much cloth is left.
  Blows leave marks that stay. A fallen foe's cloth burns away and the pole snaps.
- Dice are heavy, coloured by what they roll, and land on the numbers the engine rolled. Other creatures'
  rolls are thrown too.
- When the game asks you something (a reaction, Lucky), the answers are cards held up in front of you.
- Words are few and large, and sit where the thing they are about is.

## How it scales

Nothing is made per spell, monster or item. The whole look is a fixed kit of 19 pictures in `public/kit/`
(9 card faces by damage type, 3 banner cloths, a sheet of 16 sigils by creature type, table, paper,
3 tokens, one picture of the place). Everything else is live text and code driven by labels the
engine already has. A new look for another vibe is another kit folder.

## Files

- `src/poc3/Table3D.ts` the scene, `glsl.ts` what elements and blows do to card and cloth,
  `tex.ts` the words painted onto cards, banners and the slip, `director.ts` engine events to scene,
  `game.ts` wiring, `Dash3D.svelte` the few words laid over the scene.
- `src/poc/` the earlier flat version of the same idea (kept for `elements.ts` and the shared state).
- `concepts/` the three look pictures; the thick paint one was chosen.

## Two looks, one table

Bottom right of the screen: "Same table, printed". The whole scene changes from thick paint to a printed
comic. It is the same code and the same fight. What changes is the folder of pictures (`public/kit2/`,
19 pictures with the same file names as `public/kit/`) and the lighting preset in `LOOKS` in
`Table3D.ts`: in print, light falls in three flat steps with dots where one step meets the next, words
are lettered in a condensed black face with a keyline, and metal is flat yellow ink.

## Not done

- Only the Ready hand is shown. The other card groups (spells, items, moves) have no place on the table yet.
- The look is switched by a button for the proof. In the real app it would follow the place or the moment.
- Phone layout was skipped on purpose.

---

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
