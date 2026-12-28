# 構成説明

ファイルとパッケージの責務・状態の所有・時間と並行・信頼の境界・失敗の扱い。**選択した境界と、その理由**を書く。要件は [SPEC.md](../SPEC.md)、確認の結果は [検証記録](verification.md)。

**表示の約束**：**（計画）**＝まだコードがない設計。**（スパイク）**＝`spikes/` に、使い捨てのコードがある（移す先を示す）。何も付けないもの＝いま動いている。**計画を、実装済みのように書かない**。

## 全体

**ゲームエンジンは使わない**（[ADR-0004](decisions/0004-no-game-engine.md)）。役割ごとに、小さなパッケージを分け、**UI 以外を、画面ライブラリに依存させない**（[ADR-0003](decisions/0003-typescript-only.md)）。

```mermaid
flowchart TD
  web["apps/web<br/>Svelte 5・画面・準備・設定・組み立て"] --> runtime
  web --> audio["packages/audio<br/>Web Audio・ミキサー・マイク入力"]
  web --> story["packages/story<br/>物語の読み込み・分岐（DOM 非依存）"]
  web --> visuals["packages/visuals<br/>WebGL2 の雰囲気の演出"]
  web --> engines["packages/recognition-engines<br/>Vosk・sherpa・発声の検出"]
  runtime["packages/runtime<br/>XState：セッションの統括・声の窓"] --> story
  runtime --> engines
  runtime --> recognition["packages/recognition<br/>契約・照合・適合確認（DOM 非依存）"]
  runtime -. 型だけ .-> audio
  engines --> recognition
  audio -. 計画 .-> acoustics["packages/acoustics<br/>2D 幾何音響（DOM 非依存）"]
  tools["tools/<br/>声の生成・素材のリンク・書き出し・配信"] --> story
  tools -. 案内の文だけ .-> web
  scenarios["scenarios/<名前>/<br/>分岐・台本・語彙・場面の見た目"] -. データ .-> web
```

**依存は一方向**：矢印の向きだけに `import` できる。逆向き・循環をさせない。`visuals` は、どのパッケージにも依存しない（描くための信号は、呼び出し側が関数で渡す）。`runtime` は、音・声の窓を **ポート**（`AudioPort`・`VoicePort`）で受けるので、テストはブラウザなしで動く。`packages/` は、`apps/`・`spikes/` に依存しない。

## パッケージの責務

