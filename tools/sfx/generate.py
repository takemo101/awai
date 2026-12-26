# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#   "moss-sfx-mlx @ git+https://github.com/xocialize/moss-soundeffect-mlx@4e8e3e36d4d9c991d16a3e65a4b7099d406b9ed8",
#   "ftfy",
#   "huggingface-hub",
#   "mlx-lm",
#   "tqdm",
#   "numpy",
#   "regex",
# ]
# ///
"""シナリオの効果音・環境音の候補を、端末の中で生成する（MOSS-SoundEffect v2.0・Apache-2.0・Apple Silicon）。

  uv run tools/sfx/generate.py scenarios/streamer/sfx.json            # 足りない分を生成して、整える
  uv run tools/sfx/generate.py scenarios/streamer/sfx.json --only S1  # 一部だけ
  open tools/sfx/out/index.html                                        # 聞き比べる

初回は、モデル（約 8.4GB）を Hugging Face から取得する。生成した音は out/（Git の対象外）に置く。
"""

import argparse
import hashlib
import html
import json
import time
import wave
from pathlib import Path

import numpy as np

MODEL = "mlx-community/MOSS-SoundEffect-v2.0-bf16"
REVISION = "71a08a420dcac61b73fc1f721d56ac41078973bf"
RATE = 48_000
# 大きな音を急に出さない（SPEC N5）。ゲーム内の音量は、この先の混ぜ方で決める
PEAK = 10 ** (-6 / 20)
LOOP_RMS = 10 ** (-30 / 20)
CROSSFADE = 1.5
# 生の出力がこれより小さければ、無音の失敗（雑音を持ち上げない）。シードによって、短い音が無音になる
SILENT = 10 ** (-50 / 20)
EXTRA_SEEDS = 5
MIN_SECONDS = 0.1


def seed_pool(seeds: list[int]) -> list[int]:
    """指定のシードのあとに、無音だったときの代わりを足す。"""
    return seeds + [max(seeds) + n for n in range(1, EXTRA_SEEDS + 1)]


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32767.0


def write_wav(path: Path, samples: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16).tobytes())


def fade(samples: np.ndarray, head: float, tail: float) -> np.ndarray:
    out = samples.copy()
    for n, part in ((int(head * RATE), slice(None)), (int(tail * RATE), slice(None, None, -1))):
        n = min(n, len(out))
        if n:
            out[part][:n] *= np.linspace(0.0, 1.0, n, dtype=np.float32)
    return out


def finish(samples: np.ndarray, kind: str) -> np.ndarray:
    """単発は前後の無音を削る。ループは末尾を先頭に重ねて、継ぎ目をなくす。"""
    samples = samples - samples.mean()
    peak = float(np.abs(samples).max())
    if peak == 0.0:
        return samples
    if kind == "oneshot":
        loud = np.flatnonzero(np.abs(samples) > peak * 10 ** (-45 / 20))
        start = max(0, loud[0] - int(0.01 * RATE))
        end = min(len(samples), loud[-1] + int(0.15 * RATE))
        return fade(samples[start:end] * (PEAK / peak), 0.005, 0.05)
    n = int(CROSSFADE * RATE)
    ramp = np.linspace(0.0, np.pi / 2, n, dtype=np.float32)
    body = samples[n:].copy()
    body[-n:] = body[-n:] * np.cos(ramp) + samples[:n] * np.sin(ramp)
    rms = float(np.sqrt(np.mean(body**2)))
    return body * min(LOOP_RMS / rms, PEAK / float(np.abs(body).max()))


