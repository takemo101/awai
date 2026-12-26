# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#   "moss-sfx-mlx @ git+https://github.com/xocialize/moss-soundeffect-mlx@4e8e3e36d4d9c991d16a3e65a4b7099d406b9ed8",
#   "ftfy",
#   "huggingface-hub",
#   "mlx",
#   "mlx-lm",
#   "tqdm",
#   "numpy",
#   "regex",
#   "sentencepiece",
# ]
# ///
"""シナリオの効果音・環境音の候補を、端末の中で生成する（Apple Silicon）。

  uv run tools/sfx/generate.py scenarios/streamer/sfx.json             # 足りない分を生成して、整える
  uv run tools/sfx/generate.py scenarios/streamer/sfx.json --only S1   # 一部だけ
  open tools/sfx/out/index.html                                         # 聞き比べる

使うモデルは、音ごとに指定の `engine` で決める（電子音は moss＝モノラル、物理音は sa3＝ステレオ）。
初回は、モデル（sa3 は約 1.7GB・moss は約 8.4GB）を Hugging Face から取得する。
生成した音は out/<engine>/（Git の対象外）に置く。
"""

import argparse
import hashlib
import html
import io
import json
import subprocess
import sys
import tarfile
import time
import urllib.request
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
# 大きな音を急に出さない（SPEC N5）。ゲーム内の音量は、この先の混ぜ方で決める
PEAK = 10 ** (-6 / 20)
LOOP_RMS = 10 ** (-30 / 20)
CROSSFADE = 1.5
# 生の出力がこれより小さければ、無音の失敗（雑音を持ち上げない）。シードによって、短い音が無音になる
SILENT = 10 ** (-50 / 20)
EXTRA_SEEDS = 5
MIN_SECONDS = 0.1


def read_wav(path: Path) -> tuple[np.ndarray, int]:
    """(チャンネル, サンプル) の浮動小数と、サンプル周波数を返す。16bit の WAV だけを読む。"""
    with wave.open(str(path), "rb") as w:
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32767.0
        return data.reshape(-1, w.getnchannels()).T, w.getframerate()


def write_wav(path: Path, samples: np.ndarray, rate: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(samples.shape[0])
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16).T.tobytes())


class Moss:
    """MOSS-SoundEffect v2.0（Apache-2.0・48kHz モノラル）。"""

    name = "moss"
    repo = "mlx-community/MOSS-SoundEffect-v2.0-bf16"
    revision = "71a08a420dcac61b73fc1f721d56ac41078973bf"
    steps = 50
    version = f"{steps}|{revision}"
    margin = 0.0
    pipe = None

    def prompt(self, sound: dict) -> str:
        return sound["prompt"] + "".join(f", no {word}" for word in sound.get("exclude", []))

    def generate(self, prompt: str, seconds: float, seed: int, path: Path) -> None:
        if self.pipe is None:
            from huggingface_hub import snapshot_download
            from moss_sfx_mlx.pipeline_mlx import MossSoundEffectPipeline

            self.pipe = MossSoundEffectPipeline.from_pretrained(snapshot_download(self.repo, revision=self.revision))
        audio = self.pipe(prompt=prompt, seconds=seconds, seed=seed, num_inference_steps=self.steps)
        samples = np.array(audio[0]).astype(np.float32)
        write_wav(path, samples / max(1.0, float(np.abs(samples).max())), 48_000)


