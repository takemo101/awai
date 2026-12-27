import { describe, expect, test } from "vitest";
import { type Tone, transitionFor } from "../src/transition";

const kind = (from: Tone | null, to: Tone | null) => transitionFor(from, to, false);

describe("場面の切り替えの見せ方", () => {
  test("記憶は、入るときと戻るときだけ専用の見せ方。記憶どうし・意味のない場面どうしは、球がつながる", () => {
    expect(kind(null, "memory")).toBe("memoryIn");
    expect(kind("memory", null)).toBe("memoryOut");
    expect(kind("memory", "memory")).toBe("morph");
    expect(kind(null, null)).toBe("morph");
  });

  test("朝の場面へは、下から差す光（記憶の中からでも）", () => {
    expect(kind(null, "dawn")).toBe("dawn");
    expect(kind("memory", "dawn")).toBe("dawn");
  });

  test("視差効果を減らす設定では、どの組み合わせでも、溶け合わせだけ", () => {
    const tones = [null, "memory", "dawn"] as const;
    for (const from of tones) for (const to of tones) expect(transitionFor(from, to, true)).toBe("fade");
  });
});
