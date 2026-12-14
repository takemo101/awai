# 検証手順と記録

実際に確認した範囲と、人間の確認待ちの記録。**追記専用**：過去の記録と、その見出しは、書き換えない。やり直した・直した結果は、別の記録として、前の記録に結びつけて足す。説明・予定・結果を混ぜない。要件は [SPEC.md](../SPEC.md)、状態は [status.md](status.md)。

## 環境（記録の前提）

- 機器：Apple Silicon の Mac（arm64）。OS：macOS 27.0.1（ビルド 26A434）。
- ランタイム：Node v24.15.0・Bun 1.3.14・Python 3.15.3。TypeScript 7.0.2・Vite 8.4.2。
- ブラウザ：omp の headless Chromium（管理されたもの）。実マイクなし。Chrome の偽デバイスのフラグ（`--use-file-for-fake-audio-capture`）は、無音しか返さなかったので、使っていない。
- 認識：`vosk-browser` 0.0.8 + `vosk-model-small-ja-0.22`・sherpa-onnx wasm 2.0.4（SenseVoice small int8）・Python の sherpa-onnx 2.0.4・Vosk（Python）・whisper.cpp（Homebrew の `whisper-cli`・`ggml-small.bin`）・transformers.js の Whisper base。
- 音声：macOS の `say` の日本語 8 声（Kyoko・Kyoko〔Enhanced〕・Eddy・Flo・Reed・Rocko・Sandy・Shelley）×速度 3 種（150・200・250）= 360 クリップ（16kHz mono）。**合成音であり、実声の精度ではない**。
- 日付：2026-12-13（スパイク A・B の実施）。

## 検証の入口

| 目的 | コマンド（場所） |
| --- | --- |
| 声の認識（Python、合成音） | `python eval/eval_vosk.py`・`python eval/eval_alt.py <engine>`（`spikes/recognition/`） |
| 声の認識（ブラウザ、合成音の自己診断） | `bun run dev` → `http://127.0.0.1:5173/?selftest=1&engines=vosk,sherpa&voices=v0,v2,v6&rates=r200`（`spikes/recognition/web/`） |
| 声の認識（ブラウザ、実声の試行） | 同じページの「ガイド付き試行」。結果の JSON は `python eval/import_real.py` で取り込む |
| 音響の自動テスト | `bun test`（`spikes/acoustics/`） |
| 音響の指標・生成時間 | `bun tools/report.ts`（同） |
| 音響を聴く | `bun tools/render_wavs.ts` → `out/tour.wav`、`bun run dev`（`http://127.0.0.1:5174`、盲検テストつき） |

`packages/` ができたら、このリポジトリの標準の入口（`pnpm test`・`pnpm typecheck`・`pnpm lint`）を、ここに足す。

## 記録

### スパイクA：声コマンド認識（合成音）

対象：場面ごとの閉じた語彙（SPEC F2・F3）。Vosk（Python）のグラマー（許可フレーズ + `[unk]`）。360 クリップ。判定：その場面の選択肢の ID に当たれば正解・別の選択肢は誤選択・`[unk]` は棄却。独り言（5 文）は、すべての場面で、棄却されるべきもの。

- **初版の語彙**（聞く／助けて／違う ほか）：clean で正解 81.4%・誤選択 0%・独り言の誤受理 0%。弱い語：「聞く」8/24・「助けて」14/24・「違う」69/96。
- **語彙の改版**（聞き取る／応答して／取り消し）：clean 96.8%・SNR 15dB 97.4%・SNR 5dB 77.6%（白色雑音）。独り言の誤受理 0%（clean）・0.2%（15dB）・0.6%（5dB）。無音・低い唸り・白色雑音のみ：すべて棄却。誤選択 0%。
- 代替の語彙の比較（8 声 × 2 速度）：「聞き取る」15/16・「耳をすます」16/16（独り言の誤受理 7/120）・「取り消し」16/16（0/120）・「やり直し」16/16・「応答して」13/16（0/120）・「誰か」16/16（**独り言の誤受理 28/120**）・「助けて」4/16。
- グラマーの変種：デコイ語の併記は効かない（正解 77%）。`[unk]` なしは正解 90.4% だが独り言の棄却 84.6%（誤受理が増える）。単語の信頼度は、ほぼ 0.5 か 1.0 の二値で、しきい値調整の余地が小さい。
- 声による差（初版の語彙）：Kyoko・Kyoko（Enhanced）は失敗 0%、Sandy は 46%・Shelley は 37%。**声質の差が大きい**。
- 速度：デコードは、リアルタイムの約 0.003 倍（ネイティブ）。
- 限界：**合成音である**。実声・雑音環境・マイクの特性は、反映していない。

