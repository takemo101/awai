import type { Option } from "@sound-adv/recognition";
import { describe, expect, test } from "vitest";
import { buildGrammar, choiceFromGrammarText } from "../src/vosk-grammar";

const opt = (id: string, vosk: string[]): Option => ({ id, label: id, spoken: id, vosk, aliases: [] });
const options = [opt("water", ["水路 へ", "水路"]), opt("gallery", ["回廊 へ", "回廊"]), opt("cancel", ["取り消し"])];
const g = buildGrammar(options);

describe("Vosk のグラマー", () => {
  test("語句は、全選択肢の語句 + [unk]。分かち書きの空白は、照合では無視する", () => {
    expect(g.phrases).toEqual(["水路 へ", "水路", "回廊 へ", "回廊", "取り消し", "[unk]"]);
    expect(choiceFromGrammarText("水路 へ", g)).toBe("water");
    expect(choiceFromGrammarText("回廊", g)).toBe("gallery");
  });

  test("選択肢でない語（[unk] だけ）・空は、棄却する", () => {
    expect(choiceFromGrammarText("[unk]", g)).toBeNull();
    expect(choiceFromGrammarText("[unk] [unk]", g)).toBeNull();
    expect(choiceFromGrammarText("", g)).toBeNull();
  });

  test("選択肢の語に [unk] が混じっていたら、棄却する（「回廊へは行かない」の聞き違いを、確定しない）", () => {
    expect(choiceFromGrammarText("回廊 へ [unk]", g)).toBeNull();
    expect(choiceFromGrammarText("[unk] 水路", g)).toBeNull();
  });

  test("2 つの選択肢が同じ語句を持つときは、どちらにも確定せず、棄却する", () => {
    const clash = buildGrammar([opt("a", ["回廊 へ"]), opt("b", ["回廊へ"]), opt("c", ["水路"])]);
    expect(choiceFromGrammarText("回廊 へ", clash)).toBeNull();
    expect(choiceFromGrammarText("水路", clash)).toBe("c");
  });

  test("同じ選択肢の中の重複は、棄却にしない", () => {
    const dup = buildGrammar([opt("a", ["水路", "水路"])]);
    expect(choiceFromGrammarText("水路", dup)).toBe("a");
  });
});
