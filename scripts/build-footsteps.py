"""Builds public/audio/footsteps.mp3 from CC0 recordings (docs/ASSET_LICENSES.md).

  python -I scripts/build-footsteps.py <folder with the unpacked recordings>

Needs numpy, scipy and ffmpeg. Every take is cut to one footfall, cleaned of
rumble, dulled where the ground is soft and brought to the same loudness. All
takes then stand behind each other in one small file, one per cell, which
src/world/footstep-takes.ts cuts apart again. The recordings are not in the
repository; they are only needed to build the file anew.
"""

import json
import pathlib
import subprocess
import sys

import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).resolve().parent.parent
RATE = 44100
CELL = 0.5  # seconds per take in the sheet
LEVEL = -26.0  # dB: RMS of the loudest 50 ms of every take

# surface: (files, high-pass Hz, low-pass Hz, longest take in s)
RECIPES = {
    "grass": (["Fantozzi-Sand{L1,L2,L3,R1,R2,R3}"], 160, 5200, 0.34),
    "paving": (["Fantozzi-Stone{L1,L2,L3,R1,R2,R3}"], 130, 7000, 0.32),
}


def expand(pattern: str) -> list[str]:
    if "{" not in pattern:
        return [pattern]
    head, rest = pattern.split("{", 1)
    body, tail = rest.split("}", 1)
    return [head + part + tail for part in body.split(",")]


def read(path: pathlib.Path) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE),
         "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype="<f4").astype(float)


def envelope(x: np.ndarray, seconds: float) -> np.ndarray:
    n = max(1, int(seconds * RATE))
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, "same"))


def take(x: np.ndarray, high: float, low: float, longest: float) -> np.ndarray:
    x = signal.sosfilt(signal.butter(2, high, "high", fs=RATE, output="sos"), x)
    x = signal.sosfilt(signal.butter(2, low, "low", fs=RATE, output="sos"), x)
    # From just before the foot touches until the sound has died away.
    env = envelope(x, 0.004)
    start = max(0, int(np.argmax(env > env.max() * 0.06)) - int(0.004 * RATE))
    x = x[start : start + int(longest * RATE)]
    fade = min(len(x), int(longest * 0.45 * RATE))
    x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    x[: int(0.002 * RATE)] *= np.linspace(0, 1, int(0.002 * RATE))
    x = x * 10 ** (LEVEL / 20) / envelope(x, 0.05).max()
    # Single sharp peaks are bent: a click is what makes a step sound hard.
    top = 0.28
    over = np.abs(x) > top
    x[over] = np.sign(x[over]) * (top + 0.12 * np.tanh((np.abs(x[over]) - top) / 0.12))
    return x


def main() -> None:
    source = pathlib.Path(sys.argv[1])
    files = {p.stem: p for p in sorted(source.rglob("*")) if p.suffix in (".ogg", ".wav", ".flac")}
    cells, takes = [], []
    for surface, (patterns, high, low, longest) in RECIPES.items():
        names = [n for p in patterns for n in expand(p)]
        for name in names:
            cell = np.zeros(int(CELL * RATE))
            x = take(read(files[name]), high, low, longest)
            at = int(0.06 * RATE)
            cell[at : at + len(x)] = x
            cells.append(cell)
        takes.append([surface, len(names)])
    out = ROOT / "public" / "audio" / "footsteps.mp3"
    data = np.concatenate(cells).astype("<f4").tobytes()
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
         "-map_metadata", "-1", "-c:a", "libmp3lame", "-q:a", "4", str(out)],
        input=data, check=True,
    )
    sheet = {"file": "audio/footsteps.mp3", "cell": CELL, "takes": takes}
    (ROOT / "src/world/footstep-sheet.json").write_text(
        json.dumps(sheet, indent=2) + "\n", encoding="utf8", newline="\n"
    )
    print(f"{out} {out.stat().st_size / 1000:.0f} KB, {len(cells)} takes")


main()