### スパイクA：ブラウザ内の確認（headless Chromium）

対象：同じ判定を、ブラウザの wasm で（SPEC F7・N6）。3 声（Kyoko・Eddy・Sandy）× 速度 200 = 45 クリップ（選択肢 30・独り言 15）。バッチ投入（発声終了後にまとめて認識）。

| エンジン | 正解 | 誤選択 | 独り言の誤受理 | p50 / p95 |
| --- | --- | --- | --- | --- |
| Vosk グラマー | 28/30 | 0 | 0/15 | 158〜164 / 224〜232 ms |
| sherpa-onnx（SenseVoice） | 24/30 | 0 | 0/15 | 315 / 433 ms |
| Whisper base（wasm、transformers.js） | 19/30 | 0 | 0/15 | 1779 / 1803 ms |

- Python の sherpa の書き起こしとの一致：37/45（余白の長さ・数値の差で揺れる）。
- **実マイクの経路**：Chrome の偽デバイスが無音しか返さなかったため、`getUserMedia` を、ループ再生の音声を返すテストダブルに差し替えて、ガイド付き試行（17 試行）を通した。発声検出 → 16kHz 化 → 認識 → 集計は、動いた。**試行の期待ラベルとループ音声は一致しない**ので、正解率は意味を持たない（「水路へ」の音が、その語を持つ場面でだけ受理され、ほかでは棄却されたことは、観測した）。無音の試行が「誤検出 3/3」になるのは、ループ音声が常に鳴っているため。**実デバイスは未確認**。
- 書き出した JSON の PCM（base64）を、Python で取り込んで、元のサンプルと同一であることを確認。
- 変更：ワークレットのノードを、出力を持たせて `destination` につなぐ形にした（Chrome が出力のないノードの処理を止めうるため。**実デバイスでの効果は未確認**）。

### スパイクA：認識エンジンの比較

対象：Vosk 以外の候補（保守の懸念）。同じ合成クリップ。自由文を出すエンジンは、出力を選択肢に照合（`match.ts` と同じ規則）。`python eval/eval_alt.py <engine>`。

| エンジン | 正解 | 誤選択 | 独り言の誤受理 | 備考 |
| --- | --- | --- | --- | --- |
| Vosk グラマー | 96.8% | 0% | 0% | 基準 |
| sherpa-onnx + SenseVoice small | 86.9%（読み変換あり 84.3%） | 0% | 0% | 誤りは音の聞き違い（水路→通路 等） |
| sherpa-onnx + ReazonSpeech + hotwords | 84.6〜86.9% | 0% | 0〜0.6%（スコア 2〜5）・5.0%（8） | スコアを上げても頭打ち |
| 同、hotwords なし | 67% | 0% | 0% | |
| whisper.cpp small、自由文（3 声、n=39） | 41% | 0% | 0% | |
| whisper.cpp small + GBNF 文法（3 声、n=39） | 79.5% | 2.6% | 36.7% | 強制選択になり、棄却できない |

- 未試験：Moonshine（日本語ストリーミング）・Qwen3-ASR・Picovoice Rhino。
- 限界：合成音・サンプル数が少ない（whisper.cpp）。

### スパイクB：叩き音の反響

対象：2D の壁と素材から、叩いた瞬間の反響を合成する（SPEC F8〜F12）。`bun test`（12 件、すべて成功）と `bun tools/report.ts`。

