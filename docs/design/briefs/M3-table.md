# Brief: the table. Play becomes a game, not a control panel

You are working in `C:\Users\charl\Documents\Projects\chadwick-vonbroson-sheet` (branch `rebuild`,
checked out; work in the folder directly). The project `CLAUDE.md` is in your context and its hard
rules apply. Dev-server port: 5250. No other agent is working in the repo.

## What Charlie said after using the current build (his words)

"it feel disconjoined and clunky... its feels like a website from 2010.... it doesnt feel like the
bar i set for you.. i mean shit, i click the luck (1/3) and it basically does [no]thing when i
make an attack role. There is SO MUCH manual palyer work that needs to be done just to get it to
work.... and none of it really flows or looks good. im [not] immersed intot he experince like i
would be with a game like.. idk the ones i gave earlier. hell, even a game like Hearthstone"

"i think its important to understand the mechanics and how that can transalte to a good player
experince... like... stuff being equipped? umm, flow of interaction, clicks, distants, visual
intuitiveness and design. ... im interested in knowing how you can really take this beyond what
has been done in this space before."

Earlier bars he set: "AAA level award winning Game of the Year quality"; Spider-Verse, Persona 5,
Hades II; "Every clickable control should feel physical, weighted, and inviting to press"; "i
should sit down and this be a joy to use". He rejected Milestone 1 as "a standard 3-column SaaS
admin dashboard".

## The diagnosis (the lead's)

The play area is a control panel: every rule is a switch or a counter and the player operates
them in the right order (set the roll mode, set Sneak Attack, press to hit, press damage, press
a follow-up key, tick a pip). Lucky is the clearest case: its pips are a counter, so clicking
one spends a point and changes nothing he can see. A game does the opposite: the game runs the
rules, the player makes choices, and what he can do right now is obvious because it is alive.

## What to build: the table

Replace the middle of the play screen (the combat zone: outcome strip, roll-mode bar, attack
rows, situation slab, bonus-action tiles, pool bands) with a table that plays like a card game
on the same rules engine. Keep the mast (name, hit points, armor class), the reference rail's
content, the six panels, inline editing, the three themes, the marks, the effects, the tooltip
cards and the DM line. Read `docs/ADAPTER.md` first: everything below is already in the engine
and the adapter (roll outlook, Sneak Attack verdict, follow-ups, defence, death saves, pools,
receipts). You are building presentation and flow, and small adapter additions where needed.

Principles, in order of importance. They are intent, not a checklist; where your eye and hand
tell you a better way to get the feel, take it.

1. **The engine is the referee; the player makes choices.** He never configures a roll. He plays
   something, and the table resolves it. Advantage, disadvantage, Elven Accuracy and Sneak Attack
   are worked out and shown with their reason. When the table needs a fact only the fiction has
   (an ally beside the target, the target is prone, you are hidden), it asks at the moment it
   matters, on the target, and remembers the answer for that target. A manual override exists
   but is small.
