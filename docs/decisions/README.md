# 決定の記録

[SPEC.md](../../SPEC.md) の §8「利用者の判断」の置き場。

- [利用者の決定](user-decisions.md)：日付つきの表（利用者の依頼・指摘・選択）。
- **ADR（設計の判断）**：AI の設計の判断（理由・採らなかった案・判断の範囲）。**1 判断 1 ファイル**（`NNNN-<題>.md`。番号は、足した順）。

## ADR の足し方

1. 次の番号で `docs/decisions/NNNN-<英小文字とハイフンの題>.md` を作る。先頭に、`# ADR-NNNN 題`・日付・種別・関連の機能（`docs/features/` の F-ID の見出しへのリンク）・決定の元（利用者の決定）を書く。本文には、**何を決めたか・理由・採らなかった案・見直す条件**を書く。
2. 下の一覧に、1 行足す。[利用者の決定](user-decisions.md) の表の、元になった行の右の列にも、結ぶ。
3. 後から覆す判断は、書き換えず、新しい ADR を足して、古い ADR の先頭に「→ NNNN で変更」と書く。

コードに結びつく境界・不変条件を、`.ael/` に書く場合は、その判断の理由と却下した案を `.ael/` の `Decision` に置く（二重に書かない）。この ADR には、**製品・技術選定・工程**に関わる判断を置く。

## 一覧

