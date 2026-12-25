import { describe, expect, test } from "vitest";
import { transitionFor } from "../src/transition";

describe("場面の切り替えの見せ方", () => {
  test("記憶は、入るときと戻るときだけ専用の見せ方。記憶どうし・意味のない場面どうしは、輪がつながる", () => {
    expect(transitionFor(null, "memory", false)).toBe("memoryIn");
    expect(transitionFor("memory", null, false)).toBe("memoryOut");
    expect(transitionFor("memory", "memory", false)).toBe("morph");
    expect(transitionFor(null, null, false)).toBe("morph");
  });

  test("朝の場面へは、下から差す光（記憶の中からでも）", () => {
    expect(transitionFor(null, "dawn", false)).toBe("dawn");
    expect(transitionFor("memory", "dawn", false)).toBe("dawn");
  });

  test("視差効果を減らす設定では、どの意味でも、溶け合わせだけ", () => {
    const tones = [null, "memory", "dawn"] as const;
    for (const from of tones) for (const to of tones) expect(transitionFor(from, to, true)).toBe("fade");
  });
});
