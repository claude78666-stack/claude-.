# Keep Gary Alive

A vote-driven animated comedy series for YouTube Shorts and Instagram Reels. Gary slept through a zombie apocalypse and has 30 days until the rescue helicopter. Every episode ends on an A/B/C choice; the most-voted comment decides the next day.

Everything is free to make: the animation is code (Remotion), the voices come from the Gemini free tier, and the music and sound effects are synthesized by a Python script.

## Make an episode

```bash
cd channel
npm install
export GEMINI_API_KEY=...          # free key from aistudio.google.com
npm run vo -- ep01                 # voices every line, writes src/episodes/ep01.timing.json
npm run audio                      # music loop and sound effects (once)
npm run render -- ep01 out/ep01.mp4
npm run studio                     # live preview
```

## Add the next episode

1. Copy `episodes/ep01.json` to `episodes/ep02.json`. Open with the winning vote ("Most of you said B"), bump `day`, adjust the `hud` bars, write the lines and three new choices.
2. Each line names a `scene`. Existing scenes live in `src/scenes.tsx` (`bed`, `street`, `inventory`, `kevin`, `room`, `door`, `choice`); add new ones there.
3. Run `npm run vo -- ep02`, then register the episode in `src/Root.tsx`.

`renders/` holds finished episodes.
