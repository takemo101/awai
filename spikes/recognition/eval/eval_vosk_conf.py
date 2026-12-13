"""[unk] なしグラマー + 単語信頼度しきい値のスイープ。
各クリップを「最寄りの選択肢に強制分類」させ、信頼度で棄却する方式が [unk] 方式より良いかを見る。
usage: python eval/eval_vosk_conf.py
"""
import json, wave, glob, os, collections
import numpy as np
from vosk import Model, KaldiRecognizer, SetLogLevel
SetLogLevel(-1)
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = json.load(open(os.path.join(root, "commands.json")))
model = Model(os.path.join(root, "tmp/vosk-model-small-ja-0.22"))
rng = np.random.default_rng(0)
norm = lambda s: s.replace(" ", "")

def read_wav(p):
    with wave.open(p) as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
def pad(x, s=0.6):
    z = np.zeros(int(16000 * s), dtype=np.float32); return np.concatenate([z, x, z])
def noise(x, snr):
    p = np.mean(x ** 2) + 1e-9
    return x + rng.standard_normal(len(x)).astype(np.float32) * np.sqrt(p / 10 ** (snr / 10))

def run(grammar, x):
    rec = KaldiRecognizer(model, 16000, json.dumps(grammar, ensure_ascii=False)); rec.SetWords(True)
    pcm = np.clip(x, -32768, 32767).astype(np.int16).tobytes()
    for i in range(0, len(pcm), 8000): rec.AcceptWaveform(pcm[i:i + 8000])
    r = json.loads(rec.FinalResult())
    ws = r.get("result", [])
    return norm(r.get("text", "")), (min(w["conf"] for w in ws) if ws else 0.0)

samples = []  # (cond, in_grammar, correct, conf)
for f in sorted(glob.glob(os.path.join(root, "eval/clips/*.wav"))):
    kind, name = os.path.basename(f).split("__")[0].split(".")
    x0 = pad(read_wav(f))
    for cond, snr in [("clean", None), ("snr15", 15), ("snr5", 5)]:
        x = x0 if snr is None else noise(x0, snr)
        for sc in cfg["scenes"]:
            if kind not in (sc["id"], "global", "distractor"): continue
            opts = sc["options"] + cfg["global"]
            table = {norm(p): o["id"] for o in opts for p in o["vosk"]}
            text, conf = run([p for o in opts for p in o["vosk"]], x)
            got = table.get(text)
            ing = kind != "distractor"
            samples.append((cond, ing, ing and got == name, conf, got is not None))
# 無音・ノイズ
for secs in (2,):
    for sc in cfg["scenes"]:
        opts = sc["options"] + cfg["global"]
        for nm, x in [("silence", np.zeros(32000, np.float32)), ("white", rng.standard_normal(32000).astype(np.float32) * 800)]:
            text, conf = run([p for o in opts for p in o["vosk"]], x)
            samples.append((nm, False, False, conf, bool(text)))

print("conf distribution (min word conf) — in-grammar correct vs out-of-grammar forced match")
for cond in ("clean", "snr15", "snr5"):
    ok = np.array([s[3] for s in samples if s[0] == cond and s[2]])
    bad = np.array([s[3] for s in samples if s[0] == cond and not s[1] and s[4]])
    wrong = np.array([s[3] for s in samples if s[0] == cond and s[1] and not s[2] and s[4]])
    q = lambda a: np.percentile(a, [5, 25, 50, 75]).round(2).tolist() if len(a) else "-"
    print(f"{cond:6} correct n={len(ok)} q5/25/50/75={q(ok)} | OOD n={len(bad)} {q(bad)} | wrong-option n={len(wrong)} {q(wrong)}")

print("\nthreshold sweep (min word conf >= thr)   CA=正解受理 WA=誤選択 FA=想定外音声の受理 RJ=in-grammarの棄却")
print(f"{'thr':>5} | " + " | ".join(f"{c:^26}" for c in ("clean", "snr15", "snr5")))
for thr in [0, 0.3, 0.4, 0.45, 0.5, 0.55, 0.6, 0.8, 0.95]:
    cells = []
    for cond in ("clean", "snr15", "snr5"):
        ing = [s for s in samples if s[0] == cond and s[1]]
        ood = [s for s in samples if s[0] == cond and not s[1]] + ([s for s in samples if s[0] in ("silence", "white")] if cond == "clean" else [])
        ca = sum(1 for s in ing if s[2] and s[3] >= thr) / len(ing)
        wa = sum(1 for s in ing if s[4] and not s[2] and s[3] >= thr) / len(ing)
        rj = 1 - ca - wa
        fa = sum(1 for s in ood if s[4] and s[3] >= thr) / len(ood)
        cells.append(f"CA{ca:5.1%} WA{wa:5.1%} FA{fa:5.1%}")
    print(f"{thr:5} | " + " | ".join(f"{c:^26}" for c in cells))
