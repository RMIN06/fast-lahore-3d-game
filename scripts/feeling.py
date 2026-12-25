"""Puts feeling into a spoken line, from 0 (calm) to 1 (he shouts with joy).

A computer voice says everything on nearly the same note. A man who is carried
away does four things, and so does this: his voice goes up as a whole, it moves
further up and down, the great word is drawn out ("siiix!") and rises on top of
that, and the sound gets harder. The words stay as they were spoken.
Needs ffmpeg with rubberband.
"""

import subprocess
import tempfile
import pathlib

import numpy as np
from scipy import signal

STEP = 0.02  # s


def track(x: np.ndarray, rate: int) -> tuple[np.ndarray, np.ndarray]:
    """Pitch (Hz, 0 where there is none) and strength for every STEP."""
    y = signal.resample_poly(x, 160, 441) if rate == 44100 else signal.resample(x, int(len(x) * 16000 / rate))
    r, n = 16000, 640
    y = np.concatenate([np.zeros(n // 2), y, np.zeros(n)])
    hop, win = int(STEP * r), np.hanning(n)
    lo, hi = r // 330, r // 70
    f, e = [], []
    for i in range(0, len(y) - n, hop):
        w = y[i : i + n] * win
        s = np.fft.rfft(w, 2 * n)
        a = np.fft.irfft(np.abs(s) ** 2)[:n]
        k = lo + int(np.argmax(a[lo:hi]))
        e.append(np.sqrt(np.mean(w**2)))
        f.append(r / k if a[k] > 0.45 * a[0] + 1e-9 else 0.0)
    f, e = np.array(f), np.array(e)
    f[e < e.max() * 0.08] = 0
    if (f > 0).any():  # leaps of an octave are mistakes
        m = np.median(f[f > 0])
        f[(f > m * 1.75) | (f < m * 0.57)] = 0
    return f, e


def runs(on: np.ndarray) -> list[tuple[int, int]]:
    d = np.diff(np.concatenate([[0], on.astype(int), [0]]))
    return list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)))


def great_word(f: np.ndarray, e: np.ndarray, where: float | None) -> int:
    """The middle of the vowel that he shouts: the strongest one, or the one nearest to `where` (0 to 1)."""
    strong = np.convolve(e * (f > 0), np.ones(5) / 5, "same")
    if where is not None:
        at = np.arange(len(strong)) / max(1, len(strong) - 1)
        strong = strong * np.exp(-(((at - where) / 0.12) ** 2))
    return int(np.argmax(strong))


def feel(x: np.ndarray, rate: int, much: float, where: float | None = None) -> np.ndarray:
    if much <= 0:
        return x
    f, e = track(x, rate)
    if not (f > 0).any():
        return x
    t = np.arange(len(f))
    voiced = f > 0
    note = 12 * np.log2(np.interp(t, t[voiced], f[voiced]) / np.median(f[voiced]))
    soft = signal.savgol_filter(note, 9, 2) if len(note) > 9 else note
    top = great_word(f, e, where)
    # Semitones: the whole voice, wider steps, and the great word on top.
    up = 3.2 * much + soft * 0.75 * much
    up += 3.6 * much * np.exp(-(((t - top) * STEP / 0.26) ** 2))
    # He runs up to it.
    up += 1.3 * much * np.clip(1 - np.abs(t - top) * STEP / 1.4, 0, 1) * (t < top)
    up = np.clip(up, -3, 9.5)
    # The vowel of the great word is held; the way to it is quicker.
    pace = np.full(len(t), 1 + 0.10 * much)
    a, b = next(((a, b) for a, b in runs(voiced) if a <= top < b), (top - 3, top + 4))
    a, b = max(a, top - 6), min(b, top + 7)
    pace[a:b] = 1 - 0.52 * much
    pace = np.convolve(np.pad(pace, 1, "edge"), np.ones(3) / 3, "valid")
    cues = ";".join(
        f"{k * STEP:.3f} rubberband pitch {2 ** (u / 12):.4f}, {k * STEP:.3f} rubberband tempo {p:.3f}"
        for k, (u, p) in enumerate(zip(up, pace)))
    with tempfile.TemporaryDirectory() as d:
        c = pathlib.Path(d) / "cues.txt"
        c.write_text(cues.replace("; ", ";").replace(", ", ";\n").replace(";", ";\n") + ";\n")
        raw = subprocess.run(
            ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
             "-af", "asetnsamples=n=256,asendcmd=f=cues.txt,rubberband=formant=preserved:pitchq=consistency:window=short",
             "-f", "f32le", "-"],
            input=x.astype("<f4").tobytes(), capture_output=True, check=True, cwd=d).stdout
    y = np.frombuffer(raw, "<f4").astype(float)
    # A pressed voice has more of the bright part and is a little rough.
    band = signal.sosfilt(signal.butter(2, [1400, 4200], "band", fs=rate, output="sos"), y)
    y = y + 0.75 * much * band
    peak = np.abs(y).max() + 1e-9
    drive = 1 + 1.6 * much
    return np.tanh(y / peak * drive) / np.tanh(drive) * peak
