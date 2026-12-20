import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { endingTitles, systemMessages } from "../src/prompts";
import { compileInk, enumeratePaths } from "../src/story";

const paths = enumeratePaths(compileInk(readFileSync(new URL("../script/episode.ink", import.meta.url), "utf8")));
const fixed = Object.values(systemMessages).flatMap((m) => (typeof m === "string" ? [m] : []));

describe("システム音声の文（chibi-tts が読める形）", () => {
  test("日本語だけ：英字・分数を含まない（読めない・誤読する。スパイク E）。固定の文は、数字も含まない", () => {
    for (const m of fixed) expect(m).not.toMatch(/[A-Za-z0-9/]/);
    expect(systemMessages.ending("ひとりで外へ", 4)).not.toMatch(/[A-Za-z/]/);
    expect(fixed.length).toBeGreaterThanOrEqual(6);
  });

  test("動的な文に、題と数が入る", () => {
    const m = systemMessages.ending("闇の中", 4);
    expect(m).toContain("「闇の中」");
    expect(m).toContain("4つ");
  });
});

describe("結末の題", () => {
  test("台本の結末の id と、案内の題が、過不足なく対応する（読み上げる題がない結末を作らない）", () => {
    expect(new Set(Object.keys(endingTitles))).toEqual(new Set(paths.map((p) => p.end)));
  });
});
