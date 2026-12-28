/** 画面に出す文字の決まり（F：文字なし・抽象・全文）。DOM に触れない。 */
import type { SessionView } from "@sound-adv/runtime";
import type { Role } from "@sound-adv/story";
import type { VoiceOutcome } from "../voice-access";

export const TEXT_MODES = ["none", "abstract", "full"] as const;

export type TextMode = (typeof TEXT_MODES)[number];

export const isTextMode = (value: unknown): value is TextMode => TEXT_MODES.some((mode) => mode === value);

/** 文字の段階の名前（準備の画面と設定で、同じ言葉を使う） */
export const MODE_LABELS = { none: "なし", abstract: "抽象", full: "全文" } as const satisfies Record<TextMode, string>;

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

const KEYS_HINT = "言葉を押すか、キー（1・2・3）で選んでください";
const VOICE_HINT = "選択肢の言葉を言ってください（「もう一度」で読み直し）";

/** 遊び始めに決まる、聞いている間の案内。`voice` は声の準備の結果（声を使わないと決めていれば null） */
export function listeningHintFor(voice: VoiceOutcome | null): string {
  if (voice?.ok) return VOICE_HINT;
  if (voice && voice.reason !== null) return `声は使えません（${voice.reason}）。${KEYS_HINT}`;
  return KEYS_HINT;
}

/** 答えを待つあいだの案内。読み直しの間は、直前の案内（current）を残す。 */
export function hintFor(
  view: Pick<SessionView, "choices" | "voiceError" | "confirming" | "heard" | "listening">,
  listeningHint: string,
  current: string,
): string {
  if (view.choices === null) return "";
  if (view.voiceError !== null) return `声の認識でエラー：${view.voiceError}。言葉を押すか、キーで選べます`;
  if (view.confirming !== null) return `「${view.choices[view.confirming]}」で決めるなら、もう一度、選んでください`;
  if (view.heard !== null) return `聞き取り：「${view.heard}」`;
  return view.listening ? listeningHint : current;
}

/** 字幕に添える、話し手の名前。語り（N）には付けない */
export const SPEAKERS: Partial<Record<Role, string>> = { ほし: "ほし", I: "心の声", DM: "DM" };

/**
 * 字幕の文を、文ごと・読点や「……」の切れ目ごとに分ける。画面は、文で行を改め、切れ目でだけ折り返す。
 * 行末の句点は省く（台詞の終わりには句点のないものがあり、そろわないので。区切りは改行で分かる）。
 */
export const phrases = (text: string): string[][] =>
  (text.match(/.*?(?:[。！？!?]+[」』）)]*|$)/g) ?? [])
    .map((sentence) => sentence.trim().replace(/。+(?=[」』）)]*$)/, ""))
    .filter((sentence) => sentence !== "")
    .map((sentence) => sentence.match(/.*?(?:、|……(?!」)|」(?=（)|）(?=.)|$)/g)?.filter((p) => p !== "") ?? [sentence]);
