# ADR-0027 案内の声は Gemini で収録して、git に入れる

- 日付：2026-12-27
- 種別：AI の設計の判断
- 関連の機能：[F27](../features/accessibility.md#f27-音声案内だけで操作が分かる)
- 決定の元：[利用者の決定](user-decisions.md)（2026-12-27。聞き比べの N3）

## 決めたこと

- 案内の 14 本は、Gemini TTS（声 Aoede・落ち着いた案内の指示）で作る。声と指示は `scenarios/streamer/voices.json` の `guide`。
- ほかの収録と同じ道具・置き場にする（`record-voices.ts` が `scenarios/streamer/voices/guide-*.mp3` を作り、`gen-guide.ts` が取り込む。[ADR-0019](0019-recorded-takes-for-acted-voices.md)）。
- `chibi-runtime` は、依存から外す。
- 結末の案内は「たどり着いた結末は、「…」です」にする（「…、でした」は、題によって不自然だった）。

## 理由

- 利用者が聞いて選んだ声。作るたびに少し変わるので、収録を git に入れて固定する。
- 文は端末の中で作るものではないが、送るのは固定の案内文だけで、利用者の声や選択は送らない（N1）。

## 採らなかった案

- **chibi-tts・Open JTalk・VOICEVOX Nemo**：利用者が聞き比べて選ばなかった（Nemo は、すでに使っているので候補から外す指定）。

## 見直す条件

文が、事前に数え上げられない値を持つとき。声を替えるとき（`voices.json` を変えて、録り直す）。
