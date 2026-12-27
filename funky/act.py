"""Commentary lines -> speech that goes up and down.

  python act.py <draft.json> <ur|en> <out folder> [part parts]

Every line is a list of beats, each with a way of saying it (draft/CONTRACT.md). Kokoro is used
opened up (act/open_up.py): it speaks the whole line in one go, so the words stay joined, but the
length of every single sound, the pitch and the energy come from here. Nothing is bent afterwards,
so the voice keeps its own throat at every height. One WAV for each line: <slot>-<index>.wav, 24 kHz.
Files that are there already are skipped. The Urdu voice is already made deeper here (x1.14).
Needs numpy, scipy, onnxruntime; the sounds of the words come from espeak in piper/env.
"""

import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time

import numpy as np
from scipy import signal
from scipy.io import wavfile

HERE = pathlib.Path(__file__).resolve().parent
KOKORO = HERE / "kokoro/node_modules"
RATE, FRAME = 24000, 600  # the model thinks in steps of 25 ms; two values of pitch for each
THREADS = int(os.environ.get("ACT_THREADS", 6))

MEN = {
    # base: Hz of his low, close voice.  deep: how much the sound is stretched to make him deeper.
    "ur": dict(voice="hm_omega", base=93.0, deep=1.14, pace=1.32),
    "en": dict(voice="am_fenrir", base=98.0, deep=1.0, pace=1.05),
}

# Longest finished length in seconds: the ball does not wait.
LIMIT = {"high": 1.15, "air": 1.6, "under": 0.85, "chase": 1.6, "throw": 0.85, "runup": 2.2,
         "drive": 0.85, "cut": 0.85, "pull": 0.85, "sweep": 0.85, "glance": 0.85, "edge": 0.85,
         "shoot": 0.75, "long-shot": 0.95, "attack": 1.6, "feint": 1.6, "pen-ready": 1.8}
LONGEST = 3.8

# note: semitones over his base at the start, at the great vowel and at the end.  db: loudness at the
# start and at the end.  tempo.  long: seconds the great vowel lasts at least.  own: how much of the
# voice's own small ups and downs stay.  bright: -1 soft and dark, +1 pressed.  gap: silence after (s).
WAYS = {
    "low":   dict(note=(1.5, 0.5, -1.0), db=(-13, -14), tempo=0.96, long=0.00, own=0.45, bright=-0.9, gap=0.20),
    "calm":  dict(note=(4.0, 4.5, 1.0),  db=(-8, -9),   tempo=1.04, long=0.00, own=0.70, bright=0.0,  gap=0.14),
    "fast":  dict(note=(5.0, 7.5, 7.0),  db=(-6, -5),   tempo=1.26, long=0.00, own=0.60, bright=0.3,  gap=0.05),
    "rise":  dict(note=(2.5, 7.5, 14.0), db=(-8, -3),   tempo=1.02, long=0.32, own=0.35, bright=0.3,  gap=0.12),
    "hold":  dict(note=(8.0, 16.0, 15.0), db=(-4, -1),  tempo=1.00, long=0.75, own=0.20, bright=0.6,  gap=0.10),
    "burst": dict(note=(11.0, 18.0, 13.0), db=(-1, 0),  tempo=1.00, long=0.34, own=0.40, bright=1.0,  gap=0.16),
    "fall":  dict(note=(9.0, 6.0, -1.0), db=(-4, -9),   tempo=1.00, long=0.20, own=0.45, bright=0.0,  gap=0.14),
}
END = {"low": "…", "calm": ".", "fast": ",", "rise": "…", "hold": "!", "burst": "!", "fall": "."}
TOP = 300.0  # Hz, never higher

