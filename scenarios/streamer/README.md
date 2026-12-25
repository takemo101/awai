# 配信者の物語（最初のシナリオ）

要件は [F30](../../docs/features/narrative.md#f30-配信者シナリオ約-15-分)。決めた経緯は [利用者の決定](../../docs/decisions/user-decisions.md)（2026-12-20）。

| ファイル | 内容 |
| --- | --- |
| [flow.json](flow.json) | 物語の分岐（カード 25 枚・線 32 本）。カードの `id` が、台本のファイル名と、のちの ink の節の名前の手がかり |
| [script/](script/) | カードごとの台本（役・セリフ・音の指定・選択肢）。**セリフは、仮（推敲の前）** |
| [stage.json](stage.json) | 遊べる範囲（開始と、含むカード）・カードごとの画面の場面・場面の環境音・旧名の仮の名前。**rikai の書き出しでは上書きされない**（手で直す） |
| [vocabulary.json](vocabulary.json) | 選択肢の言葉ごとの、声の認識の語彙。範囲の選択肢に語彙がなければ、読み込みで失敗する |
| [design-notes.md](design-notes.md) | 設定・役の割り当て・選択肢の言葉・変数・長さの見積もり・配慮・未決 |
| [music-plan.md](music-plan.md) | 音楽の置き場所の案（曲は、あとで足す。成功の結末に、エンディングテーマ） |
| [SOURCE.json](SOURCE.json) | 書き出した rikai の資料と、ページごとの版 |

## 書き出しと正本

検討は、rikai（`.rikai/streamer-story/`。Git の対象外）で行う。**リポジトリに残る正本は、ここ**。rikai で直したら、書き出し直す。

```bash
bun tools/export-rikai-story.ts streamer-story scenarios/streamer
```

ink（`story.ink`）への変換は、M1 で始める。変換のあとは、`story.ink` が物語の正本になり、台本の文書は、参考になる（役割は、そのとき決める）。

## 作り方の記録

- 設定は、利用者の案。分岐・台本は、AI（Claude）が書いた下書きを、別のモデル（GPT-6.3 Astra）にレビューさせて直した（2026-12-20）。**人間の編集者・脚本家による確認は、まだ**。
- **収録前に決めること**は [design-notes.md](design-notes.md)。声優（主人公の表情の録り分け）は、SPEC §7 #7。
- 長さは、台本の文字数からの見積もり（標準の経路で約 13.1 分）。**実測ではない**。
