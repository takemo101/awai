# ドキュメント案内

sound-adv の補助文書の入口。製品要件・受け入れ条件・対象外の唯一の正本は、ルートの [SPEC.md](../SPEC.md)（索引）と、その機能一覧から入る [機能の文書](features/)。`docs/` は、仕様を別管理する場所ではなく、構成の理解・開発手順・検証・書き方のために使う（機能の文書・状態・決定の記録は、SPEC.md の一部として `docs/` に置く）。

## 文書の役割

| 文書 | 答えること | 管理しないこと |
|---|---|---|
| [README](../README.md) | どんな作品か、いまどこまで進んでいるか | 詳細な要件・検証の記録 |
| [SPEC](../SPEC.md) | 何を満たすか・何を対象にしないか（位置づけ・用語・機能の一覧・非機能要件 N1〜N8・対象外・未決事項）。索引 | 機能の要件の本文・検証の成功証拠 |
| [機能の文書](features/)（`docs/features/<group>.md`） | 機能グループ別の要件の本文（`### F12 …` の F-ID の見出し。受け入れ条件）。入口は SPEC.md §3 の一覧 | 実装の状態・検証の成功証拠 |
| [実装の状態](status.md) | 行ごとの状態（未実装・スパイクのみ・実装済み・未確認・確認済み）と、確認した範囲・未確認の範囲（SPEC §6） | 新しい要件 |
| [決定の記録](decisions/README.md)（`docs/decisions/`） | 利用者の決定（日付つきの表：[user-decisions.md](decisions/user-decisions.md)＝SPEC §8）と、AI の設計の判断（ADR：`NNNN-<題>.md`。理由・採らなかった案） | 要件の本文・検証の記録 |
| [開発規約](../AGENTS.md) | どう調査・変更・検証・文書更新するか、守る不変条件 | 製品仕様の複製・作業履歴 |
| [開発手順](development.md) | 作り方（工程・マイルストーン・ゲート）・環境・検証の入口・シナリオの制作の流れ・ael の提案・mikan・GitButler | 追加の実施権限・Issue 状態の複製 |
| [構成説明](architecture.md) | パッケージの責務・状態の所有・時間と並行・信頼の境界・失敗の扱い。既知の負債 | 確定 API・検証の結果 |
| [コーディング指針](coding-guidelines.md) | 書き方の具体的な規則（境界・失敗・音と時間・画面・シナリオ・テスト） | 製品要件 |
| [参考にした設計原則と調査](references.md) | 参考にした出典・選んだ原則・持ち込まないもの・調べた外部の機能と確認の状況 | 製品要件・原則の全文 |
| [検証手順と記録](verification.md) | 条件をどう観測し、何をいつ確認したか、何が人間の確認待ちか | 新しい合格条件・未実施の成功 |

文書間で矛盾を見つけたら、派生文書を根拠に製品要件を変更しない。SPEC の該当節と利用者の判断を確認し、必要な修正を、関係する文書へ反映する。

## 読む順序

- **作品を知る**：README → SPEC の位置づけ・用語・機能の一覧・対象外 → 関係する[機能の文書](features/)。
- **作業を始める**：SPEC.md の関係する節と、機能の文書（F-ID の見出し）・[実装の状態](status.md)・SPEC §7（未決事項） → [開発規約](../AGENTS.md)・[開発手順](development.md) → [構成説明](architecture.md)の該当箇所 → [コーディング指針](coding-guidelines.md) → 実際のソース。
- **設計を判断する**：[参考にした設計原則と調査](references.md) → [構成説明](architecture.md) → [決定の記録](decisions/README.md)。
- **動作を確かめる**：機能の文書の受け入れ条件と [実装の状態](status.md) → [検証手順と記録](verification.md)。設計の説明だけで、動作確認を済ませない。
- **結果を判断する**：検証記録 → [実装の状態](status.md)。自動の観測・合成音の観測と、人間の確認を区別する。
- **なぜそうしたかを知る**：[利用者の決定](decisions/user-decisions.md) → その範囲の設計の判断（[ADR](decisions/README.md)）。

