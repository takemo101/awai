import { describe, expect, test } from "bun:test";
import { OTHER, SCENES, TEST, trainExamples } from "../data/scenes";

describe("検証データ", () => {
  test("学習用と評価用に、同じ発話がない（場面ごと。正規化して比べる）", () => {
    const norm = (s: string) => s.normalize("NFKC").replace(/[\s。、，．!?！？…・「」]/g, "");
    for (const scene of SCENES) {
      const train = new Set(Object.values(trainExamples(scene)).flat().map(norm));
      // exact は、選択肢の言葉そのもの。学習に入っていて当然なので、重なりの検査から外す（汎化の評価ではない）
      const clash = TEST.filter((t) => t.scene === scene.id && t.kind !== "exact" && train.has(norm(t.text)));
      expect(clash.map((t) => t.text)).toEqual([]);
    }
  });

  test("評価の期待は、その場面の選択肢か、その他。選択肢ごとに、各種類の例がある", () => {
    for (const t of TEST) {
      const scene = SCENES.find((s) => s.id === t.scene);
      expect(scene).toBeDefined();
      expect([OTHER, ...(scene?.options.map((o) => o.id) ?? [])]).toContain(t.expected);
    }
    for (const scene of SCENES) {
      for (const o of scene.options) {
        for (const kind of ["exact", "phrase", "paraphrase", "asr"] as const) {
          expect(TEST.some((t) => t.scene === scene.id && t.expected === o.id && t.kind === kind)).toBe(true);
        }
      }
      expect(TEST.some((t) => t.scene === scene.id && t.expected === OTHER && t.kind === "negation")).toBe(true);
    }
  });

  test("学習例：各選択肢に 15 件以上、その他に 40 件以上。評価の件数を、記録しておく", () => {
    for (const scene of SCENES) {
      const ex = trainExamples(scene);
      for (const o of scene.options) expect((ex[o.id] ?? []).length).toBeGreaterThanOrEqual(15);
      expect((ex[OTHER] ?? []).length).toBeGreaterThanOrEqual(40);
    }
    expect(TEST.length).toBeGreaterThan(120);
  });
});
