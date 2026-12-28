# @sound-adv/recognition-engines

声のコマンド認識の**実装**（Vosk・sherpa-onnx）・発声の検出・16kHz へのリサンプル・`createRecognizer`。契約・照合・適合確認の道具は [`@sound-adv/recognition`](../recognition)。ゲームは、`createRecognizer` の戻り値（`CommandRecognizer`）だけを見る（[F7](../../docs/features/voice.md#f7-認識エンジンを差し替えられる)・[ADR-0001](../../docs/decisions/0001-command-recognizer.md)）。

```ts
import { createRecognizer, UtteranceDetector, resampleTo16k } from "@sound-adv/recognition-engines";

const recognizer = createRecognizer({ kind: "vosk", modelUrl: "/models/vosk-model-small-ja-0.22-grammar.tar.gz" });
// sherpa-onnx に切り替えるときは { kind: "sherpa", baseUrl: "/sherpa/" }
await recognizer.load(console.log);
const { choice } = await recognizer.recognize(pcm16k, options); // options 以外は選ばない。迷えば null（棄却）
```

| kind     | 方式                                                                                    | 配布物（git に入れない）                                              |
| -------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `vosk`   | 場面の選択肢だけを、閉じたグラマー（+ `[unk]`）としてデコーダに渡す                     | `vosk-model-small-ja-0.22.tar.gz`（約 50MB）                          |
| `sherpa` | SenseVoice small（int8）で書き起こし、`matchOption` で選択肢に照合（`fromTranscriber`） | sherpa-onnx wasm 2.0.4 の `vad-asr-sense-voice-int8` 一式（約 240MB） |

- `UtteranceDetector`：フレーム（Float32）を順に渡すと、発声 1 つを区切って返す（エネルギー判定。DOM 非依存で、Node のテストがある）。マイクの取り込みは、持たない（`audio` の持ち分）。
- Whisper は、移していない（閉じた語彙に不向き：スパイク A）。

## 配布物の取得とライセンス

モデル・wasm は、**git に入れない**。取得：

```sh
curl -LO https://alphacephei.com/vosk/models/vosk-model-small-ja-0.22.zip
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad.tar.bz2
```

| 配布物                                   | ライセンス                                                                                      | 確認の状況                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `vosk-browser` 0.0.8（npm。固定）        | Apache-2.0                                                                                      | `package.json` の `license` を確認した                             |
| Vosk のモデル `vosk-model-small-ja-0.22` | Apache-2.0（配布元の表記）                                                                      | 配布元の表記を、**この作業では、再確認していない**                 |
| sherpa-onnx（wasm）                      | Apache-2.0（配布元の表記）                                                                      | 同上。再確認していない                                             |
| SenseVoice small のモデル                | FunASR のモデルライセンス（出典・モデル名の明記が条件。[references](../../docs/references.md)） | 検索の要約。**原文は、未確認**。製品に同梱する前に、原文で確かめる |

製品に同梱するときの表示（ライセンスの文面・出典）は、`apps/web/public/licenses.txt`。ゲームに配るのは Vosk だけで、モデルは使わない部分を外して置く（約 33MB。`tools/slim-vosk.sh`）。

## ブラウザでの適合確認（`harness/`）

```sh
./harness/setup.sh                                      # スパイク A の置き場から、wasm・合成クリップを harness/assets/ へリンクし、配るのと同じモデルを作る
pnpm --filter @sound-adv/recognition-engines harness    # http://127.0.0.1:5177/?engines=vosk,sherpa&voices=v0,v2,v6&rates=r200
```

タイトルが `DONE` になると、結果が `harness/out/conformance.json` に保存される。クリップは、スパイク A の `eval/gen_clips.sh`（macOS の `say`）で作る（git 管理外）。
