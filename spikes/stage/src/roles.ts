import type { Line, Role } from "./script";

/** 試作の合成音声（macOS say）。声の種類は、あとで差し替える（声優・録音）。 */
export const roleVoice: Record<Role, { voice: string; rate: number }> = {
  N: { voice: "Kyoko (Enhanced)", rate: 170 },
  I: { voice: "Sandy (日本語（日本）)", rate: 150 },
  ほし: { voice: "Shelley (日本語（日本）)", rate: 175 },
  // コメント：励ましも中傷も、同じ機械の読み上げ（同じ声・同じ速さ）
  C: { voice: "Eddy (日本語（日本）)", rate: 195 },
  DM: { voice: "Rocko (日本語（日本）)", rate: 150 },
  同僚: { voice: "Flo (日本語（日本）)", rate: 180 },
  事務所: { voice: "Reed (日本語（日本）)", rate: 170 },
  上司: { voice: "Grandpa (日本語（日本）)", rate: 175 },
  // 選択肢の声：心の声と同じ声で、ゆっくり（言葉をはっきり聞かせる）
  選択: { voice: "Sandy (日本語（日本）)", rate: 130 },
};

/** 台詞が終わってから、次の台詞までの間（ms）。 */
export const roleGapMs: Record<Role, number> = { N: 500, I: 650, ほし: 450, C: 350, DM: 600, 同僚: 400, 事務所: 450, 上司: 400, 選択: 450 };

/** 演出の指示から、声の速さを少し変える。コメントは、いつも同じ（変えない）。 */
export function rateFor(role: Role, dir: string): number {
  const base = roleVoice[role].rate;
  if (role === "C") return base;
  if (/棒読み/.test(dir)) return Math.round(base * 1.15);
  if (/小さく|ふるえ|疲れ|かすれ|息|うわずる|独り言/.test(dir)) return Math.round(base * 0.86);
  if (/明るい|大きな声|荒げる/.test(dir)) return Math.round(base * 1.08);
  return base;
}

/** 音声ファイルの id。生成（bun）とブラウザで、同じ関数を使う。 */
export function clipId(role: Role, text: string, rate: number): string {
  const key = `${role}\u0000${rate}\u0000${text}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `v-${h.toString(16).padStart(8, "0")}`;
}

export const clipOf = (l: Line): string => clipId(l.role, l.text, rateFor(l.role, l.dir));
export const choiceClip = (label: string): string => clipId("選択", label, roleVoice["選択"].rate);

/** 選択肢の読み上げの端の位置。真横（±1）は、ヘッドホンで片耳だけになるので、少し内側にする。 */
const PAN_EDGE = 0.85;

/** 選択肢の読み上げの左右の位置：先頭が左・末尾が右で、あいだは均等（1 つなら中央）。 */
export const choicePan = (index: number, count: number): number => (count < 2 ? 0 : ((index / (count - 1)) * 2 - 1) * PAN_EDGE);