| パッケージ | 責務 | 持たないもの | 状態 |
|---|---|---|---|
| `packages/acoustics` | 2D の壁・素材から、叩き音・足音の到来列と 2ch の IR を作る。残響などの指標。決定的（シード指定） | DOM・Web Audio・UI・ワーカーの配線 | 実装済み（M0：SAD-002）。配信者の物語では、まだ使っていない（SPEC §7 #21） |
| `packages/recognition` | `CommandRecognizer` の契約・照合（`matchOption`）・`fromTranscriber`・適合確認（`runConformance`） | 各エンジンの実装・ゲームの進行・UI | 実装済み（M0：SAD-003） |
| `packages/recognition-engines` | `CommandRecognizer` の実装（Vosk・sherpa-onnx）・発声の検出（`UtteranceDetector`）・16kHz へのリサンプル・`createRecognizer`。**エンジンのライブラリを import してよい唯一の場所** | ゲームの進行・UI・契約の定義・マイクの取り込み | 実装済み（M0：SAD-006） |
| `packages/story` | `loadStory`：分岐・台本（Markdown）・語彙・場面の見た目・音の指定（`sounds.json`）を読み込みの境界で一度だけ検査し（`stage.json`・`vocabulary.json`・`sounds.json` は、知らないキーで止める。`flow.json` は書き出しの余分なキーを読み飛ばす）、カードごとの台詞・選択肢・次のカード・結末かどうか・声と音の id を返す | 音を鳴らすこと・時間・UI・DOM | 実装済み。ink（F13）への差し替えは、この入口の中で行う（[ADR-0008](decisions/0008-session-runtime-and-story-module.md)） |
| `packages/audio` | `createMixer`（出力・解析・ダッキングと組み立て。声の経路〔`voices`〕・案内の声〔`announcer`〕・環境音〔`ambience`〕・曲〔`music`〕・効果音〔`cue`〕・合図の音〔`earcons`〕・素材の読み込み〔`samples`〕・取得とデコード〔`decode`〕・出力のリミッター〔`limiter`〕に分ける）・`openMic`・`clipSource`（試験用）・音量の既定値と上限（`volume`） | 物語・選択の判断・役の知識（経路の表は呼び出し側が渡す） | 実装済み。IR の畳み込みと先読みは、計画 |
| `packages/runtime` | `createSession`：場面の切り替え・台詞・選択肢の読み上げ・声の窓・読み直し・一時停止・飛ばす（XState。骨格〔`machine`〕・型と文脈〔`model`〕・ポートの呼び出しと共通の動作〔`setup`〕・台詞の列〔`lines`〕・選択と声の窓〔`choice`〕）。`createVoice`・`calibrate`。**時間の調停役** | 描画・DOM・エンジンの読み込み | 実装済み（[ADR-0008](decisions/0008-session-runtime-and-story-module.md)） |
| `packages/visuals` | `mount(canvas, signals, options)`：音の信号を受けて描く。組み立てと rAF（`visual`）・時間で変わる状態（`timeline`。DOM・GL なし）・描画（`renderer`・`gl`・`shaders/`）・場面の見た目の表（`look`）。切り替えの見せ方（前後の `tone` から選ぶ：[ADR-0009](decisions/0009-scene-tone-drives-transitions.md)）。光の変化の上限（N4） | ゲームの状態・判断・DOM の操作 UI | 実装済み |
| `apps/web` | 画面（Svelte 5）：準備・ゲーム画面・設定・終了。案内の声（`guide`：画面の状態から読むものを決め、事前に作った声を鳴らす）。音・認識・物語・進行の**組み立て**（`controller.svelte.ts`）。準備の画面の状態（`setup/setup-state.svelte.ts`）・ゲーム画面の状態（`game/stage-state.svelte.ts`）・演出の接続と信号（`visual-host.svelte.ts`）・画面の決め方（`screen.ts`）・声の一式の持ち主（`voice-access`）・キーの扱い（`game/keys`）・場面の素材の読み込み（`assets`）・保存（`save`）・認識モデルの保存（`model-cache`）・Service Worker（`public/sw.js`）・画面ごとの CSS（`styles/`）。開発用の収録ページ（`rec.html`・`recorder/`）と、収録の受け口（`dev/rec-endpoint`） | 進行・認識・照合の判断 | 実装済み（配信者の物語の 4 つの結末まで） |
| `scenarios/<名前>/` | 分岐（`flow.json`）・台本（`script/*.md`）・語彙（`vocabulary.json`）・場面の見た目・意味（`tone`）と範囲（`stage.json`）・効果音・曲と音量（`sounds.json`） | コード | 配信者の物語 |
| `tools/` | 声の生成と収録（`gen-voices.ts`・`record-voices.ts`・`gen-guide.ts`。共通の指定と収録の管理は `voice-config`・`takes`）・聞き比べのページ（`voice-page`）・効果音と曲の生成・配置（`sfx/generate.py`・`setup-sfx.ts`・`setup-bgm.ts`）・素材の用意（`setup-web-assets.sh`・`slim-vosk.sh`）・rikai からの書き出し（`export-rikai-story.ts`）・配信（`deploy-pages.sh`） | 実行時の処理 | シナリオの検査の入口（`scenario:check`）は、計画（いまは `loadStory` のテスト） |

### リポジトリの配置

```text
packages/{acoustics,recognition,recognition-engines,story,audio,runtime,visuals}/
apps/web/
scenarios/streamer/
tools/
spikes/            使い捨ての検証。packages・apps から import しない
docs/
```

