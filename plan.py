"""Writes lines/todo.json: every line that has no good recording yet, futsal first."""
import json, pathlib, re, sys, wave
C = pathlib.Path("C:/fast 3d game/assets-src/commentary")
src = (C / "vox/rec.py").read_text(encoding="utf8"); ns = {}
exec(src[src.index("def how"):src.index("items = ")], ns); how = ns["how"]
todo = []
for lines, out, game in (("futsal5", "vox-futsal", "futsal"), ("set5", "vox-cricket", "cricket")):
    per = []
    for tongue in ("ur", "en"):
        d = json.loads((C / lines / f"{tongue}.json").read_text(encoding="utf8"))
        for slot, all_ in d.items():
            for i, x in enumerate(all_):
                if not x: continue
                f = C / out / tongue / f"{slot}-{i}.wav"; n = len(x["text"])
                if f.exists() and '--all' not in sys.argv:
                    with wave.open(str(f)) as w: s = w.getnframes() / w.getframerate()
                    if 0.03 * n <= s <= 1.8 + 0.15 * n: continue
                    print("again", game, tongue, f.name, round(s, 1), "s for", n)
                mood, style = how(x["beats"])
                per.append({"game": game, "tongue": tongue, "name": f"{slot}-{i}", "text": x["text"], "say": " ".join(b["s"] for b in x["beats"]), "mood": mood, "style": style, "seed": 7 + i})
    todo += per
pathlib.Path("lines/todo.json").write_text(json.dumps(todo, ensure_ascii=False, indent=1), encoding="utf8"); print(len(todo))
