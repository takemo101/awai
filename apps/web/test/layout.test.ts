import { describe, expect, test } from "vitest";
import { placeComment, type Size } from "../src/game/layout";

/** 決まった順の乱数（端の値を含む）。 */
const sequence = (values: readonly number[]) => {
  let i = 0;
  return () => values[i++ % values.length] ?? 0;
};

const views: Size[] = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 1366, height: 768 },
];

describe("コメントの置き場所", () => {
  test("どの画面の大きさでも、長いコメントが、画面の外へ出ない（乱数が端でも）", () => {
    for (const view of views) {
      // CSS の上限（86vw）いっぱいの、2 行のコメント
      const el = { width: view.width * 0.86, height: 56 };
      for (const r of [0, 0.5, 0.999999]) {
        const { left, top } = placeComment(view, el, () => r);
        expect(left).toBeGreaterThanOrEqual(el.width * 0.03);
        expect(left + el.width * 1.03).toBeLessThanOrEqual(view.width);
        expect(top).toBeGreaterThanOrEqual(0);
        expect(top + el.height).toBeLessThanOrEqual(view.height);
      }
    }
  });

  test("置ける場所があれば、中心の球に重ねない", () => {
    for (const view of views) {
      const el = { width: 120, height: 28 };
      // 最初の候補は中央（球の上）。そのあと、端を引く
      const { left, top } = placeComment(view, el, sequence([0.5, 0.5, 0, 0]));
      const short = Math.min(view.width, view.height);
      const overlaps =
        left < view.width / 2 + short * 0.36 &&
        left + el.width > view.width / 2 - short * 0.36 &&
        top < view.height / 2 + short * 0.29 &&
        top + el.height > view.height / 2 - short * 0.29;
      expect(overlaps).toBe(false);
    }
  });
});
