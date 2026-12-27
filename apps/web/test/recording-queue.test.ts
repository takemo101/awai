import type { ClipSpec } from "@sound-adv/story";
import { describe, expect, it } from "vitest";
import { indexAfterSave } from "../src/recorder/queue";

const clip = (id: string): ClipSpec => ({ id, card: "a", role: "N", text: id, dir: "", rate: 1, when: [] });

describe("録ったあとの次の台詞", () => {
  it("並びに残っていれば次へ。未収録だけの表示で消えたら、同じ位置（次の台詞を飛ばさない）", () => {
    expect(indexAfterSave([clip("1"), clip("2")], 0, "1")).toBe(1);
    expect(indexAfterSave([clip("2"), clip("3")], 0, "1")).toBe(0);
  });
});
