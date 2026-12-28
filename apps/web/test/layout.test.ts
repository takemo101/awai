import { describe, expect, test } from "vitest";
import { placeComment, placeWithRoom, type Rect, type Size } from "../src/game/layout";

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
        const at = placeComment(view, el, [], () => r);
        if (!at) throw new Error("置けない");
        const { left, top } = at;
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
      const at = placeComment(view, el, [], sequence([0.5, 0.5]));
      if (!at) throw new Error("置けない");
      const { left, top } = at;
      const short = Math.min(view.width, view.height);
      const overlaps =
        left < view.width / 2 + short * 0.36 &&
        left + el.width > view.width / 2 - short * 0.36 &&
        top < view.height / 2 + short * 0.29 &&
        top + el.height > view.height / 2 - short * 0.29;
      expect(overlaps).toBe(false);
    }
  });

  test("空きがなければ、古いものから消す。全部消しても置けなければ、置かない", () => {
    const view = { width: 360, height: 640 };
    const el = { width: 120, height: 28 };
    const all: Rect = { left: 0, top: 0, width: view.width, height: view.height };
    const small: Rect = { left: 0, top: 0, width: 10, height: 10 };
    const room = (fixed: Rect[], others: Rect[]) => placeWithRoom(view, el, fixed, others, () => 0.5);

    expect(room([], [small]).dropped).toBe(0);
    expect(room([], [all, small]).dropped).toBe(1);
    // ふさいでいるのが新しい方でも、古い方から順に消える
    const both = room([], [small, all]);
    expect(both.dropped).toBe(2);
    expect(both.at).not.toBeNull();
    expect(room([all], [small, small])).toEqual({ at: null, dropped: 2 });
  });

  test("空きがある間は、ほかの文字に重ねない。埋まったら、置かない", () => {
    for (const view of views) {
      const el = { width: view.width * 0.6, height: 56 };
      for (const r of [0, 0.31, 0.77, 0.999999]) {
        const taken: Rect[] = [];
        let at = placeComment(view, el, taken, () => r);
        while (at && taken.length < 200) {
          for (const other of taken) {
            const apart =
              at.left >= other.left + other.width ||
              at.left + at.width <= other.left ||
              at.top >= other.top + other.height ||
              at.top + at.height <= other.top;
            expect(apart).toBe(true);
          }
          taken.push(at);
          at = placeComment(view, el, taken, () => r);
        }
        expect(at).toBeNull();
        expect(taken.length).toBeGreaterThanOrEqual(1);
        // 縦長のスマホでは、何件かは同時に出せる
        if (view.width < view.height) expect(taken.length).toBeGreaterThanOrEqual(4);
      }
    }
  });
});
