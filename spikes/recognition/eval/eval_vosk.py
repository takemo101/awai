"""閉じた語彙グラマー付き Vosk（vosk-browser と同じ Kaldi + 同モデル）のオフライン評価。
クリップは `say` 合成音（eval/gen_clips.sh）。実声の精度ではなく、グラマー設計とパイプラインの健全性確認用。
usage: python eval/eval_vosk.py [clips_dir] [--model DIR]
"""
import json, sys, wave, glob, os, time, collections
import numpy as np
from vosk import Model, KaldiRecognizer, SetLogLevel

SetLogLevel(-1)
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = json.load(open(os.path.join(root, "commands.json")))
clips_dir = os.path.join(root, "eval/clips")
model_dir = os.path.join(root, "tmp/vosk-model-small-ja-0.22")
args = sys.argv[1:]
if "--model" in args:
    i = args.index("--model"); model_dir = args[i + 1]; del args[i:i + 2]
if args: clips_dir = args[0]
model = Model(model_dir)
rng = np.random.default_rng(0)

def read_wav(p):
    with wave.open(p) as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)

def with_pad(x, sec=0.6):
    z = np.zeros(int(16000 * sec), dtype=np.float32)
    return np.concatenate([z, x, z])

def add_noise(x, snr_db):
    p = np.mean(x ** 2) + 1e-9
    n = rng.standard_normal(len(x)).astype(np.float32)
    n *= np.sqrt(p / (10 ** (snr_db / 10)))
    return x + n

def norm(s): return s.replace(" ", "")

def recognize(grammar, x):
    rec = KaldiRecognizer(model, 16000, json.dumps(grammar, ensure_ascii=False))
    rec.SetWords(True)
    pcm = np.clip(x, -32768, 32767).astype(np.int16).tobytes()
    t0 = time.perf_counter()
    for i in range(0, len(pcm), 8000):  # 250ms chunks
        rec.AcceptWaveform(pcm[i:i + 8000])
    r = json.loads(rec.FinalResult())
    return r.get("text", ""), r.get("result", []), time.perf_counter() - t0

def scene_grammar(scene):
    opts = scene["options"] + cfg["global"]
    g = [p for o in opts for p in o["vosk"]]
    return g + ["[unk]"], {norm(p): o["id"] for o in opts for p in o["vosk"]}

conds = {"clean": None, "snr15": 15, "snr5": 5}
stats = collections.defaultdict(lambda: collections.Counter())
confusions = collections.defaultdict(collections.Counter)
dur_total = 0.0; wall_total = 0.0
misses = []

def judge(text, table):
    t = norm(text.replace("[unk]", ""))
    if t == "": return "unk"
    return table.get(t, "other:" + text)

files = sorted(glob.glob(os.path.join(clips_dir, "*.wav")))
for f in files:
    label = os.path.basename(f).split("__")[0]
    kind, name = label.split(".")
    x0 = with_pad(read_wav(f))
    for cname, snr in conds.items():
        x = x0 if snr is None else add_noise(x0, snr)
        scenes = cfg["scenes"] if kind != "scene_none" else []
        for sc in cfg["scenes"]:
            own = kind == sc["id"]
            is_global = kind == "global"
            if kind not in (sc["id"], "global", "distractor"): continue
            g, table = scene_grammar(sc)
            text, words, dt = recognize(g, x)
            dur_total += len(x) / 16000; wall_total += dt
            got = judge(text, table)
            expect = name if (own or is_global) else "unk"
            ok = got == expect
            key = (cname, "in-grammar" if (own or is_global) else "out-of-grammar")
            stats[key]["ok" if ok else "ng"] += 1
            confusions[(key, f"{kind}.{name}" if (own or is_global) else "distractor")][got] += 1
            if not ok and len(misses) < 400: misses.append((cname, sc["id"], os.path.basename(f), expect, got))

# 無音・ノイズのみ → 全て unk であるべき
for cname, secs in [("silence", 2), ("white", 2), ("lowhum", 2)]:
    if cname == "silence": x = np.zeros(16000 * secs, dtype=np.float32)
    elif cname == "white": x = rng.standard_normal(16000 * secs).astype(np.float32) * 800
    else:
        t = np.arange(16000 * secs) / 16000
        x = (np.sin(2 * np.pi * 120 * t) * 1500 + rng.standard_normal(len(t)) * 300).astype(np.float32)
    for sc in cfg["scenes"]:
        g, table = scene_grammar(sc)
        text, _, _ = recognize(g, x)
        got = judge(text, table)
        stats[(cname, "non-speech")]["ok" if got == "unk" else "ng"] += 1
        if got != "unk": misses.append((cname, sc["id"], "-", "unk", got))

print(f"clips={len(files)}  audio={dur_total:.0f}s  decode_wall={wall_total:.0f}s  RTF={wall_total / max(dur_total, 1e-9):.3f}\n")
print(f"{'condition':<10} {'set':<16} {'acc':>7}  n")
for (c, s), v in sorted(stats.items()):
    n = v["ok"] + v["ng"]
    print(f"{c:<10} {s:<16} {v['ok'] / n:7.1%}  {n}")

print("\nper-command (clean / snr5) accuracy, in-grammar only")
per = collections.defaultdict(lambda: collections.Counter())
for (key, lab), cnt in confusions.items():
    c, s = key
    if s != "in-grammar": continue
    exp = lab.split(".")[1]
    per[(lab, c)]["ok"] += cnt.get(exp, 0)
    per[(lab, c)]["n"] += sum(cnt.values())
for lab in sorted({l for l, _ in per}):
    cs = "  ".join(f"{c}={per[(lab, c)]['ok']}/{per[(lab, c)]['n']}" for c in conds if (lab, c) in per)
    print(f"  {lab:<18} {cs}")

print("\nconfusions for in-grammar clips (clean):")
for (key, lab), cnt in sorted(confusions.items()):
    if key == ("clean", "in-grammar"):
        exp = lab.split(".")[1]
        bad = {k: v for k, v in cnt.items() if k != exp}
        if bad: print(f"  {lab:<18} -> {dict(bad)}")

print("\nsample misses (cond, scene, clip, expect, got):")
for m in misses[:25]: print("  ", m)
