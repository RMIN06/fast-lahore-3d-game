"""Builds public/audio/intro-voices.bin and src/opening/voice-sheet.json (docs/ASSET_LICENSES.md).

  python -I scripts/build-intro-voices.py <folder>

<folder>/picks.json says for each voice of the opening film which recording it is:
  {"present-a": {"take": "takes/present-a-3.wav", "from": 0.1, "to": 1.2, "room": 0.2, "db": 0}}
from/to: seconds, only needed when silence does not end it; room: how much of the class
room one hears (0 to 1); db: louder or quieter than the others. {"silent": 0.9}: not recorded,
its words are only read, for so many seconds. The voices are made by a
computer from a description, nobody real speaks. Each is trimmed, brought to one
loudness and written as an Ogg Opus file of its own; they stand behind each other in one
file. Needs numpy, scipy and ffmpeg.
"""

import json
import pathlib
import subprocess
import sys

import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).resolve().parent.parent
RATE = 48000
KBPS = 28
LOUD = -16.0  # dB of the loud parts (RMS of 50 ms)
PEAK = 0.89


def read(path: pathlib.Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def level(x: np.ndarray, seconds: float) -> np.ndarray:
    n = int(RATE * seconds)
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, "same"))


def trim(x: np.ndarray, quiet: float = 0.02) -> np.ndarray:
    """From just before the first sound to just after the last one."""
    on = np.flatnonzero(level(x, 0.012) > quiet * level(x, 0.03).max())
    a, b = max(0, on[0] - int(0.012 * RATE)), min(len(x), on[-1] + int(0.05 * RATE))
    x = x[a:b].copy()
    up, down = int(0.004 * RATE), int(0.03 * RATE)
    x[:up] *= np.linspace(0, 1, up)
    x[-down:] *= np.linspace(1, 0, down) ** 2
    return x


def room(x: np.ndarray, much: float) -> np.ndarray:
    """A bare class room of ten by nine metres: some early walls and a short tail."""
    if much <= 0:
        return x
    rng = np.random.default_rng(7)
    long = int(0.38 * RATE)
    t = np.arange(long) / RATE
    tail = rng.standard_normal(long) * np.exp(-t / 0.075) * (t > 0.012)
    tail = signal.sosfilt(signal.butter(2, [250, 4200], "band", fs=RATE, output="sos"), tail)
    tail /= np.sqrt((tail**2).sum())
    for ms, gain in ((7, 0.5), (13, 0.42), (19, 0.33), (27, 0.28)):
        tail[int(ms * RATE / 1000)] += gain
    wet = signal.fftconvolve(x, tail)
    out = np.concatenate([x, np.zeros(long - 1)]) + 0.55 * much * wet
    end = int(0.12 * RATE)
    out[-end:] *= np.linspace(1, 0, end)
    return out


def loud(x: np.ndarray, db: float) -> np.ndarray:
    parts = level(x, 0.05)
    x = x * 10 ** ((LOUD + db) / 20) / np.sqrt((parts[parts > 0.4 * parts.max()] ** 2).mean())
    # Peaks are bent, not cut.
    over = np.abs(x) > 0.6
    x[over] = np.sign(x[over]) * (0.6 + (PEAK - 0.6) * np.tanh((np.abs(x[over]) - 0.6) / (PEAK - 0.6)))
    return x


def main(folder: pathlib.Path) -> None:
    picks = json.loads((folder / "picks.json").read_text(encoding="utf8"))
    voices, data = {}, b""
    for name, p in picks.items():
        if "silent" in p:
            voices[name] = [len(data), 0, p["silent"], ""]
            continue
        x = read(folder / p["take"])
        x = x[int(p.get("from", 0) * RATE): int(p["to"] * RATE) if "to" in p else None]
        x = signal.sosfilt(signal.butter(2, 75, "high", fs=RATE, output="sos"), x)
        x = trim(x)
        # How long somebody speaks; the room may still be heard after it.
        seconds = len(x) / RATE
        steps = level(x, 0.04)[:: RATE // 25]
        shown = "".join(str(int(min(9, 9.99 * (v / steps.max()) ** 0.8))) for v in steps)
        x = loud(room(x, p.get("room", 0)), p.get("db", 0))
        packed = subprocess.run(
            ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1",
             "-c:a", "libopus", "-b:a", f"{KBPS}k", "-application", "audio", "-f", "ogg", "-"],
            input=x.astype(np.float32).tobytes(), check=True, capture_output=True).stdout
        voices[name] = [len(data), len(packed), round(seconds, 3), shown]
        data += packed
        print(f"{name:12s} {seconds:5.2f} s {len(packed) / 1000:5.1f} KB  peak {np.abs(x).max():.2f}")
    file = "audio/intro-voices.bin"
    (ROOT / "public" / file).write_bytes(data)
    (ROOT / "src/opening/voice-sheet.json").write_text(
        json.dumps({"file": file, "voices": voices}, indent=2) + "\n", encoding="utf8", newline="\n")
    print(f"{len(voices)} voices, {len(data) / 1000:.0f} KB")


main(pathlib.Path(sys.argv[1]))
