import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { choiceTail, expectedPositions, spokenForms, validateChoicePrompt } from "../src/choices";
import { compileInk, enumeratePaths, newStory, readBlock, type StoryLine } from "../src/story";

const line = (text: string, over: Partial<StoryLine> = {}): StoryLine => ({
  role: "choice",
  text,
  gapMs: null,
  pos: 0,
  sig: 1,
  amb: null,
  sfx: null,
  end: null,
  ...over,
});
const left = (t: string) => line(t, { pos: -60 });
const right = (t: string) => line(t, { pos: 60 });
const inner = (t: string) => line(t, { role: "inner" });

describe("選択肢を、音声だけで伝える検査（F28）", () => {
  test("正しい台本：選択肢の言葉を、順に（左→右）読み上げている", () => {
    expect(() => validateChoicePrompt([inner("どっちだ。"), left("水路へ。"), right("回廊へ。")], ["水路へ", "回廊へ"])).not.toThrow();
  });

  test("言い方が少し違っても、言葉が含まれていれば通る（語尾の「へ」は省ける）", () => {
    expect(() => validateChoicePrompt([left("水路。"), right("回廊に、向かう。")], ["水路へ", "回廊へ"])).not.toThrow();
  });

  test("選択肢の言葉が、音声に入っていなければ、拒否する（画面にしか出ない）", () => {
    expect(() => validateChoicePrompt([left("左へ。"), right("回廊へ。")], ["水路へ", "回廊へ"])).toThrow("水路へ");
  });

  test("選択肢の声の台詞が足りない・多いと、拒否する（ナレーターが選択肢を読む形も、拒否）", () => {
    expect(() => validateChoicePrompt([line("水路へ。", { role: "narrator" })], ["水路へ", "回廊へ"])).toThrow("同じ数");
    expect(() => validateChoicePrompt([left("水路へ。"), left("水路へ。"), right("回廊へ。")], ["水路へ", "回廊へ"])).toThrow("同じ数");
  });

  test("言葉の順番が、選択肢の順番とずれると、拒否する（1 つ目が左、と覚えられるように）", () => {
    expect(() => validateChoicePrompt([left("回廊へ。"), right("水路へ。")], ["水路へ", "回廊へ"])).toThrow("入っていない");
  });

  test("定位が、順番に合わないと、拒否する", () => {
    expect(() => validateChoicePrompt([right("水路へ。"), left("回廊へ。")], ["水路へ", "回廊へ"])).toThrow("定位");
    expect(() => validateChoicePrompt([left("a。"), right("b。"), right("c。")], ["a", "b", "c"])).toThrow("定位");
  });

  test("3 つなら、中央が正面。1 つ・4 つ以上は、拒否する", () => {
    expect(expectedPositions(3)).toEqual([-1, 0, 1]);
    expect(() => validateChoicePrompt([left("あ。"), line("い。"), right("う。")], ["あ", "い", "う"])).not.toThrow();
    expect(() => validateChoicePrompt([left("あ。")], ["あ"])).toThrow("2〜3 個");
  });

  test("語尾の「へ」の扱い：2 文字より長い語だけ、省ける", () => {
    expect(spokenForms("水路へ")).toEqual(["水路へ", "水路"]);
    expect(spokenForms("へ")).toEqual(["へ"]);
  });

  test("末尾に連続する選択肢の声だけを、選択肢の読み上げとして取り出す", () => {
    const tail = choiceTail([left("前の選択肢の声。"), inner("間の台詞"), left("水路へ。"), right("回廊へ。")]);
    expect(tail.map((l) => l.text)).toEqual(["水路へ。", "回廊へ。"]);
  });
});

describe("読み込みの境界で拒否される（ink から）", () => {
  const source = (spoken: string) =>
    [
      "-> fork",
      "=== fork ===",
      "どっちだ。 # who:inner",
      `${spoken} # who:choice # pos:-60`,
      "回廊へ。 # who:choice # pos:60",
      "* [水路へ] -> done",
      "* [回廊へ] -> done",
      "=== done ===",
      "おわり。 # who:narrator # end:x",
      "-> END",
    ].join("\n");

  test("選択肢の言葉を言っている台本は、読み込める", () => {
    expect(readBlock(newStory(compileInk(source("水路へ。")))).choices).toEqual(["水路へ", "回廊へ"]);
  });

  test("言っていない台本は、読み込みで例外（ビルドの拒否）", () => {
    expect(() => readBlock(newStory(compileInk(source("左へ。"))))).toThrow("画面にしか出ない");
  });

  test("実際の台本は、全経路で、この検査を通っている", () => {
    const paths = enumeratePaths(compileInk(readFileSync(new URL("../script/episode.ink", import.meta.url), "utf8")));
    expect(paths).toHaveLength(8);
  });
});
