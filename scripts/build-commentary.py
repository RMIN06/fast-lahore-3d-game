"""Builds public/audio/commentary-en.mp3 and -ur.mp3 (docs/ASSET_LICENSES.md).

  node scripts/commentary-lines.mjs <folder>       the lines, en.json and ur.json
  (speak them: Indic-Mio with <happy> for English, Kokoro hm_omega for Urdu, one
   WAV for each line in <folder>/en and <folder>/ur, named after its id)
  python -I scripts/build-commentary.py <folder>

Needs numpy, scipy and ffmpeg with rubberband. The voices are made by a computer; both men are
invented. Every line gets the sound of a man close to a broadcast microphone, is
trimmed and brought to one loudness. The Urdu voice is made deeper. How much
feeling a line gets (scripts/feeling.py) depends on what happened: a huge six is
shouted, a single is only said. All lines of a
language stand behind each other in one file; src/world/commentary-sheet.json
tells where each begins. A recording of a real person can replace any line:
put it in the folder under the same name.
"""

import importlib.util
import json
import os
import pathlib
import re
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


voices, feeling = load("voices", "build-voices.py"), load("feeling", "feeling.py")
RATE = voices.RATE
GAP = 0.25
CALM = -17.0  # LUFS
DEEP = {"en": 1.0, "ur": 1.14}  # longer waves: a lower voice from a bigger chest

# How much he is carried away, 0 to 1; everything else is said calmly.
FEEL = {
    "six-huge": 1, "six-again": 0.9, "six-straight": 0.8, "six-leg": 0.8, "six-off": 0.8, "six": 0.8,
    "six-just": 0.75, "bowled": 0.85, "runout": 0.85, "caught": 0.8, "lbw": 0.8, "won": 0.85, "tie": 0.75,
    "four-again": 0.65, "four-drive": 0.55, "four-cut": 0.55, "four-pull": 0.6, "four-lucky": 0.55,
    "four": 0.6, "dropped": 0.65, "saved": 0.5, "high": 0.5, "beaten": 0.45, "lastball": 0.45,
    "lastover": 0.35, "noball": 0.35, "three": 0.35, "yorker": 0.35, "bouncer": 0.35, "six+": 0.35,
    "googly": 0.3, "wicket+": 0.3, "four+": 0.25, "intro": 0.25, "start": 0.2, "two": 0.2, "tight": 0.2,
    "legspin": 0.2, "drive": 0.2, "cut": 0.2, "pull": 0.25, "sweep": 0.2, "edge": 0.3, "break": 0.2,
}
LOUD = 3.5  # dB more with the greatest feeling
# The word he shouts; without one the strongest syllable is taken.
GREAT = re.compile(r"\b(?:huge|enormous|monster|wow|unbelievable|six|four|bowled|out|gone|timber|yes)\b"
                   r"|छक्का|छक्के|चौका|आउट|बोल्ड|छह रन|चार रन|जीत गए", re.I)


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


def line(path: pathlib.Path, slot: str, deep: float, text: str = "") -> np.ndarray:
    much = FEEL.get(slot, 0.0)
    x = voices.read(path)
    if deep != 1:
        x = signal.resample(x, int(len(x) * deep))
    word = GREAT.search(text)
    x = feeling.feel(x, RATE, much, (word.start() + word.end()) / 2 / len(text) if word else None)
    x = close(x)
    voices.LEVEL = CALM + LOUD * much
    return voices.cut(x, (0, len(x) / RATE))


def build(folder: pathlib.Path, tongue: str) -> dict:
    gap = np.zeros(int(GAP * RATE))
    parts, cues, at = [gap], {}, GAP
    items = json.loads((folder / f"{tongue}.json").read_text(encoding="utf8"))
    names = [item["id"] for item in items]
    with ProcessPoolExecutor(max(1, (os.cpu_count() or 2) // 2)) as pool:
        sounds = pool.map(
            line,
            [folder / tongue / f"{n}.wav" for n in names],
            [n.rsplit("-", 1)[0] for n in names],
            [DEEP[tongue]] * len(names),
            [item["text"] for item in items],
        )
        sounds = list(sounds)
    for name, x in zip(names, sounds):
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
