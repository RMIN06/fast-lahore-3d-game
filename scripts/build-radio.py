"""Builds public/audio/radio/<call>.ogg and src/stories/radio/voices.json (docs/ASSET_LICENSES.md).

  python scripts/build-radio.py <folder with the lines, one WAV each: khala-2a.wav>
  python scripts/build-radio.py <folder> --out <other folder> [--deeper] [call ...]
  python scripts/build-radio.py --measure [folder with .ogg files]

Needs numpy, scipy and ffmpeg. The callers are invented and spoken by a computer.
Every line is freed of rumble, trimmed, given its pause for the sound button and
brought to the same loudness; only single peaks are taken down, by a limiter that
turns the sound down instead of bending it. The lines of a call stand behind each
other in one file. voices.json tells where each begins, where its pause is and how
wide the mouth is open, so it always comes out of the same run as the files.

A telephone carries nothing above 3.4 kHz (src/fx/sound.ts), so the files hold
nothing above 8 kHz: all the bits go to what one hears. `--deeper` is for
comparing only: it lowers DEEP as the first version did.
"""

import json
import pathlib
import re
import subprocess
import sys

import numpy as np
from scipy import signal

ROOT = pathlib.Path(__file__).resolve().parent.parent
RATE = 24000
KEPT = 16000  # samples a second in the file
KBPS = 20
FRAME = 20  # ms: a lost or smeared block is three times shorter than before
LEVEL = -21.0  # LUFS of every line
PEAK = -4.5  # dB before packing; packing adds up to about 1.5 dB
PAUSE = 1.0  # s: PAUSE in src/stories/radio/voice.ts
GAP = 0.2  # s between two lines
DEEP = {"rickshaw": 0.74, "samosa": 0.8}


def ffmpeg(*args: str, data: bytes | None = None) -> bytes:
    done = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], input=data, capture_output=True, check=True)
    return done.stdout


RAW = ["-f", "f32le", "-ar", str(RATE), "-ac", "1"]


def read(path: pathlib.Path, rate: int = RATE) -> np.ndarray:
    out = ffmpeg("-i", str(path), "-f", "f32le", "-ar", str(rate), "-ac", "1", "-")
    return np.frombuffer(out, "<f4").astype(np.float64)


def deeper(x: np.ndarray, k: float) -> np.ndarray:
    way = f"asetrate={int(RATE * k)},aresample={RATE},atempo={1 / k:.4f}"
    out = ffmpeg(*RAW, "-i", "-", "-af", way, "-f", "f32le", "-", data=x.astype("<f4").tobytes())
    return np.frombuffer(out, "<f4").astype(np.float64)


def loudness(x: np.ndarray, rate: int = RATE) -> float:
    """LUFS (ITU-R BS.1770), pauses left out."""
    w = 2 * np.pi * 1681.97 / rate
    a, al = 10 ** (4 / 40), np.sin(w) / (2 * 0.7072)
    c, k = np.cos(w), 2 * np.sqrt(a) * al
    b0 = [a * (a + 1 + (a - 1) * c + k), -2 * a * (a - 1 + (a + 1) * c), a * (a + 1 + (a - 1) * c - k)]
    a0 = [a + 1 - (a - 1) * c + k, 2 * (a - 1 - (a + 1) * c), a + 1 - (a - 1) * c - k]
    y = signal.lfilter(b0, a0, x)
    y = signal.sosfilt(signal.butter(2, 38.14, "high", fs=rate, output="sos"), y)
    size, hop = int(0.4 * rate), int(0.1 * rate)
    sums = np.concatenate([[0], np.cumsum(y * y)])
    p = (sums[size::hop] - sums[:-size:hop]) / size if len(y) > size else np.array([np.mean(y * y)])
    p = p[p > 10 ** ((-70 + 0.691) / 10)]
    p = p[p > p.mean() * 0.1]
    return float(-0.691 + 10 * np.log10(p.mean()))


def limit(x: np.ndarray, ceiling: float) -> np.ndarray:
    """Turned down 4 ms before a peak and back up slowly: no bent waves."""
    near = np.abs(signal.resample_poly(x, 4, 1))[: len(x) * 4].reshape(-1, 4).max(1)
    need = np.minimum(1, ceiling / np.maximum(near, 1e-9))
    ahead = int(0.004 * RATE)
    wide = np.pad(need, (ahead, ahead), constant_values=1)
    held = np.lib.stride_tricks.sliding_window_view(wide, 2 * ahead + 1).min(1)
    back = np.exp(-1 / (0.06 * RATE))
    g, out = 1.0, np.empty(len(x))
    for i, want in enumerate(held):
        g = want if want < g else want + (g - want) * back
        out[i] = g
    # Rounded corners. The turning down began 4 ms early, so the peak is still caught.
    soft = signal.windows.hann(ahead + 3)[1:-1]
    half = len(soft) // 2
    out = np.convolve(np.pad(out, (half, len(soft) - 1 - half), mode="edge"), soft / soft.sum(), "valid")
    return x * out


def even(x: np.ndarray) -> np.ndarray:
    """The wanted loudness with the peaks under PEAK."""
    y = x
    for _ in range(4):
        y = limit(y * 10 ** ((LEVEL - loudness(y)) / 20), 10 ** (PEAK / 20))
    return y


def packed(x: np.ndarray) -> np.ndarray:
    """A whole call at the wanted loudness, counted without what is not kept."""
    kept = signal.resample_poly(x, KEPT, RATE)
    return limit(x * 10 ** ((LEVEL + 0.3 - loudness(kept, KEPT)) / 20), 10 ** (PEAK / 20))


