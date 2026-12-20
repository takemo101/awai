import type { Role } from "./roles";

/** 声の窓で、無言が続いたときの、段階的な聞き返し（F28）。台本の外の、固定の台詞。 */
export interface PromptLine {
  role: Role;
  text: string;
}

export const NUDGE_SECONDS = [10, 22] as const;

/** 1 回目：物語の中の声で、優しく促し、選択肢をもう一度読む（録音の声）。2 回目は、システム音声（下）で、キーでも選べることを伝える。 */
export const nudges: readonly PromptLine[] = [{ role: "inner", text: "……どうする。" }];

/**
 * システム音声（案内）の文。物語の外の、ゲームそのものの声。**実行時に、ブラウザ内で合成する**（chibi-tts。録音しない）。
 * 日本語だけ（chibi-tts は日本語以外を読めない）。英字・分数を含めない。動的な値は、関数で埋める。
 */
export const systemMessages = {
  intro: "これから、音だけの物語を始めます。ヘッドホンをつけてください。",
  micAsk: "マイクの許可を求めます。音声は、端末の外へは送りません。",
  voiceReady: "声が使えます。選択肢が読まれたら、その言葉を、そのまま言ってください。もう一度聞きたいときは、「もう一度」と言ってください。",
  voiceOff: "声は使えません。数字キーか、左右の矢印キーで選んでください。",
  rejected: "聞き取れませんでした。もう一度、言ってください。",
  keyHint: "声で答えるか、左右の矢印キーで選べます。",
  ending: (title: string, total: number): string =>
    `物語は、ここまでです。結末は、${total}つのうち、「${title}」でした。もう一度遊ぶときは、ボタンを押してください。`,
} as const;

/** 結末の id（ink の `end` タグ）と、案内で読む題。 */
export const endingTitles: Readonly<Record<string, string>> = {
  together: "二人で外へ",
  thread: "ひとりで外へ",
  alone: "静かに外へ",
  lost: "闇の中",
};

export const allPrompts: readonly PromptLine[] = nudges;
