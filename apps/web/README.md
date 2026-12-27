# apps/web — ゲーム本体

配信者の物語（開始〜4 つの結末）を、画面・声・声での選択で遊ぶ。構成は [構成説明](../../docs/architecture.md)。

## 動かす

```bash
uv run tools/sfx/generate.py scenarios/streamer/sfx.json   # 効果音・環境音を端末内で作る（初回はモデル約 10GB。tools/sfx/out/）
bun tools/gen-voices.ts        # 台詞の声を置く（apps/web/public/voices/。git に入れない。音を置く道具は ffmpeg が要る）。収録した声は取り込み、ほかは macOS の say。読みの確認は /voices/index.html
./tools/setup-web-assets.sh    # Vosk のモデル（spikes/recognition で取得したものから、使わない部分を外す）と、案内の声（収録から）・効果音・曲を置く（曲は、ルートの zip から）
pnpm --filter @sound-adv/web dev   # http://127.0.0.1:5180/
```

本番の声は収録して [`scenarios/streamer/voices/`](../../scenarios/streamer/voices/) に置いてある。演技のある役（主人公・上司・同僚・事務所）は ElevenLabs（有料。鍵は `~/.config/elevenlabs/elevenlabs.key`）、ナレーション・コメント・DM は端末内の VOICEVOX Nemo、設定や結末の案内は Gemini（`gemini-api` の CLI を認証して使う。文は `apps/web/src/guide/messages.ts`）。台本を変えたら、録り直す。

```bash
bun tools/record-voices.ts --dry-run   # 録り直す本数と、有料の字数を見る
bun tools/record-voices.ts             # 無い台詞・変わった台詞だけを収録する。聞き直したい台詞は、その mp3 を消してから
```

VOICEVOX Nemo の役を録り直すときは、先にエンジンを起動する。[配布物](https://github.com/VOICEVOX/voicevox_nemo_engine/releases)（版は `voices.json` の `voicevox.version`。`.vvpp` は zip）を展開して、`./run --port 50121`。mp3 にするのに ffmpeg が要る。**公開するときは「VOICEVOX Nemo」のクレジット表記が要る**（[利用規約](https://voicevox.hiroshiba.jp/nemo/term/)）。

声と、台本の指示に当てる演技の指定は `scenarios/streamer/voices.json`、読みの指定は `scenarios/streamer/readings.json`。

WebGPU が使えるブラウザ（Chrome・Edge の最近の版）と、ヘッドホンが要る。WebGPU とマイクは、安全な接続（https か localhost）でだけ使える。

## 遊び方

- 準備（耳 → 声 → 文字）のあと、物語が始まる。遊んでいる間の操作は、右上の歯車の設定（文字・音量・選択肢をもう一度・この声を飛ばす。開いている間は物語が止まる）。
- 選択は、言葉をそのまま言う（「もう一度」で読み直し）か、言葉を押す。キー：1・2・3（または ← →）・R・S・T・Tab（場面を飛ばす。遊んでいる間は、ボタンへの移動は Shift+Tab）。
- 結末へ直行する選択（受ける・無視・休む・押し通す・反論・終了）は、確認が読み上げられる。同じ言葉をもう一度選ぶと決まり、別の言葉を選ぶと、そちらになる。

## 確認用の URL

- `?from=<カード id>&chosen=react=人違い,recall=思い出す`：途中から始める（`chosen` は、それまでの選択を `カード=選択肢` で）。`?debug=1` でカードへのリンクと、描画の時間（フレーム ms）の表示。
- `?voice=0`（声を使わない）・`?fakemic=人違い,思い出す`（マイクの代わりに合成音を、選択ごとに 1 語）・`?rec=0`（収録した声を使わない）。
- `?scene=1&synth=1`：合成のスペクトルで、画面の場面を `__stageScene(0〜9)` で見る。
- 進行の記録は `window.__stageLog`。

案内の読み上げを止めるには `?guide=0`。

## 自分の声で収録する（開発用）

開発サーバーの `/rec.html`。録れた台詞だけが置き換わる。保存先は `apps/web/rec-data/`（端末の中だけ。git に入れない）。`public/` の外なので、製品のビルドには入らない。
