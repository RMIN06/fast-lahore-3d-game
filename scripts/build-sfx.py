"""Builds the recorded sound effects: public/audio/sfx-<group>.bin and their sheet.

  python -I scripts/build-sfx.py <folder with the recordings> [group ...]

Needs numpy, scipy and ffmpeg. The folder holds one folder for each recording and an
index.json (title, author, licence, page of each); it is not in the repository. Every
recording is CC0 or CC-BY and stands in scripts/sfx-credits.json; run
`npm run build:licences` afterwards.

A name in RECIPES is a name of the sound library (src/world/audio-library.ts): the
recording takes the place of the computed sound, at the loudness the library gives it.
Every take is cut to one event that begins with the first sample, cleaned, and becomes a
small Ogg Opus file of its own; all takes of a group stand behind each other in one file.
src/world/audio-recorded.ts reads them. Loops keep a tail that is laid over their
beginning in the browser, so no decoder can make a seam.
"""

import functools
import json
import pathlib
import subprocess
import sys

import numpy as np
from scipy import ndimage, signal

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHEET = ROOT / "src/world/audio-recorded.json"
# Whose recordings a group is made of: public/licences.txt and docs/ASSET_LICENSES.md.
CREDITS = ROOT / "scripts/sfx-credits.json"
SR = 48000
SOURCE = pathlib.Path(sys.argv[1])
INDEX = json.loads((SOURCE / "index.json").read_text(encoding="utf8"))
used: set[str] = set()


def key(name: str | int) -> str:
    return f"bsb-{name:04d}" if isinstance(name, int) else f"ov-{name}"


@functools.lru_cache(maxsize=8)
def read(name: str | int, channels: int = 1) -> np.ndarray:
    used.add(key(name))
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(SOURCE / INDEX[key(name)]["file"]),
         "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, "<f4").astype(float).reshape(-1, channels).T


# ---- cutting and cleaning ----

def band(x: np.ndarray, high: float = 0, low: float = 0, order: int = 2) -> np.ndarray:
    if high:
        x = signal.sosfilt(signal.butter(order, high, "high", fs=SR, output="sos"), x)
    if low:
        x = signal.sosfilt(signal.butter(order, low, "low", fs=SR, output="sos"), x)
    return x


def tilt(x: np.ndarray, hz: float, gain: float, q: float = 0.8) -> np.ndarray:
    """A bell of `gain` decibels at `hz`."""
    a, w = 10 ** (gain / 40), 2 * np.pi * hz / SR
    s, c = np.sin(w) / (2 * q), np.cos(w)
    b = np.array([1 + s * a, -2 * c, 1 - s * a])
    d = np.array([1 + s / a, -2 * c, 1 - s / a])
    return signal.lfilter(b / d[0], d / d[0], x)


def envelope(x: np.ndarray, ms: float) -> np.ndarray:
    n = max(1, int(ms * SR / 1000))
    return np.sqrt(np.maximum(0, ndimage.uniform_filter1d(x * x, n, mode="constant")))


@functools.lru_cache(maxsize=64)
def onsets(name: str | int, thr: float = 0.12, gap: float = 0.18) -> tuple[int, ...]:
    """Where something happens in a recording (samples)."""
    e = envelope(band(read(name)[0], 150), 4)
    over = np.flatnonzero(e > max(np.percentile(e, 99.9) * thr, np.median(e) * 4))
    first, last = [], -(10**9)
    for k in over:
        if k - last > gap * SR:
            first.append(int(k))
        last = k
    return tuple(first)


