# Episode 1 — realistic run (approved by the owner)

Everything free. Two stages: **A** makes one realistic start frame per shot with Nano Banana (free Gemini app),
**B** animates each start frame in Flow. Do the shots in this order: **5, 1, 2, 4, 3**.

Files to upload (all in the repo, raw links below the table):

| Purpose | File |
|---|---|
| Milo reference (every shot) | `flow/real/milo_sheet_real.png` |
| Buffer reference (shots 2–5) | `flow/real/buffer_real.png` |
| Layout for shot N | `flow/previs/shotN_start.jpg` |

Raw base: `https://raw.githubusercontent.com/claude78666-stack/claude-./ccr-4910e618-y5149t/channel/`

Save results in `~/Desktop/work/channel/flow_ep01/` and upload each to the Drive folder `you-did-this-handoff`.

---

## Stage A — realistic start frames (Nano Banana, 9:16)

For each shot: new chat, Create image, aspect ratio 9:16, upload the Milo sheet, the Buffer sheet (not for shot 1)
and that shot's layout frame, then paste the prompt below exactly. Save as `shotN_start_real.png`.

Check before moving on: same face, hair and outfit as the Milo sheet; Buffer looks like his sheet; the layout
(camera angle, where Milo stands, what he is doing) matches the layout frame; no text, captions or watermark
except a small Gemini sparkle. At most 2 retries per shot. If the daily image limit is hit, stop and report.

**Shared ending for every Stage A prompt** (paste after the shot text):
`Use the first image (character sheet) for Milo's exact face, curly dark-brown hair, orange hoodie with white drawstrings, navy jeans and red sneakers. Use the Buffer image for Buffer exactly. Use the cartoon layout image only for the camera angle, framing and poses; everything must look like a real photograph from a cinema camera, real materials, real light, shallow depth of field. Vertical 9:16. No text, no captions, no logos.`

**Shot 5 — three doors**
`Photorealistic film still. A dark starry void with a glossy black mirror floor. Three tall glowing doors stand side by side: left door red with a white map-pin symbol, middle door blue with a white chat-bubble symbol, right door green with a white camera symbol; each door casts its coloured light onto the floor. Milo stands in front of the middle door with his back to the camera, small in the frame; Buffer floats at his right shoulder, glowing.` + shared ending

**Shot 1 — bedroom, 3 AM**
`Photorealistic film still. A cosy dark bedroom at 3 AM: bookshelf with a plant, two posters, a string of coloured fairy lights, purple curtains and a starry window. Milo sits up in bed under a blue blanket holding a phone in both hands; the phone's cold blue-white glow lights his sleepy, half-closed eyes. Three-quarter front view. Buffer is not in this image.` + shared ending (leave out the Buffer sentence)

**Shot 2 — inside the phone**
`Photorealistic film still with real-world VFX. Inside a phone: a bright blue-violet sky full of giant glossy rounded app icons, each the size of a car, floating like platforms, with tiny sparkles in the air. Milo stands on a blue app icon, arms slightly out for balance, looking around amazed; a staircase of three icons rises to the right. Buffer is not visible yet. Side view.` + shared ending

**Shot 3 — boss fight**
`Photorealistic film still with real-world VFX. A neon synthwave arena: dark glossy floor with a glowing pink grid, a huge orange-pink sunset disc, purple mountains, two neon pillars. Milo stands on the left in a nervous fighting stance, Buffer above his shoulder. On the right floats the boss: a giant glowing computer pop-up window (white panel, red title bar) with angry eyes, eyebrows and zigzag teeth, and two real red boxing gloves floating in front of it. Wide side view.` + shared ending

**Shot 4 — Dark Mode**
`Photorealistic black-and-white film still, no colour at all. A rainy city street at night: wet reflective pavement, apartment buildings with lit windows, one street lamp on the left, steady rain. Milo stands small in the middle of the road with Buffer beside him, both looking around nervously. Low angle looking up the street; dark sky between the buildings.` + shared ending

---

## Stage B — Flow (one generation per shot)

For each shot: start a new video, choose the free/lite model, use `shotN_start_real.png` as the **first frame**
(if Flow only offers "ingredients", add it plus the Milo sheet there), set vertical 9:16, paste the prompt.
**Check the price shows 10 credits or less before pressing generate.** One generation only. If Milo's face,
hair or outfit changes, or Buffer turns into something else, stop and report; do not retry.
Save as `shotN.mp4`.

Every Flow prompt starts with this line:
`Photorealistic live-action footage continuing exactly from the first frame. Keep Milo's face, curly hair, orange hoodie, navy jeans and red sneakers identical for the whole clip. Buffer is a glowing white orb with a small cute face and a ring of glowing cyan-white lights. No speech, no subtitles, no text, no extra people.`

**Shot 5:** `0-8 s: Milo slowly turns his head from the red door to the blue door to the green door and back, shifting his weight, unable to choose; the doors pulse softly; Buffer bobs gently. Camera: very slow push-in, nothing else moves.`

**Shot 1:** `0-3 s: he scrolls, eyelids drooping, head nodding. 3-5 s: the phone screen flares bright white-blue and rings of light spin out of it; his eyes snap wide open. 5-8 s: the phone floats out of his hands and the light pulls him toward the screen as the frame fills with white light. Camera: slow push-in, slight shake at the end.`

**Shot 2:** `0-4 s: Milo hops up the staircase of three app icons, one hop at a time, arms out for balance, amazed. 4-5 s: Buffer pops into existence beside his head with a sparkle; Milo flinches. 5-8 s: they look at each other, Buffer's ring of lights slowly spinning. Camera: side view that rises with Milo, then a gentle push-in on both.`

**Shot 4:** `0-3 s: they look around nervously in the rain. 3-8 s: an enormous human finger slowly comes down from the sky between the buildings, pointing at them; Milo leans back and looks straight up, mouth open; Buffer hides behind him. Black and white only. Camera: low angle, slow tilt up toward the finger.`

**Shot 3:** `0-3 s: the pop-up window bobs and jabs a boxing glove toward Milo, who leans back scared. 3-6 s: Milo throws a stream of small glowing phone screenshots at the window; it shakes and turns pink. 6-8 s: the window bursts into white and red shards and confetti with a bright flash; Milo throws both arms up and jumps. Camera: locked wide side view, shake on the explosion.`

---

## Report back

For each shot: the start frame (pass / retries), the Flow price shown, which reference mode worked, and anything
off-model. Upload every `shotN_start_real.png` and `shotN.mp4` to the Drive folder.
