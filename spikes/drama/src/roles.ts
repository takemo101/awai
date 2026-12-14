/** 役。音声（say の声と速さ）と、聞こえ方（ミキサーの経路）が、役ごとに決まる。声の種類は、あとで差し替える（本番の TTS・声優）。 */
export const ROLES = ["narrator", "inner", "radio", "stranger", "choice"] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (s: string): s is Role => (ROLES as readonly string[]).includes(s);

/** 試作の合成音声（macOS say）。 */
export const roleVoice: Record<Role, { voice: string; rate: number }> = {
  narrator: { voice: "Kyoko (Enhanced)", rate: 170 },
  inner: { voice: "Sandy (日本語（日本）)", rate: 150 },
  radio: { voice: "Reed (日本語（日本）)", rate: 185 },
  stranger: { voice: "Grandma (日本語（日本）)", rate: 160 },
  // 選択肢の声：心の声と同じ声で、少しゆっくり（言葉を、はっきり聞かせる）
  choice: { voice: "Sandy (日本語（日本）)", rate: 130 },
};

/** 台詞の既定の間（直前の台詞の終わりから、ms）。tag の `gap` で上書きする。 */
export const roleGapMs: Record<Role, number> = { narrator: 450, inner: 600, radio: 500, stranger: 700, choice: 450 };

/** 台詞が鳴る間、環境音を下げる量（dB）。心の声は、深く下げて、こもらせる（頭の中の感じ）。 */
export const roleDuckDb: Record<Role, number> = { narrator: -9, inner: -15, radio: -9, stranger: -9, choice: -15 };
export const roleMuffles: Record<Role, boolean> = { narrator: false, inner: true, radio: false, stranger: false, choice: true };

/** 台詞の音声ファイルの id。生成（bun）とブラウザで、同じ関数を使う。 */
export function clipId(role: Role, text: string): string {
  const key = `${role}\u0000${text}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${role}-${h.toString(16).padStart(8, "0")}`;
}
