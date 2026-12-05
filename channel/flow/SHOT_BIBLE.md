# Stuck In My Phone — Episode 1 shot bible for Flow

Goal: five 8-second vertical clips (9:16) where Milo and Buffer look the same in every clip, using the
50 free daily credits once, with no wasted generations.

Files in this folder:
- `character_sheet.png` — Milo turnaround, expressions, Buffer, colour palette. The identity reference.
- `previs/shotN_start.jpg`, `previs/shotN_end.jpg` — 3D preview of how each shot begins and ends
  (framing, poses, set layout, lighting). 1080x1920.

## Rules so no credits are wasted

1. **Reference first.** Every generation must use an image, never text alone. In order of preference:
   a. Frames to video: `shotN_start.jpg` as the first frame (and `shotN_end.jpg` as the last frame if the
      free model allows it).
   b. Ingredients to video: `character_sheet.png` as the ingredient.
   If the free model accepts neither, STOP and tell the user. Do not fall back to text-only.
2. **Check the price before each click.** If a clip costs more than 10 credits, stop.
3. **One clip at a time.** After each clip, grab a frame and compare with the character sheet:
   orange hoodie, white drawstrings, navy jeans, red sneakers, dark-brown messy hair, no glasses/hat/beard,
   Buffer is a ring of 8 glowing dots with a face. If it is wrong, stop and report; do not retry on your own.
4. **Order: shot 5, 1, 2, 4, 3.** Simplest first, hardest (the fight) last.
5. Copy the prompts exactly. Do not add or shorten. No audio is needed; voices are added later.

## Style line (start of every prompt)

Pick ONE and use it for all five shots:

- STYLE A (3D animated film, recommended):
  `Stylized 3D animated feature film, same characters and art style as the reference image, soft cinematic lighting, smooth appealing animation.`
- STYLE B (realistic):
  `Photorealistic live-action footage of the same character and outfit as the reference image translated to a real person, cinematic lighting, shallow depth of field.`

## Character line (second line of every prompt)

`Milo: young man, big round head, messy dark-brown hair with a tuft on top, big round brown eyes with dark eye bags, plain orange pullover hoodie with two white drawstrings and a front pocket, navy jeans, red sneakers with white soles. Buffer: a floating ring of eight glowing cyan-to-white dots around a small round white face, no body, no limbs, the size of Milo's head. Keep both exactly as in the reference for the whole clip. No speech, no subtitles, no text, no logos, no extra characters.`

## Shots

### Shot 1 — Bedroom, 3 AM (start: shot1_start.jpg, end: shot1_end.jpg)
`[STYLE] [CHARACTER] Vertical 9:16. A cosy dark bedroom at 3 AM: bookshelf with a plant, two posters, a string of coloured fairy lights, purple curtains and a starry window. Milo sits up in bed under a blue blanket holding a phone in both hands, its cold glow on his sleepy face. 0-3 s: he scrolls, eyelids drooping, head nodding. 3-5 s: the phone screen flares bright white-blue and rings of light spin out of it; his eyes snap wide open. 5-8 s: the phone floats out of his hands and the light pulls him toward the screen as the whole frame fills with white light. Camera: slow push-in from a three-quarter front view, slight shake at the end. Buffer does not appear in this shot.`

### Shot 2 — Home screen (start: shot2_start.jpg, end: shot2_end.jpg)
`[STYLE] [CHARACTER] Vertical 9:16. Inside a phone: a bright blue-violet sky full of giant glossy rounded app icons floating like platforms, tiny sparkles in the air. 0-1 s: Milo drops in from above and lands on a blue icon with a squash. 1-5 s: he hops up a staircase of three icons, one hop at a time, arms out for balance, looking around amazed. 5-6 s: Buffer pops into existence beside his head with a sparkle; Milo flinches. 6-8 s: they look at each other, Buffer's ring of dots slowly spinning. Camera: side view that rises with Milo, then a gentle push-in on the two of them.`

### Shot 3 — Boss fight (start: shot3_start.jpg, end: shot3_end.jpg)
`[STYLE] [CHARACTER] Vertical 9:16. A neon synthwave arena: dark glossy floor with a glowing pink grid, huge orange-pink sunset disc, purple mountains, two neon pillars. Milo stands on the left in a nervous fighting stance; Buffer hovers above his shoulder. On the right floats the boss: a giant white computer pop-up window with a red title bar, angry cartoon eyes and eyebrows, zigzag teeth, and two red boxing gloves floating in front of it. 0-3 s: the window bobs and jabs a glove toward Milo, who leans back scared. 3-6 s: Milo throws a stream of small glowing phone screenshots at the window; it shakes and turns pink. 6-8 s: the window bursts into white and red shards and confetti with a bright flash; Milo throws both arms up and jumps. Camera: locked wide side view, shake on the explosion.`

