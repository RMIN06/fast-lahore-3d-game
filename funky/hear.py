"""What the speech check hears in the Funky lines; writes out/report-funky.json for collect.py."""
import difflib, json, pathlib, unicodedata
import numpy as np
from faster_whisper import WhisperModel
from scipy import signal
from scipy.io import wavfile
ears = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)
def plain(s): return "".join(c for c in unicodedata.normalize("NFKC", s.lower()) if unicodedata.category(c)[0] in "LMN")
report = []
for tongue in ("en", "ur"):
    for slot, all_ in json.loads(pathlib.Path(f"funky/lines/{tongue}.json").read_text(encoding="utf8")).items():
        for i, x in enumerate(all_):
            one = {"game": "cricket-funky", "tongue": tongue, "name": f"{slot}-{i}", "say": " ".join(b["s"] for b in x["beats"])}
            p = pathlib.Path(f"out/cricket-funky/{tongue}/{slot}-{i}.wav")
            if not p.exists(): report.append({**one, "failed": True}); continue
            hz, a = wavfile.read(p); a = signal.resample_poly(a / 32768, 2, 3); assert hz == 24000
            a = np.concatenate([np.zeros(4000), a / np.abs(a).max() * 0.8, np.zeros(8000)]).astype(np.float32)
            out, _ = ears.transcribe(a, language="en" if tongue == "en" else "hi", beam_size=3, condition_on_previous_text=False)
            text = " ".join(s.text for s in out).strip(); match = difflib.SequenceMatcher(None, plain(one["say"]), plain(text)).ratio()
            report.append({**one, "heard": text, "match": round(match, 2), "score": round(match, 2), "seconds": round((len(a) - 12000) / 16000, 2)})
            print(one["name"], tongue, round(match, 2), text, flush=True)
pathlib.Path("out/report-funky.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf8")