class Sa3:
    """Stable Audio 3 Small-SFX（Stability AI Community License・44.1kHz ステレオ）。公式の MLX 版を呼ぶ。"""

    name = "sa3"
    code = "4007b6f2987bcb760626c2b4ae3e3541753984e9"
    repo = "stabilityai/stable-audio-3-optimized"
    revision = "30cb2644da54bfa63275d1bc7f1fa67fc718680f"
    weights = ("dit_sm-sfx_f16.npz", "same_s_decoder_f32.npz", "t5gemma_f16.npz")
    # このモデルは、端をフェードすることがある。ループは、前後に余白を付けて作り、切り落としてから継ぐ
    margin = 1.0
    version = f"{code}|{revision}|{margin}"
    script: Path | None = None

    def prompt(self, sound: dict) -> str:
        # 否定の語は、混ざる原因になるので入れない。末尾の札は、公式の指針（効果音）
        return f'{sound["prompt"]}. TrackType: SFX'

    def install(self) -> Path:
        """固定した版の推論コードと重みを、手元に置く（初回だけ）。"""
        from huggingface_hub import hf_hub_download

        root = HERE / ".vendor" / f"stable-audio-3-{self.code}"
        mlx = root / "optimized" / "mlx"
        script = mlx / "scripts" / "sa3_mlx.py"
        if not script.exists():
            url = f"https://github.com/Stability-AI/stable-audio-3/archive/{self.code}.tar.gz"
            with urllib.request.urlopen(url) as response:
                archive = tarfile.open(fileobj=io.BytesIO(response.read()), mode="r:gz")
            prefix = f"stable-audio-3-{self.code}/optimized/mlx/"
            archive.extractall(root.parent, [m for m in archive if m.name.startswith(prefix)], filter="data")
        for name in self.weights:
            target = mlx / "models" / "mlx" / name
            if not target.exists():
                target.parent.mkdir(parents=True, exist_ok=True)
                target.unlink(missing_ok=True)
                target.symlink_to(hf_hub_download(self.repo, f"MLX/{name}", revision=self.revision))
        return script

    def generate(self, prompt: str, seconds: float, seed: int, path: Path) -> None:
        if self.script is None:
            self.script = self.install()
        path.parent.mkdir(parents=True, exist_ok=True)
        command = [sys.executable, str(self.script), "--prompt", prompt, "--dit", "sm-sfx", "--decoder", "same-s",
                   "--seconds", str(seconds), "--seed", str(seed), "--out", str(path.resolve())]
        done = subprocess.run(command, capture_output=True, text=True)
        if done.returncode != 0:
            raise RuntimeError(f"sa3 の生成に失敗した: {done.stderr[-2000:]}")


ENGINES = {engine.name: engine for engine in (Sa3, Moss)}


def seed_pool(seeds: list[int]) -> list[int]:
    """指定のシードのあとに、無音だったときの代わりを足す。"""
    return seeds + [max(seeds) + n for n in range(1, EXTRA_SEEDS + 1)]


def fade(samples: np.ndarray, rate: int, head: float, tail: float) -> np.ndarray:
    out = samples.copy()
    for seconds, part in ((head, slice(None)), (tail, slice(None, None, -1))):
        n = min(int(seconds * rate), out.shape[1])
        if n:
            out[:, part][:, :n] *= np.linspace(0.0, 1.0, n, dtype=np.float32)
    return out


def finish(samples: np.ndarray, rate: int, kind: str) -> np.ndarray:
    """単発は前後の無音を削る。ループは末尾を先頭に重ねて、継ぎ目をなくす。左右の比は変えない。"""
    samples = samples - samples.mean(axis=1, keepdims=True)
    peak = float(np.abs(samples).max())
    if peak == 0.0:
        return samples
    if kind == "oneshot":
        loud = np.flatnonzero(np.abs(samples).max(axis=0) > peak * 10 ** (-45 / 20))
        start = max(0, loud[0] - int(0.01 * rate))
        end = min(samples.shape[1], loud[-1] + int(0.15 * rate))
        return fade(samples[:, start:end] * (PEAK / peak), rate, 0.005, 0.05)
    n = int(CROSSFADE * rate)
    ramp = np.linspace(0.0, np.pi / 2, n, dtype=np.float32)
    body = samples[:, n:].copy()
    body[:, -n:] = body[:, -n:] * np.cos(ramp) + samples[:, :n] * np.sin(ramp)
    rms = float(np.sqrt(np.mean(body**2)))
    return body * min(LOOP_RMS / rms, PEAK / float(np.abs(body).max()))


