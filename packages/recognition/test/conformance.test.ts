import { describe, expect, test } from "vitest";
import {
  type CommandRecognizer,
  type ConformanceCase,
  quantile,
  type Recognition,
  runConformance,
  sceneOptions,
} from "../src/index";
import { commands } from "./fixtures/commands";

const scene = commands.scenes.find((s) => s.id === "stuck");
if (!scene) throw new Error("fixture: stuck がない");
const options = sceneOptions(commands, scene); // tap・listen・hide・cancel

/** クリップの先頭の標本を、ケース番号にして、期待を引く（実際の音は使わない） */
const cases: ConformanceCase[] = [
  { id: "tap", expected: "tap" },
  { id: "listen", expected: "listen" },
  { id: "hide", expected: "hide" },
  { id: "cancel", expected: "cancel" },
  { id: "ood1", expected: null },
  { id: "ood2", expected: null },
].map((c, i) => ({ ...c, options, pcm: Float32Array.of(i + 1, 0.5, -0.5) }));

const caseOf = (pcm: Float32Array) => cases[(pcm[0] ?? 0) - 1];

function scripted(
  behave: (c: ConformanceCase, pcm: Float32Array) => Recognition | Promise<Recognition>,
): CommandRecognizer {
  return {
    id: "scripted",
    label: "Scripted",
    async load() {},
    async recognize(pcm) {
      const c = caseOf(pcm);
      if (!c) throw new Error("unknown clip");
      return behave(c, pcm);
    },
  };
}

/** 書き換える実装に渡す、先頭のケースの複製（共有のクリップを汚さない） */
const firstCaseCopy = (): ConformanceCase[] => cases.slice(0, 1).map((c) => ({ ...c, pcm: c.pcm.slice() }));

const say = (choice: string | null, ms = 10): Recognition => ({ text: choice ?? "", choice, ms });

describe("runConformance", () => {
  test("正しい実装は、正解 4・誤選択 0・独り言の誤受理 0・契約違反 0", async () => {
    const { summary } = await runConformance(
      scripted((c) => say(c.expected)),
      cases,
    );
    expect(summary).toMatchObject({
      inN: 4,
      correct: 4,
      wrong: 0,
      reject: 0,
      oodN: 2,
      oodFalseAccept: 0,
      violations: 0,
    });
  });

  test("常に棄却する実装は、正解 0・棄却 4・誤選択 0（安全だが役に立たない）", async () => {
    const { summary } = await runConformance(
      scripted(() => say(null)),
      cases,
    );
    expect(summary).toMatchObject({ correct: 0, reject: 4, wrong: 0, oodFalseAccept: 0 });
  });

  test("別の選択肢に確定したら誤選択、独り言を選択肢にしたら誤受理として数える", async () => {
    const { results, summary } = await runConformance(
      scripted((c) => say(c.expected === null ? "tap" : c.expected === "tap" ? "hide" : c.expected)),
      cases,
    );
    expect(summary).toMatchObject({ correct: 3, wrong: 1, oodFalseAccept: 2 });
    expect(results.map((r) => r.outcome)).toEqual([
      "wrong",
      "correct",
      "correct",
      "correct",
      "ood-false-accept",
      "ood-false-accept",
    ]);
  });

  test("options にない選択肢を返したら、契約違反（かつ誤選択）", async () => {
    const { results, summary } = await runConformance(
      scripted(() => say("water")),
      cases.slice(0, 1),
    );
    expect(results[0]?.violations).toEqual(["choice-not-in-options"]);
    expect(summary).toMatchObject({ wrong: 1, violations: 1 });
  });

  test("入力の PCM を書き換えたら、契約違反", async () => {
    const { results } = await runConformance(
      scripted((c, pcm) => {
        pcm[1] = 0;
        return say(c.expected);
      }),
      firstCaseCopy(),
    );
    expect(results[0]?.violations).toEqual(["input-mutated"]);
  });

  test("所要時間が負・非数なら、契約違反。分位点には入れない", async () => {
    const ms: Record<string, number> = { tap: Number.NaN, listen: -5, hide: 100, cancel: 300, ood1: 200, ood2: 400 };
    const { summary } = await runConformance(
      scripted((c) => say(c.expected, ms[c.id])),
      cases,
    );
    expect(summary.violations).toBe(2);
    expect([summary.p50, summary.p95]).toEqual([300, 400]); // 有効な 100・200・300・400 の 4 件：floor(0.5×4)=2 → 300
  });

  test("例外になった件でも、入力の書き換えは、契約違反として数える", async () => {
    const { results } = await runConformance(
      scripted((_c, pcm) => {
        pcm[1] = 0;
        throw new Error("boom");
      }),
      firstCaseCopy(),
    );
    expect(results[0]).toMatchObject({ outcome: "error", violations: ["input-mutated"] });
  });

  test("例外は、その件の error になり、集計の正解・誤選択には入らない。ほかの件は続く", async () => {
    const { results, summary } = await runConformance(
      scripted((c) => {
        if (c.id === "listen") throw new Error("boom");
        return say(c.expected);
      }),
      cases,
    );
    expect(results[1]).toMatchObject({ outcome: "error", error: "boom" });
    expect(summary).toMatchObject({ errors: 1, inN: 3, correct: 3 });
  });

  test("所要時間の中央値・95 パーセンタイルを集計する", async () => {
    const { summary } = await runConformance(
      scripted((c, pcm) => say(c.expected, (pcm[0] ?? 0) * 100)),
      cases,
    );
    expect([summary.p50, summary.p95]).toEqual([400, 600]); // 100..600 の 6 件：floor(0.5×6)=3 → 400、floor(0.95×6)=5 → 600
  });

  test("期待の id が選択肢にないケースは、入力の誤りとして拒否する", async () => {
    const bad: ConformanceCase = { id: "bad", options, expected: "water", pcm: Float32Array.of(1) };
    await expect(
      runConformance(
        scripted(() => say(null)),
        [bad],
      ),
    ).rejects.toThrow("bad");
  });
});

describe("quantile", () => {
  test("空は NaN。最近順位法", () => {
    expect(quantile([], 0.5)).toBeNaN();
    expect(quantile([5, 1, 3], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4], 1)).toBe(4);
  });
});
