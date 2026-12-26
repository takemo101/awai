# ADR-0010 効果音と環境音の候補は、端末内の生成モデルで作る

> → [ADR-0011](0011-stereo-sfx-with-stable-audio.md) で変更（既定のモデルは Stable Audio 3 Small-SFX。ここの仕組みは有効）。

- 日付：2026-12-26
- 種別：AI の設計の判断
- 関連の機能：[F17](../features/narrative.md#f17-音の優先順位とミキシング)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分)
- 決定の元：[利用者の決定](user-decisions.md)（2026-12-26。ローカルで動くモデルで、効果音を作りたい）

## 決めたこと

- [MOSS-SoundEffect v2.0](https://huggingface.co/OpenMOSS-Team/MOSS-SoundEffect-v2.0) の MLX 版で、Apple Silicon の端末内で候補を作る。入口は `tools/sfx/generate.py`、指定（プロンプト・長さ・シード）は `scenarios/streamer/sfx.json`。
- モデル（`mlx-community/MOSS-SoundEffect-v2.0-bf16`）と、変換コード（[xocialize/moss-soundeffect-mlx](https://github.com/xocialize/moss-soundeffect-mlx)）は、版を固定する。依存は `generate.py.lock`。
- 生成は、開発のときだけ。ゲームは、選んだ音声ファイルを読むだけで、モデルを持たない。Python は、この生成の道具だけで使う（ゲームは TypeScript だけ：[ADR-0003](0003-typescript-only.md)）。
- どの候補を使うかは、利用者が聞いて選ぶ。選ぶ前の生成物は、Git に入れない。

## 理由

- モデルは Apache-2.0 で、アカウントや規約への同意なしに取得できる。後続の Steam 版で売る前提でも、使える。
- 端末の中で動き、何も外へ送らない。指定とシードを残すので、作り直せる。

## 採らなかった案

- **Stable Audio 3 Small-SFX**：軽いとされるが、配布元で規約への同意（利用者のアカウント）が要る。ライセンスも独自で、売るときの条件を確かめる必要がある。
- **Woosh（Sony AI）**：公開の重みは非商用とされる（未確認）。
- **公式の PyTorch 版**：依存が大きい。MLX 版は、公式との数値の一致の試験を持つ。
- **全部を Web Audio で合成する**：電子音は作れるが、生活の音（水・カーテン・キーボード・環境音）は難しい。耳鳴りのような単純な音は、合成のままにする。

## 危うさ

変換コードは、利用者の少ない個人のリポジトリで、依存の宣言に抜けがある（`generate.py` の先頭で補う）。固定した版のコードは、推論だけを行うことを読んで確かめた。壊れたら、公式の PyTorch 版へ替える。指定と選んだ音は、そのまま使える。

## 見直す条件

候補の質が足りない・生成が遅すぎて直せない・より軽く、同じ条件で使えるモデルが出たとき。
