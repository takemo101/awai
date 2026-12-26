# 参考にした設計原則と調査

どのツール・原則を参考にし、何を選ばなかったか。調べた外部の機能と、**確認の状況**。判断の記録は [決定の記録](decisions/README.md)。

## 出典と扱い

| 出典 | 借りたこと | 扱い |
|---|---|---|
| 企画書（最初のたたき台。リポジトリには置かない） | 構想・差別化・シナリオの骨子・技術の候補・リスクと未決事項 | 出発点。仕様ではない。要件は SPEC.md に書いたものだけ |
| rikai（同じ作者のリポジトリ） | 文書の構成（AGENTS・SPEC・features・status・verification・decisions）・開発の進め方（mikan・GitButler・独立レビュー）・「確認した範囲だけを書く」流儀 | このプロジェクトに合わせて作り直した。rikai 固有の不変条件は引き継いでいない |
| [ael](https://github.com/0xff-ai/ael) | コードに結びつく設計の仕様（境界・禁じる依存・却下した案）を、機械で検査する考え方 | 試用のみ（[検証記録](verification.md#ael-の試用)）。採用は SPEC §7 #15 |
| リアルサウンド 〜風のリグレット〜（WARP、1997） | 映像なしのサウンドドラマ。チャイムでの選択 | 着想元 |
| 音響の教科書的な方法 | 鏡像法（初期反射）・拡散雨つきレイトレーシング（Schröder）・Sabine/2D 拡散場の残響式・ITD（Woodworth の式） | 自前の音響の根拠（[ADR-0002](decisions/0002-own-geometric-acoustics.md)） |

## 選んだ原則

- **閉じた語彙の分類として扱う**：声は、場面ごとの 2〜4 個の選択肢の分類。自由な文の理解はしない。**誤選択より棄却**（聞き返しは安い。別の分岐に進むのは、取り返しがつかない）。
- **契約の後ろに実装を隠す**：認識エンジンは、`CommandRecognizer` の契約と、共通の適合確認で、差し替えられるようにする（[ADR-0001](decisions/0001-command-recognizer.md)）。保守の懸念・精度の差を、将来の入れ替えで吸収する。
- **物理的に説明できる性質で検証する**：音響は、理論値（2D 拡散場の残響・往復時間・時間差）に対して検査する。感覚で値を合わせない。
- **公平性を、構造で守る**：画面の演出は、ゲームの情報を読まない・描かない。必要な情報は、すべて音にある（[ADR-0005](decisions/0005-visuals-ambience-by-default.md)）。
- **縦切りを先に、スパイクは使い捨て**：問いに答えるための試作と、製品のコードを分ける（[開発手順](development.md#作り方工程)）。
- **内容も検査する**：シナリオの語彙・分岐・音声の ID・マップは、ビルドで検査する。
- **確認を、3 段階に分けて書く**：自動・ブラウザの自動操作・人間。AI は、人間の確認を合格にしない。
- **状態の所有者は 1 か所**・**依存は一方向**（[構成説明](architecture.md)）。

## 持ち込まないもの

| もの | 理由 |
|---|---|
| ゲームエンジン／フレームワーク（Phaser・Babylon.js・PixiJS・Excalibur・Godot 等） | 映像が主役ではない。音は自前の空間音響が中心。DOM で操作 UI を作るほうが、アクセシビリティに有利（[ADR-0004](decisions/0004-no-game-engine.md)） |
| Rust/WASM の共有コア | 重い処理（音響・マイク・認識）は、プラットフォーム固有で、共有できるのは進行ロジックだけ。2 言語の境界の負担が大きい（[ADR-0003](decisions/0003-typescript-only.md)） |
| 自由発話の認識（Whisper・Qwen3-ASR など）を、主役にする | 短い語が別語に化ける・遅い・重い。閉じた語彙の分類には向かない |
| クラウドへ音声を送る認識（Web Speech API の既定動作など） | N1（音声を端末の外へ出さない） |
| 常時のリスニング | 誤爆・回り込み。窓（F1）で受け付ける |
| Howler.js | 最終更新が 2023 年。HRTF・畳み込みを扱えない |
| Tone.js（現時点では） | 保守は活発だが、主眼は楽曲のスケジューリング・合成。自前の畳み込み・ワークレットを中心にするため、素の Web Audio に薄いミキサーを載せる |
| `steamworks.js`（Steam 版を作るときまで） | 最終更新 2024-08。Steam 版の段階で、再評価する |
| Yarn Spinner | ブラウザの実行系が公式でない（ink + inkjs を選ぶ） |

## 調べた外部の機能（確認の状況）

**確認の状況**：**実測**＝このリポジトリで動かして観測した（[検証記録](verification.md)）／**npm**＝npm レジストリの最終更新日（2026-12-13 に取得）／**検索の要約**＝検索の合成された回答のみ。一次情報を読んでいない／**未確認**。検索の要約は、採用の判断の前に、一次情報で確かめる。

### 声の認識

| 項目 | 内容 | 確認の状況 |
|---|---|---|
| Vosk のグラマー（`vosk-model-small-ja-0.22`） | 場面の語を許可フレーズとして渡し、`[unk]` を併記すると、合成音で正解 96.8%・誤選択 0% | 実測（合成音） |
| `vosk-browser` | 0.0.8。最終公開 **2022-12-25**。Apache-2.0 | npm・実測（動作） |
| Vosk のモデルの学習データ | 公称 Apache 2.0。評価に CSJ が出るが、学習への使用は不明 | 検索の要約。法務の確認は保留 |
| sherpa-onnx（wasm 2.0.4）・SenseVoice small int8 | 約 240MB。自由文。合成音で正解 86.9%・誤選択 0%。遅延 p50 315ms（メインスレッド） | 実測（合成音） |
| sherpa-onnx + ReazonSpeech + hotwords | 合成音で正解 84.6〜86.9%。スコアを上げても頭打ち | 実測（合成音） |
| whisper.cpp small | 自由文 41%（n=39）・GBNF 文法つき 79.5% だが、独り言の誤受理 36.7% | 実測（合成音・少数） |
| Whisper base（transformers.js・wasm） | 合成音で 19/30、p50 1.78 秒 | 実測（合成音） |
| SenseVoice のライセンス | FunASR のモデルライセンス。商用可・出典の表示とモデル名の明記が条件、とメンテナが回答 | 検索の要約 |
| Qwen3-ASR（0.6B・1.7B） | 日本語対応・Apache-2.0。ブラウザ向けは、コミュニティの ONNX 出力（WebGPU）。重い | 検索の要約・**未実測** |
| Moonshine（日本語） | Tiny/Small のストリーミング版は MIT。古い非ストリーミング版は非商用ライセンス。幻聴しやすいと注意書き | 検索の要約・**未実測** |
| Picovoice Rhino | 日本語・WASM 対応。商用は営業への見積もりが必要 | 検索の要約・**未実測** |

### 音響

| 項目 | 内容 | 確認の状況 |
|---|---|---|
| 自前の 2D 幾何音響 | 鏡像法 + 拡散雨つきレイ。2D 理論残響と ±1%・叩き IR 100〜180ms（先読みで体感 30ms 前後） | 実測（客観指標） |
| Resonance Audio | 直方体の部屋と素材のモデル。自由形状は扱えない | 企画書・私の知識。一次情報は**未確認** |
| Steam Audio の WASM | 公式の WASM 版はない（と認識している） | **未確認** |
| `getOutputTimestamp()` | 音の出力時刻と `performance.now()` の対応。演出の同期に使う。`outputLatency` を二重に足さない | 検索の要約 |
| AudioWorklet | Safari 14.1 以降で対応。Baseline | 検索の要約 |
| WebCodecs `AudioEncoder`/`AudioDecoder` | Safari 26 で追加。Baseline ではない | 検索の要約 |

### 画面・演出・フレームワーク

| 項目 | 内容 | 確認の状況 |
|---|---|---|
| ゲームフレームワークの現状 | Phaser 4（2026-04）・Babylon.js 9・PixiJS 8・Three.js 0.187・Excalibur 1.0。いずれも更新は活発 | npm・検索の要約 |
| Svelte 5.61・React 19.3・Solid 2.0・Vue 3.5 | いずれも更新は活発。Svelte 5 を選ぶ（決定。理由：副作用の扱い・a11y の検査・小さな UI） | npm |
| TypeScript 7.0・Vite 8.4・Vitest 5.1・Playwright 1.66・Biome 2.6・pnpm 12 | 最新（2026-12-13） | npm |
| WebGPU | Chrome・Safari 26 は対応。Firefox は Windows と Apple Silicon の Mac。**Baseline ではない**。Three.js の `WebGPURenderer` は、WebGL2 に自動で戻れるが、実験的 | 検索の要約 |
| chibi-tts・chibi-yomi（`chibi-runtime` 0.2.0。simulacra-inc） | ブラウザの wasm で動く日本語 TTS（int4 3.1MB）と、読み・アクセントの推定（6.8MB）。Apache-2.0（コード・重み）。公開は 2026-12-19（記事）・npm は 2026-12-20 更新。声は 2 つ（yamato・mio）で、落ち着いた読み上げだけ（感情・クローンは、別の irodori-cpu：未確認）。`base` で自前のサーバーから配れ、SHA-256 を照合する | 実測（スパイク E）・記事・npm。**irodori-cpu・Irodori-TTS のライセンスは未確認** |
| `@ricky0123/vad-web`（Silero VAD） | 0.0.31。最終更新 2026-09 | npm・**未実測** |
| ink + `inkjs` 2.4 | 最終更新 2026-02。コミュニティ保守で、公式の ink に遅れることがある | npm・検索の要約 |
| XState 5.33 | 最終更新 2026-12 | npm |

### 配布（Steam 版・後続）

| 項目 | 内容 | 確認の状況 |
|---|---|---|
| Electron 45 + `steamworks.js` | JS から Steamworks を使う直接の経路。`steamworks.js` は 0.4.0（2024-08）で更新が止まっている。Node 統合・コンテキスト分離の設定に注意 | npm・検索の要約 |
| Tauri 2.13 | 小さいが、Linux（SteamOS）の WebView が環境依存。Steamworks は Rust で橋渡し | npm・検索の要約 |
| Steam Deck | Proton・ネイティブのどちらでも。操作・入力・性能の確認が要る | 検索の要約・**未確認** |

### 開発の道具

| 項目 | 内容 | 確認の状況 |
|---|---|---|
| Stable Audio 3 Small-SFX（公式の MLX 版） | テキストから 44.1kHz ステレオの効果音。Stability AI Community License（商用は登録が必要）。効果音の候補の生成の既定（[ADR-0011](decisions/0011-stereo-sfx-with-stable-audio.md)） | 端末内で生成できることを確認（[検証記録](verification.md)）。音の良し悪しは、人間の確認待ち |
| MOSS-SoundEffect v2.0（MLX 版） | テキストから 48kHz の効果音（最長 30 秒）。Apache-2.0。効果音の候補の生成に使う（[ADR-0010](decisions/0010-local-sfx-generation.md)） | 端末内で生成できることを確認（[検証記録](verification.md)）。音の良し悪しは、人間の確認待ち |
| ael 0.2.0 | TypeScript の境界の違反を検出し、判断と却下した案を出した。`.svelte`・`.ink` は解析されない | 試用（[検証記録](verification.md#ael-の試用)） |
