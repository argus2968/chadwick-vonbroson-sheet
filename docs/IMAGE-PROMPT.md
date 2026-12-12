# Image prompt and production tools

Saved 10 Dec 2026. Part of the handoff for the D&D table app. Read `START-HERE.md` first.

## The rule

- Every picture in the app comes from the image generator.
- Every 3D thing comes from Blender or from code.
- Shaders, particles, paper effects and motion are written by hand.

## Who makes the pictures

- **Claude generates the pictures through the Higgsfield connector, on Charlie's Higgsfield credits.** He connected it on 10 Dec 2026 and it works. Nothing should cost real money.
- The model is **GPT Image 2.6 Sunburst**. In Higgsfield its id is `gpt_image_2_6`.
- Settings that worked: quality `high`. Backdrops at 16:9 and 2k, 2 credits. Figures at 4:5 and 2k, 2 credits. Card pictures at 1:1 and 1k, 1.25 credits. Pay from credits (`use_unlim: false`).
- Figures: ask for a transparent background (`background: transparent`, PNG). They come back already cut out. Set `background` on every request: `transparent` for figures (PNG or WebP keep it), `opaque` for backdrops and cards. Left on `auto`, the model chose transparent by itself for the hero. Describe the light on the figure ("crimson rim light from behind, cool blue fill from the front") so it sits in the backdrop.
- A reference picture (the hero's paintings) is uploaded to Higgsfield first, then passed by its id with the role `image_references`.
- Several different pictures go in one batch call. Wait for the jobs, then show them once.
- Fallback: Claude writes the prompts and Charlie runs them in ChatGPT, where his image generation is unlimited.
- Claude does not use the ElevenLabs image tool. It bills real credits.
- The four test prompts and their results are in `START-HERE.md`, under "Art test pack". The full-size files are in the Drive folder slice-art.

## Blender

- Driven headless with Python scripts.
- It works in the cloud container: `pip install bpy` gives Blender 5.3.1, and a script exported a d20 as a GLB file on 10 Dec 2026.
- Used for the dice (the one live 3D object in the painting), any rigged "living" figure, and 3D scenes.
- Charlie also has Blender at home, with a Higgsfield bridge to it.

## The prompt behind the Melanie paintings

Charlie's exact words. It was used with a reference picture of the character attached.

```text
Use the exact elf character from the reference image, faithfully preserving her facial likeness, extreme physique and body proportions (extremely, skinny, lean, curvy), hair, armor, clothing, and equipment. High character likeness.

Character action portrait rendered as an authentic frame from Netflix's Arcane, Season 2, by Fortiche Productions. Upper-body  three-quarter view, dynamic extreme forced perspective hero shot. High fantasy forest location with oversized trees. Her rapier drawn, she is in action. Stunningly beautiful face clearly visible. Realistic metal on rapier and armor.

Distinctly stylized 3D character geometry, sculpted hair masses, hand-painted diffuse textures, directional brushwork, 3d brush strokes of dried paint, simplified material detail, matte skin shading, and cinematic directional lighting. Deep, sculpted shadows with halftone dots in shadows only, blown out highlights, extreme halation, and rich warm-cool color separation. Atmospheric crimson-and-blue-and-black background.

Match the actual on-screen character rendering of Arcane, preserving the character's distinctive appearance through the stylization, rather than interpreting her as promotional art, splash art, or a digital oil painting.

Vertical 4:5. No text, watermark, or frame.
```

## Reusing it for other art

This part is Claude's proposal, with two notes from Charlie. It is not yet tested.

Keep these style lines word for word. They are what makes the look:

```text
rendered as an authentic frame from Netflix's Arcane, Season 2, by Fortiche Productions.

Distinctly stylized 3D character geometry, sculpted hair masses, hand-painted diffuse textures, directional brushwork, 3d brush strokes of dried paint, simplified material detail, matte skin shading, and cinematic directional lighting. Deep, sculpted shadows with halftone dots in shadows only, blown out highlights, extreme halation, and rich warm-cool color separation.

Match the actual on-screen character rendering of Arcane, ... rather than interpreting her as promotional art, splash art, or a digital oil painting.

No text, watermark, or frame.
```

Change only the slots:

| Slot | In the Melanie prompt | Swap in |
| --- | --- | --- |
| Subject | "the exact elf character from the reference image" | Any hero, monster or NPC with its reference attached, **or describe the subject in words** (Charlie's note) |
| Framing | "Upper-body three-quarter view, dynamic extreme forced perspective hero shot" | Wide for places, close-up for social scenes |
| Place | "High fantasy forest location with oversized trees" | The vibe's place and time of day |
| Action | "Her rapier drawn, she is in action" | The subject's own weapon and pose |
| Background colours | "crimson-and-blue-and-black" | The vibe's colours. **Colour codes also work** (Charlie's note) |
| Shape | "Vertical 4:5" | Wide for stage backdrops, tall for portraits |

## The first test, run on 10 Dec 2026

Four prompts ran through Higgsfield for 7.25 credits: a place with no person in it, a foe, a card picture, and the hero in a new pose. The look held on all four. The prompts and pictures are in `START-HERE.md`, under "Art test pack".

For the next figures, ask for more empty space around them. Shadows on the floor and one shared scale get added in code.

## What the look must keep

Taken from the four reference paintings:

- Flat planes of brushwork under hard light, not smooth gradients.
- A crimson and black world, with cold blue as the counter-colour (for the Red Dusk vibe; other vibes bring their own colours).
- Rim light from behind the figure. Blown-out highlights that glow.
- Wind in hair and cloak. A blade on a diagonal.
- Steel and brass that look like real metal.
- Halftone dots in the shadows only.
- Colour fringing on cloak edges only.