def fades(x: np.ndarray, rise: float, fall: float) -> np.ndarray:
    x = x.copy()
    a, b = min(x.shape[-1], max(1, int(rise * SR))), min(x.shape[-1], max(1, int(fall * SR)))
    x[..., :a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    x[..., -b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x


def pitch(x: np.ndarray, rate: float) -> np.ndarray:
    """Played at `rate` times the speed: 0.8 is a bigger, deeper thing."""
    n = int(x.shape[-1] / rate)
    at = np.arange(n) * rate
    return np.stack([np.interp(at, np.arange(c.size), c) for c in np.atleast_2d(x)]).squeeze()


def level(x: np.ndarray, to: float = 1) -> np.ndarray:
    return x * to / max(1e-9, np.abs(x).max())


def at(name, second: float, long: float, high=60, low=0, rise=0.0008, fall=None, rate=1.0, channels=1):
    """A piece of a recording from a moment on; begins at the first sample."""
    x = read(name, channels)
    i = max(0, int(second * SR))
    x = band(x[:, i : i + int((long * rate + 0.02) * SR)], high, low)
    if rate != 1:
        x = np.atleast_2d(pitch(x, rate))
    x = x[:, : int(long * SR)]
    return level(fades(x, rise, fall if fall is not None else long * 0.5)).squeeze()


def hit(name, n: int, long: float, before=0.0015, thr=0.12, gap=0.18, **how):
    """The n-th thing that happens in a recording, from just before it on."""
    e = onsets(name, thr, gap)[n] / SR
    # The first quarter of the way up belongs to the hit.
    x = np.abs(band(read(name)[0], 80))
    i = int(e * SR)
    near = x[max(0, i - int(0.012 * SR)) : i + int(0.02 * SR)]
    start = max(0, i - int(0.012 * SR)) + int(np.argmax(near > near.max() * 0.12))
    return at(name, start / SR - before, long, **how)


def hits(name, which, long: float, **how):
    return [hit(name, n, long, **how) for n in which]


def mix(*parts) -> np.ndarray:
    """Layers: (sound, share[, seconds later])."""
    n = max(len(p[0]) + int((p[2] if len(p) > 2 else 0) * SR) for p in parts)
    out = np.zeros(n)
    for p in parts:
        i = int((p[2] if len(p) > 2 else 0) * SR)
        out[i : i + len(p[0])] += p[1] * p[0]
    return level(out)


def bent(x: np.ndarray, top: float = 0.5) -> np.ndarray:
    """Single high peaks are rounded, so that the body of a hit can be heard."""
    x = level(x)
    a = np.abs(x)
    return np.where(a > top, np.sign(x) * (top + (1 - top) * np.tanh((a - top) / (1 - top)) * 0.6), x)


def calmed(x: np.ndarray, ms: float = 400, most: float = 6) -> np.ndarray:
    """Evens out slow swells of a long recording, by at most `most` decibels."""
    p = np.atleast_2d(x)
    e = envelope(p.mean(0), ms) + 1e-6
    g = np.clip(np.median(e) / e, 10 ** (-most / 20), 10 ** (most / 20))
    n = int(ms * SR / 1000)
    return (p * ndimage.uniform_filter1d(g, n)).squeeze()


def bed(name, second: float, long: float, over=1.5, high=60, low=0, even=6.0, channels=2):
    """A loop; `over` seconds more than it lasts are laid over its beginning."""
    i = int(second * SR)
    x = read(name, channels)[:, i : i + int((long + over) * SR)]
    if x.shape[1] < int((long + over) * SR) - SR:
        raise SystemExit(f"{name}: too short for {long} s from {second}")
    x = band(x, high, low)
    return np.atleast_2d(calmed(x, most=even)) if even else x


def around(length: float, pieces, channels: int = 2) -> np.ndarray:
    """A loop of pieces laid over each other on a ring: (sound, share, second[, side])."""
    n = int(length * SR)
    out = np.zeros((channels, n))
    for p in pieces:
        x = np.atleast_2d(p[0])
        side = p[3] if len(p) > 3 else 0
        for c in range(channels):
            y = x[min(c, len(x) - 1)] * p[1] * np.sqrt(0.5 * (1 + (side if c else -side)))
            at = (int(p[2] * SR) + np.arange(y.size)) % n
            np.add.at(out[c], at, y)
    return out


def slot(x: np.ndarray, ends: float = 1.6) -> np.ndarray:
    """A piece of a crowd with soft ends, laid over the next one."""
    return level(fades(x, ends, ends))


# ---- what is what: filled in below, one function for each group ----

RECIPES: dict[str, dict[str, object]] = {}
exec((ROOT / "scripts/sfx-recipes.py").read_text(encoding="utf8"))  # noqa: S102


# ---- measuring, as src/world/audio-dsp.ts does ----

def biquad(kind: str, f: float, q: float, gain: float = 0, rate: int = SR):
    w = 2 * np.pi * f / rate
    c, a = np.cos(w), np.sin(w) / (2 * q)
    if kind == "high":
        b, d = [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + a, -2 * c, 1 - a]
    else:
        g = 10 ** (gain / 40)
        s = 2 * np.sqrt(g) * a
        b = [g * (g + 1 + (g - 1) * c + s), -2 * g * (g - 1 + (g + 1) * c), g * (g + 1 + (g - 1) * c - s)]
        d = [g + 1 - (g - 1) * c + s, 2 * (g - 1 - (g + 1) * c), g + 1 - (g - 1) * c - s]
    return np.array(b) / d[0], np.array(d) / d[0]


def loudness(x: np.ndarray, average: bool) -> float:
    x = np.atleast_2d(x)
    n = x.shape[1]
    block = n if average else round(0.4 * SR)
    hop = max(1, round(block / 4))
    sums = 0
    for c in x:
        y = signal.lfilter(*biquad("shelf", 1681.97, 0.7072, 4), c)
        y = signal.lfilter(*biquad("high", 38.14, 0.5003), y)
        sums = sums + np.concatenate([y * y, np.zeros(-n % hop)]).reshape(-1, hop).sum(1)
    best = np.convolve(sums, np.ones(4)).max()
    return float(-0.691 + 10 * np.log10(best / block + 1e-12))


def sharpness(x: np.ndarray, average: bool) -> float:
    return loudness(band(band(x, 2000, 6000), 2000, 6000), average)


# ---- packing ----

def opus(x: np.ndarray, rate: int) -> bytes:
    x = np.atleast_2d(x)
    return subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", str(x.shape[0]), "-i", "-",
         "-map_metadata", "-1", "-c:a", "libopus", "-b:a", f"{rate}k", "-vbr", "on",
         "-application", "audio", "-f", "ogg", "-"],
        input=x.T.astype("<f4").tobytes(), check=True, capture_output=True,
    ).stdout


