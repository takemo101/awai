import type { Role } from "./script";

/** 役ごとの声の基本の速さ（macOS say の語数/分）。声の id に含まれるので、変えると音声の作り直しになる。 */
const BASE_RATE: Record<Role, number> = {
  N: 170,
  I: 150,
  ほし: 175,
  // コメント：励ましも中傷も、同じ機械の読み上げ（同じ声・同じ速さ）
  C: 195,
  DM: 150,
  同僚: 180,
  事務所: 170,
  上司: 175,
  // 選択肢の声：心の声と同じ声で、ゆっくり（言葉をはっきり聞かせる）
  選択: 130,
};

/** 演出の指示から、声の速さを少し変える。コメントは、いつも同じ（変えない）。 */
export function rateFor(role: Role, dir: string): number {
  const base = BASE_RATE[role];
  if (role === "C") return base;
  // 主人公の「作った声」は、同じ台詞でも別の声にする（合成音声では、速さで差をつける。本番の声の演じ分けは、voices.json の directions）
  if (/作った声/.test(dir)) return Math.round(base * 1.12);
  if (/少し高く/.test(dir)) return Math.round(base * 1.04);
  if (/棒読み/.test(dir)) return Math.round(base * 1.15);
  if (/小さく|ふるえ|疲れ|かすれ|息|うわずる|独り言/.test(dir)) return Math.round(base * 0.86);
  if (/明るい|大きな声|荒げる/.test(dir)) return Math.round(base * 1.08);
  return base;
}

/** 音声ファイルの id（FNV-1a）。生成済みの音声・収録した声は、この id の名前で置かれている。 */
export function clipId(role: Role, text: string, rate: number): string {
  const key = `${role}\u0000${rate}\u0000${text}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `v-${h.toString(16).padStart(8, "0")}`;
}

/** clipId の形かどうか。収録の保存先が、任意のパスを受けないための検査にも使う。 */
export const isClipId = (s: string): boolean => /^v-[0-9a-f]{8}$/.test(s);
