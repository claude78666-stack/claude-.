#!/usr/bin/env python3
"""Preview animatic assets for a script JSON: temp voices (macOS `say`, written to files, never played),
one captioned still per line from the Blender preview frames, and a cut list for DaVinci Resolve.

Usage: python3 scripts/make_animatic.py episodes/ep01v3.json flow/blender_v3 out_dir
"""
import json, pathlib, subprocess, sys, wave, array
from PIL import Image, ImageDraw, ImageFont, ImageOps

script, frames, out = map(pathlib.Path, sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)
ep = json.loads(script.read_text())
CLIP = ep["clip_seconds"]
W, H = 1080, 1920
SR = 44100
VOICE = {"narrator": ("Ralph", 190), "milo": ("Eddy (English (US))", 215), "buffer": ("Flo (English (US))", 220), "popup": ("Fred", 185)}
COLOR = {"narrator": "#ffffff", "milo": "#ffb347", "buffer": "#7fe9ff", "popup": "#ff5468"}
FONT = "/System/Library/Fonts/Supplemental/Impact.ttf"
font = lambda s: ImageFont.truetype(FONT, s)


def say(text, voice, rate, path):
    subprocess.run(["say", "-v", voice, "-r", str(rate), "--file-format=WAVE", "--data-format=LEI16@44100", "-o", str(path), text], check=True)
    with wave.open(str(path)) as w:
        a = array.array("h"); a.frombytes(w.readframes(w.getnframes()))
    return a


def bleep(sec):
    import math
    return array.array("h", (int(9000 * math.sin(2 * math.pi * 1000 * i / SR)) for i in range(int(sec * SR))))


total = CLIP * len(ep["clips"])
mix = array.array("h", bytes(2 * int(total * SR)))
cuts = []
for ci, clip in enumerate(ep["clips"]):
    t0 = ci * CLIP
    lines = clip["lines"]
    for li, (at, who, text) in enumerate(lines):
        nxt = lines[li + 1][0] if li + 1 < len(lines) else CLIP
        room = nxt - at - 0.1
        voice, rate = VOICE[who]
        # voice, sped up until it fits before the next line
        for r in (rate, rate + 30, rate + 60, rate + 90):
            parts = text.split("[BLEEP]")
            pcm = array.array("h")
            for pi, p in enumerate(parts):
                if p.strip():
                    pcm += say(p, voice, r, out / "tmp.wav")
                if pi < len(parts) - 1:
                    pcm += bleep(0.45)
            if len(pcm) / SR <= room:
                break
        start = int((t0 + at) * SR)
        for i, v in enumerate(pcm):
            j = start + i
            if j < len(mix):
                mix[j] = max(-32767, min(32767, mix[j] + v))
        # picture: start frame for the first half of the clip, end frame after
        if "--overlay" in sys.argv:   # transparent layer to put over a moving background
            im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        else:
            src = frames / f"{clip['name']}_{'start' if at < CLIP / 2 else 'end'}.jpg"
            im = Image.open(src).convert("RGB").resize((W, H), Image.LANCZOS)
            if clip.get("gray"):
                im = ImageOps.grayscale(im).convert("RGB")
        d = ImageDraw.Draw(im)
        # battery
        if clip["battery"]:
            b = clip["battery"][0] if at < CLIP / 2 else clip["battery"][1]
            d.rounded_rectangle((720, 120, 1020, 210), 22, fill="#ffffff", outline="#14121c", width=7)
            d.rounded_rectangle((740, 140, 740 + int(150 * b / 100) + 8, 190), 8, fill="#e2334d")
            d.rounded_rectangle((740, 140, 900, 190), 8, outline="#14121c", width=5)
            d.text((915, 165), f"{b}%", font=font(64), fill="#e2334d", anchor="lm", stroke_width=3, stroke_fill="#14121c")
        if clip.get("hook") and at == 0:
            d.text((W // 2, 420), clip["hook"], font=font(130), fill="#ffd23f", anchor="mm", stroke_width=12, stroke_fill="#14121c")
        if clip.get("vote") is not None and at >= clip["vote"]:
            d.rectangle((0, 0, W, H), fill=None)
            for k, (key, txt, col) in enumerate((("A", "MAPS", "#ff5468"), ("B", "FAMILY GROUP CHAT", "#3ea8ff"), ("C", "CAMERA ROLL", "#57d977"))):
                y = 560 + k * 220
                d.rounded_rectangle((70, y, 1010, y + 180), 34, fill="#f3e9d2", outline="#14121c", width=10)
                d.rounded_rectangle((70, y, 250, y + 180), 34, fill=col, outline="#14121c", width=10)
                d.text((160, y + 92), key, font=font(140), fill="#ffffff", anchor="mm", stroke_width=8, stroke_fill="#14121c")
                d.text((280, y + 92), txt, font=font(72), fill="#14121c", anchor="lm")
            d.rounded_rectangle((150, 1250, 930, 1370), 30, fill="#ff2b3a", outline="#14121c", width=9)
            d.text((W // 2, 1312), "COMMENT A, B OR C", font=font(84), fill="#ffffff", anchor="mm")
        # caption (bleeped word shown as F*** on a black bar)
        cap = text.upper().replace("[BLEEP]", "F***")
        words, rows, cur = cap.split(), [], ""
        for w_ in words:
            if len(cur) + len(w_) > 16 and cur:
                rows.append(cur); cur = w_
            else:
                cur = (cur + " " + w_).strip()
        rows.append(cur)
        y = 1300 if clip.get("vote") is None or at < clip["vote"] else 1480
        for row in rows:
            if "F***" in row:
                bx = d.textbbox((W // 2, y), row, font=font(96), anchor="mm")
                d.rectangle((bx[0] - 10, bx[1] - 8, bx[2] + 10, bx[3] + 8), fill="#000000")
            d.text((W // 2, y), row, font=font(96), fill=COLOR[who], anchor="mm", stroke_width=9, stroke_fill="#14121c")
            y += 110
        name = f"s{ci + 1}_{li + 1}.png"
        im.save(out / name)
        cuts.append({"file": name, "start": round(t0 + at, 3), "dur": round(nxt - at, 3)})

with wave.open(str(out / "voice_temp.wav"), "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(mix.tobytes())
(out / "tmp.wav").unlink(missing_ok=True)
(out / "cuts.json").write_text(json.dumps({"fps": 25, "total": total, "cuts": cuts}, indent=1))
print(len(cuts), "stills,", total, "s")