# Words that espeak's Hindi voice says in the Hindi and not in the Lahore way.
WORDS = {
    "नहीं": "nəhˈĩː", "बहुत": "bˈɔhət", "छह": "cʰˈɛː", "छः": "cʰˈɛː", "छे": "cʰˈɛː", "ऊपर": "ˈuːpəɾ",
    "हवा": "həʋˈaː", "गया": "ɡəjˈaː", "गयी": "ɡəˈiː", "गई": "ɡəˈiː", "गए": "ɡəˈeː", "क्या": "kjˈaː", "क्यों": "kjˈõː",
    "ये": "jˈeː", "यह": "jˈeː", "वो": "ʋˈoː", "वह": "ʋˈoː", "रहा": "ɾəhˈaː", "रही": "ɾəhˈiː", "रहे": "ɾəhˈeː",
    "कहाँ": "kəhˈãː", "यहाँ": "jəhˈãː", "वहाँ": "ʋəhˈãː", "जगह": "ɟˈʌɡə", "तरह": "tˈʌɾə", "पहला": "pˈɛhlaː",
    "पहली": "pˈɛhliː", "पहले": "pˈɛhleː", "उठा": "ʊʈʰˈaː", "लगा": "ləɡˈaː", "मगर": "məɡˈʌɾ", "शॉट": "ʃˈɔːʈ",
    "बॉल": "bˈɔːl", "चौका": "cˈɔːkaː", "छक्का": "cʰˈʌkːaː", "आउट": "ˈaːʊʈ",
}
VOWEL = "aiueoɑɐɒæɔəɛɜɪʊʌ"
PAUSE = "…,.!?—;:"


def sounds(tongue: str, texts: list[str]) -> list[str]:
    """What Kokoro should say for each phrase, in its own letters."""
    code = (
        "import json,sys\nfrom piper.phonemize_espeak import EspeakPhonemizer\n"
        "s=EspeakPhonemizer()\nv,t=json.loads(open(sys.argv[1],encoding='utf8').read())\n"
        "open(sys.argv[2],'w',encoding='utf8').write(json.dumps([' '.join(''.join(p) for p in s.phonemize(v,x)) for x in t]))\n")
    bare = [re.sub(r"\s+", " ", re.sub(r"[…।.!?,;:—\-\"“”]+", " ", t)).strip() for t in texts]
    ask = sorted({w for t in bare for w in t.split()}) if tongue == "ur" else sorted(set(bare))
    with tempfile.TemporaryDirectory() as d:
        a, b = pathlib.Path(d) / "a", pathlib.Path(d) / "b"
        a.write_text(json.dumps(["hi" if tongue == "ur" else "en-us", ask]), encoding="utf8")
        subprocess.run([sys.executable, "-W", "ignore", "-c", code, str(a), str(b)],
                       check=True, cwd=HERE / "piper", stderr=subprocess.DEVNULL)
        said = dict(zip(ask, json.loads(b.read_text(encoding="utf8"))))
    if tongue == "ur":
        said.update({w: p for w, p in WORDS.items() if w in said})
    out = []
    for t in bare:
        ph = " ".join(said[w] for w in t.split()) if tongue == "ur" else said[t]
        ph = re.sub(r"\([a-z-]+\)", "", ph).replace("-", "").replace("ẽ", "e\u0303")
        if tongue == "ur":  # as it was taught, but no flap sign that reads as a full stop
            ph = ph.replace("r.", "ɽ").replace("kːj", "kj").replace("ɦ", "h").replace("t͡ʃ", "c").replace("d͡ʒ", "ɟ")
        else:
            for x, y in (("tʃ", "ʧ"), ("dʒ", "ʤ"), ("ʲ", "j"), ("r", "ɹ"), ("x", "k"), ("ɬ", "l")):
                ph = ph.replace(x, y)
        out.append(ph.strip())
    return out


class Voice:
    def __init__(self, name: str):
        import onnxruntime as ort

        def part(f: str):
            o = ort.SessionOptions()
            o.intra_op_num_threads, o.log_severity_level = THREADS, 3
            o.add_session_config_entry("session.intra_op.allow_spinning", "0")
            return ort.InferenceSession(str(HERE / f"act/{f}.onnx"), o, providers=["CPUExecutionProvider"])

        if not (HERE / "act/sound.onnx").exists():
            subprocess.run([sys.executable, "open_up.py"], cwd=HERE / "act", check=True)
        self.length, self.pitch, self.sound = part("length"), part("pitch"), part("sound")
        book = next((KOKORO / "@huggingface/transformers/.cache").rglob("tokenizer.json"))
        self.letters = json.loads(book.read_text(encoding="utf8"))["model"]["vocab"]
        self.styles = np.fromfile(KOKORO / f"kokoro-js/voices/{name}.bin", "<f4").reshape(-1, 1, 256)


def runs(on: np.ndarray) -> list[tuple[int, int]]:
    d = np.diff(np.concatenate([[0], on.astype(int), [0]]))
    return list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)))


