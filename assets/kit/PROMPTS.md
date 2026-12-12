# The kit: what is in it, how each picture was asked for, how a new one gets in

The kit is the fixed set of pictures every card is made from. One pair per card **face** (14 faces), one pair per
creature **kind**. Nothing in the game has a picture of its own: no creature, no spell, no item. That is the whole
point of the kit, and the reason the cost of art does not grow with the size of the game.

A pair is always two files of the same picture: the painting, and a pen drawing of exactly that painting. The card
shader lifts the ink lines off the pen drawing and lets the paint arrive over it, so the two must line up.

`index.json` in this folder says what the kit holds. The stage reads it and nothing else: a picture that is not
listed there does not exist for the game, and a face or kind that is not there yet borrows the nearest one and says
so once in the console.

## What is here now (12 Dec 2026)

| | Files | Made with | Note |
|---|---|---|---|
| 9 faces | `faces/<face>.webp`, `faces/<face>_ink.webp`, 512×768, opaque | GPT Image 2.6 through Higgsfield, 10 and 11 Dec | `steel fire cold lightning thunder acid psychic ward plain` |
| 3 subjects | `subjects/<kind>.webp` (cut-out, see-through), `subjects/<kind>_ink.webp` (opaque, on cream), 512×768 | same, 11 Dec, then cut out of their plank backgrounds on 12 Dec | `humanoid goblinoid party`. Stand-ins: see below |
| 3 tokens | `tokens/tok_seal.webp`, `tok_tri.webp`, `tok_gem.webp` | same, 10 Dec | action, bonus action, reaction |

Missing: 5 faces (`poison necrotic radiant force healing`), and a subject for 12 of the 14 creature types.

## Rules every kit picture keeps

1. Tall, two wide for three high. At least 688×1024 as made; shipped at 512×768 WebP.
2. No text, letters, numbers, runes, borders or frames in the picture. All lettering is drawn by the app.
3. **A face** fills the frame to every edge. Its upper third is calmer and darker (the big number sits there), and
   so is the strip a fifth of the way up from the bottom (the name sits there).
4. **A subject** is one bold object or bust on nothing: transparent background, no wall, no floor, no cast shadow,
   no ground plane. Its mass sits in the upper two thirds, with at least 6% clear margin on every side. Lit hard from
   the upper left, with a thin rim light on its right edges. A silhouette that reads when the card is 120 pixels
   wide. One accent colour.
5. **The pen twin** is made from the finished painting, as a reference picture, never from words alone. For a
   subject it is delivered opaque on cream paper: the app takes the cut-out shape from the painting only, because
   two cut-outs from two generations never agree to the pixel.
6. **One accent colour survives into the pen twin**, as a flat watercolour wash, and nothing else is coloured. It is
   what makes a hand of drawings readable at a glance (the orange in fire, the blue star on the shield).
7. Humanoid and party subjects are objects, never faces. A face makes the card one person; "humanoid" has to stand
   for a bandit and a bishop.

## The style block

Faces were painted with one of the owner's reference paintings attached, and this sentence:

```text
Painted in exactly the style of the reference picture: Arcane by Fortiche, thick directional brushstrokes of dried paint, flat planes of colour under hard light, blown-out highlights that glow. No text, no numbers, no border, no people.
```

The reference painting is not in this repository. For a new face, attach two of the existing faces instead
(`faces/fire.webp` and `faces/steel.webp`) and say "in exactly the style of these two pictures". They carry the look.

Subjects were painted without a reference, with the style lines from `docs/IMAGE-PROMPT.md`:

```text
Rendered as an authentic painted prop close-up from Netflix's Arcane, Season 2, by Fortiche Productions. Hand-painted diffuse textures, directional brushwork, 3d brush strokes of dried paint, flat planes of colour under hard light, deep sculpted shadows with halftone dots in the shadows only, blown out highlights, extreme halation, rich warm-cool colour separation. Match the actual on-screen painted look of Arcane, rather than promotional art, splash art, concept art or a digital oil painting.
```

## A face: the painting

The frame is the same for every face. Only the middle sentence changes.

```text
A full-bleed painted card face, portrait, filling the whole frame to every edge with no border and no frame. Subject: <NAME>. <WHAT IT IS, AS PAINT>. The upper third is calmer and darker so that text can sit there later. Abstract, no objects, no figures. <STYLE SENTENCE>
```

The nine that exist, exactly as asked:

| Face | The middle sentence |
|---|---|
| fire | Sweeping tongues of flame rising from the lower left, orange, vermilion and deep crimson, with a pale yellow core and dark char at the bottom. |
| cold | A burst of sharp ice crystals growing from the lower centre, pale blue, white and deep indigo, with frost ferns creeping in from the edges. |
| lightning | One forked bolt of white-blue lightning cutting diagonally from the upper right to the lower left across a dark storm-violet field, with a faint glow around it. |
| thunder | Concentric shock rings bursting outward from the lower centre, slate blue, pale steel and deep indigo, the air visibly shaken, with a hard white flash at the centre. |
| steel | (STEEL, for a sword cut.) A cold brushed-steel field, grey-blue and silver, with one long clean diagonal slash of bright light across it from the lower left to the upper right, and a few thin scratches. No weapon. A crimson rim glow at one edge. |
| psychic | A violet and magenta field where the same jagged shape repeats three times slightly out of line, like a print with its colour plates slipped, with a thin bright splinter of light at the centre. No faces. |
| acid | A sickly yellow-green field with dark pitted holes eaten into it, bright lime rims around each hole, and a few drips running down. |
| ward | (A WARD, for a protective spell.) A calm deep teal field with a simple geometric ward of thin brass lines, two concentric circles and a diamond, glowing softly at the lower centre. Brass that looks like real metal. No letters, no runes. |
| plain | (PLAIN, for a skill or a move that is not magic.) Dark oxblood leather and worn brass, a quiet field of deep crimson-brown with a soft diagonal sweep of lighter brushwork from the lower left, like a cloak turning. |

