# 開発手順

調査・変更・検証・PR を、一つの作業単位として進める手順と、このプロジェクトの**作り方（工程・マイルストーン）**。製品仕様ではなく、[AGENTS.md](../AGENTS.md) の規約を、具体的な運用に結び付ける。ゲーム本体は `packages/` と `apps/web/`、試作は `spikes/`。計画の記述には「（計画）」を付け、動くものと混ぜない。

## 正本と開始時の読取り順

| 対象 | 正本・役割 |
|---|---|
| 製品要件・受け入れ条件・実装の状態・未決事項 | [SPEC.md](../SPEC.md)（索引）・[機能の文書](features/)・[実装の状態](status.md) が唯一の正本 |
| 作業規約・操作権限・不変条件 | [AGENTS.md](../AGENTS.md)。本書は、その派生手順であり、追加の実施許可ではない |
| Issue の現在の状態・Report | mikan（[下記](#mikan-の-issue-進行)）。文書に Status の写しを維持しない |
| 構成・観測方法・証拠 | [構成説明](architecture.md)、[検証手順と記録](verification.md) |

1. 依頼の対象と、SPEC の該当節（機能の文書の F-ID の見出し・[実装の状態](status.md)・未決事項）を読む。
2. AGENTS と本書を読み、変更範囲・許可された操作・確認方法を特定する。既存の利用者の変更を保持する。
3. [構成説明](architecture.md) の該当箇所と、実際のソースを読む。`.ael/` があれば、編集するファイルに `ael contract <ファイル>` を実行する（[下記](#ael-コードに結びつく設計の仕様)）。

## 作業単位と最小の経路

一回の作業を、利用者に見える一つの成果と、それを観測する方法で定義する。許可された範囲の**最小で安全な端から端までの経路**を早く確かめ、周辺の抽象化や将来対応を先行させない。

- 調べて分かる環境の前提は、先に読む。設定・認証を変えて、前提不足を補わない。
- **実声・実耳・実機でしか確かめられないことは、合成音・テストダブル・客観指標で、先に小さく確かめる。** 試行の前に、仮説・結果を区別できる観測・停止条件を決める。
- 利用者が報告した結果は、事実として扱う。同じ失敗を確認するだけの再試行や、根拠のない推測の修正はしない。

## 作り方（工程）

### 原則

1. **文書が先、ただし薄く**：要件（SPEC・機能の文書）と、受け入れ条件を、実装の前に書く。細部は、縦切りで確かめてから固める（数値は「案」と書き、確認後に確定する）。
2. **縦切りを先に**：端から端まで通る最小の遊び（導入 → 探索 → 声の分岐 → 結末）を、早く作る。部品を横に広げない。
3. **問いはスパイクで、成果はパッケージで**：不確かなことは、`spikes/` の使い捨てで答えを出す。使うと決めたものは、`packages/` へ、テストつきで移す。スパイクのコードを、そのまま製品にしない。
4. **検証は 3 段階に分け、混ぜない**：①自動（単体・契約・物理の検査）→ ②ブラウザの自動操作（headless・テストダブル）→ ③人間（実声・実耳・実機・当事者）。AI が合格にできるのは①②だけ（[AGENTS.md](../AGENTS.md#検証と証拠)）。③は、[人間の確認待ち](verification.md#人間の確認待ち)に溜めて、**ゲート**でまとめて行う。
5. **内容も、コードとして検査する**：シナリオ（語彙・分岐・音声・マップ）は、ビルドで検査する（[シナリオの制作の流れ](#シナリオの制作の流れ)）。人が読んで気づくのを、頼りにしない。
6. **計測できる形で作る**：実声のデータを、プレイのたびに集められるようにする（利用者が押したときだけ、ローカルに書き出す。N1）。人間の確認の 1 回を、無駄にしない。
7. **判断は記録する**：利用者の決定は日付つきで、AI の設計の判断は理由・採らなかった案つきで残す（[決定の記録](decisions/README.md)）。

### 1 つの作業の流れ

```text
依頼 → SPEC・機能の文書を読む → （必要なら）スパイクで問いに答える
     → 要件・受け入れ条件を更新 → mikan の Issue（ready）
     → 実装（テストつき・ael contract に従う）→ 検証（①②）
     → 独立レビュー → 指摘の修正 → PR → merge → but pull
     → 検証記録・状態・文書を更新 → Report → completed
     → 人間の確認が要るものは「人間の確認待ち」へ
```

### マイルストーン

各マイルストーンは、利用者に見える成果と、観測の方法で定義する。**完了の基準は、文書や部品の量ではない**。

| M | 成果 | 完了の基準（観測） | ゲート（人間の確認） |
|---|---|---|---|
| M0 基盤（進行中） | ワークスペースが動き、スパイクの成果が、テストつきのパッケージになる | `pnpm test`・`typecheck`・`lint` が通る（**済**）。`packages/acoustics` が、スパイクの自動テスト 12 件から、処理時間の 1 件（CPU 負荷で揺れる）を `pnpm bench` に移した 11 件と、追加のテストを通る（**済**：SAD-002）。`packages/recognition` が、`CommandRecognizer` の契約・照合・適合確認の道具のテストを通る（**済**：SAD-003）。`packages/recognition-engines` が、Vosk・sherpa を、その適合確認に通す（**済**：SAD-006。合成音）。`apps/web` が、空の導入画面を表示する（SAD-004） | なし |
| M1 縦切り（約 3 分）（計画） | 導入 → 配信者の物語の冒頭（コメントで特定される）→ 声の分岐 2 回 → 結末 1 つが、通しで遊べる（[F30](../SPEC.md)・[scenarios/streamer/](../scenarios/streamer/README.md) の最短の経路から切り出す）。ink・声の役（ナレーター・心の声・コメント）・最小の演出（暗い画面）を含む。声は、試作の合成音 | キーだけで最後まで進められる（e2e）。声のコマンドの結果が、実装の契約どおりに、シナリオに届く。シナリオの検査が通る。計測の書き出しが動く | **G1**：実声の認識（#1）・聞き分け（#2）・実マイク（#3）・Bluetooth（#4）・回り込み（#5）・体験（#10）。結果で、認識エンジンの既定・意味判定の併用方式（SPEC §7 #18）を決める |
| M2 配信者の物語（約 15 分）（計画） | 配信者の物語が、最初から最後まで遊べる（4 つの結末） | 所要 15 分前後（標準の経路）。全結末に到達できる。シナリオの検査が通る。モデルのキャッシュが動く。アクセシビリティの自動検査が通る | **G2**：視覚障害のある人の試用（#8）・スクリーンリーダー（#9）・複数端末（#6・#7）・脚本・声優の確認 |
| M3 ブラウザ公開（計画） | 演出の仕上げ・性能・対応環境の整理・公開の準備 | 性能の目標（N6）を、対象の端末で満たす。対応環境の表が、実測と一致する | **G3**：公開前の通し |
| M4 以降 | Steam 版（Electron）・後続のシナリオ | SPEC §5 の見直し。利用者の判断が先 | — |

ゲートで決めること：認識エンジンの既定（SPEC §7 #6）・定位の方式（#9）・素材の差の付け方（#10）・声の窓の既定の長さ（#2）。結果と判断は、[検証記録](verification.md)と[利用者の決定](decisions/user-decisions.md)に残す。

## 環境

- Node.js **22.12 以上**（`engines` は `^22.12.0 || ^24.0.0 || >=26.0.0`。Vitest 5 に合わせた。確認は 24.15.0）。**パッケージマネージャは pnpm 12**（`pnpm-lock.yaml` をコミットする）。スパイクは、`spikes/acoustics/`・`spikes/recognition/web/` が Bun・npm で、それぞれ独立している（ワークスペースの外）。
- **使っている**：TypeScript 7（strict・`noUncheckedIndexedAccess`）・Vitest 5・Biome 2.6（版は、ルートの `package.json` の範囲指定と `pnpm-lock.yaml`。**固定しているのはロックファイル**）。`apps/web`：Svelte 5・Vite 8（`pnpm --filter @sound-adv/web dev`〔5180〕・`build`・`preview`〔5181〕）。`svelte-check` が、TypeScript 7 をまだ扱えない（7.1 以降が要る）ので、`apps/web` だけ、`typescript@^6` を持つ（ルートの `tsc` は 7）。**Biome は `.svelte` を検査しない**（テンプレートの変数を未使用と誤る。`svelte-check` が型を見る）。**まだない（計画）**：Playwright。
- **`tsconfig.base.json` は、`lib: ["ES2024"]`・`types: []`**（DOM・Node の型を持たない）。DOM や Node が要るパッケージ・設定が、自分で足す。`packages/acoustics` の `src`・`test` は、これで、DOM・Node のグローバルを使うとコンパイルで落ちる（DOM 非依存の担保。[ADR-0002](decisions/0002-own-geometric-acoustics.md)）。
- ブラウザ：Chromium 系で確認する。Safari・Firefox・モバイルは未確認（SPEC N7）。
- OS：macOS で確認した。ほかは未確認。

### いま動く入口

| 目的 | コマンド（ルートで） |
|---|---|
| 単体テスト | `pnpm test`（Vitest。`packages/**/test`・`apps/**/test`） |
| 型検査 | `pnpm typecheck`（パッケージごとに `tsc --noEmit` と、`tools/`） |
| Lint・整形 | `pnpm lint`／`pnpm format`（Biome。対象は `packages/`・`apps/`・`tools/`・ルートの設定。`spikes/`・文書は対象外） |
| IR 生成時間の計測 | `pnpm bench`（合否に使わない。中央値を出す。測った値は検証記録に環境つきで残す） |
| 設計の境界の検査（試用） | `pnpm ael`（`ael check --strict`。`.ael/` の範囲だけ） |

スパイク（ワークスペースの外）：

| 目的 | コマンド |
|---|---|
| 音響のテスト・指標・WAV・デモ | `cd spikes/acoustics && bun test`／`bun tools/report.ts`／`bun tools/render_wavs.ts`／`bun run dev`（5174） |
| 認識の合成音の評価（Python） | `cd spikes/recognition && python eval/eval_vosk.py`（セットアップは同ディレクトリの README） |
| 認識のブラウザ計測 | `cd spikes/recognition/web && bun run dev`（5173） |
| 認識エンジンの適合確認（合成クリップ） | `packages/recognition-engines/harness/setup.sh`（モデル・wasm・クリップを、スパイク A の置き場から、`harness/assets/` へリンク）→ `pnpm --filter @sound-adv/recognition-engines harness`（5177）→ `/?engines=vosk,sherpa` を、ブラウザで開く（タイトルが DONE になるまで。結果は `harness/out/conformance.json`） |
| 声の操作（ドラマ。案内は chibi-tts のシステム音声） | 先に `cd spikes/tts && bun install && ./tools/fetch_models.sh`。`cd spikes/drama && ./tools/setup_voice.sh`（モデル・試験用の音・chibi のモデルのリンク）→ `bun run dev` → `/?engine=vosk`（マイクの許可が要る）。試験用：`?fakemic=a.wav+b.wav,c.wav`（マイクの代わり）・`?voice=0`（声を使わない） |
| 案内の音声合成（chibi-tts） | `cd spikes/tts && bun install && ./tools/fetch_models.sh`（モデルの取得・ハッシュの照合）→ `./tools/say_baseline.sh`（比較の基準）→ `./node_modules/.bin/vite --host 127.0.0.1 --port 5178` → `?run=1&mode=worker&asr=1`（`asr=1` は、`spikes/recognition` の sherpa の配布物が要る）→ `bun tools/analyze.ts`。聞き比べは `?play=1`。手順は同ディレクトリの README |
| **ゲーム本体**（配信者の物語。声での選択・自分の声の収録つき） | `bun tools/gen-voices.ts && ./tools/setup-web-assets.sh && pnpm --filter @sound-adv/web dev`（5180。ヘッドホン。効果音は、先に下の行の生成が要る。曲は、zip をリポジトリのルートに置く）。詳しくは [apps/web/README.md](../apps/web/README.md) |
| 効果音・環境音の候補の生成 | `uv run tools/sfx/generate.py scenarios/streamer/sfx.json`（Apple Silicon。初回はモデル約 10GB を取得）→ `open tools/sfx/out/index.html` で聞き比べる。モデルは音ごとに `engine` で指定（電子音は MOSS、物理音は Stable Audio 3）。指定を変えた音だけ作り直す（[ADR-0012](decisions/0012-sfx-engine-per-sound.md)） |
| 画面の効果（GLSL の見本） | `spikes/visuals/index.html` をブラウザで開く（依存なし。使い捨て） |
| 選択肢の意味判定の評価 | `cd spikes/semantic && bun run dev`（5176。WebGPU のあるブラウザで開く）→ `bun tools/report.ts`（手順は同ディレクトリの README） |
| 合成音声のドラマ（声の生成・テスト・デモ・客観指標） | `cd spikes/drama && bun run voices`／`bun test`／`bun run dev`（5175）／`?render=1` のページで描画 → `bun run measure`（手順は同ディレクトリの README） |

### これから作る入口（計画）

| コマンド（ルートで） | 内容 |
|---|---|
| `pnpm test`（拡張） | ブラウザが要るテストは、Vitest のブラウザモード（Playwright の Chromium）で。未設定 |
| `pnpm build` | 本番ビルド（アプリ・シナリオのコンパイル・音声マニフェストの検査） |
| `pnpm test:e2e` | Playwright。キーだけで通すシナリオ・テストダブルのマイク |
| `pnpm scenario:check` | シナリオの検査（語彙・分岐・音声・マップ） |

## 検証の入口

次の 3 段階で、変更に合うものを行う。成功した範囲だけを、記録する（[検証手順と記録](verification.md)）。

| 段階 | 内容 | 例 |
|---|---|---|
| ① 自動 | 単体・契約・物理の検査・シナリオの検査 | 音響：往復時間・理論残響・左右の定位。認識：契約テスト（選択肢以外を返さない）。シナリオ：語彙・到達可能性 |
| ② ブラウザの自動操作 | headless Chromium・テストダブルのマイク・合成音のクリップ | 認識の自己診断（同じクリップを、各実装に流す）。キーだけで通す e2e。ワーカーの先読み・遅延 |
| ③ 人間 | 実声・実耳・実機・当事者 | [人間の確認待ち](verification.md#人間の確認待ち) |

- **認識エンジンの適合確認**：`CommandRecognizer` の実装を、同じ合成クリップ・同じ判定（正解・誤選択・棄却・独り言の誤受理・遅延）に流す。誤選択が 0 でなければ、採用しない。結果は、[検証記録](verification.md)に表で残す。
- **実声のデータの扱い**：計測用の書き出しは、利用者が押したときだけ、ローカルに保存する。**コミットしない**（`eval/real/` は git の対象外）。
- **光の点滅**：演出の変更では、明るさと球の大きさを動かす値の振れを見るテスト（`packages/visuals/test/reactive.test.ts`）を通す（N4）。
- **音量**：開始の音量・リミッターが効いていることを、聴感と波形の最大値で確かめる（N5）。

## 変更の進め方

1. 守る振る舞い（SPEC の該当 ID）を確かめる方法があるか見る。なければ、先に決める（上の表）。
2. 変更して、上の方法で確かめる。
3. SPEC（要件。状態は [status.md](status.md)）・構成説明・検証記録・README に影響するなら、同じ変更で更新する（[AGENTS.md](../AGENTS.md#文書とツールの保守)）。
4. コードに結びつく境界を変えたら、`.ael/` も同じ変更で更新する（採用した場合）。

### 認識エンジンを足す・変える

1. `packages/recognition-engines/src/` に、`CommandRecognizer` を実装する（自由文を書き起こすエンジンは、`Transcriber` を作り、`fromTranscriber` で包む）。**契約**：入力は 16kHz mono・`options` 以外を選ばない・迷ったら棄却（[F7](features/voice.md#f7-認識エンジンを差し替えられる)）。
2. `createRecognizer`（`packages/recognition-engines/src/index.ts`）に足し、`kind` ごとの設定（`RecognizerConfig`）を足す。呼び出し側は、設定を渡して選ぶ。
3. 共通の適合確認（`packages/recognition` の `runConformance`。同じクリップ・同じ判定。ブラウザで流す入口は `packages/recognition-engines/harness/`：上の表）を通し、結果を [検証記録](verification.md) に足す。契約違反が 0 であること。
4. 採用・不採用の理由を、[ADR-0001](decisions/0001-command-recognizer.md)（または新しい ADR）に残す。モデル・ライブラリは、**固定して同梱**し、ライセンスを添える。

### シナリオを足す・直す（計画）

[シナリオの制作の流れ](#シナリオの制作の流れ)。

## シナリオの制作の流れ

（計画。M1 で最小のものを作り、M2 で広げる。）

```text
scenarios/<name>/
  story.ink          物語の本体（節・選択肢・変数・タグ）
  maps/*.json        2D の壁と素材（音響用）
  vocabulary.json    場面ごとの選択肢（spoken・aliases・キー割り当て）
  audio/manifest.json  音声の ID・書き起こし・長さ
```

1. ink で物語を書く（Inky で試し書きできる）。声の選択肢は、`vocabulary.json` の ID に対応させる。
2. **`pnpm scenario:check`**（ビルドの一部）が検査する：
   - 語彙：3 モーラ未満の語・場面内の語の衝突・認識エンジンの語彙にない語（F2）。
   - 分岐：すべての結末に到達できる・到達できない節がない・使われない音声がない（F14）。
   - 音声：ink のタグの ID が、マニフェストにある・ファイルがある（F16）。操作の説明が、音声案内に含まれる（F27）。
   - マップ：壁が閉じた形（または意図した開口）・素材の ID が有効・開始位置が空間の内側（F8）。
   - 長さ：想定の所要（音声の長さと窓の長さから見積もる）が、約 15 分の範囲（F15）。
3. 音声を、ビルドで生成する（試作は TTS）。生成物は、マニフェストで管理する。
4. 通しで遊び、計測の書き出しで、認識の結果を集める。人間の確認はゲート（G1・G2）でまとめて行う。

## ael: コードに結びつく設計の仕様

[ael](https://github.com/0xff-ai/ael)（Agentic Engineering Language。`.ael/` に、コンポーネントの境界・禁じる依存・設計の判断を、KCL で書き、コードに結びつけて、`ael check` が、LLM なしで検査する）は、**試用として導入する**（利用者の判断：2026-12-14「一旦導入してみて効果を見てみたい」）。効果が大きくないと見込む懸念も、理由とともに伝えたうえでの判断（下の「懸念」）。**効果は、記録して、G1 で再評価する**。

### 導入の範囲

- **いつ・どこに**：M0 でパッケージができた順に、**そのパッケージだけ**を `.ael/` に入れる（仕様は「いまのシステム」を書く。まだないパッケージは書かない）。スパイク（`spikes/`）は、`[ael] ignore` で外す。
- **薄く**：パッケージの所有（`owns`）・禁じる依存（`forbids`）・コードに結びつく判断（`Decision`、却下した案つき）・重要な検証との結びつき（`verified_by`）だけ。最初の候補：`acoustics` と `story` は、DOM・Web Audio・UI に依存しない。どのパッケージも、`apps/` に依存しない。`packages/` は、`spikes/` に依存しない。`recognition` の契約は、エンジンの実装に依存しない。
- **文書との分担（二重に書かない）**：コードに結びつく境界・不変条件・その理由は `.ael/` を正本とし、[構成説明](architecture.md) は構造の概観と `ael map` への参照だけを持つ。製品要件・状態・検証・工程・利用者の決定は、この文書群のまま。
- **運用**：編集の前に `ael contract <ファイル>`、編集の後に `ael check`。フック（`ael hook install`）と CI（`ael check --strict`）は、リポジトリの設定に合わせて足す。**AI が `ael check --yes` を付けない。`.ael/` を直す依頼は、利用者が `AEL_ARCHITECT=1` で起こしたセッション、または `git -c ael.architect=true commit` で受け入れる**（フックが `model/readonly-spec` で止めたら、止まって、利用者に頼む）。`.ael/` の変更は、必ず、利用者がレビューする。

### 導入の状況

- 2026-12-14：`packages/acoustics` だけを入れた（`acoustics`・`browser_stack`・`dom_free_core`・`seeded_determinism`）。`pnpm ael` が、`ael check --strict`。**フックと CI は、まだ入れていない**。`.ael/ael.lock` は、コミットする。詳細は [検証記録](verification.md#ael-の試用の記録)。
- **検証ファイルを `verified_by` に結ぶときは、頻繁に編集しないファイルにする**（内容のハッシュで固定され、変えると `ael lock` の受け入れが要る）。決定性のように、契約が変わるときだけ直すテストは、専用のファイルに分ける（`determinism.test.ts`）。
- 2026-12-14：`apps/web` は、`.svelte` を解析できず、画面の層で、守りたい境界が（いまは）ないので、`[ael] ignore` に `apps/**` を足した（試用の範囲の外）。
- 2026-12-14：`packages/recognition` ができたので、`recognition` を足した（所有と `browser_stack` の禁止だけ）。パッケージを足すたびに、所有の宣言が要る（足さないと `bind/unowned-file`）。
- 2026-12-25：`story`・`audio`・`runtime`・`visuals` を足した（所有と、`story` の `browser_stack` の禁止）。開発用のスクリプト（`tools/**`）は `[ael] ignore` に入れた。
- 2026-12-14：`packages/recognition-engines` ができたので、`recognition_engines`（所有だけ）を足し、`harness/**` を `[ael] ignore` に足した。
- **`.ael/` を編集した作業ツリーでは、コミットするまで `ael check` が `model/readonly-spec` で落ちる**（基準は HEAD）。`but commit` は、`git -c ael.architect=true` の受け入れの印を付けないため、コミットが、そのまま受け入れになる。`.ael/` の変更は、利用者が、コミットの差分を見て確かめる。

### 効果の見方（記録の基準）

次の出来事を、日付つきで、[検証記録の「ael の試用の記録」](verification.md#ael-の試用の記録)に**追記**する（追記専用）。

| 記録すること | 見たいこと |
|---|---|
| 検出：`ael check` が、実際の違反を止めた（件数・内容・直した時間） | **ほかの手段（`tsconfig` の `lib`・ワークスペースの依存宣言・テスト）では防げなかったもの**を、捕まえたか |
| 誤検出・不要な失敗 | 邪魔になっていないか |
| 仕様の更新の手間（`.ael/` の変更・`ael lock`・受け入れ） | 作業が遅くならないか |
| AI が止められた回数と、解消の手間（`model/readonly-spec` など） | AI との作業の摩擦 |
| `ael contract`・`history` が、編集の判断に役立った／役立たなかった例 | 理由・却下した案が、実際に届いたか |
| `.ael/` と文書（構成説明・ADR）の重複・食い違い | 二重管理になっていないか |

**再評価**：M1 の人間のゲート（G1）で、記録を見て、継続・縮小・撤去を、利用者が決める。撤去は、`.ael/`・フック・CI の設定を消すだけで、コードには影響しない。

### 懸念（採用の判断材料。2026-12-14）

- **解析できる言語は、Rust・C・TypeScript・Go・Python だけ**。`.svelte` と `.ink` は、解析されない（`ael doc languages`）。`apps/web` の Svelte の中の import と、シナリオは、検査の外。効くのは、`packages/` の TypeScript が中心。
- **守りたい境界の多くは、より安い手段でも守れる**：「DOM を使わない」は、パッケージの `tsconfig` の `lib` から DOM を外せば、コンパイルで落ちる（ael は、`document`・`window` のようなグローバルの直接利用を検出しない。import だけを見る）。「宣言のない依存を使わない」は、pnpm のワークスペースが、すでに許さない。
- **このプロジェクトの主なリスクは、境界の崩れではない**（実声の精度・聞き分け・体験・シナリオの内容）。ael の守備範囲の外。
- **若いツール**（0.2.0）。保守が止まる懸念は、残る。仕様は、KCL の素のファイルで、外しても、コードには影響しない。
- **運用の摩擦**：`.ael/` の変更に、受け入れの手順が要り、AI だけでは完結しない。

## mikan の Issue 進行

**初期化済み**（2026-12-14。`mikan init -k SAD -n sound-adv`。Issue の ID は `SAD-<番号>`）。運用は、rikai と同じ（利用者の判断：2026-12-14）。初期化の前に、mikan の MCP が、既定のキー `MIK` で `.mikan/` を作っていた（Issue はなかった）ので、`mikan init` で `SAD` にした。`.mikan/` は、`.git/info/exclude` で Git の対象から外してある。

- `.mikan/` 全体は Git 管理外のローカル作業状態であり、配下を直接参照・編集せず、文書のリンク対象にも含めない。Issue の読取り、Status 更新、Report 追加は mikan MCP だけで行う（初期化だけが CLI）。
- 使える機能は、`search_tools` で発見し、`get_tool_details` で schema と分類を確認する。読取り専用と分類されたものだけを `call_read_tool`、更新または未分類を `call_write_tool` から呼ぶ。
- **Issue の ID の接頭辞（`SAD`）を、作るたびに確かめる**（rikai で、接頭辞が既定に戻る事象があった）。
- 実装 Issue は **`backlog → ready → active → completed`** の順で進める。各遷移の直前に、現在の Status を再読取りし、期待する前状態に一致することを確認する。

| Status | 扱い |
|---|---|
| `backlog` | 候補。Issue があるだけでは着手許可にならない |
| `ready` | 対象範囲、前提・依存、SPEC の条件と今回の操作権限を確認済み |
| `active` | 実装直前に移す。同時に active の実装 Issue は最大 1 件 |
| `blocked` | 未承認、前提不足、検査失敗、未解決レビュー、merge・同期・受け入れの阻害などを理由付きで記録する |
| `completed` | 必要な検証・レビュー・受け入れ、PR の normal merge、workspace 同期、Report が揃った後にだけ移す |

- 通常の流れ：実装 → 対象と失敗ケースの検証（①②）→ 独立レビュー → 指摘修正 → PR → `main` へ normal merge → **GitButler 同期（`but pull`。毎回）** → Report → Status を再読取りして `completed`。
- **人間の確認（③）は、別の判断として残る**。Issue の完了は、製品の受け入れではない。Report に、「人間の確認待ち」の番号を書く。
- Report に、対象と SPEC 節、実行した確認と結果、独立レビューと指摘対応、PR・merge commit、同期結果、受け入れの範囲、未実施事項を記録する。
- **Issue・Report・Status にも、録音・個人の情報を書かない**。

## Git と GitButler

リポジトリは **GitHub の公開リポジトリ `takemo101/awai`**（2026-12-26 に作成し、2026-12-27 に公開にした。コミット・PR は誰でも読める。秘密・個人の情報を入れない）。運用は、rikai と同じ（利用者の判断：2026-12-14・2026-12-26）。作成前のコミットは `main` にローカルで取り込み、作成時の 1 回だけ `git push origin main` で送った（`but` は、基点のブランチそのものを送れない）。以降は、次の規則に従う。

- 基本のブランチは `main`、target は `origin/main`。**Git の書込みは `but`**（raw Git の `add`・`commit`・`checkout`・`merge`・`rebase`・`push` で書き込まない。読取りは可）。変更は、専用の branch に `but commit -b <branch> -m <message> <ids…>`。`main` へ直接 commit しない。新しい branch は `but branch new <名前>`。
- 変更の確認：`but diff`・`but status`。ID は、直前の出力からそのまま写す。
- 同期：`but pull`。**PR を merge したら、毎回、すぐに同期する**（`but pull` → `but status`）。同期が済むまで、次の作業・PR を始めない。`gitbutler/workspace` は手で動かさない。
- PR：**変更ごとに作る**（`but pr new <branch> -F <message-file>`。push を含む。message-file は、リポジトリの外に書く）。説明に、変更の内容・確認した範囲・**確認していない範囲（人間の確認待ち）**を書く。target・head・差分を確かめてから、`gh pr merge <番号> --merge` で normal merge する。`but merge`・`but land` で PR を飛ばさない。admin・force・保護の迂回をしない。
- PR の流れの push と merge は、毎回の確認が要らない。公開範囲の変更・リリース・認証は、利用者の依頼があるときだけ。**秘密・個人の情報・録音データをコミットしない**。
- コミットの粒度：利用者に見える一つの変更（実装・文書）を、まとめて 1 commit。メッセージは、何を・なぜ変えたかを、1 行目に短く（`feat:`・`fix:`・`docs:`・`chore:`）。

## 依存の更新

依存を足す・更新するときは、**最終更新・リリースの頻度・ライセンス・大きさ**を確かめる（[AGENTS.md](../AGENTS.md#進め方)）。古い依存（例：`vosk-browser` 0.0.8）は、**バージョンを固定**して使う。モデル・wasm・ライセンスは、同梱して固定する。更新したら、①②の検証を通し、認識なら適合確認をやり直す。

## リリース

配信は GitHub Pages（[ADR-0029](decisions/0029-pages-from-local-build.md)）・PWA（[ADR-0030](decisions/0030-pwa-with-a-small-service-worker.md)）。タグ・版は、未決。公開・リリースは、利用者の依頼があるときだけ。
