import type { Role } from "./roles";

/** 声の窓で、無言が続いたときの、段階的な聞き返し（F28）。台本の外の、固定の台詞。 */
export interface PromptLine {
  role: Role;
  text: string;
}

export const NUDGE_SECONDS = [10, 22] as const;

/** 1 回目：優しく促し、選択肢をもう一度読む。2 回目：キーでも選べることを、音で伝え、もう一度読む。 */
export const nudges: readonly PromptLine[] = [
  { role: "inner", text: "……どうする。" },
  { role: "narrator", text: "声で答えるか、左右の矢印キーで選べます。" },
];

export const allPrompts: readonly PromptLine[] = nudges;
