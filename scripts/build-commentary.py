"""Builds public/audio/commentary-en.mp3 and -ur.mp3 (docs/ASSET_LICENSES.md).

  node scripts/commentary-lines.mjs <folder>       the lines, en.json and ur.json
  (speak them: Kokoro bm_fable for English, Kokoro hm_omega for Urdu, one WAV
   for each line in <folder>/en and <folder>/ur, named after its id)
  python -I scripts/build-commentary.py <folder>

Needs numpy, scipy and ffmpeg. The voices are made by a computer; both men are
invented. Every line gets the sound of a man close to a broadcast microphone, is
trimmed and brought to one loudness. The Urdu voice is made deeper. Where
something great happens the voice is a little higher, faster and louder. All lines of a
language stand behind each other in one file; src/world/commentary-sheet.json
tells where each begins. A recording of a real person can replace any line:
put it in the folder under the same name.
"""

import importlib.util
import json
import pathlib
import subprocess
import sys

import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("voices", ROOT / "scripts" / "build-voices.py")
voices = importlib.util.module_from_spec(spec)
spec.loader.exec_module(voices)
RATE = voices.RATE
GAP = 0.25
CALM = -17.0  # LUFS
DEEP = {"en": 1.0, "ur": 1.14}  # longer waves: a lower voice from a bigger chest

# How much higher and faster (1 = as spoken), and how much louder (dB).
THRILL = {
    "six": (1.09, 2.5), "four": (1.07, 2), "bowled": (1.09, 2.5), "caught": (1.09, 2.5),
    "lbw": (1.08, 2.5), "runout": (1.08, 2.5), "won": (1.08, 2.5), "high": (1.06, 1.5),
    "dropped": (1.06, 1.5), "tie": (1.07, 2), "beaten": (1.05, 1), "lastball": (1.04, 1),
    "lastover": (1.04, 1), "three": (1.04, 1), "intro": (1.03, 0.5), "yorker": (1.03, 0.5),
}


def bell(x: np.ndarray, hz: float, db: float, q: float) -> np.ndarray:
    """One band of an equaliser."""
    a = 10 ** (db / 40)
    w = 2 * np.pi * hz / RATE
    al, c = np.sin(w) / (2 * q), np.cos(w)
    return signal.lfilter([1 + al * a, -2 * c, 1 - al * a], [1 + al / a, -2 * c, 1 - al / a], x)


def close(x: np.ndarray) -> np.ndarray:
    """Chest and clear words; the quiet syllables come up to the loud ones."""
    x = bell(bell(bell(x, 125, 4, 0.8), 320, -2.5, 1), 3000, 4.5, 0.8)
    e = np.maximum(voices.envelope(x, 0.03), 1e-4)
    level = np.sqrt(np.mean(x**2)) * 0.7
    gain = np.where(e > level, (level / e) ** 0.6, 1)
    n = int(0.04 * RATE)
    return x * np.convolve(gain, np.ones(n) / n, "same")


def line(path: pathlib.Path, slot: str, deep: float) -> np.ndarray:
    fast, loud = THRILL.get(slot, (1.0, 0.0))
    x = voices.read(path)
    if fast != deep:
        x = signal.resample(x, int(len(x) * deep / fast))
    x = close(x)
    voices.LEVEL = CALM + loud
    return voices.cut(x, (0, len(x) / RATE))


def build(folder: pathlib.Path, tongue: str) -> dict:
    gap = np.zeros(int(GAP * RATE))
    parts, cues, at = [gap], {}, GAP
    for item in json.loads((folder / f"{tongue}.json").read_text(encoding="utf8")):
        name = item["id"]
        x = line(folder / tongue / f"{name}.wav", name.rsplit("-", 1)[0], DEEP[tongue])
        cues[name] = [round(at, 3), round(len(x) / RATE, 3)]
        parts += [x, gap]
        at += (len(x) + len(gap)) / RATE
    file = f"audio/commentary-{tongue}.mp3"
    out = ROOT / "public" / file
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
         "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-ar", "24000",
         "-c:a", "libmp3lame", "-b:a", "40k", "-id3v2_version", "0", "-write_xing", "0", str(out)],
        input=np.concatenate(parts).astype("<f4").tobytes(), check=True,
    )
    print(f"{file}: {len(cues)} lines, {at:.0f} s, {out.stat().st_size / 1000:.0f} KB; "
          f"longest {max(cues, key=lambda k: cues[k][1])} {max(c[1] for c in cues.values())} s")
    return {"file": file, "cues": cues}


def main() -> None:
    folder = pathlib.Path(sys.argv[1])
    sheet = {t: build(folder, t) for t in ("en", "ur") if (folder / t).is_dir()}
    (ROOT / "src/world/commentary-sheet.json").write_text(
        json.dumps(sheet) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