- **理論との一致**：12×8m の矩形で、吸収率 0.02〜0.2 の 2D 拡散場の理論残響時間と ±1%。**レイの反射回数の上限が低いと、低吸収の残響が過小になった**（上限 80 回で、吸収率 0.03 の測定 3.9 秒・理論 10.0 秒）ので、反射回数は、時間と −70dB で打ち切る形に直した（上限 500）。
- 鏡像法の最初のエコーが、壁までの往復時間と一致（6 桁）。部屋を 2 倍にすると残響が 1.6〜2.4 倍の範囲（約 2 倍）。吸収率の比が、理論比と ±10%。床・天井の損失で、残響が短くなる。
- 開口：開いていれば、奥壁（27m 先）の正面エコーが 157ms に出る。塞ぐと、近壁の 41ms に変わる。
- 左右：左の壁に近いと、左耳が 14 サンプル（0.3ms）以上先で、大きい。右なら逆。
- 再現性：同シードで同一。別シードで残響の差が 15% 以内。

| 部屋 | 最初のエコー ms | RT60 s | 低 / 中 / 高 RT s | 備考 |
| --- | --- | --- | --- | --- |
| 小部屋（木 3×4m） | 8.7 | 0.76 | 0.44 / 0.66 / 0.75 | |
| 石室（石 6×8m） | 17.5 | 1.91 | 3.18 / 2.02 / 1.15 | |
| 広間（石 10×14m） | 29.2 | 2.84 | 4.73 / 2.94 / 1.56 | |
| 大空洞（岩 30×40m） | 87.5 | 3.55 | 4.01 / 1.74 / 1.07 | 最初の 87ms は無音 |
| 回廊（石 2×30m） | 5.8 | 1.08 | 2.06 / 1.34 / 0.79 | 側壁間 11.7ms 周期 |

- **石と岩の「暗さ」（高 / 低の残響比）**：広間 0.33・大空洞 0.27。差は小さい。
- 生成時間（Bun、中央値）：叩き（2000 本・4 秒）広間 90ms・柱の広間（52 壁）127ms／足音（400 本・1.5 秒）11ms・13ms。
- ブラウザ（headless Chromium のワーカー）：叩き IR 69〜176ms・足音 9〜11ms。先読みのキャッシュから叩くと、叩いてから発音まで 24〜31ms。キャッシュなしで 123ms。
- WAV の書き出し（`out/*.wav`）：残響の減衰が、表の RT60 と整合する（数値の確認のみ。聴感は未確認）。
- 盲検テストの採点の流れ：10 問に固定の回答を入れて、集計が正しいことを確認（広さ 2/10・素材 6/10。正解の数と一致）。
- **限界**：**聞き分けは確認していない**。定位は ITD+ILD の簡易モデルで、**前後を区別できない**。高性能な Mac だけで測った。2D の平面図に出ない要素（壁を挟んだ遮蔽・動く音源・水面）は、扱っていない。

### ael の試用

対象：`.ael/` の採用の判断材料（SPEC §7 #15）。2026-12-14。`ael` 0.2.0（`~/.bun/bin/ael`）。**一時のコピー**（`/tmp` に、`spikes/acoustics` の `src`・`test`・`tools` を写して `git init`）で行い、このリポジトリには `.ael/` を作っていない。

- `ael init` → `.ael/system.k` に、3 つのコンポーネント（`core`・`web`・`tooling`）と、`core` が `web` を禁じる `forbids`、その理由の `Decision`（却下した代替案つき）を書いた。`ael map` が、所有・禁止・説明の表を出した。
- `ael check`：初回は、`tooling` が所有するとした `test/**` が、どのファイルにも一致せず、`bind/broken-anchor` で失敗した（テストのファイルは、所有の対象として索引されなかった。`verified_by` で結びつける設計と読めるが、試していない）。それ以外のエラーはなかった（公開シンボル 30/30 が、所有で覆われた）。
- `core/rng.ts` に、`src/web/main` への import を足すと、`arch/forbidden-dep` で失敗した。出力に、違反の位置・禁じた判断・理由・**却下された代替案**（`webaudio_in_core`）・直し方が含まれた。import は、`git checkout` で戻した（戻したあとの再検査は、していない）。
- `ael doc languages`：解析できる言語は、Rust・C・TypeScript・Go・Python。**`.svelte`・`.ink` は、含まれない**。
- 限界：実際の `packages/` ではない。`ael lock`・フック・CI の `ael check --strict`・`ael diff`・`.ael/` の変更の受け入れの手順は、試していない。保守の継続性は、確認できない。