def back(data: bytes, channels: int) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", "-", "-ac", str(channels), "-ar", str(SR), "-f", "f32le", "-"],
        input=data, check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, "<f4").astype(float).reshape(-1, channels).T


def main() -> None:
    wanted = sys.argv[2:] or list(RECIPES)
    sheet = json.loads(SHEET.read_text(encoding="utf8")) if SHEET.exists() else {}
    credits = json.loads(CREDITS.read_text(encoding="utf8")) if CREDITS.exists() else {}
    for group in wanted:
        used.clear()
        blob, sounds, seen = b"", {}, {}
        for name, made in RECIPES[group].items():
            make, how = made if isinstance(made, tuple) else (made, {})
            loop = how.get("loop", 0)
            if isinstance(make, str):  # the same takes under another name
                sounds[name] = {**sounds[make]}
                continue
            takes, sharp = [], -99.0
            for x in make():
                x = level(x, 0.89)
                data = opus(x, how.get("rate", 112 if np.ndim(x) > 1 else 72))
                heard = back(data, np.atleast_2d(x).shape[0])
                loud = loudness(heard, bool(loop))
                takes.append([len(blob), len(data), round(loud, 2)])
                blob += data
                sharp = max(sharp, sharpness(heard, bool(loop)) - loud)
            sounds[name] = {"takes": takes, "sharp": round(sharp, 1), **({"loop": loop} if loop else {}), **({"half": True} if how.get("half") else {})}
            kb = sum(t[1] for t in takes) / 1000
            print(f"{group:10} {name:26} {len(takes)} takes {kb:6.0f} KB  loud {min(t[2] for t in takes):6.1f}..{max(t[2] for t in takes):6.1f}  sharp {sharp:5.1f}", flush=True)
        file = f"audio/sfx-{group}.bin"
        (ROOT / "public" / file).write_bytes(blob)
        sheet[group] = {"file": file, "sounds": sounds}
        credits[group] = [{k: INDEX[u][k] for k in ("title", "author", "licence", "page")} for u in sorted(used)]
        print(f"{group}: {len(blob) / 1000:.0f} KB from {len(used)} recordings", flush=True)
    CREDITS.write_text(json.dumps(credits, indent=1, ensure_ascii=False) + "\n", encoding="utf8", newline="\n")
    SHEET.write_text(json.dumps(sheet, separators=(",", ":")) + "\n", encoding="utf8", newline="\n")


main()
