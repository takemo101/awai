"""Vosk グラマー以外の候補エンジンを、同じ合成クリップ・同じ判定（場面ごとの選択肢への照合）で比較する。
engines: reazon / reazon-hot / sensevoice / whispercpp / whispercpp-grammar
usage: python eval/eval_alt.py <engine> [--voices v0,v2,v6] [--rates r200]
デコード結果は tmp/alt_cache_<engine>.json にキャッシュ（判定ロジックの調整だけなら再デコード不要）。
"""
import json, os, re, sys, glob, wave, subprocess, tempfile, time, unicodedata, collections
import numpy as np

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = json.load(open(os.path.join(root, "commands.json")))
M2 = os.path.join(root, "tmp/models2")
engine = sys.argv[1]
args = sys.argv[2:]
opt = lambda k, d: args[args.index(k) + 1] if k in args else d
voices = opt("--voices", "v0,v1,v2,v3,v4,v5,v6,v7").split(",")
rates = opt("--rates", "r150,r200,r250").split(",")
HOT_SCORE = float(opt("--hot-score", "2.0"))
READING = "--reading" in args  # 漢字かな混じりを読み（ひらがな）に直して照合する（同音異表記の吸収）
if READING:
    import pykakasi
    _kks = pykakasi.kakasi()

# ---------- 照合（web/src/match.ts と同じ規則） ----------
def normalize(s):
    s = unicodedata.normalize("NFKC", s).lower()
    if READING: s = "".join(x["hira"] for x in _kks.convert(s))
    s = "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)
    return re.sub(r"[\s。、，．,.!?！？…・「」『』\"'’“”~〜\[\]()（）]", "", s)

def lev(a, b):
    dp = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        prev, dp[0] = dp[0], i
        for j in range(1, len(b) + 1):
            tmp = dp[j]
            dp[j] = min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] != b[j - 1]))
            prev = tmp
    return dp[-1]

def forms(o):
    return [f for f in {normalize(x) for x in [o["spoken"], *[p.replace(" ", "") for p in o["vosk"]], *o["aliases"]]} if f]

def match(text, options):
    t = normalize(text)
    if not t: return None
    scored = []
    for o in options:
        best = 0
        for f in forms(o):
            if f in t: best = max(best, 1)
            else:
                sim = 1 - lev(t, f) / max(len(t), len(f))
                if sim >= 0.75: best = max(best, sim)
        scored.append((best, o["id"]))
    scored.sort(reverse=True)
    if scored[0][0] == 0: return None
    if len(scored) > 1 and scored[1][0] >= scored[0][0] - 0.05: return None
    return scored[0][1]

# ---------- デコーダ ----------
def read_wav(p):
    with wave.open(p) as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768

def pad(x, s=0.4):
    z = np.zeros(int(16000 * s), dtype=np.float32)
    return np.concatenate([z, x, z])

def make_sherpa(kind, hotwords_file=None):
    import sherpa_onnx
    if kind == "sensevoice":
        d = os.path.join(M2, "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17")
        return sherpa_onnx.OfflineRecognizer.from_sense_voice(model=f"{d}/model.int8.onnx", tokens=f"{d}/tokens.txt", num_threads=4, use_itn=False, language="ja")
    d = os.path.join(M2, "sherpa-onnx-zipformer-ja-reazonspeech-2024-08-01")
    kw = dict(encoder=f"{d}/encoder-epoch-99-avg-1.int8.onnx", decoder=f"{d}/decoder-epoch-99-avg-1.onnx", joiner=f"{d}/joiner-epoch-99-avg-1.int8.onnx", tokens=f"{d}/tokens.txt", num_threads=4)
    if hotwords_file:
        kw.update(decoding_method="modified_beam_search", hotwords_file=hotwords_file, hotwords_score=HOT_SCORE, modeling_unit="cjkchar")
    return sherpa_onnx.OfflineRecognizer.from_transducer(**kw)

def sherpa_decode(rec, x):
    s = rec.create_stream(); s.accept_waveform(16000, x); rec.decode_stream(s); return s.result.text

def gbnf(options):
    alts = sorted({p.replace(" ", "") for o in options for p in o["vosk"]} | {o["spoken"] for o in options})
    return 'root ::= ' + " | ".join(f'"{a}"' for a in alts) + "\n"