The five still to make, written in the same family. Each must stay clear of the face it could be mistaken for.

| Face | The middle sentence | Must not look like |
|---|---|---|
| poison | A murky bottle-green and black field with slow coils of dark green vapour rising from the lower centre, and thin purple veins spreading through it like stain through cloth. No holes, no drips. | acid (yellow, eaten holes) |
| necrotic | A dead grey-black field where the paint itself is cracked and flaking, with a spreading stain of bruise violet and sick pale green from the lower centre, and ash lifting off the cracks. | plain, psychic |
| radiant | A blinding burst of white-gold light from the upper centre, long straight rays over pale gold and warm white, with one deep blue shadow at the bottom for the light to be bright against. | fire (no flames, no orange, straight rays) |
| force | A deep indigo field bent by an invisible push from the lower left: brush strokes bowed outward like glass under pressure, one hard thin arc of pale violet-white where the push ends. No rings. | thunder (rings), lightning (a bolt) |
| healing | A warm dawn field of soft gold and leaf green, with one clear ribbon of pale light rising in a slow curve from the lower centre, and small flecks of gold lifting off it. Calm. | ward (teal, geometry), radiant (blinding) |

## A face: its pen twin

Made with the finished painting attached. The frame, exactly as used:

```text
Redraw this exact picture with exactly the same composition: <THE SAME SHAPES, NAMED> in the same places and the same size, filling the frame to every edge. Change only the medium: a pen and ink drawing on warm cream paper, like a plate from an old explorer's sketchbook. Confident dark sepia-black ink contour lines round <THE SHAPES>, cross-hatching where the picture is dark, bare paper where it is brightest, the background brush strokes drawn as loose directional hatching, a few faint pencil construction lines. No colour anywhere, with one exception: <THE ONE THING> keeps a flat <COLOUR> watercolour wash, the only colour on the page. No text, no signature, no border.
```

The accent each existing twin kept: fire orange, cold pale blue, lightning a narrow pale violet wash along the bolt,
thunder pale blue rings, steel a thin steel-blue wash along the cut, psychic magenta shards, acid yellow-green rims,
ward gold-yellow rings, plain a thin crimson streak. For the five: poison bottle green, necrotic bruise violet,
radiant gold, force pale violet, healing leaf green.

## A subject: the painting, and its pen twin

The three that exist were asked for "hanging on a wall of dark tarred timber planks". That put a tavern wall on
every creature card, wherever it stood. On 12 Dec they were cut out of the planks, and the card now paints its
ground from the place it stands in. They are stand-ins of the right kind in the wrong form: a new subject is asked
for with no wall at all.

```text
One bold emblem, centred in the upper two thirds of a tall vertical picture: <THE OBJECT, IN ONE SENTENCE>. Isolated on a fully transparent background: no wall, no floor, no cast shadow. Hard warm light from the upper left, deep black shadows on the object itself, a thin <COLOUR> rim light on its right edges. A simple strong silhouette that reads clearly when the picture is very small. <STYLE LINES> Vertical 2:3. No people, no hands, no text, no letters, no border, no frame.
```

The object sentences of the three that exist:

- humanoid: two crossed steel corsair sabres with brass basket hilts, a torn crimson silk sash knotted where the blades cross
- goblinoid: a goblin war mask made of hammered scrap iron and yellowed bone, with two long pointed ears of beaten tin, a jagged grin of iron teeth, and two empty slanted eye holes with a faint sickly yellow-green glow inside, hanging from a bent nail
- party: a round steel buckler shield with a large five-pointed star in pale blue enamel at its centre and a blue silk ribbon tied to its rim (cold blue-white light, warm orange rim)

The pen twin of a subject, with the painting attached:

```text
Redraw this exact picture with exactly the same composition: <THE SAME PARTS, NAMED>, every shape in the same place and the same size. Change only the medium: a pen and ink drawing on warm cream paper, like a plate from an old explorer's sketchbook. Confident dark sepia-black ink contour lines, cross-hatching in the shadows, bare paper for the lit surfaces, a few faint pencil construction lines. Plain cream paper everywhere round the object, with nothing drawn on it. No colour anywhere, with one exception: <THE ONE THING> keeps its <COLOUR>, as a flat watercolour wash, the only colour on the page. No text, no signature, no border.
```

Which objects stand for the other twelve creature types is not decided. It is open decision OD-002 and it is
Charlie's. No new subject is generated before he has decided it.

## How a new picture gets into the kit

1. It is made outside this folder and looked at there first.
2. It is judged in the real hand, or on a real creature card in two different places, beside the ones that exist:
   run the player on the recorded fight and look. A picture that is fine alone and wrong in the row is wrong.
3. The checks: nothing lettered in it; the twin lines up with the painting to within about two pixels at 512 wide;
   the twin's bare paper is light (the shader measures it and lifts lines off it); exactly one accent colour in the
   twin; for a subject, the edge of the cut-out is clean on a light ground and on a dark one.
4. It is saved as WebP at 512×768 under the names above, and its name is added to `index.json`. For a subject,
   `fit` is `[x, y, size]`: where its middle sits on the card from the bottom left, and how big it is drawn.
5. The originals (PNG, full size) go to the shared Drive folder, not into the repository.
