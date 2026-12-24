"""Builds public/audio/voices.mp3 from the friends' recordings (docs/ASSET_LICENSES.md).

  python -I scripts/build-voices.py <folder with the recordings> [folder to listen]
  python -I scripts/build-voices.py --look <recording>

Needs numpy, scipy and ffmpeg. Every salam is cut out of its recording, freed of
rumble, faded at both ends and brought to the same loudness (not the same peak).
All of them stand behind each other in one small file without any metadata;
src/world/voices-sheet.json tells where each begins. The recordings are private
and stay outside the repository: they are only needed to build the file anew.

A new recording is one line in VOICES. `--look` prints the phrases of a
recording (where, how loud, which pitch). With a second folder every cut is also
written as a file of its own there, with one page (index.html) that holds all
the sounds itself, so it can be moved or opened anywhere on this computer.
"""

import base64
import json
import pathlib
import re
import subprocess
import sys

import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).resolve().parent.parent
RATE = 44100
GAP = 0.3  # seconds of silence round every salam in the sheet
LEVEL = -23.0  # LUFS of every salam
PEAK = 0.8  # louder peaks are bent
RUMBLE = 85  # Hz: below every voice, also a man's

# id: (recording, body, who says it, (from, to) in seconds or None for the longest phrase).
# Who (src/systems/greetings.ts): elder, teacher, warm, student.
VOICES = {
    # Full salam at a clear, unhurried pace. Before and after it are clicks.
    "clear": ("voice-1.ogg", "male", ["teacher", "warm", "student"], (0.62, 4.24)),
    # Full salam, the deepest voice.
    "deep": ("voice-2.ogg", "male", ["elder", "warm"], (0.5, 3.24)),
    # The short salam. What goes before it is another sound.
    "short": ("voice-4-forwarded-audio.ogg", "male", ["student"], (0.36, 1.64)),
    # Two very short salams of one recording, the second much deeper; a click between them.
    "quick-high": ("voice-3.ogg", "male", ["student"], (0.86, 1.42)),
    "quick-low": ("voice-3.ogg", "male", ["elder", "teacher", "warm"], (3.56, 4.12)),
    # Full salam of a woman.
    "woman-full": ("woman-1.ogg", "female", ["teacher", "elder", "warm"], (0.58, 3.30)),
    # The short salam of a woman.
    "woman-short": ("woman-2.ogg", "female", ["student", "warm", "teacher"], (0.55, 1.61)),
    # "Hello": no salam, so only between friends (HELLO).
    "woman-hello": ("woman-3.ogg", "female", ["student"], (0.56, 1.00)),
}
# Too short to open a conversation: only said in passing.
PASSING = {"quick-high", "quick-low"}
# Not a salam: only said by a woman to a woman who is her friend.
HELLO = {"woman-hello"}


def read(path: pathlib.Path) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE),
         "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    x = np.frombuffer(raw, dtype="<f4").astype(float)
    return signal.sosfiltfilt(signal.butter(3, RUMBLE, "high", fs=RATE, output="sos"), x)


def envelope(x: np.ndarray, seconds: float = 0.02) -> np.ndarray:
    n = max(1, int(seconds * RATE))
    return np.sqrt(np.maximum(np.convolve(x * x, np.ones(n) / n, "same"), 1e-14))