コードに結びつく境界（禁じる依存・不変条件・設計の判断）は、[`.ael/system.k`](../.ael/system.k)（`ael map`・`ael contract <ファイル>`）。ここには、構造の概観だけを書く（[開発手順](development.md#ael-コードに結びつく設計の仕様)）。

## 状態の所有

**状態の所有者は 1 か所**。ほかは、読み取りか、問い合わせで使う。

| 状態 | 所有者 | 備考 |
|---|---|---|
| セッションの段階（場面・台詞・選択肢・聞き取り・一時停止・終わり） | `runtime`（XState のアクター） | 画面は `SessionView` を購読して描く。画面が段階を書き換えない |
| 選んだ言葉の履歴 | `runtime`（台詞の条件は `story` が判定） | 場面ごとに、`apps/web` の `save` が保存する（[ADR-0028](decisions/0028-autosave-by-scene.md)） |
| `AudioContext`・音声ノード | `audio` の `Mixer`（作る側は `apps/web` の controller） | 画面の部品は作らない。`runtime` は `AudioPort` で鳴らすだけ |
| `MediaStream`・認識エンジン | `apps/web` の `voice-access`（同時に開くのは 1 つ。閉じるまで持つ。認識モデルは、ページで 1 回だけ読み込む）。取り込みの作成と停止は `audio` の `openMic` | `runtime` は `VoicePort` を通して、窓の間だけ聞く |
| IR の先読みキャッシュ | `audio`（計画） | |
| 語彙・場面の見た目 | `scenarios/<名前>/`（データ） | `loadStory` で一度だけ検査 |
| 演出に渡す信号 | `apps/web` が `audio` と声の大きさから作り、`visuals` に渡す（読み取り専用） | |
| 画面の状態（準備の手順・文字の段階・音量・字幕・浮かぶコメント） | `apps/web`（Svelte の `$state`） | 文字の段階と音量は `save` が覚える。いまの画面は、準備と `SessionView` から導く（別に持たない） |

## 時間と並行

- **待ち時間は `runtime` の XState の時計**（場面の切り替え・台詞の間・読み直し）。テストは仮想の時計で進める。音の予約（`AudioContext` の時間）ではない。
- **一時停止は状態の出入りで表す**：再生・声の窓は「呼び出し」なので、状態を出ると止まり、深い履歴で戻ると最初から起こし直す（[ADR-0008](decisions/0008-session-runtime-and-story-module.md)）。
- **スレッド**：音声処理（`AudioWorklet`・ブラウザの音声スレッド）・**ワーカー**（IR 生成〔`acoustics`・計画〕・認識〔`recognition-engines`〕）・メイン（画面・`runtime`）。**メインスレッドで、重い処理をしない**（目標：50ms 以上塞がない。N6）。
- **スパイクで見えた注意**：sherpa-onnx の wasm は、公式のバンドルのままだと、**メインスレッドで認識する**（認識に約 0.3 秒）。製品では、ワーカーに出す。Vosk（`vosk-browser`）は、内部でワーカーを使っている。
- **時刻の基準は `AudioContext` の時間**（`currentTime`・`getOutputTimestamp()`）。`requestAnimationFrame` の時刻と混ぜるときは、出力の時刻に変換する（演出の同期。Bluetooth の遅延は、補正の設定値を持つ）。
- **非同期の結果は、世代で捨てる**：ワーカーへの要求に ID を付け、姿勢が変わったら、古い結果を使わない。認識の結果も、窓の世代と一致するものだけを使う。
- **音声処理の内側では、確保・ログをしない**。パラメータの変更は、`setTargetAtTime`・ランプで、クリックノイズを避ける。
- 認識は、**窓の間だけ**走らせる（常時リスニングをしない。F1）。

## 信頼の境界

| 入口 | 信頼 | 扱い |
|---|---|---|
| マイクの音声 | 非信頼（かつ私的）な入力 | **端末の外へ出さない**（N1）。メモリ上でだけ使い、保存しない。計測の書き出しは、利用者が押したときだけ |
| 認識の出力（テキスト） | 非信頼 | **場面の選択肢の ID に照合**して、それ以外は棄却。HTML・`eval`・URL に使わない |
| シナリオ（分岐・台本・語彙・音の指定。**計画**：ink・マニフェスト・マップ） | 自分のデータ（テストと起動時に `loadStory` が検査。ビルドでの検査は**計画**） | 読み込みの境界で、形を一度だけ検査。内側で再検査しない |
| モデル・wasm | 同梱した固定の資産 | 実行時に外部から取らない。ライセンスの表示は `public/licenses.txt`。モデルのハッシュつきのファイル名は**計画** |
| 保存データ（`localStorage`：進行と設定） | 利用者の環境 | 形の版を持つ。読めない・古い形は、捨てるか移行して、**壊れたまま続けない** |
| 外部への通信 | 禁止 | 静的な資産の取得だけ。解析・計測・フォントの CDN などを足さない |

Web Speech API は、既定でクラウドに音声を送りうるので、**ゲームの経路に入れない**（計測ハーネスの比較用だけ）。

## 失敗の扱い

| 失敗 | 扱い |
|---|---|
| 認識が、選択肢に当てはまらない | **棄却**して、短い低い音と聞き取った文を出す（窓は開いたまま）。物語の中の言い回しでの聞き返し（F3）と、続くときのキー・タップの案内（F6）は**計画** |
| 発声がない（窓の時間切れ。**計画**：いまは読み直すだけ） | 認識失敗とは別の状態（F5）。シナリオが指定した分岐 |
| マイクの許可の拒否・マイクなし | 代替入力で続ける（F20）。行き止まりにしない。**遊んでいる途中で切れたときの検知は、計画** |
| `AudioContext` が止まっている（自動再生の制限・スリープ） | 利用者の操作と、画面に戻ったときに `resume` する。開始の操作を促す表示と、窓の状態の整えは**計画** |
| IR の生成が間に合わない（**計画**） | 乾いた叩き音だけを鳴らし、遅れて反響を出す。古い IR を、別の位置で使わない |
| ワーカー・モデルの読み込みの失敗 | 何が失敗したかを、画面で知らせる（音で知らせるのは**計画**）。声が使えなくても遊べる |
| シナリオのデータの不整合 | **テストと起動時に落とす**（握り潰さない）。ビルドで落とすのは**計画** |

**別の選択肢への誤確定は、棄却より悪い**ので、迷ったら棄却する。失敗を、成功に見える代用品に置き換えない。

## 既知の構造上の負債・リスク

- 台詞と台詞の間は、`setTimeout`（XState の時計）で数える。音楽を重ねて拍を合わせる段階では、`AudioContext` の時間で予約する必要がある。
- Vosk のモデルは、`spikes/recognition` の取得物から使わない部分を外したものを、`apps/web/public/models` に置いて配る（`tools/slim-vosk.sh`。[ADR-0026](decisions/0026-pregenerate-guide-and-slim-recognition-model.md)）。
- `vosk-browser`（0.0.8）は、2022 年以降、ほぼ更新がない。**固定して同梱する**前提で使う。モデルの学習データの出所は未確認（法務の確認は、利用者の判断で保留）。移行先の候補は sherpa-onnx（[ADR-0001](decisions/0001-command-recognizer.md)）。
- 発声検出は、**単純なエネルギー判定**（`UtteranceDetector`）。咳・息・環境音への誤反応、語頭の欠けは、未検証。Silero VAD などへ置き換える（計画）。
- 定位は ITD+ILD の簡易モデルで、**前後を区別できない**。
- 認識は、発声終了後に**バッチで**投入している。ストリーミングにすると、遅延を縮められる見込みだが、未検証。
- 実マイクの経路は、テストダブルでしか動かしていない。
- 音響は、2D の平面図だけ（壁を挟んだ遮蔽・動く音源・水面は、扱っていない）。
- 素材の差（石と岩）が小さい。
