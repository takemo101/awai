import { describe, expect, test } from "bun:test";
import { duckWindows, buildTimeline } from "../src/timeline";
import type { StoryLine } from "../src/story";

const line = (role: StoryLine["role"], over: Partial<StoryLine> = {}): StoryLine => ({
  role,
  text: `${role}の台詞`,
  gapMs: null,
  pos: 0,
  sig: 1,
  amb: null,
  sfx: null,
  end: null,
  ...over,
});

describe("buildTimeline", () => {
  test("台詞は、間をおいて、順に並び、重ならない。最初は lead だけ待つ", () => {
    const tl = buildTimeline([line("narrator"), line("radio"), line("inner", { gapMs: 1000 })], () => 2, { lead: 1.5 });
    // 1.5（lead）→ +2（長さ）+0.5（narrator→radio の既定）→ +2 +1.0（inner に gap 1000）
    expect(tl.cues.map((c) => c.start)).toEqual([1.5, 4.0, 7.0]);
    for (let i = 1; i < tl.cues.length; i++) {
      const prev = tl.cues[i - 1];
      const cur = tl.cues[i];
      expect(cur && prev && cur.start >= prev.start + prev.dur).toBe(true);
    }
    expect(tl.end).toBe(9.0);
  });

  test("音声の長さが 0 以下なら、拒否する（欠けた音声を、無音で通さない）", () => {
    expect(() => buildTimeline([line("narrator")], () => 0)).toThrow("長さが不正");
  });

  test("t0 で、場面ごとに続けて足せる", () => {
    const a = buildTimeline([line("narrator")], () => 1, { t0: 10 });
    expect(a.cues[0]?.start).toBe(10);
  });
});

describe("duckWindows", () => {
  test("声ごとに、環境音を下げる区間ができ、心の声だけが、こもらせる", () => {
    const tl = buildTimeline([line("narrator"), line("inner", { gapMs: 3000 })], () => 2, { lead: 1 });
    const w = duckWindows(tl.cues);
    expect(w).toHaveLength(2);
    expect(w.map((x) => x.muffle)).toEqual([false, true]);
    expect(w[1]?.db).toBeLessThan(w[0]?.db ?? 0); // 心の声のほうが、深く下げる
  });

  test("近い区間は、つないで、深いほうを採る（ぱたぱた上下しない）", () => {
    const tl = buildTimeline([line("narrator"), line("inner", { gapMs: 100 })], () => 2, { lead: 1 });
    const w = duckWindows(tl.cues);
    expect(w).toHaveLength(1);
    expect(w[0]?.muffle).toBe(true);
    expect(w[0]?.db).toBeLessThanOrEqual(-15);
  });
});
