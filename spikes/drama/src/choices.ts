import { normalizeForMatch } from "./text";
import type { StoryLine } from "./story";

/** 選択肢を読み上げる台詞（ブロックの末尾に、連続して並ぶ「選択肢の声」の台詞）。 */
export function choiceTail(lines: readonly StoryLine[]): StoryLine[] {
  let i = lines.length;
  while (i > 0 && lines[i - 1]?.role === "choice") i--;
  return lines.slice(i);
}

/** 画面の選択肢の文言から、音声の中で言うべき言葉の形（語尾の「へ」は省いてよい）。 */
export const spokenForms = (label: string): string[] => {
  const n = normalizeForMatch(label);
  return n.endsWith("へ") && n.length > 2 ? [n, n.slice(0, -1)] : [n];
};

/** 選択肢の位置：先頭は左・末尾は右（3 つなら、中央が正面）。 */
export function expectedPositions(count: number): number[] {
  if (count === 2) return [-1, 1];
  if (count === 3) return [-1, 0, 1];
  return [];
}

/**
 * 音声だけで選べるように、選択肢の言葉が、直前に（この順で）読み上げられているかを検査する。違反は、台本の読み込みの拒否。
 * 画面にしか出ない選択肢の言葉を作らない（N3・F28）。
 */
export function validateChoicePrompt(lines: readonly StoryLine[], labels: readonly string[]): void {
  const where = `選択肢「${labels.join("・")}」`;
  if (labels.length < 2 || labels.length > 3) throw new Error(`${where}：選択肢は 2〜3 個（音で覚えられる数）`);
  const tail = choiceTail(lines);
  if (tail.length !== labels.length) {
    throw new Error(`${where}：直前に、選択肢の声（who:choice）の台詞が、選択肢と同じ数（${labels.length}）ほしい。実際は ${tail.length}`);
  }
  const signs = expectedPositions(labels.length);
  labels.forEach((label, i) => {
    const line = tail[i];
    if (!line) return;
    const heard = normalizeForMatch(line.text);
    if (!spokenForms(label).some((f) => heard.includes(f))) {
      throw new Error(`${where}：${i + 1} つ目の台詞「${line.text}」に、選択肢の言葉「${label}」が入っていない（画面にしか出ない）`);
    }
    const want = signs[i] ?? 0;
    const ok = want < 0 ? line.pos < 0 : want > 0 ? line.pos > 0 : line.pos === 0;
    if (!ok) throw new Error(`${where}：${i + 1} つ目の定位（pos:${line.pos}）が、順番に合わない（先頭は左・末尾は右・3 つなら中央が正面）`);
  });
}
