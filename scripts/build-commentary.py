"""Builds public/audio/commentary-<sport>-<style>-<en|ur>.bin (docs/ASSET_LICENSES.md).

  node scripts/commentary-lines.mjs <folder>       the lines, en.json and ur.json
  (speak them beat by beat, low, rising, held, shouted: one WAV for each line in
   <folder>/en and <folder>/ur, named after its id)
  python -I scripts/build-commentary.py <folder> <cricket|futsal> <standard|funky>

Needs numpy, scipy and ffmpeg. The voices are made by a computer; both men are
invented. How a line goes up and down is in the recording already, so here it only
gets the sound of a man close to a broadcast microphone, is trimmed and brought to
the loudness of its moment: a huge six is louder than a single. The lines of a
language stand behind each other in one file, each an Ogg Opus file of its own;
src/world/commentary-sheet.json tells where each begins. A recording of a real person can replace any line:
put it in the folder under the same name.
"""

import importlib.util
import json
import os
import pathlib
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).resolve().parent.parent


def load(name: str, file: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


voices = load("voices", "build-voices.py")
RATE = voices.RATE
KBPS = 18
CALM = -17.0  # LUFS

# How much he is carried away, 0 to 1; everything else is said calmly.
FEEL = {
    "six-huge": 1, "six-again": 0.9, "six-straight": 0.8, "six-leg": 0.8, "six-off": 0.8, "six": 0.8,
    "six-just": 0.75, "bowled": 0.85, "runout": 0.85, "caught": 0.8, "lbw": 0.8, "won": 0.85, "tie": 0.75,
    "four-again": 0.65, "four-drive": 0.55, "four-cut": 0.55, "four-pull": 0.6, "four-lucky": 0.55,
    "four": 0.6, "dropped": 0.65, "saved": 0.5, "high": 0.5, "beaten": 0.45, "lastball": 0.45,
    "lastover": 0.35, "noball": 0.35, "three": 0.35, "yorker": 0.35, "bouncer": 0.35, "six+": 0.35,
    "googly": 0.3, "wicket+": 0.3, "four+": 0.25, "intro": 0.25, "start": 0.2, "two": 0.2, "tight": 0.2,
    "legspin": 0.2, "drive": 0.2, "cut": 0.2, "pull": 0.25, "sweep": 0.2, "edge": 0.3, "break": 0.2,
    # futsal
    "goal-us": 0.95, "goal-us-again": 1, "goal-late": 1, "goal-long": 1, "goal-header-or-volley": 0.95,
    "goal-equal": 0.95, "goal-them": 0.7, "goal-own": 0.6, "goal+": 0.35, "golden": 0.5, "kickoff": 0.25,
    "second-half": 0.2, "attack": 0.45, "feint": 0.4, "shoot": 0.55, "long-shot": 0.55, "save-dive": 0.75,
    "save-catch": 0.45, "save-feet": 0.7, "save+": 0.25, "post": 0.8, "wide": 0.5, "over": 0.45, "miss+": 0.2,
    "block": 0.5, "tackle": 0.35, "slide": 0.4, "foul": 0.35, "four-seconds": 0.35, "last-seconds": 0.55,
    "lost": 0.3, "draw": 0.4, "welcome": 0.25, "pen-ready": 0.15, "pen-goal": 0.85, "pen-saved": 0.85,
    "pen-missed": 0.65, "pen-last": 0.4,
}
LOUD = 3.5  # dB more with the greatest feeling


def bell(x: np.ndarray, hz: float, db: float, q: float) -> np.ndarray:
    """One band of an equaliser."""
    a = 10 ** (db / 40)
    w = 2 * np.pi * hz / RATE
    al, c = np.sin(w) / (2 * q), np.cos(w)
    return signal.lfilter([1 + al * a, -2 * c, 1 - al * a], [1 + al / a, -2 * c, 1 - al / a], x)


def close(x: np.ndarray) -> np.ndarray:
    """Chest and clear words. Whispers come up a little, so that the crowd does not hide them."""
    x = bell(bell(bell(x, 125, 4, 0.8), 320, -2.5, 1), 3000, 4.5, 0.8)
    e = np.maximum(voices.envelope(x, 0.03), 1e-4)
    level = np.sqrt(np.mean(x**2)) * 0.5
    gain = np.where(e > level, (level / e) ** 0.25, 1)
    n = int(0.04 * RATE)
    return x * np.convolve(gain, np.ones(n) / n, "same")


def line(path: pathlib.Path, slot: str) -> tuple[bytes, float]:
    x = close(voices.read(path))
    voices.LEVEL = CALM + LOUD * FEEL.get(slot, 0.0)
    x = voices.cut(x, (0, len(x) / RATE))
    packed = subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
         "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-ar", "24000",
         "-c:a", "libopus", "-b:a", f"{KBPS}k", "-application", "voip", "-frame_duration", "40",
         "-f", "ogg", "-"],
        input=x.astype("<f4").tobytes(), check=True, stdout=subprocess.PIPE,
    ).stdout
    return packed, round(len(x) / RATE, 3)


def build(folder: pathlib.Path, tongue: str, kind: str) -> dict:
    items = json.loads((folder / f"{tongue}.json").read_text(encoding="utf8"))
    names = [f"{slot}-{i}" for slot, all_ in items.items() for i, item in enumerate(all_) if item]
    with ProcessPoolExecutor(max(1, (os.cpu_count() or 2) // 3)) as pool:
        lines = list(pool.map(line, [folder / tongue / f"{n}.wav" for n in names],
                              [n.rsplit("-", 1)[0] for n in names], chunksize=8))
    cues, at = {}, 0
    for name, (packed, seconds) in zip(names, lines):
        cues[name] = [at, len(packed), seconds]
        at += len(packed)
    file = f"audio/commentary-{kind}.bin"
    (ROOT / "public" / file).write_bytes(b"".join(p for p, _ in lines))
    long = max(cues, key=lambda k: cues[k][2])
    print(f"{file}: {len(cues)} lines, {sum(c[2] for c in cues.values()):.0f} s, {at / 1000:.0f} KB; "
          f"longest {long} {cues[long][2]} s")
    return {"file": file, "cues": cues}


def main() -> None:
    folder, kind = pathlib.Path(sys.argv[1]), "-".join(sys.argv[2:4])
    path = ROOT / "src/world/commentary-sheet.json"
    sheet = json.loads(path.read_text(encoding="utf8"))
    for t in ("en", "ur"):
        if (folder / t).is_dir():
            sheet[f"{kind}-{t}"] = build(folder, t, f"{kind}-{t}")
    path.write_text(json.dumps(sheet) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
