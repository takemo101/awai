import { describe, expect, test } from "vitest";
import { presentation, wordsVisible } from "../src/game/text";

describe("画面に出す文字", () => {
  test("文字なし：台詞は、何も出さない", () => {
    for (const role of ["N", "I", "C", "上司"] as const) expect(presentation(role, "none")).toBeNull();
  });

  test("抽象：周りの声はコメント、心の声は字幕。ほかは出さない", () => {
    for (const role of ["C", "上司", "同僚", "事務所"] as const) expect(presentation(role, "abstract")).toBe("comment");
    expect(presentation("I", "abstract")).toBe("inner");
    for (const role of ["N", "ほし", "DM"] as const) expect(presentation(role, "abstract")).toBeNull();
  });

  test("全文：すべての台詞を出す（周りの声は、コメントのまま）", () => {
    for (const role of ["N", "ほし", "DM"] as const) expect(presentation(role, "full")).toBe("caption");
    expect(presentation("I", "full")).toBe("inner");
    expect(presentation("C", "full")).toBe("comment");
  });

  test("選択肢の言葉：文字なしでも、声が使えなければ残す（押して選べるように）", () => {
    expect(wordsVisible(true, "none", true)).toBe(false);
    expect(wordsVisible(true, "none", false)).toBe(true);
    expect(wordsVisible(true, "abstract", true)).toBe(true);
    expect(wordsVisible(false, "full", false)).toBe(false);
  });
});