2. **A hand of cards.** Attacks, cantrips, spells, bonus actions, reactions and usable items are
   cards, generated from whatever the store holds (any character, any number). A card shows what
   it is for at a glance: its mark, its name, what it costs (action, bonus action, reaction, a
   slot, a Ring level, a pool), the number that matters (to hit, DC, healing), its territory
   colour. Cards he can play now are alive (lit, lift under the pointer, respond at once). Cards
   he cannot play are dim and say why in a few words ("action used", "in the Bag of Holding:
   1 action to draw", "no slot left").
3. **Three tokens pay for the turn.** Action, bonus action, reaction (and movement) are physical
   tokens. Playing a card spends its token with a visible move. New turn brings them back with a
   beat. This replaces the passive "this turn" indicators.
4. **Equipment decides the hand.** What is in his hands and on his body produces the cards:
   rapier and shield give the rapier cards and Shield-in-hand reactions; the longbow in the Bag
   of Holding is a card that says what drawing it costs; the Ring of Spell Storing's stored
   spells are cards because the Ring is worn. A small loadout strip (main hand, off hand, worn)
   sits on the table, and changing it changes the hand in front of him. Cause and effect must
   be visible.
5. **Every roll is an event in the middle of the table.** Play a card and it travels to the
   stage (the disc is the stage). The dice land as print objects (flat, inked, no 3D tray), the
   kept die is clear, the bonuses join one at a time and add up, the verdict stamps. Against a
   known armor class the table says hit or miss itself; with none, it offers two big choices
   (Hit, Miss) for after he has asked the DM. Then **the response window**: everything that can
   change this roll lights up and waits (Lucky, Favored by the Gods, Inspiration, the Clockwork
   Amulet). Clicking the Lucky token rerolls that die on the stage, by the rules (including
   Lucky under disadvantage), and the token is spent in front of him. Clicking a resource when
   nothing is on the stage either readies it for the next roll or says in one line what it does.
   No control may ever change a number silently.
6. **The next beat is offered.** After a hit, damage is the one obvious press (and a critical
   hit is an event: `fx.play('crit', ...)` exists). Riders attach to the result as things to
   play (Booming Blade's movement trigger, the Green-Flame splash). Sneak Attack applies when
   the rules allow and shows as part of the damage; holding it back is the exception.
7. **Incoming events use the same stage.** An attack against him (he types the attack roll and
   damage the DM gave) plays out on the stage against his armor class; reaction cards that would
   change the outcome light up and say so ("Shield turns this into a miss"); concentration saves
   and death saves arrive as prompts on the stage, not as places he must find.
8. **One line for the DM per turn.** The turn collects what happened; ending the turn (N) writes
   one receipt and copies it. A line he must paste mid-turn (asking whether 19 hits) is offered
   at that moment with one press. The live caption stays visible.
9. **It should feel like Hearthstone feels, in this sheet's print language.** Cards with weight
   (lift, tilt a little toward the pointer, snap when played), tokens that flip, numbers that
   slam, idle life (a slow breath, never a distraction), stepped impact beats, everything at the
   monitor's refresh rate on transform and opacity. Flat inks, halftone, plate misregistration,
   stamps: the vocabulary of `docs/design/DESIGN.md` and `SYNTHESIS.md`. Click or drag to play;
   every card and token also has its key cap.
10. **The reference sheet sits behind the table.** Abilities, skills, features and the inventory
    stay one key or one glance away (the rail and the panels exist); they are not the play
    surface. Explore and Social use the same table with that scene's checks as the hand.

Sizes: first-class at 1280 × 1300 (his half screen); holds at 960 × 1040, 1920 × 1080,
2560 × 1440 and one column at 390 × 844. Paper, Dark and Grimoire through the semantic tokens
(`docs/design/COLOR.md`); territory colours on cards by `territoryOf`.

## Order of work

Get ONE full turn to feel right before widening: play the +1 Rapier card with advantage from a
hidden start; dice on the stage; respond with Lucky; hit; damage with Sneak Attack; play Cunning
Action; end the turn; the receipt is copied; new turn. Use it yourself headless by pointer and
by keyboard, look at frames of every beat, and keep changing it until it is fun. Then widen to
every card, incoming attacks, 0 hit points, Explore and Social. If you run short, a narrow table
that feels excellent beats a wide one that feels like the old screen.

## Rules

- Never open a browser window or an app on screen (Charlie games on this PC): headless
  Playwright only (`scripts/checks/` and `scripts/smoke-single.mjs` show the pattern). Dev
  server: `npx vite --port 5250 --strictPort` in the background; stop it when you finish.
- Do not commit, push, stash or switch branches. Charlie may not be there to answer a prompt:
  do not delete, move or overwrite files with shell commands; edit files with the Edit and Write
  tools, not shell one-liners; if a tool call is refused or hangs, find another way. Old
  components you no longer use stay in place, unused, and are listed in your report.
- Every change to character data is a registered command through the adapter. Nothing is
  Chadwick-only: the hand is generated from the store. The app opens on his real character.
- Audio is on hold. No requests to outside hosts. Spoiler-free.
- Keep these passing or update them honestly: `npx tsc --noEmit`, `npx vitest run`,
  `npm run build:single`, `node scripts/smoke-single.mjs`, `node scripts/shots.mjs --check-only`.
  The old combat checks in `scripts/checks/` describe the screen you are replacing: rewrite them
  for the table.

## Prove it

Frames in `docs/design/shots/m3/table/` of every beat of the full turn at 1280 × 1300 in Paper
(hand at rest; card lifted; dice on the stage; the response window with Lucky lit; after the
reroll; hit; damage; the turn receipt; new turn), the same turn's key frames at 960 and 390, the
table at rest in Dark and Grimoire, an incoming attack with Shield lit, and 0 hit points. Copy
the build to `preview/Chadwick - Table.html` (node `fs.copyFileSync` from
`dist-single/index.html`) and check it opens from disk with no console errors.

## Report

Data for the lead: what a full turn is now (each click or key, in order), what the table decides
by itself and what it asks, what is not built yet, what you did not verify, and where it still
feels like a form.
