# ADR-0011 効果音と環境音の候補に、Stable Audio 3 Small-SFX（ステレオ）を使う

> → [ADR-0012](0012-sfx-engine-per-sound.md) で変更（モデルは音ごとに指定する。`--engine` はなくした）。

- 日付：2026-12-26
- 種別：AI の設計の判断
- 関連の機能：[F17](../features/narrative.md#f17-音の優先順位とミキシング)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分)
- 決定の元：[利用者の決定](user-decisions.md)（2026-12-26。ステレオで出したい・Stable Audio 3 Small-SFX を使う）
- 変更する判断：[ADR-0010](0010-local-sfx-generation.md) の「Stable Audio 3 を採らない」

## 決めたこと

- `tools/sfx/generate.py` の既定を、Stable Audio 3 Small-SFX（44.1kHz ステレオ）にする。MOSS-SoundEffect（モノラル）は、`--engine moss` で残す。出力は `tools/sfx/out/<engine>/`。
- 公式の MLX 版（[Stability-AI/stable-audio-3](https://github.com/Stability-AI/stable-audio-3) の `optimized/mlx`）を、版を固定して取得し、そのコマンドを呼ぶ。重みは公式の `stabilityai/stable-audio-3-optimized`（版を固定）。
- 指定（`sfx.json`）はモデルで共通。「声なし」などは `exclude` に分け、否定の語を書けるモデルにだけ付ける。合わない音だけ、`promptFor` で差し替える。
- ループの音は、前後に 1 秒の余白を付けて生成し、切り落としてから継ぐ（このモデルは端をフェードすることがある）。

## 理由

- ステレオで出る。生成は 1 本およそ 1 秒で、ピークメモリは 1.6GB ほど（MOSS は約 1.5〜2 分・約 14GB）。
- 公式の最適化版の置き場は、同意画面とログインなしで取得できる（ADR-0010 の時点では、確かめていなかった）。

## ライセンス

[Stability AI Community License](https://stability.ai/license)（2024-07-05 版を読んだ）。テキストの要点で、法的な確認ではない。

- 研究と非商用は、無料。
- **商用利用は、<https://stability.ai/community-license> への登録が必要**。年商 100 万ドル未満なら無料で、超えると別の契約になる。**登録は利用者が行う（公開の前）**。
- 出力は、法の許す範囲で利用者のもの。ゲームに入れるのは出力だけで、モデルやコードは配らない。
- テキストの読み取りに使う T5Gemma は、Gemma の利用条件に従う（生成のときだけ使う）。

## 採らなかった案

- **MOSS の 2 候補を左右に振り分ける**：新しい取得は要らないが、別々の音を並べるだけで、点の音や出来事が片側に寄る。
- **Python のパッケージ（PyTorch 版）**：依存が大きく、重みの取得に同意とログインが要る。

## 見直す条件

登録の条件が変わる・売るときに使えないと分かったとき（指定はそのまま、MOSS で作り直せる）。