| ADR | 日付 | 題 | 関連の機能 |
| --- | --- | --- | --- |
| [0001](0001-command-recognizer.md) | 2026-12-13 | 認識エンジンを契約の後ろに置き、Vosk を固定して試作し、sherpa-onnx を並行して検証する | [F7](../features/voice.md#f7-認識エンジンを差し替えられる)・[F3](../features/voice.md#f3-認識できなければ聞き返す誤選択より棄却) |
| [0002](0002-own-geometric-acoustics.md) | 2026-12-13 | 音響は、自前の 2D 幾何音響で作る | [F8](../features/acoustics.md#f8-杖で叩いて反響を聞く)〜[F12](../features/acoustics.md#f12-叩いたらすぐ鳴る先読み) |
| [0003](0003-typescript-only.md) | 2026-12-13 | TypeScript だけで作る（Rust/WASM の共有コアを採らない） | — |
| [0004](0004-no-game-engine.md) | 2026-12-13 | ゲームエンジン・ゲームフレームワークを使わない | — |
| [0005](0005-visuals-ambience-by-default.md) | 2026-12-14 | 画面の演出は、既定では雰囲気だけにする | [F22](../features/visuals.md#f22-音に反応する雰囲気だけの演出)・[F23](../features/visuals.md#f23-ビジュアル補助任意) |
| [0006](0006-voice-roles-dry-assets-and-routes.md) | 2026-12-14 | 声は、ドライな音声と、役ごとの再生の経路で作る | [F16](../features/narrative.md#f16-ナレーションの音声)・[F17](../features/narrative.md#f17-音の優先順位とミキシング) |
| [0007](0007-spoken-choices-in-story.md) | 2026-12-14 | 選択肢は、物語の中の声が、位置つきで読み上げる | [F28](../features/voice.md#f28-選択肢を音だけで伝える) |
| [0008](0008-session-runtime-and-story-module.md) | 2026-12-25 | 進行は XState の 1 つの機械にまとめ、一時停止は深い履歴で表す。物語は、当面いまの形式のまま `story` の入口に隠す | [F13](../features/narrative.md#f13-シナリオを-ink-で書ける)・[F28](../features/voice.md#f28-選択肢を音だけで伝える)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0009](0009-scene-tone-drives-transitions.md) | 2026-12-26 | 場面の切り替えは、シナリオの「意味」から、画面が見せ方を決める | [F22](../features/visuals.md#f22-音に反応する雰囲気だけの演出)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0010](0010-local-sfx-generation.md) | 2026-12-26 | 効果音と環境音の候補は、端末内の生成モデルで作る | [F17](../features/narrative.md#f17-音の優先順位とミキシング)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0011](0011-stereo-sfx-with-stable-audio.md) | 2026-12-26 | 効果音と環境音の候補に、Stable Audio 3 Small-SFX（ステレオ）を使う（0010 を一部変更） | [F17](../features/narrative.md#f17-音の優先順位とミキシング)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0012](0012-sfx-engine-per-sound.md) | 2026-12-26 | 効果音のモデルは、音の性質で使い分け、音ごとに指定する（0011 を一部変更） | [F17](../features/narrative.md#f17-音の優先順位とミキシング)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0013](0013-sound-cues-as-data.md) | 2026-12-26 | 効果音と環境音は、sounds.json で、カードと台本の行に結ぶ | [F17](../features/narrative.md#f17-音の優先順位とミキシング)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0014](0014-music-single-channel.md) | 2026-12-26 | 曲は 1 本の経路で流し、場面の始まりと台本の行で替える | [F17](../features/narrative.md#f17-音の優先順位とミキシング)・[F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0015](0015-tab-skips-card.md) | 2026-12-27 | Tab は、いまのカードの残りを飛ばす。選択は飛ばさない | [F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0016](0016-split-by-reason-to-change.md) | 2026-12-27 | 大きくなったモジュールは、変わる理由で分け、共通の抽象は作らない | （構造のみ） |
| [0017](0017-limiter-without-makeup-gain.md) | 2026-12-27 | リミッターの自動の補償利得は、打ち消す | [F17](../features/narrative.md#f17-音の優先順位とミキシング) |
| [0018](0018-reading-overrides-for-tts.md) | 2026-12-27 | 読み上げの読みは、画面の文と分けて指定する | [F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0019](0019-recorded-takes-for-acted-voices.md) | 2026-12-27 | 演技のある声は有料の TTS で収録して、git に入れる | [F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0020](0020-voice-as-two-part-orb.md) | 2026-12-27 | 声は、二つの塊でできた球で見せる | [F22](../features/visuals.md#f22-音に反応する雰囲気だけの演出) |
| [0021](0021-local-voicevox-for-narration-and-comments.md) | 2026-12-27 | ナレーション・コメント・DM は端末内の VOICEVOX Nemo で収録し、コメントは声を混ぜて加工する | [F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0022](0022-effects-around-orb-and-comment-waves.md) | 2026-12-27 | 球の周りに場面の飾りを置き、コメントに波紋を付ける | [F22](../features/visuals.md#f22-音に反応する雰囲気だけの演出) |
| [0023](0023-title-screens-use-source-artwork.md) | 2026-12-27 | 最初と最後の画面は、原作の曲のサムネイルの絵を描き直して使う | [F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0024](0024-system-guide-voice-with-chibi-tts.md) | 2026-12-27 | 案内の声は、ブラウザ内の chibi-tts で読み上げる | [F27](../features/accessibility.md#f27-音声案内だけで操作が分かる) |
| [0025](0025-load-audio-per-scene-as-opus.md) | 2026-12-27 | 音は Opus で配り、場面ごとに読み込んで手放す | [F21](../features/onboarding.md#f21-初回のロードとキャッシュ) |
| [0026](0026-pregenerate-guide-and-slim-recognition-model.md) | 2026-12-27 | 案内の声は事前に作り、認識モデルは使わない部分を外して配る | [F21](../features/onboarding.md#f21-初回のロードとキャッシュ) |
| [0027](0027-recorded-gemini-guide-voice.md) | 2026-12-27 | 案内の声は Gemini で収録して、git に入れる | [F27](../features/accessibility.md#f27-音声案内だけで操作が分かる) |
| [0028](0028-autosave-by-scene.md) | 2026-12-27 | 続きは、場面の始まりの単位で、端末の中に残す | [F31](../features/onboarding.md#f31-途中から続ける設定を覚える) |
| [0029](0029-pages-from-local-build.md) | 2026-12-27 | GitHub Pages には、手元でビルドした配信物を置く | [F21](../features/onboarding.md#f21-初回のロードとキャッシュ) |
| [0030](0030-pwa-with-a-small-service-worker.md) | 2026-12-27 | PWA は、小さな Service Worker を自分で書く | [F32](../features/onboarding.md#f32-ホーム画面に追加して遊ぶ) |
| [0031](0031-layered-office-ambience.md) | 2026-12-28 | 会社の環境音は、部品を別々に作って重ねる | [F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
| [0032](0032-split-web-composition-by-change-reason.md) | 2026-12-28 | 画面の組み立てと CSS を、変わる理由で分ける | [F30](../features/narrative.md#f30-配信者シナリオ約-15-分) |
