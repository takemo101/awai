/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { type Cue, isClipId, loadStory, type Story, type StorySource } from "../src/index";

const root = new URL("../../../scenarios/streamer/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const source: StorySource = {
  flow: JSON.parse(read("flow.json")),
  stage: JSON.parse(read("stage.json")),
  vocabulary: JSON.parse(read("vocabulary.json")),
  scripts: Object.fromEntries(
    readdirSync(new URL("script/", root)).map((f) => [f.replace(/\.md$/, ""), read(`script/${f}`)]),
  ),
};
const story = loadStory(source);

type Line = Extract<Cue, { kind: "line" }>;
const lines = (cues: readonly Cue[]): Line[] => cues.filter((c): c is Line => c.kind === "line");
const texts = (cues: readonly Cue[]) => lines(cues).map((l) => l.text);

/** すべての選択をした人の履歴（条件つきの台詞も、すべて流れる） */
const everything = new Set(story.cards.flatMap((id) => story.card(id).choices.map((c) => c.label)));
const all = (s: Story, id: string) => [...s.before(id, everything), ...s.after(id, everything)];

/** 1 枚だけの物語。台本の読み方を、小さな入力で確かめる */
const tiny = (script: string, edges: unknown[] = [], vocabulary: unknown = {}): StorySource => ({
  flow: { cards: [{ id: "a" }, { id: "b" }], edges },
  stage: {
    start: "a",
    range: ["a"],
    oldName: "ゆず",
    cards: { a: { scene: 0 } },
    ambience: { "0": { freq: 1, gain: 0.01 } },
  },
  vocabulary,
  scripts: { a: script },
});

describe("台本の読み取り", () => {
  test("一つの台詞に「」が並ぶとき、一つずつの台詞にする（コメントは、一つずつ読まれる）", () => {
    const c = lines(all(story, "open")).filter((l) => l.role === "C");
    expect(c.slice(0, 3).map((l) => l.text)).toEqual(["おお", "えらい", "いりません"]);
  });

  test("台詞のない役の演出・音の指定は、台詞にしない。音の指定は sfx", () => {
    const begin = all(story, "begin");
    expect(begin.some((c) => c.kind === "sfx")).toBe(true);
    expect(lines(begin).every((l) => l.text !== "" && !l.text.includes("（音）"))).toBe(true);
  });

  test("演出の指示を取り出す。ナレーターは「」がなくても台詞", () => {
    const begin = lines(all(story, "begin"));
    expect(begin[0]).toMatchObject({ role: "N", dir: "" });
    expect(begin[0]?.text.startsWith("昼の二時")).toBe(true);
    const shy = begin.find((l) => l.role === "ほし" && l.dir.includes("ふるえる"));
    expect(shy?.text).toContain("はじめまして");
  });

  test("声にならない台詞（「……」だけ）は、声にせず、沈黙にする。言葉があれば、台詞のまま", () => {
    const cues = loadStory(tiny("- **I**：「……」\n- **I**：「……え？」\n")).before("a", new Set());
    expect(cues.map((c) => c.kind)).toEqual(["sfx", "line"]);
    expect(cues[0]?.text).toContain("沈黙");
  });

  test("［旧名］は、仮の名前に置き換える（台本の記号を、そのまま読み上げない）", () => {
    const text = texts(all(story, "comment")).join("");
    expect(text).not.toContain("［旧名］");
    expect(text).toContain("ゆず");
  });

  test("「選択」の節が終わって、条件のない見出しに入ったら、条件は解ける（共通の台詞が、選んだ人にだけにならない）", () => {
    const s = loadStory(tiny("## 「人違い」\n- **I**：「あ」\n## 共通\n- **I**：「い」\n"));
    expect(texts(s.before("a", new Set()))).toEqual(["い"]);
    expect(texts(s.before("a", new Set(["人違い"])))).toEqual(["あ", "い"]);
  });

  test("範囲の台本は、すべて読めて、台詞が 1 行以上ある", () => {
    for (const id of story.cards) expect(lines(all(story, id)).length, id).toBeGreaterThan(0);
  });
});

