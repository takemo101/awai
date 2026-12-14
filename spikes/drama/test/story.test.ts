import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { clipId } from "../src/roles";
import { compileInk, enumeratePaths, parseLine } from "../src/story";

const json = compileInk(readFileSync(new URL("../script/episode.ink", import.meta.url), "utf8"));
const paths = enumeratePaths(json);

describe("台本（ink）", () => {
  test("4 つの結末すべてに、到達できる経路がある（F14）", () => {
    expect(new Set(paths.map((p) => p.end))).toEqual(new Set(["together", "thread", "alone", "lost"]));
  });

  test("選択の組み合わせ 2×2×2 = 8 経路を、重複なく展開する", () => {
    expect(paths).toHaveLength(8);
    expect(new Set(paths.map((p) => p.choices.join("/"))).size).toBe(8);
  });

  test("5 つの役すべてが、どれかの経路で話す（ドラマの層が揃う）", () => {
    const roles = new Set(paths.flatMap((p) => p.lines.map((l) => l.role)));
    expect(roles).toEqual(new Set(["narrator", "inner", "radio", "stranger", "choice"]));
  });

  test("状態が分岐を決める：水路なら、無線が途切れ、回廊なら、見知らぬ声が出る", () => {
    const water = paths.find((p) => p.choices.includes("水路へ") && p.choices.includes("呼ぶ"));
    const gallery = paths.find((p) => p.choices.includes("回廊へ") && p.choices.includes("呼ぶ"));
    expect(water?.end).toBe("thread");
    expect(gallery?.end).toBe("together");
    expect(water?.lines.some((l) => l.role === "stranger")).toBe(false);
    expect(gallery?.lines.some((l) => l.role === "stranger")).toBe(true);
  });

  test("同じ役・同じ台詞は、同じ音声の id（生成とブラウザで一致）", () => {
    const ids = paths.flatMap((p) => p.lines.map((l) => clipId(l.role, l.text)));
    expect(clipId("narrator", "a")).toBe(clipId("narrator", "a"));
    expect(clipId("narrator", "a")).not.toBe(clipId("radio", "a"));
    expect(new Set(ids).size).toBeLessThan(ids.length); // 合流する場面の台詞は、共有される
  });
});

describe("タグの検査（境界で一度だけ）", () => {
  test("役の指定がない・不明な役・範囲外・未知のタグ・重複を、拒否する", () => {
    expect(() => parseLine("a", [])).toThrow("who");
    expect(() => parseLine("a", ["who:ghost"])).toThrow("who");
    expect(() => parseLine("a", ["who:radio", "sig:1.5"])).toThrow("範囲外");
    expect(() => parseLine("a", ["who:radio", "volume:3"])).toThrow("未知のタグ");
    expect(() => parseLine("a", ["who:radio", "who:inner"])).toThrow("重複");
    expect(() => parseLine("a", ["who:radio", "amb:space"])).toThrow("amb");
  });

  test("正しいタグは、型つきの値になる", () => {
    expect(parseLine("a", ["who:stranger", "pos:-50", "gap:900", "sfx:steps"])).toMatchObject({
      role: "stranger",
      pos: -50,
      gapMs: 900,
      sfx: "steps",
      sig: 1,
    });
  });
});
