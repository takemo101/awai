"""弱いコマンドの代替候補比較: 各候補を単独グラマー(+[unk])で、候補クリップの受理率と distractor 全クリップへの誤受理率を測る。"""
import glob, os, json, wave, collections
import numpy as np
from vosk import Model, KaldiRecognizer, SetLogLevel
SetLogLevel(-1)
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
model = Model(os.path.join(root, "tmp/vosk-model-small-ja-0.22"))
rd = lambda p: np.frombuffer(wave.open(p).readframes(10**9), dtype=np.int16)
pad = lambda x: np.concatenate([np.zeros(9600, np.int16), x, np.zeros(9600, np.int16)])
def run(g, x):
    r = KaldiRecognizer(model, 16000, json.dumps(g, ensure_ascii=False))
    b = x.tobytes()
    for i in range(0, len(b), 8000): r.AcceptWaveform(b[i:i + 8000])
    return json.loads(r.FinalResult()).get("text", "").replace("[unk]", "").replace(" ", "")
cands = [l.rstrip("\n").split("\t") for l in open(os.path.join(root, "eval/candidates.tsv"))]
dis = [pad(rd(f)) for f in sorted(glob.glob(os.path.join(root, "eval/clips/distractor.*.wav")))]
print(f"{'cand':<10} {'spoken':<10} {'accept':>8} {'Kyoko':>6} {'FA(distractors)':>16}   fails-by-voice")
for label, spoken, phrase in cands:
    fs = sorted(glob.glob(os.path.join(root, f"eval/cand/{label}__*.wav")))
    ok = 0; byv = collections.Counter(); ky = [0, 0]
    for f in fs:
        v = os.path.basename(f).split("__")[1].split("_")[0]
        hit = run([phrase, "[unk]"], pad(rd(f))) == phrase.replace(" ", "")
        ok += hit; byv[v] += (not hit)
        if v == "v0": ky[0] += hit; ky[1] += 1
    fa = sum(run([phrase, "[unk]"], x) != "" for x in dis)
    print(f"{label:<10} {spoken:<10} {ok:>3}/{len(fs):<4} {ky[0]}/{ky[1]:<3} {fa:>6}/{len(dis):<9}   {dict(sorted(byv.items()))}")