def whisper_decode(path, grammar_text=None):
    cmd = ["whisper-cli", "-m", os.path.join(M2, "ggml-small.bin"), "-f", path, "-l", "ja", "-nt", "-mc", "0", "-np"]
    tmp = None
    if grammar_text:
        tmp = tempfile.NamedTemporaryFile("w", suffix=".gbnf", delete=False); tmp.write(grammar_text); tmp.close()
        cmd += ["--grammar", tmp.name, "--grammar-rule", "root", "--grammar-penalty", "100"]
    out = subprocess.run(cmd, capture_output=True).stdout.decode("utf-8", errors="ignore").strip()
    if tmp: os.unlink(tmp.name)
    return out

# ---------- 評価 ----------
files = sorted(f for f in glob.glob(os.path.join(root, "eval/clips/*.wav"))
               if any(f"__{v}_" in f for v in voices) and any(f.endswith(f"_{r}.wav") for r in rates))
cache_path = os.path.join(root, f"tmp/alt_cache_{engine}.json")
cache = json.load(open(cache_path)) if os.path.exists(cache_path) else {}
def cached(key, fn):
    if key not in cache: cache[key] = fn()
    return cache[key]

scene_opts = {s["id"]: s["options"] + cfg["global"] for s in cfg["scenes"]}
decoders = {}
def decode(f, scene):
    base = os.path.basename(f)
    if engine in ("reazon", "sensevoice"):
        if "m" not in decoders: decoders["m"] = make_sherpa(engine)
        return cached(base, lambda: sherpa_decode(decoders["m"], pad(read_wav(f))))
    if engine == "reazon-hot":
        if scene not in decoders:
            hf = os.path.join(root, f"tmp/hot_{scene}.txt")
            open(hf, "w").write("\n".join(sorted({o['spoken'] for o in scene_opts[scene]} | {a for o in scene_opts[scene] for a in o["aliases"]})) + "\n")
            decoders[scene] = make_sherpa("reazon", hf)
        return cached(f"{scene}/{base}", lambda: sherpa_decode(decoders[scene], pad(read_wav(f))))
    if engine == "whispercpp":
        return cached(base, lambda: whisper_decode(f))
    if engine == "whispercpp-grammar":
        return cached(f"{scene}/{base}", lambda: whisper_decode(f, gbnf(scene_opts[scene])))
    raise SystemExit(f"unknown engine {engine}")

stat = collections.Counter(); per = collections.defaultdict(collections.Counter); misses = []
t0 = time.time()
for f in files:
    base = os.path.basename(f)
    kind, name = base.split("__")[0].split(".")
    for sc in scene_opts:
        if kind not in (sc, "global", "distractor"): continue
        text = decode(f, sc)
        got = match(text, scene_opts[sc])
        if kind == "distractor":
            stat["ood_n"] += 1; stat["ood_fa"] += got is not None
            if got is not None: misses.append((sc, base, "ood", got, text))
        else:
            stat["in_n"] += 1
            if got == name: stat["ok"] += 1
            elif got is None: stat["reject"] += 1
            else: stat["wrong"] += 1
            per[f"{kind}.{name}"]["n"] += 1; per[f"{kind}.{name}"]["ok"] += got == name
            if got != name: misses.append((sc, base, name, got, text))
    if len(cache) % 40 == 0 and engine.startswith(("whisper", "reazon")): json.dump(cache, open(cache_path, "w"), ensure_ascii=False)
json.dump(cache, open(cache_path, "w"), ensure_ascii=False)
n, m = stat["in_n"], stat["ood_n"]
print(f"engine={engine} clips={len(files)} decode+match {time.time()-t0:.0f}s")
print(f"in-grammar: correct {stat['ok']/n:.1%}  wrong {stat['wrong']/n:.1%}  reject {stat['reject']/n:.1%}  (n={n})")
print(f"out-of-grammar false accept: {stat['ood_fa']/m:.1%}  (n={m})")
print("per command:", "  ".join(f"{k}={v['ok']}/{v['n']}" for k, v in sorted(per.items())))
print("sample misses (scene, clip, expect, got, text):")
for x in misses[:14]: print("  ", x)
