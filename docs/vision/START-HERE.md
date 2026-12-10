# START HERE: the vision for the D&D table app

Saved 10 Dec 2026 · live page: https://claude.ai/artifact/KMd1u1BDhMaByBX7aRjDjL

## How to use this page

This page is the whole vision in one place. A fresh chat that reads it top to bottom knows what we are building and why, without the old conversation.

- Read the sections in order. The first four are the heart: what it is, the bar, the look, and how the art gets made.
- Each idea is marked **Agreed** (Charlie said yes) or **Proposed** (Claude's idea, not yet confirmed). Treat Proposed as a starting point, not a decision.
- The "Ignore list" names ideas that were replaced. Do not bring them back.
- The pictures live in the handoff zip and in the two canvases linked under "What exists and where".
- Charlie decides when building starts. He has asked for one build, the vertical slice described near the end of this page. Everything else stays at plan, sketch and picture.
- After a compaction, or in a new chat, read this page again before doing anything. Where this page and an old chat summary disagree, this page wins.
- Copies of this page are in Charlie's Google Drive and on GitHub. The links are under "What exists and where".

## What we are building

A private tabletop app for playing 2014 D&D 5e with one group: solo with an AI DM, live with friends on phones and laptops, or offline. It costs $0 to run, forever, and Charlie hosts it himself.

- **The name.** "Chadwick VonBroson" is only a codename, inherited from Charlie's own character. The app is for D&D in general: any hero, any player. Chadwick is not the face. The real product name is open.
- **North star, from the build spec.** It should feel like Baldur's Gate 3 × Hades II × Spider-Verse × Slay the Spire.
- **Rules.** A fixed rules engine owns every rule. The AI only narrates and sets scenes. 2014 rules as written, nothing from the 2024 books.
- **No handcuffs.** Homebrew, overrides and undo always work. The table is in charge, not the software.
- **How people join.** Scan a QR code on a phone. No install. The DM can be a person or the AI.
- **Where play happens.** Theatre of the mind with zones (Tavern Floor, Balcony, Cellar). No grid for now. The engine has three modes: combat, explore, social.
- **What is done.** The rules engine, storage, AI tools and multiplayer all work. What is open is everything the player sees, hears and touches.
- **Screens.** Each player has their own screen, on a phone or a laptop, and the DM has a console. Some moments play on every screen, like a banner drooping when someone goes down. Some are private, like a whispered note or your own hand.
- **The AI DM costs nothing extra.** Players and the DM connect the Claude or ChatGPT subscription they already have. The app gives it 17 tools, such as `narrate`, `set_scene` and `resolve_attack_or_check`. `set_scene` is where a vibe gets picked.
- **Who plays.** Charlie and the one group he plays with. He plays Chadwick. He switches computers often, so everything that matters is saved in this page, in his Google Drive and on GitHub.

## The bar: alive and interactive

The screen must feel alive, and it must answer the player. This is the point of the whole effort, and Charlie is pushing for a lot.

- **The bar.** The picture quality of Shopify Editions Winter '26, the feel of Hades II, the dice of Baldur's Gate 3. Charlie on the Shopify site: "set the standard bar. And maybe that isn't even high enough."
- **Alive.** Nothing sits still like a web page. Air moves, light flickers, paper breathes, figures shift their weight. A quiet screen is still a moving painting.
- **Interactive.** Every touch gets an answer. Pick up a card and the whole stage shows what it can do. Every roll, hit, miss and spell has its own response.
- **Surprise and delight, for players and the DM.** The game has many states, and each deserves its own moment. The vocabulary is big, with variety and rare flourishes, so the hundredth hit still feels fresh. (Agreed. An early plan of "a few moves repeated" was called too restrictive.)
- **Ambitious and sane.** Effects fire on their own from what the rules engine already knows. Nobody triggers them by hand. Each one is finished to a high standard before the next is added.
- **Sound is half the feel.** Every visual response has a sound. Who makes the sound is open.

### The problem this fixes

The old screens read as a boxed web app, which Charlie called "AI slop": many outlined panels, tiny capital labels, almost no painted art. A count of the old build found 397 border rules, 159 box shadows and only 2 picture files. The fix is pictures and motion, not more panels.

## The art style

The look is a painted animation frame in the style of Arcane by Fortiche, printed on paper. Charlie's four reference paintings are the source of truth: two of Chadwick, two of the elf duelist Melanie. (Agreed.)

| Chadwick 1 | Chadwick 2 | Melanie 1 | Melanie 2 |
| --- | --- | --- | --- |
| ![Chadwick with soul lightning, crimson and black](references/chadwick_01_soul_lightning.jpg) | ![Chadwick in crimson with a serpent blade](references/chadwick_02_crimson_serpentblade.jpg) | ![Melanie the elf duelist at a castle at dusk](references/melanie_01_castle_dusk.webp) | ![Melanie the elf duelist in a red forest](references/melanie_02_red_forest.webp) |

### What the paintings do

- Flat planes of brushwork under hard light, not smooth gradients.
- A crimson and black world, with cold blue as the counter-colour.
- Rim light from behind the figure. Blown-out highlights that glow.
- Wind in hair and cloak. A blade on a diagonal.
- Steel and brass accents that look like real metal.
- Halftone dots in the shadows only.
- Colour fringing on cloak edges only.

### What never changes

Paper, brushwork, type, layout, and one colour for anything you can click. Text stays quiet. The picture carries the screen.

### No light and dark mode

There is no light mode and no dark mode. The vibe decides how light or dark the screen is. (Decided by Charlie.)

One lesson from the early dark and light frames carries over to vibes (Proposed): in a dark vibe, only light sources glow. In a bright vibe, glow becomes flat spot colour.

The two style frames below prove the art style. They were made as a dark version and a light version, before light and dark mode was dropped. Their layout is the old one and is replaced by the table layout.

![Style frame on Dark Paper, pass 2](frames/pass2-dark-paper.jpg)

![Style frame on Light Paper, pass 2](frames/pass2-light-paper.jpg)

### Signature moves

These are the app's own gestures. Every effect should look like one of them. (Agreed.)

- **The cut.** A diagonal slash. The paper is sliced.
- **The gust.** Leaves, embers or snow blow through.
- **Sketch, ink, paint.** Unknown things are pencil. Known things are ink, then paint.
- **The torn edge.** Paper tears to show what is under it.
- **Giant titles.** Huge words slide through the scene.
- **One live object.** A real 3D thing inside the painting. For us, the dice.
- **The hairline frame.** A thin line draws itself around what matters.

### Scroll, kept as an option

Scrolling could drive motion, the way it does on the Shopify site, where the scroll wheel plays each scene. (Charlie's idea. Nothing is decided, and the option stays on the table.)

Places it could fit (Proposed):

- **The session recap.** Scroll back through the night as a chronicle, and each scene paints in as it passes.
- **The character screen.** Scroll down the full painting while the sheet unrolls beside it.
- **Onboarding and the campaign opening.** A short scroll story that sets the world.
- **The bestiary and the log.** Long lists that move like a parchment scroll, not a web page.
- **Travel.** Scrolling carries the party along a painted road or map between places.

In a live fight, the hand and the stage answer taps and drags. Whether scroll does anything there is open.

### Damage is something that happens to paper

| Damage type | What the paper does |
| --- | --- |
| Slashing | A clean cut |
| Piercing | A punched hole |
| Bludgeoning | A crumple |
| Fire | A scorch |
| Cold | Frost, then a crack |
| Lightning | A forked burn |
| Thunder | A shake and a double print |
| Acid | Holes eaten through |
| Poison | A stain that blooms |
| Necrotic | Colour drains to grey ash |
| Radiant | Bleaches to white-gold |
| Psychic | Colour ghosts split off |
| Force | A clean shove |

## How the art gets made

Every picture comes from the image generator, and every 3D thing comes from Blender or code. That is Charlie's rule for production.

- **Image generator.** The model is **GPT-Image-2.6 Sunburst** (id `gpt-image-2.6-sunburst`). Claude runs it on Charlie's Higgsfield credits through the Higgsfield connector, where its id is gpt_image_2_6 and a picture costs 1 to 2 credits. The fallback is Charlie running Claude's prompts in ChatGPT, where his image generation is unlimited.
- **Blender.** Driven headless with Python scripts. It makes the dice, any rigged "living" figure, and 3D scenes. It works in the cloud container, where a headless script exported a d20 model on 10 Dec 2026. Charlie also has Blender at home, with a Higgsfield bridge to it.
- **Code.** Shaders, particles, paper effects and motion are written by hand.
- **Spending.** Nothing should cost real money. The ElevenLabs connector also has an image tool, and it bills real credits, so Claude does not use it. The first four test pictures were made on 10 Dec 2026.

### The prompt behind the Melanie paintings

These are Charlie's exact words. The prompt is used with a reference picture of the character attached.

> Use the exact elf character from the reference image, faithfully preserving her facial likeness, extreme physique and body proportions (extremely, skinny, lean, curvy), hair, armor, clothing, and equipment. High character likeness.
>
> Character action portrait rendered as an authentic frame from Netflix's Arcane, Season 2, by Fortiche Productions. Upper-body three-quarter view, dynamic extreme forced perspective hero shot. High fantasy forest location with oversized trees. Her rapier drawn, she is in action. Stunningly beautiful face clearly visible. Realistic metal on rapier and armor.
>
> Distinctly stylized 3D character geometry, sculpted hair masses, hand-painted diffuse textures, directional brushwork, 3d brush strokes of dried paint, simplified material detail, matte skin shading, and cinematic directional lighting. Deep, sculpted shadows with halftone dots in shadows only, blown out highlights, extreme halation, and rich warm-cool color separation. Atmospheric crimson-and-blue-and-black background.
>
> Match the actual on-screen character rendering of Arcane, preserving the character's distinctive appearance through the stylization, rather than interpreting her as promotional art, splash art, or a digital oil painting.
>
> Vertical 4:5. No text, watermark, or frame.

### Reusing the prompt for other art

Keep the style sentences word for word and change only the slots below. (Proposed, not yet tested.)

| Slot | In the Melanie prompt | Swap in |
| --- | --- | --- |
| Subject | "the exact elf character from the reference image" | Any hero, monster or NPC, with its reference attached, OR prompt the subject with words |
| Framing | "Upper-body three-quarter view, dynamic extreme forced perspective hero shot" | Wide for places, close-up for social scenes |
| Place | "High fantasy forest location with oversized trees" | The vibe's place and time of day |
| Action | "Her rapier drawn, she is in action" | The subject's own weapon and pose |
| Background colours | "crimson-and-blue-and-black" | The vibe's colours (can also use color codes) |
| Shape | "Vertical 4:5" | Wide for stage backdrops, tall for portraits |

The art test pack near the end of this page tests this with four ready prompts: a place with no person in it, a foe, a card picture, and the hero in a new pose.

## Vibes

The app has many moods, not one. A vibe matches where the party is, and it changes as they move. (Agreed.)

- **A vibe is a recipe:** place + time of day + colours and light + what drifts in the air + sound.
- **Who sets it.** The DM picks one in a tap. The AI DM picks by saying plain words like "crypt, cold, tense". The DM can also swap a single part, such as the time of day.
- **Player choice.** Each player follows the DM by default, or locks a vibe of their own. A lock changes looks only. Game facts like darkness still show.
- **Vibes tint every effect.** Fire in a frozen pass hisses to steam.
- **Red Dusk is home.** It is the look of the reference paintings, and the default.

The first twelve (Proposed): Red Dusk, Lantern Tavern, Moonlit Forest, Deep Crypt, Storm at Sea, Frozen Pass, Fey Glade, Hellforge, Sunlit Market, Underdark, Desert Noon, Grey Dawn. Next to add: swamp, throne hall, library, battlefield.

Vibes take the place of light and dark mode. Each vibe sets its own brightness.

## Art for everyone: the ladder

Nobody needs art to start playing, and everybody can get better art over time. Every hero, monster, place and card sits on one of four steps. (Agreed.)

1. **Ink.** No art needed. The app builds a shadow figure and a banner with a sigil from the character sheet: one part each from armour, shield, weapon and cloak.
2. **Portrait.** Any uploaded picture. The app cuts it out and "prints" it in the house style. If the cut-out fails, the picture becomes a framed print with a torn edge.
3. **Painted.** A full painting in the house style. The app writes the art brief from the character's data, so a player can make it with their own AI.
4. **Living.** A figure rigged in Blender that moves.

This is what makes custom art possible for a whole group. Chadwick took a lot of work; nobody else has to do that work to play.

### Onboarding

Scan the QR code, pick or build a hero, and play at once as ink. Art is added later, whenever the player wants. When it arrives, the shadow "paints in" on everyone's screen, which is a moment for the whole table.

## Reactivity: the screen reads the game and never writes it

The rules engine decides what happens. The screen only shows it, as richly as it can. (Agreed. This is the under-the-hood idea behind "alive and interactive".)

### The matchmaker

The engine already labels everything it does. A matchmaker pairs those labels with a tagged library of art, motion, sound and hints.

1. The engine reports an event with its labels: damage type, spell school, melee or ranged or save, action cost, weapon properties, creature type and size, resistances, hit chance, and who could react.
2. The matchmaker looks for the most exact match in the library.
3. With no exact match, it steps back one level at a time: the Fireball art, then "fire, area, big", then "spell". Something always plays.
4. It picks one of 3 to 5 versions, so repeats do not look the same.
5. It sizes the response from real numbers: damage ÷ max HP, the attacker's direction, the target's condition and size.
6. The response leaves a trace that the scene remembers.

The idea came from how GTA tags objects and states. We took the tagging. We did not take game state that spreads on screen. The rejected example: "fire hits, so nearby flammable things start burning". The screen never invents rules.

### Building blocks

Every response has five parts: wind-up, mark, reaction, aftermath, sound. Every figure has marked points (head, chest, weapon hand, feet), so effects land in the right place.

### Three sizes

| Size | Length | Used for |
| --- | --- | --- |
| Whisper | Always on | Air, light, idle motion |
| Beat | Under 0.5 s, never blocks play | Most hits, rolls and card plays |
| Moment | 1 to 2 s, rare | Crits, killing blows, boss entrances |

### Before you act

Pick up a card and everything relevant lights up: reach, odds, where advantage comes from, and who could react. The hand brings forward what fits the moment.

### Memory

- The stage keeps traces for the scene: scorch marks, cuts, stains.
- Banners gain notches, and tears mended in gold.
- The sheet picks up scorch marks and wine stains.
- A die earns a gold pip.
- The bestiary inks itself in as monsters are learned.
- Streaks and rare flourishes reward luck and long play.

The Catalogue lists about 130 states and the response for each. Its link is under "What exists and where".

## Layout: the table, and the pillars as camera shots

The current best layout is "the stage above, your side of the table below". (Proposed. Charlie has seen the sketches and has not yet picked.)

### Why this layout

Charlie liked the first style frame but found it "too light on information": it felt like the cards were the only thing a player could do. An older build with the full sheet on the right showed more. The table layout keeps the big picture and puts the whole character in reach.

### The table breathes

| State | What the table does |
| --- | --- |
| Watching (not your turn) | Sits low. Shows armed reactions, allies on the stage, and a one-line log. |
| Your turn | Rises. Action, Bonus, Reaction and Move marks and resource pools sit above the hand. Tabs: Ready, Attacks, Spells, Bonus, Reactions, Items, Moves. Choosing a target changes every card to show its odds and what it needs. A "Say what you do…" card lets the DM call a roll. A quick-roll ribbon covers checks and saves. |
| Sheet pulled up | The full sheet, with the hand still in reach. |
| Phone | The same parts stacked, with Hand, Sheet and Log tabs. |

These are rough sketches of the four states, not finished art.

![Table layout sketch: watching, not your turn](layout-sketches/R1-table-watching.jpg)

![Table layout sketch: your turn](layout-sketches/R2-table-your-turn.jpg)

![Table layout sketch: sheet pulled up](layout-sketches/R3-table-sheet-up.jpg)

![Table layout sketch: phone](layout-sketches/R4-table-phone.jpg)

### Pillars as camera shots

D&D has different pillars, and each gets its own camera shot. (The pillars point is Charlie's. The shots are Proposed.)

| Moment | Shot | What you see |
| --- | --- | --- |
| Social | Close-up | The hero big, facing the NPC big, like Hades |
| Exploration | Wide | The place is the star, the party small |
| Combat | Action shot | The table layout above |
| Camp and rest | Group shot | The party together |
| Character screen | Portrait | The full painting and the full sheet |

The big hero painting "really looked dope" and must not be lost. In combat it comes back as a **cut-in**: at turn start, on a crit, on a killing blow, or on a reaction.

### What is sketched

The four table states are sketched. The social, exploration, camp and character shots are not. The social and exploration shots get made inside the vertical slice. Camp and character wait.

## The DM's tools

The DM gets stagecraft, not admin screens. (Agreed in outline. The details of each are Proposed.)

- **A stage that listens.** The DM, human or AI, says what happens, and the stage follows.
- **Vibes.** One tap, or a few words.
- **Entrance cards.** A title card for a new foe, automatic for bosses.
- **Reveal control.** Pencil, then ink, then paint, as the party learns more.
- **Secret rolls.** Made behind a paper screen.
- **Whisper.** A note passed to one player.
- **Spotlight.** Points the whole table at one thing.
- **Drama dial.** Turns the effects up or down for the table.
- **Override and undo.** Always there. Undo also rewinds the traces on the stage.

## Tech notes

The stack is sound. What is missing is painted pictures and one layer that plays them.

### What exists

- Svelte 5 and TypeScript, WebGL2, SQLite and IndexedDB, 17 AI tools over MCP, WebSocket multiplayer, installable as a PWA.
- The repo is [argus2968/chadwick-vonbroson-sheet](https://github.com/argus2968/chadwick-vonbroson-sheet). Branch `main` is v0, `rebuild` is a React version, and `v2` is the Svelte 5 build this work targets.

### Hard rules from the repo

- Never touch `main` or `legacy/index.html`. Never overwrite or break `rebuild`.
- Do not rewrite the backend packages: `core`, `compendium`, `storage`, `mcp`, `server`.
- `apps/web` and `packages/graphics` are open for a total rethink. There is no tech debt to protect.
- `v2` commits are authored only as `argus2968 <argus2968@users.noreply.github.com>`, with zero AI attribution anywhere.
- No AI-slop names in any content. The banlist is in the repo's `CLAUDE.md`, and goes beyond what is listed there, those just point to the vibe to avoid.
- On 10 Dec 2026 Claude pushed one branch, vision-handoff, which adds only the docs/vision folder. The code branches were not touched.
- The books are the 2014 core three plus 2014 to 2023 supplements, such as Xanathar's and Tasha's. Nothing from the 2024 books.
- Spoiler-free. No campaign spoilers for *The Rod of Seven Parts*, *Acquisitions Incorporated* or *Orrery of the Wanderer*. `CLAUDE.md` lists the terms never to mention.
- 80% automation, 100% override, full undo. Rules warn and never block.
- Rules live in `@chadwick/core`. Svelte components only show projections and send typed commands. No game maths in the UI.
- Fonts and assets are self-hosted. No Google Fonts and no CDNs. The style frames used Google Fonts links, which the app cannot.
- CSS is scoped per component, with under 1,000 lines of global CSS, and never `transition: background` on themed controls.
- `docs/V2_MASTER_BUILD_SPEC.md` and everything under `docs/reference/` are protected. Do not edit or delete them.
- `apps/web/src/assets/chadwick-portrait.webp` stays exactly as it is.
- Chadwick's personal details are locked and tested: Chaotic Good, age 38, 5'11", 190 lb, green hazel eyes, sun-kissed bronze tan skin, dirty blonde hair, Shadow-Step Boots with a 30 ft hover-fly. Any picture of him must match.
- The project folder stays outside OneDrive, which corrupts `node_modules`.

### Where the new direction breaks the repo's rules

`CLAUDE.md` was written before this direction, and four of its rules now conflict with what Charlie has asked for. His newer words win for the slice, which lives outside the code branches. `CLAUDE.md` needs his update before any of this moves into the repo.

| `CLAUDE.md` says | The direction now |
| --- | --- |
| "Zero AI-generated images." Art is sculpted SVG and user uploads. | Every picture comes from an image generator, run by Charlie. |
| Audio stays a silent facade "until Charlie explicitly requests live audio". | Sound is half the feel, and the slice has sound. |
| Four themes (`dark`, `grimoire`, `paper`, `vellum`), checked by `pnpm check:tokens`. | No light and dark mode. Vibes set the look. |
| The files in `docs/reference/` guide the visuals. | Two of them describe the boxed look and are retired as guidance. The files stay untouched. |

### Where things are in the repo

| Path | What it holds |
| --- | --- |
| `packages/core` | The rules engine, the campaign, combat and undo. The labels the matchmaker reads are in `src/character/model/types.ts`. |
| `packages/compendium` | The catalogue of spells, monsters and items, and the importers. |
| `packages/storage` | SQLite on the host, IndexedDB in the browser. |
| `packages/graphics` | The WebGL2 dice, the stage shader, the effect cues in `src/fx/director.ts`, SVG art, and the silent audio facade. |
| `packages/mcp` | The 17 AI DM tools. |
| `packages/server` | The live table server on port 4173, QR invites, the tunnel. |
| `apps/web` | The Svelte 5 app: start menu, character studio, Player Arena, DM Console. |

- Commands: `pnpm install`, `pnpm build`, `pnpm test`, `pnpm dev`. Node 22.12 or newer, pnpm 12 or newer.
- Effect cues that already exist: crit, hit, miss, deflect, damage-taken, drop-to-zero, heal, cloak-snap, shield, stealth, ward, conc.
- Read first: `docs/V2_MASTER_BUILD_SPEC.md`, then `docs/ARCHITECTURE.md` and `docs/HANDOFF.md`.
- `docs/WHAT-WENT-WRONG-2026-12-07.md` records an earlier overnight build that failed. Its lesson: features that exist are not a screen that feels good. Build by eye, and click through it the way Charlie would.

### Type and colour used in the style frames

These come from the frames and are not confirmed as final.

- Type: Fraunces for titles, Archivo for labels and numbers, Pinyon Script for one flourish.
- Colour: paper cream `#efe6d2`, ink `#1b1416`, crimson `#a81e2b`, brass `#d0a85c`, and teal `#5fb3a8` as the cool counter.

### The picture layer (Proposed)

- Keep Svelte and the DOM for text and controls.
- Add one WebGL2 "plate" canvas behind the DOM that layers the painted pictures.
- Lay a paper-grain overlay on top, so everything looks printed on one sheet.
- Use a timeline tool for choreography, the way Shopify uses Theatre.js.
- Add three.js only if rigged "living" figures need it. PixiJS and Rive are not needed.
- Turn taste into checks a script can run: banned CSS, a count of bordered boxes, the share of the screen that is painted.

### What the Shopify study taught

The site is [Shopify Editions Winter '26](https://www.shopify.com/editions/winter2026). We borrow its methods and its bar, not its look.

- One fixed WebGL canvas sits behind normal page text.
- Each scene is a small 3D file with painted, unlit textures. The hero scene is about 1 MB.
- A hand-keyed timeline drives each scene.
- One shader trick does most of the magic: a noisy dissolve that paints things in and out.
- All 12 chapters reuse four beats: sketch, paint, giant title, torn paper.
- Transitions seen: a spark becomes glittering line art, then the new painting. Paper tears to show the next scene as an engraving that fills with colour. The camera flies through a painted room.

![Key frames from the Shopify site's transitions](shopify-study/03_key_transition_frames.jpg)

### Working method

Pictures come before code. One showpiece fight is finished to full standard on desktop and phone, and then the work widens.

## How Charlie works, and mistakes not to repeat

Charlie skims and often dictates by voice, so answers must be short and plain.

### Working with him

- Lead with the point, in a few short lines, with no jargon. His words: "like I am a golden retriever".
- He stops reading after a paragraph or two. The one thing that matters goes first.
- Voice typos are normal. Read for meaning.
- Show pictures instead of describing them.
- Build only when he asks. "Brainstorm" and "plan" mean no building. He has asked for the vertical slice.
- He wants pushback and honest critique, including of your own work.
- He tests thinking: "mull this over, critique it, come back with a revision". Do not cling to an idea because of the effort already spent on it.
- His details are private. No personal details go into calls to outside services.

### What Charlie has liked

- The first style frames: "impressive", and "I really loved your design".
- The big hero painting on the stage, which "really looked dope".
- The Shopify site: "amazing art style, great transitions, effects, everything".
- An older build with the full sheet on the right, for how much it showed.
- Baldur's Gate, for how a player reaches a character's abilities.
- Vibes, the art ladder, damage as marks on paper, and the matchmaker.
- His belief that strong execution and a strong vibe carry an idea.
- Two motifs he named: nature, and medieval fantasy.
- Games his notes name as references: Hades II, Persona 5, Spider-Verse, Hearthstone, Baldur's Gate 3, Slay the Spire.

### What "done" means to him

- It feels good in the hand. He judges it in five minutes of clicking.
- Nothing is a placeholder, and no control is missing.
- It works on a phone.
- It arrives as a link he can open at once.

### Mistakes already made

| Mistake | Do this instead |
| --- | --- |
| Long, technical answers | Short and plain |
| Too few effects, "a few moves repeated" | One world, a huge vocabulary |
| Researching the wrong thing, twice (GTA) | Say back what he asked before searching |
| Copying an idea straight across (things catch fire) | Translate it to a rules-driven card-and-stage game first |
| Frames that looked clean by leaving controls out | Show every control a player needs |
| Designing for one hero, on desktop, on your turn only | Design for any hero, on a phone, off-turn too |
| Offering weak options as foils | Offer only options you would ship |
| Checking work only in a local render | Say so, or look at the published page |

## Ignore list

These ideas were replaced. Do not revive them.

| Old idea | What replaced it |
| --- | --- |
| Chadwick as the face of the app | Any hero. Chadwick is a codename and a test character. |
| Light and dark mode, and the Dark Paper, Light Paper, Grimoire and Vellum themes | Dropped. Vibes set the look. |
| The repo's `ART_DIRECTION_PLAN.md` and `DESIGN_SPEC.md` | They describe the boxed look. Retired as guidance. |
| One mood everywhere (Red Dusk only) | Many vibes. Red Dusk is home. |
| A small, restrained set of effects | A big vocabulary with variety. |
| Layout sketches A, B and C (first row of the layout canvas) | The table revision (second row). |
| The layout inside the six polished style frames | Those frames prove the art style only. |
| Cloning the Shopify site | Borrow its methods and its bar. |
| Game state spreading on screen (flammable things burn) | The screen reads the game and never writes it. |
| Patent worries about GTA's methods | Private use. Only the logic matters. |
| PixiJS and Rive | Not needed (probably?). |
| The old arena mat with its centred halftone ring | Painted plates. |

Also dropped: "Paper Theatre" as the app's single motif, from an early brainstorm. The world is still paper, with many vibes.

## What exists and where

Everything below is private to Charlie.

| Thing | What it is for |
| --- | --- |
| [The Catalogue](https://claude.ai/artifact/HX2wFnRd4VTTos2ZBwceiY) | About 130 game states, each with its response on screen. |
| [Style frames canvas](https://claude.ai/artifact/M3HWHPE8jTSQW7CyEy2uo9) | Six polished frames, three dark and three light, passes 1 to 3. Proof of the art style. |
| [Layout sketches canvas](https://claude.ai/artifact/5UftwTTffdjoEMhZoT7ujc) | Row 1: sketches A, B, C (old). Row 2: the table in four states. |
| Handoff zip, `dnd-table-handoff.zip` | Sent to Charlie in chat. Holds the pictures, the build kit, and this page as a file. |
| [The repo](https://github.com/argus2968/chadwick-vonbroson-sheet) | The code. This work targets branch `v2`. |
| [Charlie's brief](https://drive.google.com/file/d/1rT7pQtapjC2H5XD2JTHR3N_75paP6IWE/view) | The original ask, as a PDF. |
| [Charlie's Drive folder](https://drive.google.com/drive/folders/17m-T6kQ_GFETmSpRujOuTX1Plv54IR0s) | His reference paintings and code bundles. |
| [Shopify Editions Winter '26](https://www.shopify.com/editions/winter2026) | The bar for picture and motion. |
| [Clone methodology repo](https://github.com/per-simmons/clone-app-pat-pro-public) | Source of one useful idea: check the look with measured tests. |

### Inside the zip

| Folder or file | Contents |
| --- | --- |
| `START-HERE.md` | This page |
| `IMAGE-PROMPT.md` | The prompt, the model name, and the spending rules |
| `CATALOGUE.md` | The Catalogue as a file |
| `references/` | The four paintings: two of Chadwick, two of Melanie |
| `frames/` | Six style frames, passes 1 to 3 |
| `layout-sketches/` | Eight sketches: A, B, C and the four table states |
| `shopify-study/` | Seven contact sheets of the site and its transitions |
| `chadwick-style-frames-kit.zip` | Scripts, fonts and cut-out art used to build the frames |

### Where copies of this page are saved

This live page is the newest copy. The Drive and GitHub copies were saved on 10 Dec 2026.

| Place | What is there |
| --- | --- |
| [Drive folder "D&D table app - vision handoff"](https://drive.google.com/drive/folders/1_2vYFAP6jSMcPqgo0O-CyjXjaDlzsaSo) | `START-HERE.md`, `CATALOGUE.md`, `IMAGE-PROMPT.md`, a small zip with the docs and the 11 pictures this page shows, and a folder named slice-art for new pictures. |
| [GitHub branch `vision-handoff`](https://github.com/argus2968/chadwick-vonbroson-sheet/tree/vision-handoff/docs/vision) | The same docs and pictures under `docs/vision/`. It sits on top of `v2`, is authored as argus2968 with no AI attribution as the repo rules ask, and is not merged. No pull request was opened. |
| The full 22 MB zip | Sent to Charlie in chat. It is over the Drive connector's 7 MB limit, so Charlie adds it to the Drive folder himself. |

### Test data

- **Demo hero.** Chadwick VonBroson: Shadar-kai, Divine Soul 1 / Fighter 1 / Swashbuckler 5, level 7, HP 70, AC 21.
- **Demo cast.** Captain Harker Brass, a Dockside Goblin Hexer, a Red-Sash Cutthroat, Brenna Copperkettle, and The Gilded Anchor tavern.
- **Demo party.** Garrick Dunstable, Margo Kettlewell, Corwin Pike.
- **Melanie.** The elf duelist in two of the reference paintings.
- **Chadwick's numbers.** Initiative +8, proficiency +3, speed 30 ft with a 30 ft hover-fly. Spell save DC 14, spell attack +6.
- **Ability checks.** STR +0, DEX +5, CON +3, INT +1, WIS +3, CHA +4.
- **Saves.** STR +1, DEX +6, CON +7, INT +2, WIS +7, CHA +8. He is proficient in CON, WIS and CHA.
- **Passives.** Perception 24, Insight 16, Investigation 14.
- **Skills.** Perception +9, Persuasion +10 and Stealth +11 with expertise. Acrobatics +8, Arcana +4, Deception +7, Insight +6, Investigation +4.
- **Cards.** +1 Rapier, Booming Blade and Green-Flame Blade at +8 to hit. Mind Sliver with a DC 14 Intelligence save. Cunning Action. Shield for +5 AC.
- **Sheet tab counts.** Ready 6, Actions 27, Bonus 3, Reactions 4, Spells 10, Items 13.
- **A foe's number.** Red-Sash Cutthroat, AC 12.
- **Source.** `chadwick_vonbroson_solo_llm.md` in the repo root. The engine's oracle test is the final word on his mechanics.
- **Names.** Plain and grounded, like the demo cast. The banlist in `CLAUDE.md` points to a whole style to avoid, beyond the names it lists.

## The next job: a full vertical slice

Charlie's next ask is one fully finished vertical slice, to check that we agree on style and general direction. His words: "FULLY COMPLETE", "pretty far", "no half-assing". This is a build request. (Agreed. The scope below is Proposed.)

### What the slice is

One short playable night at The Gilded Anchor, on a laptop and on a phone, with nothing faked and no placeholders.

1. **Arrive.** Exploration, wide shot. The dockside at Red Dusk paints in from a sketch, and a giant title slides through.
2. **Talk.** Social, close-up. The hero faces Brenna Copperkettle. One check is called and rolled.
3. **Fight.** Combat, the table layout. The party against Captain Harker Brass, a Red-Sash Cutthroat, and a Dockside Goblin Hexer who starts as an unrevealed pencil sketch.
4. **Win.** Victory and aftermath. The traces of the fight stay on the stage.

### What must be in it

- [ ] Painted art in the house style: two backdrops in layers, the hero in several poses, three foes, three allies, one NPC, and card pictures.
- [ ] The art ladder side by side: one ally as Ink, one as Portrait, the hero as Painted.
- [ ] The dice as a live 3D object, modelled in Blender.
- [ ] The table layout in all four states, with every control a player needs.
- [ ] The matchmaker running on real labels, with its fallback.
- [ ] Responses for turn start, attack roll, hit, miss, natural 20 and natural 1.
- [ ] Slashing, fire and lightning damage on the paper.
- [ ] Sneak Attack, Shield as a reaction window, a killing blow, and victory.
- [ ] The signature moves: the cut, the gust, sketch to ink to paint, the torn edge, giant titles, the hairline frame.
- [ ] The hero cut-in at turn start and on the crit.
- [ ] Whisper-level life at all times: air, light, idle motion.
- [ ] Two vibes and one single-part swap, to show the tint.
- [ ] Memory: traces on the stage and a notch on the banner.
- [ ] Sound for every response, plus ambience for each vibe.
- [ ] One use of scroll, in the arrival or a recap.
- [ ] A DM strip: pick the vibe, reveal the hidden foe, turn the drama dial.
- [ ] The phone layout at 390 × 844.

### Who makes the pictures

Pictures come from Charlie's own image tools, and nothing costs real money. (Decided by Charlie.)

- First choice: Claude generates through the Higgsfield connector, on Charlie's Higgsfield credits. He connected it on 10 Dec 2026 and it works. His balance was about 1,190 credits after the four tests.
- Second choice: Claude writes the exact prompts and a shot list, Charlie runs them in ChatGPT, where his image generation is unlimited, and drops the files into the Drive folder named slice-art.
- Claude does not use the ElevenLabs image tool. It bills real credits, about $0.28 for 4 pictures.
- The test pack below comes first. The full shot list follows, tuned by what the tests show.
- Claude cuts figures out of their backgrounds and splits backdrops into layers in code.

### How it gets built (Proposed)

- **Where.** In its own project folder, outside the repo's code branches. Charlie decides later whether it moves into `apps/web`.
- **Stack.** Svelte 5, TypeScript and Vite, to match the repo. One WebGL2 canvas sits behind the DOM. Fonts are self-hosted.
- **Rules.** The real engine in `packages/core` drives the fight if it builds in the session. If it cannot be wired in, a scripted fight emits the same event shapes, and the write-up says so plainly.
- **Sound.** Made in code with the browser's audio tools, with Higgsfield sound effects on Charlie's credits where code falls short.
- **Delivery.** A private page Charlie can open on a laptop and a phone, plus the source as a zip.
- **Checks before showing it.** Screenshots of every state on desktop and phone, at least three rounds of self-critique, and a look at the published page, not only a local render.
- **Who builds.** Claude builds it by its own eye and clicks through it the way Charlie would. A list of features that exist is not the test. How it feels is.

### Tools, checked on 10 Dec 2026

| Tool | Status |
| --- | --- |
| Blender | Works in the cloud container. `pip install bpy` gives Blender 5.3.1, and a headless script exported a d20 as a GLB file. |
| Screenshots | Playwright and Chromium are pre-installed. |
| Repo | A read-only copy of branch `v2`. Node 22 and pnpm 12 are installed. |
| Cut-outs | The Python `rembg` tool cut Chadwick out of his painting cleanly for the style frames. |
| Higgsfield | Both connectors work: "Higgsfield" for pictures, sound and 3D, and "Higgsfield Blender Bridge". Pictures use the model gpt_image_2_6 at 1 to 2 credits each. A reference picture is uploaded first and passed by its id. |

## Art test pack: four prompts, run and passed

These four prompts ran through Higgsfield on 10 Dec 2026, and the look held on all four: a place, a foe, a card and a new pose of the hero. They cost 7.25 credits in total. The prompts stay below as the pattern for the full shot list.

If a result looks like splash art or an oil painting instead of a frame from the show, run it again.

### What the tests showed

![Fit check: the new hero and the captain dropped onto the tavern backdrop](slice-art-tests/web/mock-figures-in-tavern.jpg)

The picture above is a quick fit check: the T4 hero and the T2 foe dropped onto the T1 backdrop, with nothing else done to them.

| T4, hero in a new pose | T2, foe | T3, card picture |
| --- | --- | --- |
| ![Chadwick in a ready stance](slice-art-tests/web/T4-chadwick-ready.jpg) | ![Captain Harker Brass](slice-art-tests/web/T2-harker.jpg) | ![Green-Flame Blade card picture](slice-art-tests/web/T3-greenflame.jpg) |

- The style holds without a reference picture. The foe, the tavern and the card were made from words alone.
- The hero keeps his look from the two reference paintings. Charlie is the judge of the likeness.
- Figures come back with a see-through background, so no cut-out step is needed. The background setting gets set on every request: transparent for figures, saved as PNG or WebP, and opaque for backdrops and cards. Left on auto, the model chose transparent by itself for the hero, even though the prompt asked for flat grey.
- Crimson rim light and blue fill, written into the prompt, make the figures sit in the backdrop.
- Still to do in code: figures have no shadow on the floor, and they need one shared scale.
- For the next figures: ask for more empty space around them. The captain's coat touches the edge.
- Settings used: model `gpt_image_2_6`, quality high. Backdrops at 16:9 and figures at 4:5, both at 2k, cost 2 credits each. Cards at 1:1 and 1k cost 1.25 credits.
- The full-size files are in the Drive folder slice-art.

### T1, a place with no people

Save as `T1-tavern.png`. No reference picture needed.

```text
Wide establishing shot of the inside of a dockside tavern called The Gilded Anchor, empty of people. Low timber beams, a long bar on the right, hanging brass lanterns, tall windows on the left with red dusk light pouring in from the harbour and ship masts outside. The middle of the room and the lower third of the picture are open floor, kept clear.

Environment shot rendered as an authentic frame from Netflix's Arcane, Season 2, by Fortiche Productions. Dynamic forced perspective.

Distinctly stylized 3D geometry, hand-painted diffuse textures, directional brushwork, 3d brush strokes of dried paint, simplified material detail, and cinematic directional lighting. Deep, sculpted shadows with halftone dots in shadows only, blown out highlights, extreme halation, and rich warm-cool color separation. Atmospheric crimson-and-blue-and-black palette.

Match the actual on-screen background painting of Arcane, rather than interpreting it as promotional art, splash art, concept art, or a digital oil painting.

Wide 3:2. No people, no text, no watermark, no frame.
```

### T2, a foe to cut out

Save as `T2-harker.png`. No reference picture needed.

```text
Captain Harker Brass: a broad, weathered human sea captain in his fifties with a grey-streaked beard, a long dark naval coat with brass buttons, heavy boots, and a cutlass drawn in his right hand. Full body from head to boots, three-quarter view, facing left, weight forward, ready to fight. Stern face clearly visible. Realistic metal on the cutlass and buttons.

Character action shot rendered as an authentic frame from Netflix's Arcane, Season 2, by Fortiche Productions.

Distinctly stylized 3D character geometry, sculpted hair masses, hand-painted diffuse textures, directional brushwork, 3d brush strokes of dried paint, simplified material detail, matte skin shading, and cinematic directional lighting. Deep, sculpted shadows with halftone dots in shadows only, blown out highlights, extreme halation, and rich warm-cool color separation. He is lit as if standing in a red dusk scene: strong crimson rim light from behind, cool blue fill from the front.

Match the actual on-screen character rendering of Arcane, rather than interpreting him as promotional art, splash art, or a digital oil painting.

Background: one flat, even, dark grey colour with nothing in it, so the figure can be cut out. The whole figure is inside the picture with empty space on every side.

Vertical 4:5. No text, watermark, or frame.
```

### T3, a card picture

Save as `T3-greenflame.png`. No reference picture needed.

```text
Close-up of a slender steel rapier blade mid-slash on a rising diagonal, wreathed in vivid green fire that leaps off the tip toward the upper right. A gloved hand and brass hilt at the lower left edge. No face in the picture.

Action close-up rendered as an authentic frame from Netflix's Arcane, Season 2, by Fortiche Productions.

Distinctly stylized 3D geometry, hand-painted diffuse textures, directional brushwork, 3d brush strokes of dried paint, simplified material detail, and cinematic directional lighting. Deep, sculpted shadows with halftone dots in shadows only, blown out highlights, extreme halation, and rich warm-cool color separation. Realistic metal on the blade and hilt. Atmospheric crimson-and-black background.

Match the actual on-screen rendering of Arcane, rather than interpreting it as promotional art, splash art, or a digital oil painting.

Square 1:1. No text, watermark, or frame.
```

### T4, the hero in a new pose

Save as `T4-chadwick-ready.png`. Attach one of the two Chadwick paintings as the reference.

```text
Use the exact character from the reference image, faithfully preserving his facial likeness, physique, hair, armor, clothing, and equipment. High character likeness.

Full body from head to boots, three-quarter view, facing right. He stands in a low ready stance with his rapier drawn and pointed forward, his cloak blowing behind him. Face clearly visible. Realistic metal on rapier and armor.

Character action shot rendered as an authentic frame from Netflix's Arcane, Season 2, by Fortiche Productions.

Distinctly stylized 3D character geometry, sculpted hair masses, hand-painted diffuse textures, directional brushwork, 3d brush strokes of dried paint, simplified material detail, matte skin shading, and cinematic directional lighting. Deep, sculpted shadows with halftone dots in shadows only, blown out highlights, extreme halation, and rich warm-cool color separation. He is lit as if standing in a red dusk scene: strong crimson rim light from behind, cool blue fill from the front.

Match the actual on-screen character rendering of Arcane, preserving the character's distinctive appearance through the stylization, rather than interpreting him as promotional art, splash art, or a digital oil painting.

Background: one flat, even, dark grey colour with nothing in it, so the figure can be cut out. The whole figure is inside the picture with empty space on every side.

Vertical 4:5. No text, watermark, or frame.
```

## Open questions and next steps

Eight questions are open. The next job is the vertical slice.

### Open questions

- [ ] Is the table layout the pick?
- [ ] What mix of sound is right: made in code, or Higgsfield sound effects on credits? The slice tries both.
- [ ] With no light and dark mode, do players still get a brightness or contrast setting for comfort?
- [ ] Does the hero's likeness in the new pose pass Charlie's eye? The style itself held for a place, a foe and a card.
- [ ] Where does scroll fit: recap, character screen, travel, or somewhere else?
- [ ] Is the first slice right? Proposed: turn start, attack roll, hit, miss, natural 20; slashing, fire and lightning; Sneak Attack; a reaction window; killing blow and victory; Red Dusk plus one swap.
- [ ] Which class and subclass moves come first?
- [ ] What is the product's real name?

### Next, in order

1. Done on 10 Dec 2026: the four test prompts ran through Higgsfield and the look held. Charlie checks the hero's likeness.
2. Claude writes the full shot list, tuned by the tests, and generates it through Higgsfield.
3. Claude builds the vertical slice: arrive, talk, fight, win.
4. Charlie judges the slice for style and direction, and the plan is corrected from what he says.

### Not yet discussed (Claude's additions, unconfirmed)

- A reduced-motion setting, and no game fact shown by colour alone.
- An effects budget per device, so phones stay smooth.
- A layout for the DM's own screen.
- A check that every effect still works offline.
- Whether a phone can cut out an uploaded portrait with no internet.

## Opening prompt for a fresh chat

Paste this as the first message of a new chat, with the handoff zip attached.

```text
We are designing the look, feel and layout of my private D&D 5e table app.

First read this page all the way through:
https://claude.ai/artifact/KMd1u1BDhMaByBX7aRjDjL

Then open the Catalogue and the two canvases it links, and look at the
pictures in the zip I attached.

Rules:
- Answer short and plain. I skim.
- Show pictures instead of describing them.
- Do not build until I ask.
- Mark your own ideas as proposals.
- I am pushing for an experience and art style that feels alive and
  interactive. Aim high.

When you have read everything, tell me in five lines what we are building
and what you would do next.
```
