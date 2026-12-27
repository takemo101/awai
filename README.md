# sound-adv

暗闇の中を音だけで探索し、流れ続ける音の物語を、短い声のコマンドで分岐させる、約 15 分の**人生シナリオ型オーディオゲーム**（仮称）。ブラウザ先行で作り、Steam は、その後に検討する。

- **探索**：杖で床を叩いた反響から、部屋の広さ・素材・通路や扉の方向を、耳でつかむ（自前の 2D 幾何音響）。
- **声**：場面ごとの選択肢（2〜3 個の短いコマンド）を声に出して、物語を分岐させる。音声は端末の外へ送らない。
- **晴眼者も視覚障害者も、同じ条件で**：画面の演出は、既定では雰囲気だけ。ゲームの有利・不利を決めない。
- 着想元は『リアルサウンド 〜風のリグレット〜』（WARP、1997）。

**遊ぶ**：<https://takemo101.github.io/sound-adv/>（ヘッドホン推奨。声で選ぶときはマイクを使う。音声は端末の外へ送らない）。配り直しは `./tools/deploy-pages.sh`。使っている素材とライブラリは [licenses.txt](apps/web/public/licenses.txt)。

**状態：ブラウザで遊べる試作**。「あわい」（配信者の物語。原作は楽曲「あわい」。4 つの結末）を、声かキーで最後まで遊べる（`apps/web`。遊び方は [apps/web/README.md](apps/web/README.md)）。実声・実耳・実機での確認は、まだ（[人間の確認待ち](docs/verification.md#人間の確認待ち)）。探索（叩き音の反響）は、この物語では使っていない。

## 文書

| 目的 | 読むもの |
|---|---|
| 何を作るか | [SPEC.md](SPEC.md)（位置づけ・用語・機能の一覧・非機能要件・対象外・未決事項）と [機能の文書](docs/features/) |
| いまどこまで確かめたか | [実装の状態](docs/status.md)・[検証手順と記録](docs/verification.md) |
| どう作るか | [開発手順](docs/development.md)・[構成説明](docs/architecture.md)・[コーディング指針](docs/coding-guidelines.md) |
| なぜそうしたか | [決定の記録](docs/decisions/README.md)・[参考にした設計原則と調査](docs/references.md) |
| 作業の規約（AI も人も） | [AGENTS.md](AGENTS.md) |
| 全体の索引 | [docs/README.md](docs/README.md) |

## スパイク

| スパイク | 問い | 結果（合成音・客観指標の範囲） | 入口 |
|---|---|---|---|
| A：声コマンド認識 | 場面ごとの閉じた日本語の語彙を、ブラウザ内で実用精度・遅延で認識できるか | Vosk のグラマー方式は、合成音で正解 96.8%・誤選択 0%。実声は未検証 | [spikes/recognition/README.md](spikes/recognition/README.md) |
| B：叩き音の反響 | 2D の壁と素材から、叩いた瞬間の反響を実時間で合成できるか | 残響は 2D 理論値と ±1% で一致。叩き IR は 100〜180ms（先読みで体感遅延 30ms 前後）。聞き分けは未検証 | [spikes/acoustics/README.md](spikes/acoustics/README.md) |

スパイクの結果は、実声・実耳・実機での確認が済むまで、仕様の根拠にしない（[AGENTS.md](AGENTS.md#進め方)）。

## 技術の方針（概要）

TypeScript（Vite・Svelte 5）で、ゲームエンジンを使わず、Web Audio と自前の音響・認識の部品を組み合わせる。物語は ink で書く。理由と、採らなかった案は、[決定の記録](docs/decisions/README.md)。