### packages/acoustics の移植（SAD-002）

2026-12-14。`spikes/acoustics/src/core` を `packages/acoustics` へ移した（DOM 非依存。`rect` は `geometry.ts` へ、テスト用の部屋は `test/fixtures/rooms.ts` へ）。環境：Node 24.15.0・Vitest 5.1.2・TypeScript 7.0.2・Biome 2.6.11（macOS、Apple Silicon）。

- **自動**：`pnpm test` 17 件成功（スパイクの 12 件から、処理時間の 1 件を `pnpm bench` に移し、11 件。独立レビューの指摘で、6 件を追加：`Arrivals` の容量拡張・畳み込み・叩き音・`tapThroughIR`・C50 の符号・別シードの残響の安定。あわせて、`renderIR` の再現性は、既存のテストを強めた）。`pnpm typecheck`・`pnpm lint`（警告 0）。
- **DOM 非依存の担保**：`tsconfig.base.json`（`lib: ES2024`・`types: []`）で、`src` に `document` を足すと、`TS2584` でコンパイルが落ちた（元に戻した）。独立レビューでも、`window`・`console`・`performance`・`setTimeout`・`process`・`fetch`・`AudioContext`・`node:fs` の import などが、すべてコンパイルエラーになることを確認した。
- **テストが壊れた実装を捕まえること**（実装を壊して、落ちることを確認。元に戻した）：吸収率を無効にする → 残響の 3 件が落ちた。`renderIR` の符号を `Math.random` にする → 再現性のテストが落ちた。`Arrivals.grow` が `e2` を複写しない → 容量拡張のテストが落ちた。C50 の early／late を入れ替える → C50 のテストが落ちた。
- **独立レビュー**（別のエージェント。読み取り専用）：本番コードに、意図しない振る舞いの変更はない（`diff -w` と、`grow`・`metrics` の書き換えの読解）。指摘は、中 3（文書の未更新・`renderIR` の再現性が未検査・`grow` の網の抜け）・低 7。**対応した**：文書の更新・再現性と容量拡張のテスト・閾値を弁別閾 ±5% にして根拠を書く・最初のエコーを `2d/c` の厳密値に・`tap`／`convolve`／C50 のテスト・`as` の除去・`tapQuality`／`stepQuality` の凍結・`tsconfig` を単一にして `types: []`・`engines` を Vitest に合わせる・Biome の `noNonNullAssertion` オフの範囲を `packages/acoustics` に絞る・処理時間の計測を `pnpm bench`（合否に使わない）に移す。**対応していない**：`materials` の凍結（配列を含むため。必要になったとき）・エディタのプロジェクト参照（推測。未確認）・テスト用の部屋の未使用の欄（今後のテストで使う）・`gitbutler/target` と `main` の食い違い（リモートがないため。リモートができたとき確認）。
- **IR 生成時間**（`pnpm bench`、7 回の中央値）：広間（4 壁）叩き 70ms・足音 11ms／柱の広間（52 壁）叩き 103ms・足音 12ms。
- **限界**：自動の確認だけ。聞き分け（F10・F11）は、人間の確認待ち。ブラウザ・ワーカーでの動作は、スパイクの記録（上）のまま。

### packages/recognition の契約・照合・適合確認（SAD-003）

