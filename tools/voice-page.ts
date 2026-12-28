// 読み違いを聞いて見つけるためのページ（開発サーバーの /voices/index.html）。gen-voices.ts が書く

export interface VoiceRow {
  id: string;
  card: string;
  role: string;
  /** 本番の声か（でなければ say） */
  recorded: boolean;
  text: string;
  /** 読み上げに渡した文 */
  said: string;
}

const escapeHtml = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const row = ({ id, card, role, recorded, text, said }: VoiceRow) =>
  `<tr><td>${escapeHtml(card)}</td><td>${escapeHtml(role)}</td><td>${recorded ? "本番" : "say"}</td><td>${escapeHtml(text)}${said === text ? "" : `<br><small>読み：${escapeHtml(said)}</small>`}</td><td><audio controls preload="none" src="${id}.ogg"></audio></td></tr>`;

export const voicePage = (rows: readonly VoiceRow[]): string =>
  `<!doctype html><html lang="ja"><meta charset="utf-8"><title>台詞の読みの確認</title>
<style>body{font:14px/1.6 sans-serif;margin:24px}td{border-bottom:1px solid #ccc;padding:6px 10px;vertical-align:middle}small{color:#b00}</style>
<h1>台詞の読みの確認（${rows.length} 本）</h1><p>読み違いは <code>scenarios/streamer/readings.json</code> に足す。本番の声は <code>bun tools/record-voices.ts</code> で録り直し（聞き直したいだけの台詞は、<code>scenarios/streamer/voices/&lt;id&gt;.mp3</code> を消してから）、<code>bun tools/gen-voices.ts</code> で取り込む。</p>
<table>${rows.map(row).join("\n")}</table></html>
`;
