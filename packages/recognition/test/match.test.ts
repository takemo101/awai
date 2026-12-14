import { describe, expect, test } from "vitest";
import { matchOption, normalize, type Option, sceneOptions, surfaceForms } from "../src/index";
import { commands } from "./fixtures/commands";

const opt = (id: string, spoken: string, aliases: string[] = []): Option => ({
  id,
  label: spoken,
  spoken,
  vosk: [],
  aliases,
});

describe("normalize", () => {
  test("全角・カタカナ・句読点・空白をそろえる", () => {
    expect(normalize("ス、イロ！ ＡＢＣ")).toBe("すいろabc");
  });
});

describe("matchOption", () => {
  const scene = commands.scenes.find((s) => s.id === "stuck");
  if (!scene) throw new Error("fixture: stuck がない");
  const options = sceneOptions(commands, scene);

  test("言い換え・前後の言葉があっても、含まれていれば受理する", () => {
    expect(matchOption("えっと、聞き取る", options).choice).toBe("listen");
    expect(matchOption("ききとる", options).choice).toBe("listen");
  });

  test("1 文字の聞き違い（類似度 0.75 以上）は受理し、2 文字違えば棄却する", () => {
    expect(matchOption("ききとれ", options).choice).toBe("listen"); // 4 文字中 1 文字違い
    expect(matchOption("ききそれ", options).choice).toBeNull(); // 4 文字中 2 文字違い
  });

  test("いまの選択肢にない語は、他の場面の語でも選ばない", () => {
    expect(matchOption("水路へ", options).choice).toBeNull();
  });

  test("空・無関係な文は棄却する", () => {
    expect(matchOption("", options).choice).toBeNull();
    expect(matchOption("。、", options).choice).toBeNull();
    expect(matchOption("今日はいい天気ですね", options).choice).toBeNull();
  });

  test("複数の選択肢が同点なら、曖昧として棄却する（誤選択より棄却）", () => {
    const ambiguous = [opt("a", "あお"), opt("b", "あおい")];
    expect(matchOption("あおい", ambiguous).choice).toBeNull();
    expect(matchOption("あお", ambiguous).choice).toBe("a"); // 「あお」だけなら一意
  });
});

describe("語彙の安全性（スパイク A の語彙で、全場面）", () => {
  const sceneList = commands.scenes.map((s) => ({ s, options: sceneOptions(commands, s) }));

  test("どの選択肢の、どの表記も、その場面で、自分自身に照合される", () => {
    for (const { s, options } of sceneList) {
      for (const o of options) {
        for (const form of surfaceForms(o)) {
          expect(matchOption(form, options).choice, `${s.id}/${o.id}/${form}`).toBe(o.id);
        }
      }
    }
  });

  test("独り言の例は、どの場面でも、選択肢に照合されない", () => {
    for (const { s, options } of sceneList) {
      for (const d of commands.distractors) expect(matchOption(d, options).choice, `${s.id}/${d}`).toBeNull();
    }
  });
});
