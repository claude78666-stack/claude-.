#!/usr/bin/env python3
"""Voice every line of an episode with Gemini TTS (free tier) and write a timing manifest.

Usage: python3 scripts/make_vo.py ep01 [--force]
Needs GEMINI_API_KEY in the environment (free key from aistudio.google.com).
"""
import array, base64, json, os, pathlib, sys, time, urllib.request, wave

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODELS = ["gemini-3.8-flash-lite-tts", "gemini-2.5-pro-preview-tts", "gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"]
VOICES = {
    "narrator": ("Charon", "fast, punchy, deadpan and slightly amused, like the narrator of a viral cartoon"),
    "gary": ("Puck", "panicking, squeaky, nervous young guy trying to sound confident"),
    "milo": ("Puck", "sleepy young guy who is suddenly panicking, squeaky and whiny, comedic"),
    "buffer": ("Leda", "tiny bored sarcastic cartoon sidekick, dry and deadpan, quick"),
    "zombie": ("Fenrir", "groaning zombie who is extremely polite and cheerful, like a door-to-door salesman"),
}

def tts(text, voice, style):
    body = json.dumps({
        "contents": [{"parts": [{"text": "Read aloud ONLY the transcript. Never speak the director's notes.\n\n"
                                         f"### DIRECTOR'S NOTES\nStyle: {style}\n\n### TRANSCRIPT\n{text}"}]}],
        "generationConfig": {"responseModalities": ["AUDIO"],
                             "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}},
    }).encode()
    key = os.environ.get("GEMINI_API_KEY", "")
    last = None
    for model in MODELS:
        for attempt in range(3):
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            headers = {"Content-Type": "application/json"}
            if key:
                headers["x-goog-api-key"] = key
            try:
                with urllib.request.urlopen(urllib.request.Request(url, body, headers), timeout=120) as r:
                    part = json.load(r)["candidates"][0]["content"]["parts"][0]["inlineData"]
                return base64.b64decode(part["data"]), part.get("mimeType", "")
            except Exception as e:  # retry, then fall through to the next model
                last = e
                time.sleep(2 + 3 * attempt)
    raise SystemExit(f"TTS failed: {last}")

def trim(pcm, thresh=500, pad=1200):
    """Cut leading and trailing silence from 24 kHz 16-bit mono PCM."""
    a = array.array("h"); a.frombytes(pcm[: len(pcm) // 2 * 2])
    loud = [i for i in range(0, len(a), 40) if abs(a[i]) > thresh]
    if not loud:
        return pcm
    return a[max(0, loud[0] - pad): min(len(a), loud[-1] + pad)].tobytes()

def main():
    ep = sys.argv[1]
    force = "--force" in sys.argv
    data = json.loads((ROOT / "episodes" / f"{ep}.json").read_text())
    out = ROOT / "public" / ep
    out.mkdir(parents=True, exist_ok=True)
    durations = []
    for i, line in enumerate(data["lines"]):
        f = out / f"vo_{i:02d}.wav"
        if force or not f.exists():
            voice, style = VOICES[line["speaker"]]
            limit = 1.5 + len(line["text"]) / 8  # longer than this means it read the notes aloud
            for attempt in range(4):
                audio, mime = tts(line["text"], voice, style)
                pcm = trim(audio[44:] if audio[:4] == b"RIFF" else audio)
                if len(pcm) / 48000 <= limit:
                    break
                print(f"   retry line {i}: {len(pcm) / 48000:.1f}s is too long")
            with wave.open(str(f), "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
        with wave.open(str(f)) as w:
            d = w.getnframes() / w.getframerate()
        durations.append(round(d, 3))
        print(f"{i:02d} {d:5.2f}s {line['speaker']:8s} {line['text']}")
    (ROOT / "src" / "episodes").mkdir(parents=True, exist_ok=True)
    (ROOT / "src" / "episodes" / f"{ep}.timing.json").write_text(json.dumps(durations))
    print(f"total voice: {sum(durations):.1f}s")

main()