def loudness(x: np.ndarray) -> float:
    """LUFS of a mono sound (ITU-R BS.1770, with its two gates)."""
    shelf = ([1.53512486, -2.69169619, 1.19839281], [1, -1.69065929, 0.73248077])
    low = ([1, -2, 1], [1, -1.99004745, 0.99007225])
    y = signal.resample_poly(np.concatenate([x, np.zeros(RATE // 5)]), 160, 147)
    for b, a in (shelf, low):
        y = signal.lfilter(b, a, y)
    n, hop = int(0.4 * 48000), int(0.1 * 48000)
    power = np.array([np.mean(y[i : i + n] ** 2) for i in range(0, max(1, len(y) - n), hop)])
    lufs = lambda p: -0.691 + 10 * np.log10(np.mean(p) + 1e-14)
    power = power[-0.691 + 10 * np.log10(power + 1e-14) > -70]
    return lufs(power[10 * np.log10(power) > 10 * np.log10(np.mean(power)) - 10])


def pitch(x: np.ndarray) -> tuple[float, float, float]:
    """Middle, low and high pitch (Hz) of the voiced parts."""
    y = signal.resample_poly(x, 160, 441)
    rate, n, found = RATE * 160 // 441, 640, []
    loud = np.sqrt(np.mean(y**2))
    for i in range(0, len(y) - n, 160):
        w = y[i : i + n]
        if np.sqrt(np.mean(w**2)) < loud * 0.4:
            continue
        a = np.correlate(w * np.hanning(n), w * np.hanning(n), "full")[n - 1 :]
        a = a / (a[0] + 1e-12)
        lo, hi = rate // 320, rate // 75
        k = lo + int(np.argmax(a[lo:hi]))
        if a[k] > 0.5:
            found.append(rate / k)
    low, middle, high = np.percentile(found, [10, 50, 90]) if found else (0, 0, 0)
    return float(middle), float(low), float(high)


def phrases(x: np.ndarray, pause: float = 0.35) -> list[tuple[float, float]]:
    """Stretches of sound with a clear pause between them."""
    env = envelope(x, 0.03)
    loud = np.flatnonzero(env > env.max() * 0.06)
    ends = np.flatnonzero(np.diff(loud) > pause * RATE)
    starts = np.concatenate([[loud[0]], loud[ends + 1]])
    stops = np.concatenate([loud[ends], [loud[-1]]])
    return [(a / RATE, b / RATE) for a, b in zip(starts, stops) if b - a > 0.12 * RATE]


def cut(x: np.ndarray, span: tuple[float, float] | None) -> np.ndarray:
    a, b = span or max(phrases(x), key=lambda p: p[1] - p[0])
    x = x[max(0, int(a * RATE)) : int(b * RATE)].copy()
    # From a moment before the voice begins until it has died away.
    env = envelope(x)
    on = np.flatnonzero(env > env.max() * 0.03)
    x = x[max(0, on[0] - int(0.02 * RATE)) : on[-1] + int(0.05 * RATE)]
    rise, fall = int(0.015 * RATE), int(0.06 * RATE)
    x[:rise] *= np.sin(np.linspace(0, np.pi / 2, rise)) ** 2
    x[-fall:] *= np.cos(np.linspace(0, np.pi / 2, fall)) ** 2
    for _ in range(3):  # bending the peaks costs a little loudness
        x = x * 10 ** ((LEVEL - loudness(x)) / 20)
        over = np.abs(x) > PEAK * 0.75
        room = PEAK * 0.25
        x[over] = np.sign(x[over]) * (
            PEAK * 0.75 + room * np.tanh((np.abs(x[over]) - PEAK * 0.75) / room)
        )
    return x


def encode(x: np.ndarray, out: pathlib.Path) -> None:
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
         "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact",
         "-c:a", "libmp3lame", "-b:a", "64k", "-id3v2_version", "0", "-write_xing", "0", str(out)],
        input=x.astype("<f4").tobytes(), check=True,
    )


def describe(name: str, x: np.ndarray) -> str:
    middle, low, high = pitch(x)
    return (f"{name}: {len(x) / RATE:.2f} s, {loudness(x):.1f} LUFS, peak "
            f"{20 * np.log10(np.abs(x).max()):.1f} dB, pitch {middle:.0f} Hz ({low:.0f} to {high:.0f})")


def look(path: pathlib.Path) -> None:
    x = read(path)
    for a, b in phrases(x):
        print(describe(f"{a:.2f} to {b:.2f} s", x[int(a * RATE) : int(b * RATE)]))


PAGE = """<!doctype html><meta charset="utf-8"><title>Salam voices</title>
<style>body{{font:18px/1.5 system-ui;max-width:760px;margin:40px auto;padding:0 20px;background:#101638;color:#f2f0e6}}
section{{background:#1b2560;border-radius:12px;padding:14px 20px;margin:16px 0}}audio{{width:100%}}
h2{{margin:0}}p{{margin:4px 0 10px;color:#c5cbea}}</style>
<h1>The salams of the campus</h1>
<p>Listen to each one. Tell us which should be swapped, left out, or said by somebody else.
This page and its sounds are private: they are not part of the game.</p>
{0}
"""
WHO = {
    "elder": "guards, the gardener, older men and the student with cap and full beard",
    "teacher": "teachers",
    "warm": "the cafe staff and heavier men",
    "student": "the other students",
}


def page(folder: pathlib.Path, rows: list[tuple[str, str, str]]) -> None:
    body = "\n".join(
        f'<section><h2>{title}</h2><p>{text}</p><audio controls src="data:audio/mpeg;base64,'
        f'{base64.b64encode((folder / file).read_bytes()).decode()}"></audio></section>'
        for title, text, file in rows
    )
    (folder / "index.html").write_text(PAGE.format(body), encoding="utf8", newline="\n")


def main() -> None:
    if sys.argv[1] == "--look":
        return look(pathlib.Path(sys.argv[2]))
    source = pathlib.Path(sys.argv[1])
    listen = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None
    gap = np.zeros(int(GAP * RATE))
    parts, cues, rows, at = [gap], [], [], GAP
    if listen:
        listen.mkdir(parents=True, exist_ok=True)
    for name, (file, body, who, span) in VOICES.items():
        x = cut(read(source / file), span)
        cues.append({"id": name, "body": body, "for": who,
                     "at": round(at, 3), "length": round(len(x) / RATE, 3),
                     **({"passing": True} if name in PASSING else {}),
                     **({"hello": True} if name in HELLO else {})})
        parts += [x, gap]
        at += (len(x) + len(gap)) / RATE
        print(describe(name, x))
        if listen:
            encode(x, listen / f"{name}.mp3")
            rows.append((f"{file.split('.')[0]} = “{name}”",
                         ("Women: " if body == "female" else "Men: ")
                         + ("only in passing: " if name in PASSING else "")
                         + ("only to a friend: " if name in HELLO else "")
                         + "; ".join(WHO[w] for w in who) + ".", f"{name}.mp3"))
    if listen:
        page(listen, rows)
    out = ROOT / "public" / "audio" / "voices.mp3"
    encode(np.concatenate(parts), out)
    sheet = {"file": "audio/voices.mp3", "cues": cues}
    (ROOT / "src/world/voices-sheet.json").write_text(
        # Short lists on one line, as prettier writes them.
        re.sub(r"\[\s+([^\[\]{}]*?)\s+\]", lambda m: "[" + re.sub(r"\s+", " ", m[1]) + "]",
               json.dumps(sheet, indent=2)) + "\n",
        encoding="utf8", newline="\n",
    )
    print(f"{out} {out.stat().st_size / 1000:.0f} KB, {len(cues)} salams")


if __name__ == "__main__":
    main()
