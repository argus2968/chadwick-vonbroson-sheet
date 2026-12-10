# Image prompt and production tools

Saved 10 Dec 2026. Part of the handoff for the D&D table app. Read `START-HERE.md` first.

## The rule

- Every picture in the app comes from the image generator.
- Every 3D thing comes from Blender or from code.
- Shaders, particles, paper effects and motion are written by hand.

## Who makes the pictures

- **Pictures come from Charlie's own image tools. Nothing should cost real money.**
- The model he named is **GPT-Image-2.6 Sunburst** (`gpt-image-2.6-sunburst`).
- **First choice: the Higgsfield connector**, on Charlie's Higgsfield credits. It is the server at mcp.higgsfield.ai. It is added to his Claude account, but its sign-in was unfinished on 10 Dec 2026, so its tools were not loaded. He finishes it at claude.ai/customize/connectors and starts a new session. Then Claude can generate directly.
- **Second choice: ChatGPT.** Claude writes the exact prompts and a shot list, Charlie runs them in ChatGPT, where his image generation is unlimited, and drops the files into the Drive folder named slice-art.
- Claude does not use the ElevenLabs image tool. It bills real credits, about $0.28 for 4 pictures.
- **No image has been generated yet.** The four test prompts are in `START-HERE.md`, under "Art test pack".
- Claude cuts figures out of their backgrounds (the Python `rembg` tool worked well) and splits backdrops into layers in code.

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

## First test to run

The four ready prompts are in `START-HERE.md`, under "Art test pack": a place with no person in it, a foe to cut out, a card picture, and the hero in a new pose. Compare the results with the four paintings in `references/`.

For figures that must be cut out, ask for one flat, even, dark grey background and the whole figure inside the picture, and describe the light on the figure instead of the scene behind it.

## What the look must keep

Taken from the four reference paintings:

- Flat planes of brushwork under hard light, not smooth gradients.
- A crimson and black world, with cold blue as the counter-colour (for the Red Dusk vibe; other vibes bring their own colours).
- Rim light from behind the figure. Blown-out highlights that glow.
- Wind in hair and cloak. A blade on a diagonal.
- Steel and brass that look like real metal.
- Halftone dots in the shadows only.
- Colour fringing on cloak edges only.
