import { describe, expect, test } from "bun:test";
import { AGAIN_ID, interpret, voiceOptions } from "../src/voice";

describe("声の選択肢", () => {
  test("画面の選択肢 + 「もう一度」を、順番どおりに作る", () => {
    const o = voiceOptions(["水路へ", "回廊へ"]);
    expect(o.map((x) => x.id)).toEqual(["c0", "c1", AGAIN_ID]);
    expect(o[0]?.vosk).toContain("水路 へ");
  });

  test("語彙のない選択肢は、黙って落とさず、拒否する", () => {
    expect(() => voiceOptions(["水路へ", "知らない言葉"])).toThrow("知らない言葉");
  });

  test("認識の結果を、動作にする：選択・もう一度・棄却", () => {
    expect(interpret("c1", 2)).toEqual({ kind: "pick", index: 1 });
    expect(interpret(AGAIN_ID, 2)).toEqual({ kind: "again" });
    expect(interpret(null, 2)).toEqual({ kind: "reject" });
  });

  test("範囲外・知らない id は、契約違反として、例外にする（別の選択肢への誤確定にしない）", () => {
    expect(() => interpret("c2", 2)).toThrow("c2");
    expect(() => interpret("x", 2)).toThrow("x");
  });
});
