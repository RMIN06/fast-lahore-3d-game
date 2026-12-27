"""New voices for two callers of the campus radio, invented by the computer (VoxCPM2): men, about 100 to 150 Hz.
python radio/radio.py voice <call> <share> <shares>   takes of line 1, each with a voice of its own
python radio/radio.py lines <call> <line>             the best take becomes the voice; one more line with it
Every take is checked: pitch, length, the words by speech recognition, cut-off tops."""
import difflib, json, pathlib, shutil, subprocess, sys, unicodedata, wave
import numpy as np
from faster_whisper import WhisperModel
from scipy.signal import resample_poly
CALLS = json.loads(pathlib.Path("radio/say.json").read_text(encoding="utf8"))
ears = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)
def plain(s): return "".join(c for c in unicodedata.normalize("NFKC", s.lower()) if unicodedata.category(c)[0] in "LMN")
def load(p):
    with wave.open(str(p)) as w: return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32).reshape(-1, w.getnchannels()).mean(1) / 32768, w.getframerate()
def pitch(x, hz):
    """10, 50 and 90 percent of the pitch: the shortest repeat that is nearly as good as the best."""
    y = resample_poly(x, 8000, hz); out = []; top = np.abs(y).max()
    for i in range(0, len(y) - 640, 160):
        a = y[i : i + 320] - y[i : i + 320].mean()
        if np.sqrt((a * a).mean()) < 0.06 * top: continue
        w = np.lib.stride_tricks.sliding_window_view(y[i : i + 320 + 124], 320)[17:]
        b = w - w.mean(1, keepdims=True); c = (b @ a) / (np.sqrt((a @ a) * (b * b).sum(1)) + 1e-9)
        if c.max() < 0.7: continue
        ok = np.flatnonzero((c[1:-1] > 0.96 * c.max()) & (c[1:-1] >= c[:-2]) & (c[1:-1] >= c[2:]))
        if len(ok): out.append(8000 / (ok[0] + 1 + 17))
    return [round(float(v)) for v in np.percentile(out, (10, 50, 90))] if out else [0, 0, 0]
def take(call, n, style, seed, ref, to):
    text = CALLS[call]["lines"][n][1]; tongue = CALLS[call]["tongue"]
    cmd = ["llama/llama-tts", "-m", "model/lm.gguf", "-mm", "model/mm.gguf", "-t", "4", "--seed", str(seed)]
    if ref: cmd += ["--tts-speaker-file", str(ref)]
    try: r = subprocess.run(cmd + ["-p", f"({style}){text}", "--output", str(to)], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=600)
    except subprocess.TimeoutExpired: print("too slow", flush=True); return None
    if r.returncode or not to.exists() or to.stat().st_size < 8000: print("ERR", r.stderr[-400:].decode("utf8", "replace"), flush=True); return None
    x, hz = load(to); s = len(x) / hz; f = pitch(x, hz)
    out, _ = ears.transcribe(resample_poly(x, 16000, hz).astype(np.float32), language="en" if tongue == "en" else "hi", beam_size=3, condition_on_previous_text=False)
    heard = " ".join(z.text.strip() for z in out); match = difflib.SequenceMatcher(None, plain(text), plain(heard)).ratio()
    flat = int(((np.abs(x[1:-1]) > 0.98) & (x[1:-1] == x[:-2])).sum())
    off = max(0, 100 - f[1], f[1] - 150)
    score = match - off / 60 - max(0, f[2] - 260) / 300 - (0.5 if not 0.035 * len(text) < s < 0.14 * len(text) + 2 else 0) - min(0.3, flat / 100)
    one = {"call": call, "line": n, "seed": seed, "style": style, "pitch": f, "seconds": round(s, 2), "match": round(match, 2), "flat": flat, "score": round(score, 3), "heard": heard, "file": to.name}
    print(json.dumps(one, ensure_ascii=False), flush=True); return one
what, call = sys.argv[1:3]; d = CALLS[call]; out = pathlib.Path("out"); out.mkdir(exist_ok=True); got = []
if what == "voice":
    share, shares = int(sys.argv[3]), int(sys.argv[4])
    for k in range(share, 24, shares):
        v = d["voices"][k % len(d["voices"])]; got.append(take(call, "1", f"{v}, {d['lines']['1'][0]}", 200 + k, None, out / f"{call}-1.{k}.wav"))
    name = f"voice-{call}-{share}"
else:
    n = sys.argv[3]; all_ = [x for f in pathlib.Path("in").glob(f"**/voice-{call}-*.json") for x in json.loads(f.read_text(encoding="utf8"))]
    best = max(all_, key=lambda x: x["score"]); ref = next(pathlib.Path("in").glob(f"**/{best['file']}")); print("voice", best, flush=True)
    for k in range(12):
        x = take(call, n, d["lines"][n][0], 300 + k, ref, out / f"{call}-{n}.{k}.wav"); got.append(x)
        if x and x["score"] >= (0.95 if d["tongue"] == "en" else 0.8) or k > 6 and max(y["score"] for y in got if y) >= (0.88 if d["tongue"] == "en" else 0.7): break
    name = f"lines-{call}-{n}"; shutil.copy2(ref, out / f"{call}-1.wav")
(out / f"{name}.json").write_text(json.dumps([x for x in got if x], ensure_ascii=False, indent=1), encoding="utf8")