describe("選択による分かれ方", () => {
  const labels = (id: string) => story.card(id).choices.map((c) => c.label);

  test("選択肢は、線の言葉から（react は 3 つ・recall は 2 つ・選択のない場面は空）", () => {
    expect(labels("react")).toEqual(["流す", "人違い", "認める"]);
    expect(labels("recall")).toEqual(["思い出す", "休む"]);
    expect(labels("open")).toEqual([]);
  });

  test("選択肢には、声で聞き取る語彙がつく", () => {
    expect(story.card("react").choices[1]?.forms).toEqual({
      vosk: ["人違い"],
      aliases: ["ひとちがい", "人違い", "人違いです"],
    });
  });

  test("次の場面：ラベルのある線は選択の言葉で、なければ、ラベルのない線。範囲の先は null", () => {
    expect(story.next("open", null)).toBe("comment");
    expect(story.next("recall", "思い出す")).toBe("flash-flame");
    expect(story.next("recall", "休む")).toBe("numb");
    expect(story.next("react", "認める")).toBe("spread");
    expect(story.next("mother", null)).toBeNull();
  });

  test("知らないカード・範囲の外のカードは、例外", () => {
    expect(() => story.card("boss-voice")).toThrow("知らないカード");
    expect(() => story.before("nope", new Set())).toThrow("知らないカード");
  });

  test("react：選ぶ前は「なんて、答える？」だけ。選んだ答えの台詞だけが、あとに残る", () => {
    expect(texts(story.before("react", new Set()))).toEqual(["なんて、答える？"]);
    const after = texts(story.after("react", new Set(["人違い"])));
    expect(after).toContain("人違いですよ。よく、言われるんですけど");
    expect(after).not.toContain("……あはは。それでね、袋が");
    expect(after).not.toContain("……そう、です。たぶん、その人です");
  });

  test("spread：一行の条件（「人違い」：C…）が、最初の答えで変わる反応になる", () => {
    const deny = texts(story.before("spread", new Set(["人違い"])));
    const admit = texts(story.before("spread", new Set(["認める"])));
    expect(deny).toContain("切り抜き用に録画してる");
    expect(deny).not.toContain("本人確定");
    expect(admit).toContain("本人確定");
    expect(admit).not.toContain("切り抜き用に録画してる");
    // 共通の台詞は、どちらにも残る
    expect(deny).toContain("まとめ出てるよ");
    expect(admit).toContain("まとめ出てるよ");
  });

  test("recall：台詞のあとに選ぶ（選ぶ前＝すべて）", () => {
    expect(lines(story.before("recall", new Set())).length).toBeGreaterThan(3);
    expect(story.after("recall", everything)).toEqual([]);
  });
});

describe("声の id", () => {
  const clips = story.clips();

  test("生成済みの音声の id と一致する（変わると、手元の音声が使えなくなる）", () => {
    const idOf = (text: string) => clips.find((c) => c.text.startsWith(text))?.id;
    expect(idOf("昼の二時")).toBe("v-42422dbb");
    expect(idOf("えっと……聞こえてますか")).toBe("v-f4f3985a"); // 演出で速さが変わる台詞
    expect(story.card("react").choices[0]?.clip).toBe("v-7bddec8b"); // 選択肢の読み上げ
  });

  test("clips は、鳴らしうる声（台詞と選択肢）を、重複なく、すべて含む", () => {
    const ids = clips.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(isClipId)).toBe(true);
    const played = story.cards.flatMap((id) => [
      ...lines(all(story, id)).map((l) => l.clip),
      ...story.card(id).choices.map((c) => c.clip),
    ]);
    expect(new Set(ids)).toEqual(new Set(played));
  });

  test("isClipId は、パスを含む名前などを通さない", () => {
    expect(isClipId("v-0123abcd")).toBe(true);
    for (const s of ["v-0123ABCD", "v-0123abc", "../v-0123abcd", "v-0123abcd.wav"]) expect(isClipId(s), s).toBe(false);
  });
});

describe("読み込みの検査", () => {
  const edges = [{ from: "a", to: "b", label: "流す" }];
  const vocabulary = { 流す: { vosk: ["流す"], aliases: [] } };

  test("選択肢の語彙がなければ、止まる", () => {
    expect(() => loadStory(tiny("", edges, vocabulary))).not.toThrow();
    expect(() => loadStory(tiny("", edges))).toThrow("語彙がない選択肢：「流す」");
  });

  test("知らない役は、黙って落とさず、止まる", () => {
    expect(() => loadStory(tiny("- **ほしの録音**：「あ」"))).toThrow("未知の役「ほしの録音」");
    expect(() => loadStory(tiny("- **選択**：「あ」"))).toThrow("未知の役");
  });

  test("知らないカードへの線があれば、止まる", () => {
    expect(() => loadStory(tiny("", [{ from: "a", to: "zzz" }]))).toThrow("知らないカード「zzz」");
  });

  test("範囲のカードに、台本か、場面の環境音がなければ、止まる", () => {
    expect(() => loadStory({ ...source, scripts: {} })).toThrow("台本がない");
    expect(() => loadStory({ ...source, stage: { ...(source.stage as object), ambience: {} } })).toThrow("環境音");
  });

  test("形の違うデータは、止まる", () => {
    expect(() => loadStory({ ...source, flow: null })).toThrow("flow.json：オブジェクトではない");
    expect(() => loadStory({ ...source, vocabulary: { 流す: { vosk: "流す", aliases: [] } } })).toThrow(
      "「流す」.vosk",
    );
  });
});