## 配置

```text
README.md              概要・状態・スパイクの結果
SPEC.md                製品要件の索引（位置づけ・用語・機能の一覧・非機能要件・対象外・未決事項）
AGENTS.md              開発規約・不変条件
docs/
  README.md            この索引
  development.md       作り方（工程・マイルストーン・ゲート）・環境・検証の入口・シナリオの制作の流れ・ael・mikan・GitButler
  architecture.md      パッケージの責務・状態の所有・時間と並行・信頼の境界・失敗・負債（計画とスパイクを区別して表示）
  coding-guidelines.md 書き方の規則
  references.md        参考にした出典・原則・持ち込まないもの・外部の機能の確認状況
  verification.md      検証の手順・記録・人間の確認待ち
  status.md            実装の状態（行ごとの状態・確認した範囲。SPEC §6）
  features/            機能の要件の本文（機能グループ別。F-ID の見出し）：voice・acoustics・narrative・onboarding・visuals・accessibility
  decisions/           決定の記録（SPEC §8）：README.md・user-decisions.md・`NNNN-<題>.md`（ADR）
spikes/
  recognition/         スパイクA：声コマンド認識（commands.json・eval/〔Python〕・web/〔Vite + TypeScript〕）
  acoustics/           スパイクB：叩き音の反響（src/core・src/web・test・tools）
  drama/               スパイクC：合成音声のドラマ（script〔ink〕・src〔役ごとのミキサー〕・tools・test）
  semantic/            スパイクD：選択肢の意味判定（MediaPipe Decision Maker・WebGPU・data・tools）
  tts/                 スパイクE：ブラウザ内の音声合成（chibi-tts・chibi-yomi。data・src/web・tools）
  visuals/             画面の効果の見本（GLSL。index.html のみ）
  stage/               スパイクF：ゲーム画面のデモ（配信者の物語の前半。台本を直接読む・GLSL・声・文字の段階）
tools/
  board/               物語・画面の案を、カードのフローとメモで考えるボード（いまは、画面イメージの見本 mock.html）
scenarios/
  streamer/            配信者の物語（最初のシナリオ）：分岐（flow.json）・台本・設計メモ・音楽の案。rikai から tools/export-rikai-story.ts で書き出した正本
packages/ apps/   （計画。M0 で作る。[開発手順](development.md#マイルストーン)・[構成説明](architecture.md#リポジトリの配置計画)）
```

`.mikan/`（Issue の作業状態。キー `SAD`。Git 対象外）がある。`.ael/`（ael の試用。いまは `packages/acoustics`・`packages/recognition`・`packages/recognition-engines`。`pnpm ael` で検査）もある（[開発手順](development.md#ael-コードに結びつく設計の仕様)）。**利用者のデータ（録音）・モデル・取得物は、git に入れない**（各 `.gitignore`）。

## 更新時の扱い

- 製品の意味・範囲を変えるときは、SPEC.md と機能の文書を正本とする。補助文書に同じ値を別管理せず、必要な節へ参照する。実装が進んだら、[実装の状態](status.md)（SPEC §6）の「状態」列を、同じ変更で更新する（SPEC.md の機能一覧の「状態」も合わせる）。**新しい追記の場所は、[AGENTS.md](../AGENTS.md#新しい追記の場所)**。
- 構成説明は、選択した境界と理由（計画・スパイク・実装を区別する）。検証記録は、実際の操作と観測。**説明・予定・結果を混ぜない。**
- 文書を追加・移動・削除したら、この索引と参照元を、同じ変更で更新する。見出しを変えたら、その見出しを参照するリンクも確認する。
- 未実施・失敗・限定的な成功を残す。後の修正や再試行は、別の記録として結び付け、過去の証拠を、全面的な成功へ書き換えない。
- 利用していないツールの操作手順や、架空のコマンドを案内しない。