def page(sounds: list[tuple[dict, str, list[Path]]]) -> str:
    rows = []
    for sound, prompt, files in sounds:
        players = "".join(
            f'<figure><figcaption>{f.stem}</figcaption>'
            f'<audio controls preload="none" src="{sound["engine"]}/{f.name}"{" loop" if sound["kind"] == "loop" else ""}>'
            "</audio></figure>"
            for f in files
        )
        loop = "（繰り返し）" if sound["kind"] == "loop" else ""
        rows.append(
            f'<section><h2>{sound["id"]} {html.escape(sound["name"])}{loop} <small>{sound["engine"]}</small></h2>'
            f"<p>{html.escape(prompt)}</p><div>{players}</div></section>"
        )
    return (
        '<!doctype html><html lang="ja"><meta charset="utf-8"><title>効果音の候補</title>'
        "<style>body{font:15px/1.7 sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem;background:#111;color:#eee}"
        "h2{margin:2rem 0 0;font-size:1.1rem}small{color:#777;font-weight:400}p{margin:.2rem 0;color:#999;font-size:.85rem}"
        "div{display:flex;flex-wrap:wrap;gap:1rem}figure{margin:0}figcaption{font-size:.8rem}</style>"
        "<h1>効果音の候補</h1><p>各音で、使うものの名前（例：S1-2）を選ぶ。合うものがなければ、直してほしい点を伝える。</p>"
        + "".join(rows)
        + "<script>addEventListener('play',e=>{for(const a of document.querySelectorAll('audio'))if(a!==e.target)a.pause()},true)</script>"
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", type=Path)
    ap.add_argument("--only", nargs="*", default=None)
    args = ap.parse_args()

    spec = json.loads(args.spec.read_text())
    sounds = spec["sounds"]
    unknown = set(args.only or []) - {s["id"] for s in sounds}
    if unknown:
        ap.error(f"指定にない id: {', '.join(sorted(unknown))}")
    wrong = [s["id"] for s in sounds if s.get("engine") not in ENGINES]
    if wrong:
        ap.error(f"engine が {' か '.join(ENGINES)} でない: {', '.join(wrong)}")

    engines = {name: engine() for name, engine in ENGINES.items()}
    root = HERE / "out"
    root.mkdir(parents=True, exist_ok=True)
    listing = [(sound, engines[sound["engine"]].prompt(sound), []) for sound in sounds]
    pools = {sound["id"]: seed_pool(sound.get("seeds", spec["seeds"])) for sound in sounds}
    # 全部の音の 1 候補目を先にそろえ、そのあと候補を増やす。途中でも聞き比べられる
    for index in range(max(map(len, pools.values()))):
        for sound, prompt, files in listing:
            pool = pools[sound["id"]]
            if index >= len(pool) or len(files) >= len(sound.get("seeds", spec["seeds"])):
                continue
            seed = pool[index]
            engine = engines[sound["engine"]]
            folder = root / engine.name
            # 指定や版を変えたら、作り直す（名前に指定のハッシュを入れる）
            key = hashlib.sha1(f'{prompt}|{sound["seconds"]}|{engine.version}'.encode()).hexdigest()[:8]
            raw = folder / "raw" / f'{sound["id"]}-{seed}-{key}.wav'
            out = folder / f'{sound["id"]}-{seed}.wav'
            if not raw.exists() and (args.only is None or sound["id"] in args.only):
                started = time.monotonic()
                # ループは、重ねる分と、切り落とす余白のぶん長く作る
                seconds = sound["seconds"] + (CROSSFADE + 2 * engine.margin if sound["kind"] == "loop" else 0)
                engine.generate(prompt, seconds, seed, raw)
                print(f'{sound["id"]} seed={seed}: {time.monotonic() - started:.0f}s', flush=True)
            if not raw.exists():
                continue
            samples, rate = read_wav(raw)
            if sound["kind"] == "loop" and engine.margin:
                edge = int(engine.margin * rate)
                samples = samples[:, edge:-edge]
            done = finish(samples, rate, sound["kind"])
            if float(np.abs(samples).max()) < SILENT or done.shape[1] < MIN_SECONDS * rate:
                print(f'{sound["id"]} seed={seed}: 無音か短すぎるため除外', flush=True)
                out.unlink(missing_ok=True)
                continue
            write_wav(out, done, rate)
            files.append(out)
            (root / "index.html").write_text(page(listing))
    # 指定を変える前の出力は、残さない（一覧にないファイルを、候補と取り違えない）。別のモデルの出力は残す
    for sound, _, files in listing:
        for stale in set((root / sound["engine"]).glob(f'{sound["id"]}-*.wav')) - set(files):
            stale.unlink()


if __name__ == "__main__":
    main()