def smooth(x: np.ndarray, n: int) -> np.ndarray:
    if n < 2:
        return x
    w = np.hanning(n + 2)[1:-1]
    return np.convolve(np.pad(x, (n // 2, n - 1 - n // 2), "edge"), w / w.sum(), "valid")


def great(ph: str, tongue: str) -> tuple[int, int]:
    """The vowel that is drawn out: signs from..to of the phrase."""
    spots = [m.span() for m in re.finditer(rf"[{VOWEL}\u0303]+ː?", ph)]
    if not spots:
        return 0, 1
    if tongue == "ur":  # the last long one of the last word: gayiii, chhakkaaa
        last = ph.rfind(" ") + 1
        far = [s for s in spots if "ː" in ph[s[0]:s[1]]]
        here = [s for s in far if s[0] >= last]
        return (here or [s for s in spots if s[0] >= last] or far or spots)[-1]
    after = ph.rfind("ˈ")  # English: the last stressed one, siiix
    return next((s for s in spots if s[0] >= after), spots[-1])


def whole(d: np.ndarray, least: np.ndarray) -> np.ndarray:
    """Lengths in whole steps with the sum kept; signs that are no sound of their own may take none."""
    out, left = np.zeros(len(d)), 0.0
    for k, x in enumerate(d):
        out[k] = max(least[k], round(x + left))
        left = np.clip(left + x - out[k], -1.5, 1.5)
    return out


def shelf(x: np.ndarray, bright: float) -> np.ndarray:
    """-1: soft, the upper part held back; +1: pressed, more between 1.5 and 4.5 kHz and a little rough."""
    if bright < 0:
        dark = signal.sosfilt(signal.butter(1, 1500, "low", fs=RATE, output="sos"), x)
        return x + (dark - x) * 0.6 * -bright
    band = signal.sosfilt(signal.butter(2, [1500, 4500], "band", fs=RATE, output="sos"), x)
    y = x + 0.5 * bright * band
    top = np.abs(y).max() + 1e-9
    push = 1 + 0.9 * bright
    return np.tanh(y / top * push) / np.tanh(push) * top


def envelope(x: np.ndarray, s: float) -> np.ndarray:
    n = max(1, int(s * RATE))
    return np.sqrt(np.maximum(np.convolve(x ** 2, np.ones(n) / n, "same"), 0))


def act(v: Voice, man: dict, tongue: str, name: str, beats: list[tuple[str, str]], limit: float,
        spare: float = 0.04) -> tuple[np.ndarray, list]:
    luck = np.random.default_rng(int(hashlib.md5(name.encode()).hexdigest()[:8], 16))
    # The line as one string, and which signs belong to which beat.
    text, where = "", []
    for k, (ph, way) in enumerate(beats):
        ph = "".join(c for c in ph if c in v.letters)
        a = len(text)
        text += ph
        where.append((a, len(text), great(ph, tongue)))
        text += END[way] + (" " if k < len(beats) - 1 else "")
    ids = np.array([[0] + [v.letters[c] for c in text] + [0]], np.int64)
    style = v.styles[min(ids.shape[1] - 2, 509)]
    own = v.length.run(None, dict(input_ids=ids, style=style, speed=np.ones(1, np.float32)))[0].reshape(-1)

    # The voice likes to wait inside a last word ("si...ks"): no consonant may last longer than 0.1 s.
    solid = np.array([False] + [c not in VOWEL + "ː\u0303" + PAUSE for c in text] + [False])
    hiss = np.array([False] + [c in "szʃʒfvʧʤxcɟ" for c in text] + [False])
    calm = np.where(solid, np.minimum(own, np.where(hiss, 6, 4)), own)
    least = np.array([1] + [0 if c in "ˈˌːʰ\u0303 " else 1 for c in text] + [1], float)

    for a, b, (g, h) in where:  # siX, not "si-gegs"
        if h < b - a and text[a + h] in "ptkʧ":
            least[a + h + 1] = 2
            calm[a + h + 1] = max(calm[a + h + 1], 2.8)
        if text[a + g - 1] == "ˈ":  # the sign for stress sounds like the vowel too
            calm[a + g] = min(calm[a + g], 1)
        if text[a] in "szʃfcʧ":  # Six, not "zig"
            least[a + 1] = 3
            calm[a + 1] = max(calm[a + 1], 4.5)

    def lengths(open_: float, quick: float) -> np.ndarray:
        """open_: how much of the drawn vowels and gaps stays (1 to 0); quick: tempo on top."""
        d = calm.astype(float).copy()
        d[0], d[-1] = max(d[0], 10), max(d[-1], 4)  # quiet room at both ends, cut off later
        for (a, b, (g, h)), (_, way) in zip(where, beats):
            w = WAYS[way]
            d[a + 1:b + 1] /= min(w["tempo"] * man["pace"] * quick, 2.05)
            at = slice(a + g + 1, a + h + 1)
            want = w["long"] * RATE / man["deep"] / FRAME / quick
            if tongue == "en" and h - g == 1 and text[a + g] in "ɪʌʊɛæəɐ":
                want *= 0.72
                if text[a + g] in "ɪʌʊə":  # six is six at 0.18 s; drawn out it is heard as "sick eggs"
                    want = min(want, (0.26 if way == "hold" else 0.18) * RATE / FRAME)
            if way == "hold":
                want *= 0.45 + 0.55 * open_
            else:
                want *= open_
            have = d[at].sum()
            if want > have:
                share = np.ones(h - g)
                share[-1] = 0.5 if tongue == "en" and h - g > 1 else 1.4  # aaa-i, not a-iii
                d[at] = share / share.sum() * want
            stop = slice(b + 1, b + 3) if b + 2 < len(d) - 1 else slice(b + 1, b + 2)
            gap = w["gap"] * (0.25 + 0.75 * open_) / quick * RATE / man["deep"] / FRAME
            d[stop] = 6.0 if stop.stop >= len(d) - 1 else gap / 2
        return whole(d, least)

    for squeeze in np.linspace(0, 1 if spare < 0.05 else 1.3, 27):  # holds and gaps first, then the tempo (1.3, 1.4)
        d = lengths(max(0.0, 1 - 1.6 * squeeze), 1 + 0.3 * max(0.0, (squeeze - 0.35) / 0.65))
        if d[1:where[-1][1] + 1].sum() * FRAME / RATE * man["deep"] <= limit - spare:
            break
    lens = d[None].astype(np.float32)
    # His own pitch and energy at his own speed, laid over the new lengths sound by sound.
    f, n = (x.reshape(-1) for x in v.pitch.run(None, dict(input_ids=ids, style=style, dur_in=own[None].astype(np.float32))))
    was, now = np.concatenate([[0], np.cumsum(own)]) * 2, np.concatenate([[0], np.cumsum(d)]) * 2
    now = now + np.arange(len(now)) * 1e-6
    there = np.interp(np.arange(int(d.sum()) * 2) + 0.5, now, was) - 0.5
    f, n = np.interp(there, np.arange(len(f)), f), np.interp(there, np.arange(len(n)), n)
    edge = np.concatenate([[0], np.cumsum(d)]).astype(int) * 2  # in steps of 12.5 ms
    voiced = f > 48
    t = np.arange(len(f))
    mine = 12 * np.log2(np.interp(t, t[voiced], f[voiced]) / (man["base"] * man["deep"]))

    # The melody of each beat.
    note, keep, db, bright = np.zeros(len(f)), np.zeros(len(f)), np.zeros(len(f)), np.zeros(len(f))
    shake = np.zeros(len(f))
    spans, climbs, bursts = [], 0, 0
    lift = luck.uniform(-0.8, 0.8)
    for k, ((a, b, (g, h)), (_, way)) in enumerate(zip(where, beats)):
        w = WAYS[way]
        p, q = edge[a + 1], edge[b + 1]
        x, y = edge[a + g + 1], edge[a + h + 1]
        s, m, e = (z + lift + luck.uniform(-0.5, 0.5) for z in w["note"])
        if way == "rise":  # gayi... gayi... each time from higher up
            s, m, e = s + 2 * climbs, m + 2 * climbs, min(e + 1.2 * climbs, 16)
            climbs += 1
        elif way in ("hold", "burst"):
            if climbs and way == "hold":
                s += 1.5
            m += min(1.5 * bursts, 1.5)
            bursts += 1
        at = {"rise": [(p, s), (x, m), (x + 0.45 * (y - x), e), (q, e)],
              "hold": [(p, s), (x, m - 3), (x + 0.2 * (y - x), m), (y, e)],
              "burst": [(p, s), (x, m - 1.5), (x + 0.3 * (y - x), m), (y, e + 1), (q, e)],
              "fall": [(p, s), (p + 0.25 * (q - p), s + 0.5), (x, m), (y, e)]}.get(way, [(p, s), ((p + q) / 2, m), (q, e)])
        at = sorted(at)
        lo, hi = p if k == 0 else (p + spans[-1][1]) // 2, q
        lo = 0 if k == 0 else lo
        if k:  # the gap belongs half to each
            note[spans[-1][1]:lo] = note[spans[-1][1] - 1]
            for arr in (keep, db, bright):
                arr[spans[-1][1]:lo] = arr[spans[-1][1] - 1]
        hi = len(f) if k == len(beats) - 1 else q
        part = t[lo:hi]
        note[lo:hi] = np.interp(part, [z[0] for z in at], [z[1] for z in at])
        keep[lo:hi] = w["own"]
        db[lo:hi] = np.interp(part, [p, max(x, p + 1), max(q, p + 2)], [w["db"][0], (w["db"][0] + 2 * w["db"][1]) / 3, w["db"][1]])
        bright[lo:hi] = w["bright"]
        if way == "hold" or y - x > 26:
            sec = (t - x) * FRAME / 2 / RATE * man["deep"]
            on = np.clip((sec - 0.18) / 0.2, 0, 1) * (t < y)
            shake += on * (0.45 if way == "hold" else 0.3) * np.sin(2 * np.pi * luck.uniform(5.0, 5.8) * sec)
        spans.append((p, q))
    fastest = 45 * FRAME / 2 / RATE * man["deep"]  # no throat climbs faster than 45 semitones a second
    for k in range(len(note) - 2, -1, -1):
        note[k] = max(note[k], note[k + 1] - fastest) if any(p <= k < q - 1 for p, q in spans) else note[k]
    middle = smooth(mine, 41)
    for p, q in spans:  # his own small movements, round their middle in this beat
        inside = voiced[p:q]
        middle[p:q] = np.median(mine[p:q][inside]) * 0.6 + 0.4 * middle[p:q] if inside.any() else middle[p:q]
    small = np.clip(mine - middle, -4, 3) * keep
    # A throat is never perfectly even.
    drift = smooth(luck.normal(0, 1, len(f)), 9) * 0.35
    goal = smooth(note, 7) + small + shake + drift
    hz = np.minimum(man["base"] * 2 ** (goal / 12), TOP)
    knee = 0.9 * TOP
    hz = np.where(hz > knee, knee + (TOP - knee) * np.tanh((hz - knee) / (TOP - knee)), hz) * man["deep"]
    f2 = np.where(voiced, hz, f * np.clip(hz / np.interp(t, t[voiced], f[voiced]), 0.5, 2))
    for k, c in enumerate(text):  # p, t, k and s have no melody: raised too, they turn into b, d, g and z
        if c in "sʃfcʧx":
            f2[edge[k + 1]:edge[k + 2]] = 6
        elif c in "ptkʈq":
            opens = re.match(rf"ʰ?[ˈˌ]?[{VOWEL}]", text[k + 1:]) is not None  # no low note into a high vowel
            stop = edge[k + 2] - (2 if opens and tongue == "ur" else 0)
            f2[edge[k + 1]:stop] = 6 if opens and tongue == "en" else np.minimum(f[edge[k + 1]:stop], 95)
    # Energy inside the model: soft and loud also change the colour of the voice.
    push = np.interp(smooth(db, 5), [-14, -7, 0], [-1.6, 0, 0.7])
    for (p, q), (a, b, (g, h)), (_, way) in zip(spans, where, beats):
        x, y = edge[a + g + 1], edge[a + h + 1]
        if way in ("rise", "hold", "burst") and y - x > 4:  # the drawn vowel stays open to its end
            n[x + 1:y - 1] = np.maximum(n[x + 1:y - 1], 8.0 if way == "rise" else 8.4)
            f2[x + 1:y - 1] = hz[x + 1:y - 1]
    for a, b, (g, h) in where:  # si...kS: the last hiss must be heard, and without voice
        if text[a] in "sʃfcʧ":
            n[edge[a + 1]:edge[a + 2] - 2] = np.maximum(n[edge[a + 1]:edge[a + 2] - 2], 4.5)
        if b - 1 > a + h - 1 and text[b - 1] in "sʃʧf":
            n[edge[b]:edge[b + 1] - 1] = np.maximum(n[edge[b]:edge[b + 1] - 1], 5.0)
            f2[edge[b]:edge[b + 1]] = 6
    n2 = np.where(n > 0, np.minimum(n + push * np.clip(n / 6, 0, 1), np.maximum(n, 9.0)), n)
    # A long Urdu vowel is written several times (aaaa): held as one sign it dies away. In English that
    # spoils the word (six becomes "cee-ex" for the recogniser), and one sign holds well.
    signs, last = [], []
    for k, (i, l) in enumerate(zip(ids[0], d)):
        drawn = next(((a + g + 1, a + h + 1) for a, _, (g, h) in where if a + g + 1 <= k < a + h + 1), None)
        times = max(1, round(l / 3)) if drawn and l > 5 and tongue == "ur" else 1
        i = ids[0][drawn[0]] if times > 1 and text[min(k, len(text)) - 1] == "ː" else i
        signs += [i] * times
        last += [len(z) for z in np.array_split(np.arange(int(l)), times)]
    ids, lens = np.array([signs], np.int64), np.array([last], np.float32)
    sound = v.sound.run(None, dict(input_ids=ids, style=style, dur_in=lens, f0_in=f2[None].astype(np.float32),
                                   n_in=n2[None].astype(np.float32)))[0].ravel().astype(float)

    # Colour and loudness for each beat, joined in the gaps between them.
    step = FRAME // 2
    colour = np.interp(np.arange(len(sound)), t * step + step / 2, smooth(bright, 5))
    out = np.where(colour < 0, sound + (shelf(sound, -1) - sound) * -colour, sound + (shelf(sound, 1) - sound) * colour)
    gain = np.zeros(len(f))
    loud = envelope(out, 0.03)
    for k, (p, q) in enumerate(spans):
        z = loud[p * step:q * step]
        level = np.sqrt(np.mean(z[z > z.max() * 0.25] ** 2)) + 1e-9
        lo = 0 if k == 0 else (p + spans[k - 1][1]) // 2
        hi = len(f) if k == len(spans) - 1 else (q + spans[k + 1][0]) // 2
        gain[lo:hi] = db[lo:hi] - 20 * np.log10(level)
        x, y = edge[where[k][0] + where[k][2][0] + 1], edge[where[k][0] + where[k][2][1] + 1]
        if y - x > 12:  # and keeps its strength
            z = 20 * np.log10(envelope(out, 0.08)[(np.arange(x, y) * step + step // 2)] + 1e-6)
            i = 3 + int(np.argmax(z[3:max(5, len(z) // 2)]))
            gain[x + i:y] += np.clip(z[i] - 1.5 - z[i:], 0, 8) * np.clip((y - np.arange(x + i, y)) / 4, 0, 1)
    out *= 10 ** (np.interp(np.arange(len(out)), t * step + step / 2, smooth(gain, 5)) / 20)
    if man["deep"] != 1:
        out = signal.resample(out, int(len(out) * man["deep"]))
    out = signal.sosfilt(signal.butter(2, 60, "high", fs=RATE, output="sos"), out)
    # No silence in front, a breath at the end.
    e = envelope(out, 0.01)
    sec = step * man["deep"]
    first, last = (e[int(p * sec):int(q * sec)].max() for p, q in (spans[0], spans[-1]))
    a = np.flatnonzero(e > first * (0.015 if beats[0][0][0] in "sʃfhcʧxz" else 0.03))[0]
    b = np.flatnonzero(e > last * 0.025)[-1]
    a, b = max(0, a - int(0.008 * RATE)), min(len(out), b + int(0.035 * RATE))
    (p, q, (g, h)), fade = where[-1], 0.04
    if p + h == q:  # an open vowel at the end: stop in it, before the voice snaps shut
        b, fade = min(b, int(edge[q + 1] * sec)), 0.07
    out = out[a:b]
    i, o = int(0.006 * RATE), int(fade * RATE)
    out[:i] *= np.linspace(0, 1, i)
    out[-o:] *= np.linspace(1, 0, o)
    # A line that is only whispered stays quieter than a shouted one, but can be heard in the game.
    top = max(max(WAYS[way]["db"]) for _, way in beats)
    out *= min(10 ** ((-10 + 0.4 * top) / 20) * 10 ** (-top / 20), 0.89 / np.abs(out).max())
    marks = [(way, max(0, (p * sec - a) / RATE), min(len(out), q * sec - a) / RATE) for (p, q), (_, way) in zip(spans, beats)]
    return out, marks


def track(x: np.ndarray, rate: int = RATE) -> tuple[np.ndarray, np.ndarray]:
    """Measured, not wished: pitch (0 where there is none) and strength every 10 ms."""
    y = signal.resample_poly(x, 2, 3) if rate == 24000 else signal.resample(x, int(len(x) * 16000 / rate))
    r, size = 16000, 640
    y = np.concatenate([np.zeros(size // 2), y, np.zeros(size)])
    w = np.lib.stride_tricks.sliding_window_view(y, size)[::160]
    win = np.hanning(size)
    s = np.abs(np.fft.rfft((w - w.mean(1, keepdims=True)) * win, 2 * size)) ** 2
    ac = np.fft.irfft(s)[:, :size]
    ac /= np.fft.irfft(np.abs(np.fft.rfft(win, 2 * size)) ** 2)[:size] + 1e-9
    e = np.sqrt((w ** 2).mean(1))
    lo, hi = r // 400, r // 65
    f = np.zeros(len(ac))
    for k, a in enumerate(ac):
        seg = a[lo:hi]
        if a[0] <= 0 or seg.max() < 0.5 * a[0]:
            continue
        near = np.flatnonzero((seg[1:-1] >= seg[:-2]) & (seg[1:-1] >= seg[2:]) & (seg[1:-1] > 0.87 * seg.max()))
        if len(near):
            f[k] = r / (lo + 1 + near[0])
    f[e < e.max() * 0.015] = 0
    return f, e


def table(name: str, x: np.ndarray, marks: list) -> str:
    f, e = track(x)
    cells = []
    for way, a, b in marks:
        i, j = int(a * 100), max(int(a * 100) + 1, int(b * 100))
        p = f[i:j][f[i:j] > 0]
        z = e[i:j]
        hz = f"{p[:max(1, len(p) // 5)].mean():.0f}>{np.percentile(p, 95):.0f}>{p[-max(1, len(p) // 5):].mean():.0f}" if len(p) else "-"
        cells.append(f"{way} {hz} Hz {20 * np.log10(np.sqrt(np.mean(z[z > z.max() * 0.25] ** 2)) + 1e-9):.0f} dB")
    p = f[f > 0]
    return f"{name:14s} {len(x) / RATE:4.2f} s  range {12 * np.log2(np.percentile(p, 97) / np.percentile(p, 3)):4.1f} st | " + " | ".join(cells)


def main() -> None:
    draft, tongue, out = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf8")), sys.argv[2], pathlib.Path(sys.argv[3])
    part, parts = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (0, 1)
    draft = draft.get(tongue, draft)
    out.mkdir(parents=True, exist_ok=True)
    todo = [(slot, f"{slot}-{k}", line) for slot, lines in draft.items() for k, line in enumerate(lines) if line]
    todo = [x for x in todo if not (out / f"{x[1]}.wav").exists()][part::parts]
    if not todo:
        print("nothing to do")
        return
    start = time.time()
    ph = iter(sounds(tongue, [b["s"] for _, _, line in todo for b in line["beats"]]))
    man = MEN[tongue]
    v = Voice(man["voice"])
    long = []
    for slot, name, line in todo:
        beats = [(next(ph), b["t"]) for b in line["beats"]]
        limit = LIMIT.get(slot, LONGEST)
        try:
            x, marks = act(v, man, tongue, name, beats, limit)
            spare = 0.04
            while len(x) / RATE > limit and spare < 0.4:
                spare += len(x) / RATE - limit + 0.04
                x, marks = act(v, man, tongue, name, beats, limit, spare)
        except Exception as wrong:  # one bad line must not stop the other 229
            print(f"{name}: NOT MADE, {type(wrong).__name__}: {wrong}", flush=True)
            continue
        new = out / f"{name}.part"
        with open(new, "wb") as file:
            wavfile.write(file, RATE, (x * 32767).astype(np.int16))
        new.replace(out / f"{name}.wav")
        print(table(name, x, marks), flush=True)
        if len(x) / RATE > limit:
            long.append(f"{name} {len(x) / RATE:.2f} s, at most {limit} s: {line['text']}")
    print(f"{len(todo)} lines in {time.time() - start:.0f} s")
    print("still too long:", *(long or ["none"]), sep="\n  ")


if __name__ == "__main__":
    main()
