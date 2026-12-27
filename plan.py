"""Writes lines/todo.json: every line that has no good recording yet, futsal first.
python plan.py --round <folder>   only the lines of that folder (en.json, ur.json), all of cricket, and the same lines for funky/
python plan.py --round <folder> --again <file>   of these only the ones named in the file: {"en/under-5": {"tries": 24}}"""
import json, pathlib, re, sys, wave
C = pathlib.Path("C:/fast 3d game/assets-src/commentary")
src = (C / "vox/rec.py").read_text(encoding="utf8"); ns = {}
exec(src[src.index("def how"):src.index("items = ")], ns); how = ns["how"]
todo = []
if "--round" in sys.argv:
    new = pathlib.Path(sys.argv[sys.argv.index("--round") + 1]); lines = pathlib.Path("funky/lines"); lines.mkdir(parents=True, exist_ok=True)
    again = json.loads(pathlib.Path(sys.argv[sys.argv.index("--again") + 1]).read_text(encoding="utf8")) if "--again" in sys.argv else None
    for tongue in ("ur", "en"):
        d = json.loads((new / f"{tongue}.json").read_text(encoding="utf8"))
        (lines / f"{tongue}.json").write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf8")
        for slot, all_ in d.items():
            for i, x in enumerate(all_):
                mood, style = how(x["beats"])
                one = {"game": "cricket", "tongue": tongue, "name": f"{slot}-{i}", "text": x["text"], "say": " ".join(b["s"] for b in x["beats"]), "mood": mood, "style": style, "seed": 7 + i}
                # The ball is in the air: a word or two, no longer than 0.9 s.
                if slot == "under": one |= {"style": "very quick and tense, one short breath", "limit": 0.95, "tries": 16}
                if again is None or f"{tongue}/{slot}-{i}" in again: todo.append(one | (again or {}).get(f"{tongue}/{slot}-{i}", {}))
    pathlib.Path("lines/todo.json").write_text(json.dumps(todo, ensure_ascii=False, indent=1), encoding="utf8"); sys.exit(print(len(todo)))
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
