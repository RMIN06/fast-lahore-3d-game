"""Records one share of the commentary lines with VoxCPM2 and checks each: length, and the words by speech recognition.
python record.py <share> <shares>   (both commentators are invented by the computer)"""
import difflib, json, pathlib, re, subprocess, sys, time, unicodedata, wave
import numpy as np
from faster_whisper import WhisperModel
share, shares = int(sys.argv[1]), int(sys.argv[2])
todo = json.loads(pathlib.Path("lines/todo.json").read_text(encoding="utf8"))[share::shares]
ears = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)
def plain(s): return "".join(c for c in unicodedata.normalize("NFKC", s.lower()) if unicodedata.category(c)[0] in "LMN")
def seconds(p):
    with wave.open(str(p)) as w: return w.getnframes() / w.getframerate()
def sound(p):
    with wave.open(str(p)) as w: a = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32).reshape(-1, w.getnchannels()).mean(1) / 32768; hz = w.getframerate()
    assert hz % 16000 == 0, hz
    k = hz // 16000; n = len(a) // k * k
    return a[:n].reshape(-1, k).mean(1)
def heard(p, tongue):
    out, _ = ears.transcribe(sound(p), language="en" if tongue == "en" else "hi", beam_size=3, condition_on_previous_text=False)
    return " ".join(s.text for s in out).strip()
report = []
for k, x in enumerate(todo):
    out = pathlib.Path("out") / x["game"] / x["tongue"]; out.mkdir(parents=True, exist_ok=True)
    best = None; t = time.time(); says = x.get("says", [x["say"]])
    for turn in range(x.get("tries", 7)):
        p = out / f"{x['name']}.{turn}.tmp.wav"
        try:
            r = subprocess.run(["llama/llama-tts", "-m", "model/lm.gguf", "-mm", "model/mm.gguf", "-t", "4", "--seed", str(x["seed"] + 100 * turn),
                "--tts-speaker-file", f"voices/{x['tongue']}-{x['mood']}.wav", "-p", f"({x['style']}){says[turn % len(says)]}", "--output", str(p)],
                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=420)
        except subprocess.TimeoutExpired: print("too slow", x["name"], flush=True); p.unlink(missing_ok=True); continue
        if r.returncode or not p.exists() or p.stat().st_size < 8000: print("ERR", r.stderr[-600:].decode("utf8", "replace"), flush=True); continue
        s, n = seconds(p), len(x["text"]); text = heard(p, x["tongue"])
        match = difflib.SequenceMatcher(None, plain(x["say"]), plain(text)).ratio()
        fits = 0.03 * n <= s <= x.get("limit", 1.8 + 0.15 * n)
        score = match - (0 if fits else 0.6)
        if best is None or score > best[0]:
            if best: best[1].unlink()
            best = (score, p, s, match, text)
        else: p.unlink()
        if fits and match >= x.get("need", 0.7 if x["tongue"] == "en" else 0.55): break
    if not best: report.append({**x, "failed": True}); continue
    best[1].replace(out / f"{x['name']}.wav")
    report.append({"game": x["game"], "tongue": x["tongue"], "name": x["name"], "say": x["say"], "heard": best[4], "match": round(best[3], 2), "seconds": round(best[2], 2), "tries": turn + 1, "score": round(best[0], 2)})
    print(f"{k + 1}/{len(todo)} {x['game']} {x['tongue']} {x['name']} match {best[3]:.2f} {best[2]:.1f} s, tries {turn + 1}, took {time.time() - t:.0f} s", flush=True)
    pathlib.Path(f"out/report-{share}.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf8")
