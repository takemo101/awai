"""ブラウザハーネスが書き出した recognition-trials-*.json を eval/real/ の 16kHz WAV に展開する。
展開後は既存の評価がそのまま使える:  python eval/eval_vosk.py eval/real
ファイル名: <scene>.<option>__NNN.wav（OOD は distractor.ood、全場面共通コマンドは global.<id>）。無音試行は書き出さない。
usage: python eval/import_real.py trials.json [more.json ...]
"""
import base64, json, os, sys, wave
import numpy as np

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = json.load(open(os.path.join(root, "commands.json")))
globals_ = {o["id"] for o in cfg["global"]}
out = os.path.join(root, "eval/real")
os.makedirs(out, exist_ok=True)
n = 0
for path in sys.argv[1:]:
    d = json.load(open(path))
    sr = d["meta"]["sampleRate"]
    tag = os.path.splitext(os.path.basename(path))[0][-6:]
    for t in d["trials"]:
        if t["expected"] == "silence" or not t.get("pcm16_base64"): continue
        label = "distractor.ood" if t["expected"] == "ood" else (f"global.{t['expected']}" if t["expected"] in globals_ else f"{t['sceneId']}.{t['expected']}")
        pcm = np.frombuffer(base64.b64decode(t["pcm16_base64"]), dtype="<i2")
        with wave.open(os.path.join(out, f"{label}__{tag}{t['n']:03d}.wav"), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes())
        n += 1
print(f"wrote {n} clips to {out}")