def page(sounds: list[tuple[dict, list[Path]]]) -> str:
    rows = []
    for sound, files in sounds:
        players = "".join(
            f'<figure><figcaption>{f.stem}</figcaption>'
            f'<audio controls preload="none" src="{f.name}"{" loop" if sound["kind"] == "loop" else ""}></audio></figure>'
            for f in files
        )
        loop = "（繰り返し）" if sound["kind"] == "loop" else ""
        rows.append(
            f'<section><h2>{sound["id"]} {html.escape(sound["name"])}{loop}</h2>'
            f'<p>{html.escape(sound["prompt"])}</p><div>{players}</div></section>'
        )
    return (
        '<!doctype html><html lang="ja"><meta charset="utf-8"><title>効果音の候補</title>'
        "<style>body{font:15px/1.7 sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem;background:#111;color:#eee}"
        "h2{margin:2rem 0 0;font-size:1.1rem}p{margin:.2rem 0;color:#999;font-size:.85rem}"
        "div{display:flex;flex-wrap:wrap;gap:1rem}figure{margin:0}figcaption{font-size:.8rem}</style>"
        "<h1>効果音の候補</h1><p>各音で、使うものの名前（例：S1-2）を選ぶ。合うものがなければ、直してほしい点を伝える。</p>"
        + "".join(rows)
        + "<script>addEventListener('play',e=>{for(const a of document.querySelectorAll('audio'))if(a!==e.target)a.pause()},true)</script>"
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", type=Path)
    ap.add_argument("--out", type=Path, default=Path(__file__).parent / "out")
    ap.add_argument("--only", nargs="*", default=None)
    ap.add_argument("--steps", type=int, default=50)
    args = ap.parse_args()

    spec = json.loads(args.spec.read_text())
    unknown = set(args.only or []) - {s["id"] for s in spec["sounds"]}
    if unknown:
        ap.error(f"指定にない id: {', '.join(sorted(unknown))}")

    pipe = None
    listing = [(sound, []) for sound in spec["sounds"]]
    pools = {sound["id"]: seed_pool(sound.get("seeds", spec["seeds"])) for sound, _ in listing}
    args.out.mkdir(parents=True, exist_ok=True)
    # 全部の音の 1 候補目を先にそろえ、そのあと候補を増やす。途中でも聞き比べられる
    for index in range(max(map(len, pools.values()))):
        for sound, files in listing:
            pool = pools[sound["id"]]
            if index >= len(pool) or len(files) >= len(sound.get("seeds", spec["seeds"])):
                continue
            seed = pool[index]
            # 指定を変えたら、作り直す（名前に指定のハッシュを入れる）
            key = hashlib.sha1(f'{sound["prompt"]}|{sound["seconds"]}|{args.steps}|{REVISION}'.encode()).hexdigest()[:8]
            raw = args.out / "raw" / f'{sound["id"]}-{seed}-{key}.wav'
            out = args.out / f'{sound["id"]}-{seed}.wav'
            if not raw.exists() and (args.only is None or sound["id"] in args.only):
                if pipe is None:
                    from huggingface_hub import snapshot_download
                    from moss_sfx_mlx.pipeline_mlx import MossSoundEffectPipeline

                    pipe = MossSoundEffectPipeline.from_pretrained(snapshot_download(MODEL, revision=REVISION))
                started = time.monotonic()
                # ループは、重ねる分だけ長く作る
                seconds = sound["seconds"] + (CROSSFADE if sound["kind"] == "loop" else 0)
                audio = pipe(prompt=sound["prompt"], seconds=seconds, seed=seed, num_inference_steps=args.steps)
                samples = np.array(audio[0, 0]).astype(np.float32)
                write_wav(raw, samples / max(1.0, float(np.abs(samples).max())))
                print(f'{sound["id"]} seed={seed}: {time.monotonic() - started:.0f}s', flush=True)
            if not raw.exists():
                continue
            samples = read_wav(raw)
            done = finish(samples, sound["kind"])
            if float(np.abs(samples).max()) < SILENT or len(done) < MIN_SECONDS * RATE:
                print(f'{sound["id"]} seed={seed}: 無音か短すぎるため除外', flush=True)
                out.unlink(missing_ok=True)
                continue
            write_wav(out, done)
            files.append(out)
            (args.out / "index.html").write_text(page(listing))
    # 指定を変える前の出力は、残さない（一覧にないファイルを、候補と取り違えない）
    kept = {f for _, files in listing for f in files}
    for stale in set(args.out.glob("*.wav")) - kept:
        stale.unlink()


if __name__ == "__main__":
    main()
