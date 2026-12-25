/** 画面に出す文字の決まり（F：文字なし・抽象・全文）。DOM に触れない。 */
import type { Role } from "@sound-adv/story";

export type TextMode = "none" | "abstract" | "full";

/** 世間の声：励ましも中傷も、上司・同僚・事務所の声も、同じ見え方（ぼかしのコメント）にする。 */
const PUBLIC_VOICES: ReadonlySet<Role> = new Set<Role>(["C", "上司", "同僚", "事務所"]);

export const isPublicVoice = (role: Role): boolean => PUBLIC_VOICES.has(role);

/**
 * 台詞の見せ方。comment：ふわっと浮かんで消える／inner：心の声の字幕／caption：字幕／null：出さない。
 * 抽象では、周りの声と心の声だけを出す。
 */
export function presentation(role: Role, mode: TextMode): "comment" | "inner" | "caption" | null {
  if (mode === "none") return null;
  if (isPublicVoice(role)) return "comment";
  if (role === "I") return "inner";
  return mode === "full" ? "caption" : null;
}

const NEXT_MODE: Record<TextMode, TextMode> = { none: "abstract", abstract: "full", full: "none" };

export const nextMode = (mode: TextMode): TextMode => NEXT_MODE[mode];

/** 選択肢の言葉を出すか。「文字なし」は、声で選べるときだけ隠す（声がなければ、押して選ぶので残す）。 */
export const wordsVisible = (choosing: boolean, mode: TextMode, voiceOn: boolean): boolean =>
  choosing && !(mode === "none" && voiceOn);
