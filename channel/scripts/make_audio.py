#!/usr/bin/env python3
"""Synthesize the series music loop and sound effects (no samples, no licences). Needs numpy."""
import pathlib, wave
import numpy as np

SR = 44100
OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "sfx"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)

def save(name, x):
    x = x / max(1e-9, np.abs(x).max()) * 0.89
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())

def t(d):
    return np.arange(int(SR * d)) / SR

def env(d, a=0.005, r=0.1):
    x = t(d)
    return np.minimum(1, x / a) * np.exp(-x / r)

def note(f, d, r=0.12, shape="sq"):
    x = t(d)
    s = np.sign(np.sin(2 * np.pi * f * x)) * 0.5 if shape == "sq" else np.sin(2 * np.pi * f * x)
    return s * env(d, r=r)

def place(buf, x, at):
    i = int(at * SR)
    n = min(len(x), len(buf) - i)
    if n > 0:
        buf[i:i + n] += x[:n]

def music():
    """Sneaky, bouncy 8-bar loop at 120 bpm (16 s): plucky bass, hats, a little marimba riff."""
    beat = 0.5
    buf = np.zeros(int(SR * 16))
    roots = [110.0, 110.0, 130.81, 98.0] * 2  # A A C G
    riff = [0, 3, 7, 3, 10, 7, 3, 0]
    for bar, root in enumerate(roots):
        for b in range(4):
            at = (bar * 4 + b) * beat
            place(buf, note(root / 2, 0.4, r=0.16) * 0.9, at)                      # bass on the beat
            place(buf, note(root, 0.2, r=0.07) * 0.35, at + beat / 2)              # offbeat pluck
            k = t(0.18); place(buf, np.sin(2 * np.pi * (120 * np.exp(-k * 28) + 45) * k) * np.exp(-k * 16) * (1.0 if b % 2 == 0 else 0.0), at)
            h = rng.standard_normal(int(SR * 0.05)) * env(0.05, r=0.012)
            place(buf, h * 0.18, at); place(buf, h * 0.12, at + beat / 2)
            if b % 2 == 1:
                s = rng.standard_normal(int(SR * 0.14)) * env(0.14, r=0.04)
                place(buf, s * 0.3, at)
        for i, st in enumerate(riff):
            f = root * 2 * 2 ** (st / 12)
            place(buf, note(f, 0.22, r=0.09, shape="sin") * 0.32, (bar * 4) * beat + i * beat / 2)
    return buf

def knock():
    buf = np.zeros(int(SR * 1.2))
    for at in (0.0, 0.22, 0.44):
        k = t(0.25)
        x = np.sin(2 * np.pi * 95 * k) * np.exp(-k * 30) + rng.standard_normal(len(k)) * np.exp(-k * 90) * 0.5
        place(buf, x, at)
    return buf

def boom():
    k = t(1.6)
    return np.sin(2 * np.pi * (70 * np.exp(-k * 3) + 28) * k) * np.exp(-k * 2.5) + rng.standard_normal(len(k)) * np.exp(-k * 6) * 0.6

def whoosh():
    k = t(0.45)
    n = np.convolve(rng.standard_normal(len(k)), np.ones(40) / 40, "same")
    return n * np.sin(np.pi * k / 0.45) ** 2

def pop():
    k = t(0.16)
    return np.sin(2 * np.pi * (420 + 900 * k / 0.16) * k) * np.exp(-k * 24)

def ding():
    k = t(0.9)
    return (np.sin(2 * np.pi * 880 * k) + 0.5 * np.sin(2 * np.pi * 1320 * k)) * np.exp(-k * 5)

def tick():
    buf = np.zeros(int(SR * 8))
    for i in range(16):
        k = t(0.05)
        place(buf, np.sin(2 * np.pi * (1500 if i % 2 else 1100) * k) * np.exp(-k * 80), i * 0.5)
    return buf

for name, x in [("music.wav", music()), ("knock.wav", knock()), ("boom.wav", boom()), ("whoosh.wav", whoosh()),
                ("pop.wav", pop()), ("ding.wav", ding()), ("tick.wav", tick())]:
    save(name, x)
    print(name, round(len(x) / SR, 2))
