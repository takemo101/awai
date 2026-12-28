# 配信者の物語（最初のシナリオ）

要件は [F30](../../docs/features/narrative.md#f30-配信者シナリオ約-15-分)。決めた経緯は [利用者の決定](../../docs/decisions/user-decisions.md)（2026-12-20）。

| ファイル | 内容 |
| --- | --- |
| [flow.json](flow.json) | 物語の分岐（カード 25 枚・線 32 本）。カードの `id` が、台本のファイル名と、のちの ink の節の名前の手がかり |
| [script/](script/) | カードごとの台本（役・セリフ・音の指定・選択肢）。**セリフは、仮（推敲の前）** |
| [stage.json](stage.json) | 遊べる範囲（開始と、含むカード）・カードごとの画面の場面と意味（`tone`：`memory`＝記憶・`dawn`＝朝。切り替えの見せ方が変わる。なくてよい）・確認を挟む選択肢（`confirm`）と確認の文（`confirmPrompt`）・旧名の仮の名前。**rikai の書き出しでは上書きされない**（手で直す） |
| [vocabulary.json](vocabulary.json) | 選択肢の言葉ごとの、声の認識の語彙。範囲の選択肢に語彙がなければ、読み込みで失敗する |
| [design-notes.md](design-notes.md) | 設定・役の割り当て・選択肢の言葉・変数・長さの見積もり・配慮・未決 |
| [music-plan.md](music-plan.md) | 音楽の置き場所の案（曲ができる前に書いた、場面ごとの役割） |
| [bgm.md](bgm.md) | 用意する曲（BGM・エンディングテーマ）の指定 |
| [sound-list.md](sound-list.md) | 必要な音の一覧（曲・環境音・効果音・加工と、用意の仕方・優先） |
| [readings.json](readings.json) | 読み上げの読みの指定（台本の表記 → 合成に渡す書き方。画面の文は変えない） |
| [voices.json](voices.json)・`voices/` | 本番の声の指定（役ごとの声・演技の指定）と、収録した声（[ADR-0019](../../docs/decisions/0019-recorded-takes-for-acted-voices.md)・[ADR-0021](../../docs/decisions/0021-local-voicevox-for-narration-and-comments.md)） |
| [sounds.json](sounds.json) | カードごとの環境音・始まりの音・台本の「（音）」の行の音と、曲（始まり・台本の行で替える）と、音量（[ADR-0013](../../docs/decisions/0013-sound-cues-as-data.md)・[ADR-0014](../../docs/decisions/0014-music-single-channel.md)）。**rikai の書き出しでは上書きされない**。行の文が台本と合わないと、読み込みで止まる |
| [echoes.json](echoes.json) | 響きを焼き込む台詞の指定（`tools/gen-voices.ts` が使う） |
| [sfx.json](sfx.json) | 効果音・環境音を生成する指定（`tools/sfx/generate.py`）と、ゲームで使う候補（`pick`） |
| [SOURCE.json](SOURCE.json) | 書き出した rikai の資料と、ページごとの版 |

## 台本の条件の書き方

それまでの選択で変わる台詞は、`[カード=選択肢]` を付ける。節の見出し（`## 「伝える」 [climax=伝える]`）か、行の頭（`- [recall=思い出す] **ほし**：「…」`）に書く。両方あるとき・カンマで並べたときは「かつ」。条件のない見出しで、節の条件は解ける。

同じ言葉の選択肢は複数のカードにある（休む・認める・終了）ので、言葉だけの条件は読み込みで失敗する。存在しないカードや選択肢を指す条件も、失敗する。

## 書き出しと正本

検討は、rikai（`.rikai/streamer-story/`。Git の対象外）で行う。**リポジトリに残る正本は、ここ**。rikai で直したら、書き出し直す。

```bash
bun tools/export-rikai-story.ts streamer-story scenarios/streamer
```

ink（`story.ink`）への変換は、M1 で始める。変換のあとは、`story.ink` が物語の正本になり、台本の文書は、参考になる（役割は、そのとき決める）。

## 作り方の記録

- 設定は、利用者の案。分岐・台本は、AI（Claude）が書いた下書きを、別のモデル（GPT-6.3 Astra）にレビューさせて直した（2026-12-20）。**人間の編集者・脚本家による確認は、まだ**。
- **収録前に決めること**は [design-notes.md](design-notes.md)。声優（主人公の表情の録り分け）は、SPEC §7 #7。
- 長さ：合成音声（`say`）の長さに、間と、答えるまでの 2.5 秒を仮定して足すと、78 経路で 9.3〜17.4 分、標準の経路（記憶を聞く→話す→伝える）で約 16.0 分（2026-12-25）。**通しで遊んだ実測ではなく**、本番の声では変わる。[design-notes.md](design-notes.md) の表は、台本の文字数からの以前の見積もり。