def line(x: np.ndarray, text: str, key: str, notes: list[str]) -> tuple[np.ndarray, float | None]:
    """Trimmed, even, with room for the sound button; and where that room begins (s)."""
    x = signal.sosfiltfilt(signal.butter(2, 90, "high", fs=RATE, output="sos"), x)
    h = RATE // 100
    e = np.array([np.sqrt((x[i : i + h] ** 2).mean()) for i in range(0, len(x) - h, h)])
    loud = e > np.percentile(e, 92) * 0.07
    on = np.flatnonzero(loud)
    a, b = max(0, on[0] - 4), min(len(e), on[-1] + 14)
    x, loud = x[a * h : b * h].copy(), loud[a:b]
    x[: h * 2] *= np.linspace(0, 1, h * 2)
    x[-h * 6 :] *= np.linspace(1, 0, h * 6)
    x = even(x)
    if "|" not in text:
        return x, None
    before, after = (re.sub(r"[^A-Za-z ]", "", s).strip() for s in text.split("|"))
    if not after:
        return x, len(x) / RATE - 0.12
    gaps: list[tuple[int, int]] = []
    start = None
    for i, on_ in enumerate(loud):
        if not on_ and start is None:
            start = i
        if on_ and start is not None:
            if i - start >= 9:
                gaps.append((start, i))
            start = None
    want = len(before) / (len(before) + len(after)) * len(loud)
    if not gaps:
        notes.append(f"{key}: no pause")
        gaps = [(int(want), int(want))]
    g = min(gaps, key=lambda g: abs((g[0] + g[1]) / 2 - want) - 0.55 * min(g[1] - g[0], 110))
    off = ((g[0] + g[1]) / 2 - want) / 100
    if abs(off) > 1.5:
        notes.append(f"{key}: pause {off:+.1f} s from where it should be")
    more = max(0, PAUSE + 0.1 - (g[1] - g[0]) / 100)
    mid = (g[0] + g[1]) // 2 * h
    if g[0] == g[1]:
        f = h * 2
        x[mid - f : mid] *= np.linspace(1, 0, f)
        x[mid : mid + f] *= np.linspace(0, 1, f)
    x = np.concatenate([x[:mid], np.zeros(int(more * RATE)), x[mid:]])
    return x, g[0] / 100 + 0.06


def mouth(x: np.ndarray) -> str:
    step = RATE // 12
    m = [np.sqrt((x[i : i + step] ** 2).mean()) for i in range(0, len(x), step)]
    top = np.percentile(m, 95)
    return "".join(str(min(9, int(round(9 * (v / top) ** 0.8)))) for v in m)


def build(source: pathlib.Path, out: pathlib.Path, low: bool, only: list[str]) -> dict:
    calls = json.loads((ROOT / "data/stories/calls.json").read_text(encoding="utf8"))["calls"]
    sheet, notes, total = {}, [], 0
    out.mkdir(parents=True, exist_ok=True)
    for call in calls:
        name = call["id"]
        if only and name not in only:
            continue
        track, lines, at = [], {}, 0.0
        for n, words in call["lines"].items():
            path = source / f"{name}-{n}.wav"
            if not path.exists():
                break
            x = read(path)
            if low and name in DEEP:
                x = deeper(x, DEEP[name])
            x, cue = line(x, words["text"], path.stem, notes)
            lines[n] = {
                "from": round(at, 3),
                "long": round(len(x) / RATE, 3),
                **({"cue": round(cue, 2)} if cue is not None else {}),
                "mouth": mouth(x),
            }
            track += [x, np.zeros(int(GAP * RATE))]
            at += (len(x) + int(GAP * RATE)) / RATE
        if len(lines) < len(call["lines"]):
            notes.append(f"{name}: a line is missing, the game murmurs instead")
            continue
        file = out / f"{name}.ogg"
        # fmt: off
        ffmpeg(
            *RAW, "-i", "-", "-ar", str(KEPT), "-c:a", "libopus", "-b:a", f"{KBPS}k", "-application", "voip",
            "-frame_duration", str(FRAME), "-map_metadata", "-1", str(file),
            data=packed(np.concatenate(track)).astype("<f4").tobytes(),
        )
        # fmt: on
        total += file.stat().st_size
        sheet[name] = {"file": f"/audio/radio/{name}.ogg", "lines": lines}
    print("\n".join(notes))
    print(f"{len(sheet)} calls, {total // 1000} kB")
    return sheet


def measure(folder: pathlib.Path) -> None:
    for f in sorted(folder.glob("*.ogg")):
        x = read(f, 48000)
        flat = int(np.sum((np.abs(x[1:-1]) > 0.5) & (np.abs(np.diff(x[1:])) < 1e-6) & (np.abs(np.diff(x[:-1])) < 1e-6)))
        kbps = f.stat().st_size * 8 / 1000 / (len(x) / 48000)
        peak = 20 * np.log10(np.abs(x).max())
        print(f"{f.stem:10} {loudness(x, 48000):6.1f} LUFS  peak {peak:5.1f} dB  flat tops {flat}  {kbps:4.1f} kbit/s  {len(x) / 48000:6.2f} s")


if __name__ == "__main__":
    args = sys.argv[1:]
    radio = ROOT / "public/audio/radio"
    if args and args[0] == "--measure":
        measure(pathlib.Path(args[1]) if len(args) > 1 else radio)
        sys.exit()
    if not args:
        sys.exit(__doc__)
    low = "--deeper" in args
    args = [a for a in args if a != "--deeper"]
    folder = radio
    if "--out" in args:
        i = args.index("--out")
        folder = pathlib.Path(args[i + 1])
        del args[i : i + 2]
    made = build(pathlib.Path(args[0]), folder, low, args[1:])
    if folder == radio:
        text = json.dumps(made, separators=(",", ":"))
        (ROOT / "src/stories/radio/voices.json").write_text(text, encoding="utf8", newline="\n")
