#!/usr/bin/env python3
"""Generate the 3D-look artwork for an episode with Nano Banana (Gemini image models).

Usage: python3 scripts/make_art.py ep01 [shot_id ...] [--force]
Reads episodes/<ep>.art.json, writes public/<ep>/art/<shot>.jpg.
Shots can list earlier shots as `refs`, so characters stay consistent.
Needs GEMINI_API_KEY in the environment.
"""
import base64, json, os, pathlib, subprocess, sys, time, urllib.request, urllib.error

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODELS = ["gemini-3-pro-image", "gemini-nano-banana-2.1", "gemini-3.1-flash-image", "gemini-2.5-flash-image"]

def generate(prompt, refs, aspect):
    parts = [{"inlineData": {"mimeType": "image/jpeg", "data": base64.b64encode(r.read_bytes()).decode()}} for r in refs]
    parts.append({"text": prompt})
    body = json.dumps({"contents": [{"parts": parts}],
                       "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": aspect}}}).encode()
    headers = {"Content-Type": "application/json"}
    if os.environ.get("GEMINI_API_KEY"):
        headers["x-goog-api-key"] = os.environ["GEMINI_API_KEY"]
    last = None
    for model in MODELS:
        for attempt in range(2):
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            try:
                with urllib.request.urlopen(urllib.request.Request(url, body, headers), timeout=300) as r:
                    for part in json.load(r)["candidates"][0]["content"]["parts"]:
                        if "inlineData" in part:
                            return base64.b64decode(part["inlineData"]["data"]), model
                last = "no image in response"
            except urllib.error.HTTPError as e:
                last = f"{model}: HTTP {e.code} {e.read()[:200]!r}"
            except Exception as e:
                last = f"{model}: {e}"
            time.sleep(3)
    raise SystemExit(f"image generation failed: {last}")

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv
    ep, only = args[0], set(args[1:])
    spec = json.loads((ROOT / "episodes" / f"{ep}.art.json").read_text())
    out = ROOT / "public" / ep / "art"
    out.mkdir(parents=True, exist_ok=True)
    for shot in spec["shots"]:
        f = out / f"{shot['id']}.jpg"
        if only and shot["id"] not in only:
            continue
        if f.exists() and not force and not only:
            continue
        refs = [out / f"{r}.jpg" for r in shot.get("refs", [])]
        prompt = f"{shot['prompt']}\n\nStyle: {spec['style']}"
        if refs:
            prompt += "\nKeep every character exactly as designed in the reference image(s): same face, proportions, clothes and colours."
        data, model = generate(prompt, refs, shot.get("aspect", "9:16"))
        raw = out / f"{shot['id']}.raw"
        raw.write_bytes(data)
        # normalise to a 1080-wide JPEG so renders stay light
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-vf", "scale=1080:-2", "-q:v", "3", str(f)], check=True)
        raw.unlink()
        print(f"{shot['id']}: {model}")

main()