### Shot 4 — Dark Mode (start: shot4_start.jpg, end: shot4_end.jpg)
`[STYLE] [CHARACTER] Vertical 9:16. Entirely black and white, no colour anywhere. A rainy city street at night: wet reflective pavement, a row of apartment buildings with lit windows, one glowing street lamp on the left, steady rain. Milo stands small in the middle of the road, Buffer floating beside him. 0-3 s: they look around nervously. 3-8 s: an enormous dark human finger slowly comes down from the sky between the buildings, pointing at them; Milo leans back and looks straight up with his mouth open, Buffer shrinks behind him. Camera: low angle, slow tilt up toward the finger.`

### Shot 5 — Three doors (start: shot5_start.jpg, end: shot5_end.jpg)
`[STYLE] [CHARACTER] Vertical 9:16. A dark starry void with a glossy mirror floor. Three tall glowing doors stand side by side: left door red with a white map-pin symbol, middle door blue with a white chat-bubble symbol, right door green with a white camera symbol. Each door casts its colour onto the floor. Milo stands in front of them with his back to the camera, Buffer floating at his right side. 0-8 s: Milo slowly turns his head from the red door to the blue door to the green door and back, shifting his weight, unable to choose; the doors pulse softly. Camera: very slow push-in, nothing else moves.`

## After generating

Save as `shot1.mp4` … `shot5.mp4` in `~/Desktop/work/channel/flow_ep01/`. Report for each: credits used,
which reference mode worked, and anything off-model.

## Blender preview (added)

`flow/blender/` holds the same character and shots built in Blender (Cycles), made by `blender/build_previs.py`:

- `character_sheet.jpg` + `character_sheet.blend` — Milo turnaround, four expressions, Buffer calm and scared. Use this sheet as the character reference image.
- `shotN_<name>_start.jpg` and `shotN_<name>_end.jpg` for all five shots — the first and last moment of each shot (camera, pose, placement).

These have softer, more film-like lighting than the `previs/` frames, so they pull Flow toward the film-quality look. The `previs/` start and end frames still show the exact motion for each shot.

## REALISTIC VERSION (chosen by the owner) — use this pipeline

The episode is made live-action realistic. Use STYLE B, and replace the [CHARACTER] line in every shot prompt with:

`Milo: the same 20-year-old young man as in the reference sheet, slim, warm light-brown skin, messy curly dark-brown hair, dark brown eyes, slightly tired friendly face, bright orange pullover hoodie with two white drawstrings and a front pocket, dark navy jeans, red sneakers with white soles. Buffer: a tennis-ball-sized glossy white glowing orb with a simple cute face (two black oval eyes, tiny mouth), circled by a ring of eight small glowing spheres fading white to cyan, floating at shoulder height.`

Steps, all free:

1. **Character sheets (Nano Banana):** `milo_sheet_real.png` and `buffer_real.png`. Owner approves them before anything else.
2. **One realistic start frame per shot (Nano Banana):** upload `milo_sheet_real.png` + `buffer_real.png` + that shot's layout frame `previs/shotN_start.jpg`, with this prompt:
   `Recreate the composition of the cartoon layout image as a photorealistic live-action film still, vertical 9:16, cinematic lighting, shallow depth of field. Keep the same camera angle, the same positions and poses, and the same set described here: <paste the set sentence from that shot's prompt>. The person is Milo exactly as in the character sheet (same face, hair, orange hoodie, navy jeans, red sneakers). Buffer exactly as in his sheet when he appears in the layout. Real materials and real light, nothing cartoon. No text, no captions, no watermark.`
   Save as `flow_ep01/shotN_start_real.png`. Check the face matches the sheet; max 2 retries.
3. **Flow:** for each shot, use `shotN_start_real.png` as the first frame, attach the character sheets as references if the free model allows, paste the shot prompt (STYLE B + the realistic character line), check the price is 10 credits or less, generate once. Order 5, 1, 2, 4, 3. Stop and report if Milo's face or outfit changes.

The Blender frames in `blender/` and the frames in `previs/` are layout guides only (camera, pose, placement). They are never used directly as Flow frames, because their toy look would carry into the video.

### Approved inputs from Nano Banana (in `flow/real/`)
- `milo_sheet_real.png` — realistic Milo: 4 full-body views + 4 expression close-ups. Attach with every shot.
- `buffer_real.png` — realistic Buffer, calm and scared. Note: its ring has 12 lights, not 8; that is now canon, keep using this same image.
