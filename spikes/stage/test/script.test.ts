import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { choicesOf, nextOf, SLICE } from "../src/flow";
import { applicable, type Cue, DEMO_OLD_NAME, isSilentText, type Line, parseScript, splitAtChoice } from "../src/script";

const load = (id: string): Cue[] => parseScript(readFileSync(new URL(`../../../scenarios/streamer/script/${id}.md`, import.meta.url), "utf8"));
const lines = (cues: readonly Cue[]): Line[] => cues.filter((c): c is Line => c.kind === "line");

describe("台本の読み取り", () => {
  test("一つの台詞に「」が並ぶとき、一つずつの台詞にする（コメントは、一つずつ読まれる）", () => {
    const open = lines(load("open"));
    const c = open.filter((l) => l.role === "C").map((l) => l.text);
    expect(c.slice(0, 3)).toEqual(["おお", "えらい", "いりません"]);
  });

  test("台詞のない役の演出・音の指定は、台詞にしない。音の指定は sfx", () => {
    const begin = load("begin");
    expect(begin.some((c) => c.kind === "sfx")).toBe(true);
    expect(lines(begin).every((l) => l.text !== "" && !l.text.includes("（音）"))).toBe(true);
  });

  test("演出の指示を取り出す。ナレーターは「」がなくても台詞", () => {
    const begin = lines(load("begin"));
    expect(begin[0]).toMatchObject({ role: "N", dir: "" });
    expect(begin[0]?.text.startsWith("昼の二時")).toBe(true);
    const shy = begin.find((l) => l.role === "ほし" && l.dir.includes("ふるえる"));
    expect(shy?.text).toContain("はじめまして");
  });

  test("声にならない台詞（「……」だけ）は、声にせず、沈黙にする", () => {
    expect(isSilentText("……")).toBe(true);
    expect(isSilentText("……え？")).toBe(false);
    const comment = load("comment");
    expect(comment.some((c) => c.kind === "sfx" && c.text.includes("沈黙"))).toBe(true);
    expect(lines(comment).every((l) => !isSilentText(l.text))).toBe(true);
  });

  test("［旧名］は、デモの仮の名前に置き換える（台本の記号を、そのまま読み上げない）", () => {
    const text = lines(load("comment")).map((l) => l.text).join("");
    expect(text).not.toContain("［旧名］");
    expect(text).toContain(DEMO_OLD_NAME);
  });

  test("「選択」の節が終わって、条件のない見出しに入ったら、条件は解ける（共通の台詞が、選んだ人にだけにならない）", () => {
    const cues = parseScript("## 「人違い」\n- **I**：「あ」\n## 共通\n- **I**：「い」\n");
    expect(cues.map((c) => c.when)).toEqual(["人違い", null]);
  });

  test("知らない役は、黙って落とさず、止まる", () => {
    expect(() => parseScript("- **ほしの録音**：「あ」")).toThrow("未知の役");
  });

  test("デモの範囲の台本は、すべて読めて、どの役も既知（台詞が 1 行以上ある）", () => {
    for (const id of SLICE) expect(lines(load(id)).length, id).toBeGreaterThan(0);
  });
});

describe("選択による分かれ方", () => {
  test("選択肢は、線の言葉から（react は 3 つ・recall は 2 つ・選択のない場面は空）", () => {
    expect(choicesOf("react")).toEqual(["流す", "人違い", "認める"]);
    expect(choicesOf("recall")).toEqual(["思い出す", "休む"]);
    expect(choicesOf("open")).toEqual([]);
  });

  test("次の場面：ラベルのある線は選択の言葉で、なければ、ラベルのない線", () => {
    expect(nextOf("open", null)).toBe("comment");
    expect(nextOf("recall", "思い出す")).toBe("flash-flame");
    expect(nextOf("recall", "休む")).toBe("numb");
    expect(nextOf("react", "認める")).toBe("spread");
  });

  test("react：選ぶ前は「なんて、答える？」だけ。選んだ答えの台詞だけが、あとに残る", () => {
    const cues = load("react");
    const { before, rest } = splitAtChoice(cues, choicesOf("react"));
    expect(lines(before).map((l) => l.text)).toEqual(["なんて、答える？"]);
    const after = lines(applicable(rest, new Set(["人違い"]))).map((l) => l.text);
    expect(after).toContain("人違いですよ。よく、言われるんですけど");
    expect(after).not.toContain("……あはは。それでね、袋が");
    expect(after).not.toContain("……そう、です。たぶん、その人です");
  });

  test("spread：一行の条件（「人違い」：C…）が、最初の答えで変わる反応になる", () => {
    const cues = load("spread");
    const deny = lines(applicable(cues, new Set(["人違い"]))).map((l) => l.text);
    const admit = lines(applicable(cues, new Set(["認める"]))).map((l) => l.text);
    expect(deny).toContain("切り抜き用に録画してる");
    expect(deny).not.toContain("本人確定");
    expect(admit).toContain("本人確定");
    expect(admit).not.toContain("切り抜き用に録画してる");
    // 共通の台詞は、どちらにも残る
    expect(deny).toContain("まとめ出てるよ");
    expect(admit).toContain("まとめ出てるよ");
  });

  test("mother：「思い出す」「休む」の節は、選んだ人にだけ。どちらも選ばなければ出ない", () => {
    const cues = load("mother");
    const recalled = lines(applicable(cues, new Set(["思い出す"]))).map((l) => l.text);
    const rested = lines(applicable(cues, new Set(["休む"]))).map((l) => l.text);
    const neither = lines(applicable(cues, new Set())).map((l) => l.text);
    expect(recalled).toContain("ごめんね、お母さん。私、うまくやれなかった");
    expect(recalled).not.toContain("わかってる。わかってるよ");
    expect(rested).toContain("わかってる。わかってるよ");
    expect(neither).not.toContain("わかってる。わかってるよ");
    expect(neither).not.toContain("ごめんね、お母さん。私、うまくやれなかった");
  });

  test("recall：台詞のあとに選ぶ（選ぶ前＝すべて）", () => {
    const { before, rest } = splitAtChoice(load("recall"), choicesOf("recall"));
    expect(lines(before).length).toBeGreaterThan(3);
    expect(rest).toEqual([]);
  });
});
