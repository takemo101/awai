"""グラマー変種の比較: [unk] のみ / デコイ語（想定外の独り言）を unk として併記 / [unk] 無し。
デコイは評価用ディストラクタ文の語を含めない（リーク防止）。clean と snr15 のみ。
"""
import json, wave, glob, os, collections, sys
import numpy as np
from vosk import Model, KaldiRecognizer, SetLogLevel
SetLogLevel(-1)
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = json.load(open(os.path.join(root, "commands.json")))
model = Model(os.path.join(root, "tmp/vosk-model-small-ja-0.22"))
rng = np.random.default_rng(0)
norm = lambda s: s.replace(" ", "")
DECOYS = ["はい", "いいえ", "ええ", "あの", "えっと", "うん", "ねえ", "何", "これ", "ここ", "そう", "大丈夫",
          "行く", "来る", "見る", "止まって", "危ない", "効く", "聞こう", "利く", "空く", "怖い", "暗い", "どこ",
          "誰", "ありがとう", "ごめん", "うわ", "待て", "進む", "戻る", "開ける", "走る", "静か", "助かる", "呼ぶな"]
DECOYS = [d for d in DECOYS if d not in sum([o["vosk"] for s in cfg["scenes"] for o in s["options"]], [])]

def read_wav(p):
    with wave.open(p) as w: return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
def pad(x, s=0.6):
    z = np.zeros(int(16000 * s), dtype=np.float32); return np.concatenate([z, x, z])
def noise(x, snr):
    p = np.mean(x ** 2) + 1e-9
    return x + rng.standard_normal(len(x)).astype(np.float32) * np.sqrt(p / 10 ** (snr / 10))
def run(g, x):
    rec = KaldiRecognizer(model, 16000, json.dumps(g, ensure_ascii=False))
    pcm = np.clip(x, -32768, 32767).astype(np.int16).tobytes()
    for i in range(0, len(pcm), 8000): rec.AcceptWaveform(pcm[i:i + 8000])
    return norm(json.loads(rec.FinalResult()).get("text", "").replace("[unk]", ""))

variants = {
    "unk-only": lambda opts: [p for o in opts for p in o["vosk"]] + ["[unk]"],
    "decoys+unk": lambda opts: [p for o in opts for p in o["vosk"]] + DECOYS + ["[unk]"],
    "decoys": lambda opts: [p for o in opts for p in o["vosk"]] + DECOYS,
    "no-unk": lambda opts: [p for o in opts for p in o["vosk"]],
}
res = {v: collections.defaultdict(lambda: [0, 0]) for v in variants}   # (variant) -> key -> [ok, n]
byvoice = {v: collections.defaultdict(lambda: [0, 0]) for v in variants}
files = sorted(glob.glob(os.path.join(root, "eval/clips/*.wav")))
for f in files:
    base = os.path.basename(f)
    kind, name = base.split("__")[0].split(".")
    voice = base.split("__")[1].split("_")[0]
    x0 = pad(read_wav(f))
    for cond, snr in [("clean", None), ("snr15", 15)]:
        x = x0 if snr is None else noise(x0, snr)
        for sc in cfg["scenes"]:
            if kind not in (sc["id"], "global", "distractor"): continue
            opts = sc["options"] + cfg["global"]
            table = {norm(p): o["id"] for o in opts for p in o["vosk"]}
            ing = kind != "distractor"
            for v, mk in variants.items():
                got = table.get(run(mk(opts), x))
                ok = (got == name) if ing else (got is None)
                key = (cond, "in" if ing else "ood", f"{kind}.{name}" if ing else "ood")
                res[v][key][0] += ok; res[v][key][1] += 1
                if ing and not ok: byvoice[v][voice][0] += 1
                if ing: byvoice[v][voice][1] += 1
                if ing and got not in (None, name): res[v][(cond, "wrong", "")][0] += 1
for v in variants:
    r = res[v]
    def agg(cond, k):
        ok = sum(a for (c, kk, _), (a, n) in r.items() if c == cond and kk == k); n = sum(n for (c, kk, _), (a, n) in r.items() if c == cond and kk == k)
        return ok, n
    line = []
    for cond in ("clean", "snr15"):
        i = agg(cond, "in"); o = agg(cond, "ood")
        wrong = r.get((cond, "wrong", ""), [0, 0])[0]
        line.append(f"{cond}: in-correct {i[0]/i[1]:.1%} wrong-option {wrong/i[1]:.1%} ood-rejected {o[0]/o[1]:.1%}")
    print(f"{v:<11} " + " | ".join(line))
    worst = sorted(((k[2], a / n) for k, (a, n) in r.items() if k[0] == "clean" and k[1] == "in"), key=lambda t: t[1])[:3]
    print("            worst(clean):", ", ".join(f"{k}={a:.0%}" for k, a in worst))
print("\nfail-rate by voice (unk-only, clean+snr15 in-grammar):")
for vv, (bad, n) in sorted(byvoice["unk-only"].items()): print(f"  {vv}: {bad}/{n} = {bad/n:.0%}")