2026-12-14。`CommandRecognizer` の契約・`matchOption`（照合）・`fromTranscriber`・`runConformance`（適合確認の道具）を `packages/recognition`（DOM 非依存）に作った。語彙の fixture は、スパイク A の `commands.json`。環境：[acoustics の記録](#packagesacoustics-の移植sad-002)と同じ。エンジンの実装（Vosk・sherpa）は、`packages/recognition-engines`（未着手）に分ける：契約とゲームが、特定のエンジンのライブラリに依存しないため（`.ael/system.k` の `recognition` の `forbids` に、理由を書いた）。

- **自動**：`pnpm test` 38 件成功（acoustics 17 + recognition 21）。`pnpm lint`・`pnpm typecheck`。
  - 照合：正規化・含有・1 文字違い（類似度 0.75）の受理と 2 文字違いの棄却・他の場面の語を選ばない・同点は棄却。**スパイク A の語彙の全場面で、すべての表記が自分自身に照合され、独り言の例が、どの場面でも棄却される**（安全性の性質）。
  - 適合確認：正しい実装・常に棄却・誤選択・独り言の誤受理・options 外の選択肢（契約違反）・入力の書き換え（契約違反）・不正な所要時間（契約違反）・例外（その件だけ error）・分位点・不正な入力の拒否。
- **実装を壊して、落ちること**（元に戻した）：同点の棄却を外す／類似度の下限を 0.5 に下げる／options 外のチェックを外す／入力の書き換えのチェックを外す／`fromTranscriber` が所要時間を捨てる → いずれも 1 件が落ちた。
- **限界**：テストの実装は、台本どおりに答える偽物。**実エンジン（Vosk・sherpa）を、この適合確認に流した結果は、まだない**（`packages/recognition-engines` ののち）。F3 の数値（正解 90% など）は、実声の確認待ち。

### ael の試用の記録

[開発手順](development.md#効果の見方記録の基準) の基準で、試用の出来事を、日付つきで**追記**する（追記専用）。導入前の試用（一時のコピー）は、上の「ael の試用」。

#### 2026-12-14 導入（SAD-005）：`packages/acoustics` だけ

環境：ael 0.2.0（macOS、Apple Silicon）。`ael init --name sound-adv --ignore 'spikes/**' --ignore vitest.config.ts --ignore vitest.bench.config.ts` → `.ael/system.k` を書いた。**4 つのエンティティ**：コンポーネント `acoustics`（`packages/acoustics/src/**` を所有。`browser_stack` を `forbids`）・外部コンポーネント `browser_stack`（`svelte`・`three`・`xstate`・`vosk-browser`・`sherpa-onnx`）・`Decision` `dom_free_core`（却下した案 4 件は、[ADR-0002](decisions/0002-own-geometric-acoustics.md) の表から。作っていない）・`Invariant` `seeded_determinism`（`verified_by`＝`test/determinism.test.ts`）。`ael lock` のあと `ael check --strict`：エラー 0・警告 0・公開シンボル 25/25 を、所有で網羅。`pnpm ael`（`ael check --strict`）を、ルートの入口に足した。フック（`ael hook install`）と CI は、**入れていない**（CI は、まだない）。

- **検出の実験**（`packages/acoustics/src/index.ts` に 1 行を足して、結果を見て、元に戻した）：
  - `import "svelte"`：`ael check` は `arch/forbidden-dep` で止め、**理由・`Decision`・却下した案**を出した。`pnpm typecheck` も、`TS2882`（モジュールが見つからない）で落ちた。**検出は、tsc と重なる**（`acoustics` の `package.json` に `svelte` がなく、pnpm が見せないため）。ael だけが、**なぜ禁じるか**を、違反の場所で伝える。
  - `import "node:fs"`：`ael check` は**通した**（`browser_stack` に宣言していないため）。`pnpm typecheck` は `TS2882` で落ちた。**Node の組み込みの禁止は、tsc だけが担う**。
  - `document` の参照：ael は、import ではないので、検出しない。tsc が `TS2584` で落とす（上の記録）。
- **摩擦**：`seeded_determinism` の検証ファイルを、最初は `acoustics.test.ts` にした。**そのファイルに 1 行足すだけで、`drift/verifier-modified`（エラー。免除できない）**。検証ファイルは、内容のハッシュで `ael.lock` に固定され、変えると、利用者が `ael lock` で受け入れるまで通らない。普段、テストは足す・直すものなので、**頻繁に編集するファイルを検証に結ぶと、毎回、止まる**。対策：決定性のテストを `determinism.test.ts` に分け、そこだけを結んだ（`ael lock` をやり直した）。この分離は、`ael` のために、テストの構成を変えたこと。
- **文書との重複**：`dom_free_core` の却下した案は、ADR-0002 の「採らなかった案」と**同じ内容**（要約して英語にしたもの）。分担の規則（コードに結びつく理由は `.ael/` を正本）に沿うと、ADR 側と二重になる。**未解決の重複**として記録する。
- **`ael contract packages/acoustics/src/trace.ts`**：所有者・禁じる依存（理由つき）・不変条件・検証ファイル・`Decision` を、1 画面で出した。内容は、いまの `.ael/system.k` を読み直したもの。編集の判断に役立つかは、まだ使っていないので、評価できない。

#### 2026-12-14 2 つ目のパッケージ（SAD-003）

- `packages/recognition` を足したら、`ael check --strict` が **5 件の `bind/unowned-file` で落ちた**（新しい `src/*.ts` の所有の宣言がないため）。`system.k` に `recognition`（`owns`＋`browser_stack` の `forbids`）を足して、通った。**パッケージを足すたびに、仕様の編集が要る**（5 エンティティ・公開シンボル 45/45）。
- 続けて、`.ael/system.k` を編集した（未コミット）状態で `pnpm ael` を実行すると、**`model/readonly-spec`（エラー）**。基準が HEAD の `.ael/` で、受け入れの手順（`ael check --yes`・`git -c ael.architect=true commit`・`AEL_ARCHITECT=1`）がある。このプロジェクトは `git commit` でなく `but commit` を使うので、受け入れの印がなく、**コミットが、そのまま受け入れになる**（ゲートが形だけになる）。`.ael/` の変更は、コミットの差分で、利用者が確かめる。
- 感想（評価ではない）：宣言は、1 コンポーネント 10 行ほどで済んだ。ただし、**tsc だけでは出ない検出はまだ 1 件もない**。

- **まだ見ていないもの**：フックによる AI の編集の制限（`model/readonly-spec`）・CI・`ael diff`・`Change` の免除・複数のパッケージ・仕様の保守の継続。

## 人間の確認待ち

実声・実耳・実機・当事者でしか確かめられない事項。**AI は、これらを合格にしない**。結果が出たら、この文書に、日付つきの記録として足し、[status.md](status.md) の状態を更新する。

| # | 確認すること | 関連 | 手順・判定の目安（案） |
| --- | --- | --- | --- |
| 1 | 実声での認識精度（複数の話者・声量・早口・環境音） | F2・F3・F7 | スパイクのハーネスで、ガイド付き試行（約 8 分）。初回正解率 90% 以上・誤選択 1% 未満・独り言の誤受理 5% 未満・p95 1 秒未満。Vosk と sherpa を同じ発声で比べる |
| 2 | 音の聞き分け（広さ・素材・開口の方向）・前後の取り違え | F8・F10・F11 | `out/tour.wav` を聴く。デモの盲検 10 問（偶然正答は広さ 25%・素材 33%）。広さ 70% 以上・素材 60% 以上 |
| 3 | 実マイク経路（実デバイスの `getUserMedia` → ワークレット → 発声検出） | F1・F19 | 実機のブラウザで、ガイド付き試行 |
| 4 | Bluetooth ヘッドセットで、マイクを開いたときの音質・遅延 | N2・N6 | ヘッドセットで、導入と窓を通す |
| 5 | ナレーションのマイクへの回り込み（開放型ヘッドホン・スピーカー） | N2・F3 | ナレーション再生中に、誤認識が起きるか |
| 6 | 低性能端末での IR 生成時間・音の途切れ | F9・F12・N6 | 古い PC・タブレットで計測。叩き IR 300ms 未満 |
| 7 | Safari・Firefox・モバイルでの動作 | N7 | AudioWorklet・wasm・マイクの許可・ロード |
| 8 | 視覚障害のある人による試用 | F25〜F27・N3 | 導入から結末まで、画面を見ずに |
| 9 | スクリーンリーダーでの読み上げ | F26 | 実際のスクリーンリーダー |
| 10 | 縦切りの体験（窓のタイミング・聞き返し・ナレーションと反響の混ざり方） | F1・F3・F17 | 縦切り（M1）ができてから |
| 11 | Web Speech API の実測（比較のみ。ゲームの経路には使わない） | N1 | 優先度は低い |
