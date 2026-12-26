import { describe, expect, test } from "vitest";
import { type SceneLook, type Tone, transitionFor } from "../src/transition";

const look = (tone: Tone | null = null, ring = true): SceneLook => ({ tone, ring });
const kind = (from: SceneLook, to: SceneLook) => transitionFor(from, to, false);

describe("場面の切り替えの見せ方", () => {
  test("記憶は、入るときと戻るときだけ専用の見せ方。記憶どうし・意味のない場面どうしは、輪がつながる", () => {
    expect(kind(look(), look("memory"))).toBe("memoryIn");
    expect(kind(look("memory"), look())).toBe("memoryOut");
    expect(kind(look("memory"), look("memory"))).toBe("morph");
    expect(kind(look(), look())).toBe("morph");
  });

  test("朝の場面へは、下から差す光（記憶の中からでも、輪のない場面からでも）", () => {
    expect(kind(look(), look("dawn"))).toBe("dawn");
    expect(kind(look("memory"), look("dawn"))).toBe("dawn");
    expect(kind(look(null, false), look("dawn"))).toBe("dawn");
  });

  test("輪のない場面へは、輪がほどけて散る。戻るときは、集まる", () => {
    expect(kind(look(), look(null, false))).toBe("scatter");
    expect(kind(look(null, false), look())).toBe("gather");
    expect(kind(look(null, false), look(null, false))).toBe("morph");
  });

  test("視差効果を減らす設定では、どの組み合わせでも、溶け合わせだけ", () => {
    const looks = ([null, "memory", "dawn"] as const).flatMap((t) => [look(t, true), look(t, false)]);
    for (const from of looks) for (const to of looks) expect(transitionFor(from, to, true)).toBe("fade");
  });
});
