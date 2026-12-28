import { describe, expect, test } from "vitest";
import { type Cue, isClipId, loadStory, type StorySource } from "../src/index";

type Line = Extract<Cue, { kind: "line" }>;
const lines = (cues: readonly Cue[]): Line[] => cues.filter((c): c is Line => c.kind === "line");
const texts = (cues: readonly Cue[]) => lines(cues).map((l) => l.text);

/** 1 枚だけの物語。台本の読み方を、小さな入力で確かめる */
const tiny = (
  script: string,
  edges: unknown[] = [],
  vocabulary: unknown = {},
  sounds: unknown = { cards: { a: { ambience: [] } } },
): StorySource => ({
  flow: {
    cards: [
      { id: "a", title: "A" },
      { id: "b", title: "B" },
    ],
    edges,
  },
  stage: {
    start: "a",
    range: ["a"],
    oldName: "ゆず",
    confirmPrompt: "{label}で、いいですか",
    cards: { a: { scene: 0 } },
  },
  vocabulary,
  sounds,
  scripts: { a: script },
});

describe("台本の読み取り", () => {
  test("声にならない台詞（「……」だけ）は、声にせず、沈黙にする。言葉があれば、台詞のまま", () => {
    const cues = loadStory(tiny("- **I**：「……」\n- **I**：「……え？」\n")).before("a", new Set());
    expect(cues.map((c) => c.kind)).toEqual(["sfx", "line"]);
    expect(cues[0]?.text).toContain("沈黙");
  });

  const ab = [{ from: "a", to: "b", label: "人違い" }];
  const words = { 人違い: { vosk: ["人違い"], aliases: [] } };

  test("条件のある節が終わって、条件のない見出しに入ったら、条件は解ける（共通の台詞が、選んだ人にだけにならない）", () => {
    const s = loadStory(tiny("## 「人違い」 [a=人違い]\n- **I**：「あ」\n## 共通\n- **I**：「い」\n", ab, words));
    expect(texts(s.after("a", new Set()))).toEqual(["い"]);
    expect(texts(s.after("a", new Set(["a=人違い"])))).toEqual(["あ", "い"]);
  });

  test("節の条件と行の条件は、両方とも満たしたときだけ（かつ）", () => {
    const s = loadStory(
      tiny(
        "## [a=人違い]\n- [a=流す] **I**：「両方」\n- **I**：「節だけ」\n",
        [...ab, { from: "a", to: "b", label: "流す" }],
        { ...words, 流す: { vosk: ["流す"], aliases: [] } },
      ),
    );
    expect(texts(s.after("a", new Set(["a=人違い"])))).toEqual(["節だけ"]);
    expect(texts(s.after("a", new Set(["a=流す"])))).toEqual([]);
    expect(texts(s.after("a", new Set(["a=人違い", "a=流す"])))).toEqual(["両方", "節だけ"]);
  });

  test("どのカードの選択か分からない条件は、黙って流さず、止まる", () => {
    expect(() => loadStory(tiny("## 「人違い」\n- **I**：「あ」", ab, words))).toThrow("[カード=選択肢]");
    expect(() => loadStory(tiny("- 「人違い」：**C**「あ」", ab, words))).toThrow("[カード=選択肢]");
    expect(() => loadStory(tiny("- [人違い] **C**：「あ」", ab, words))).toThrow("[カード=選択肢]");
    expect(() => loadStory(tiny("- [b=人違い] **C**：「あ」", ab, words))).toThrow("条件 [b=人違い] の選択がない");
  });
});

describe("効果音の指定", () => {
  const script = "- （音）通知がひとつ。\n- （音）沈黙。";
  const card = (a: unknown) => tiny(script, [], {}, { cards: { a } });

  test("台本の音の行に音を結ぶ。指定のない行は、間だけ", () => {
    const s = loadStory(card({ ambience: [], lines: { "（音）通知がひとつ。": [{ id: "S1", db: -9 }] } }));
    expect(s.before("a", new Set()).map((c) => (c.kind === "sfx" ? c.sounds : null))).toEqual([
      [{ id: "S1", db: -9, at: 0, seconds: null }],
      [],
    ]);
    expect(s.sounds()).toEqual(["S1"]);
  });

  test("台本を直して行の文が変わったら、音が黙って消えず、読み込みで止まる", () => {
    const bad = card({ ambience: [], lines: { "（音）通知がふたつ。": [{ id: "S1", db: -9 }] } });
    expect(() => loadStory(bad)).toThrow("台本にない音の行");
  });

  test("大きすぎる音量は、読み込まない（N5）", () => {
    expect(() => loadStory(card({ ambience: [{ id: "E1", db: 12 }] }))).toThrow("dB の外");
  });

  test("指定のないカードは、黙って無音にせず、止まる", () => {
    expect(() => loadStory(tiny(script, [], {}, { cards: {} }))).toThrow('cards["a"]');
  });
});

describe("曲の指定", () => {
  const script = "- **ほし**：「こんにちは」\n- （音）通知がひとつ。";
  const card = (a: unknown) => tiny(script, [], {}, { cards: { a: { ambience: [], ...(a as object) } } });

  test("場面の始まりの曲と、台詞・音の行での変化を結ぶ", () => {
    const s = loadStory(
      card({
        music: { id: "M2", db: -7 },
        musicAt: { こんにちは: { stop: "tape" }, "（音）通知がひとつ。": { id: "M5", db: -8, loop: false } },
      }),
    );
    expect(s.card("a").music).toEqual({ id: "M2", db: -7, loop: true, muffle: null, rate: 1, wobble: 0 });
    expect(s.before("a", new Set()).map((c) => c.music)).toEqual([
      { stop: "tape" },
      { play: { id: "M5", db: -8, loop: false, muffle: null, rate: 1, wobble: 0 } },
    ]);
    expect(s.music().toSorted()).toEqual(["M2", "M5"]);
  });

  test("台本を直して行の文が変わったら、曲の変化が黙って消えず、読み込みで止まる", () => {
    expect(() => loadStory(card({ musicAt: { こんばんは: { stop: "cut" } } }))).toThrow("台本にない");
  });

  test.each([
    [{ music: { id: "M2", db: 12 } }, "dB の外"],
    [{ music: { id: "M2", db: -7, rate: 0 } }, "0.5〜2 の外"],
    [{ musicAt: { こんにちは: { stop: "halt" } } }, "どれでもない"],
  ])("おかしな指定 %j は、読み込まない", (spec, message) => {
    expect(() => loadStory(card(spec))).toThrow(message);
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

  test("範囲のカードに、台本がなければ、止まる", () => {
    expect(() => loadStory({ ...tiny(""), scripts: {} })).toThrow("台本がない");
  });

  test("形の違うデータは、止まる", () => {
    expect(() => loadStory({ ...tiny(""), flow: null })).toThrow("flow.json：オブジェクトではない");
    expect(() => loadStory({ ...tiny(""), vocabulary: { 流す: { vosk: "流す", aliases: [] } } })).toThrow(
      "「流す」.vosk",
    );
  });
});

describe("書き間違いは、黙って通さない", () => {
  const line = (label?: string) => ({ from: "a", to: "b", ...(label ? { label } : {}) });
  const words = { x: { vosk: ["x"], aliases: [] } };

  test.each([
    ["同じ言葉の線が 2 本", [line("x"), line("x")]],
    ["言葉のない線が 2 本", [line(), line()]],
    ["言葉のある線とない線の混在", [line("x"), line()]],
  ])("%s", (_, edges) => {
    expect(() => loadStory(tiny("", edges, words))).toThrow("1 つに決まらない");
  });

  const stageWith = (change: object): StorySource => {
    const base = tiny("");
    return { ...base, stage: { ...(base.stage as object), ...change } };
  };

  test.each<[string, StorySource, string]>([
    ["stage.json", stageWith({ confirmPromt: "x" }), "知らないキー「confirmPromt」"],
    ["stage.json のカード", stageWith({ cards: { a: { scene: 0, confrim: [] } } }), "知らないキー「confrim」"],
    ["範囲の外のカードの指定", stageWith({ cards: { a: { scene: 0 }, b: { scene: 1 } } }), "「b」が range にない"],
    ["語彙", tiny("", [], { x: { vosk: ["x"], aliases: [], alias: [] } }), "知らないキー「alias」"],
  ])("%s", (_, source, message) => {
    expect(() => loadStory(source)).toThrow(message);
  });

  test("音の指定の知らないキー", () => {
    const sounds = { cards: { a: { ambience: [], musci: { id: "M1", db: 0 } } } };
    expect(() => loadStory(tiny("", [], {}, sounds))).toThrow("知らないキー「musci」");
    const layer = { cards: { a: { ambience: [{ id: "E1", db: 0, seconds: 3 }] } } };
    expect(() => loadStory(tiny("", [], {}, layer))).toThrow("知らないキー「seconds」");
  });
});

describe("場面の意味（tone）", () => {
  const stageWith = (tone: string): StorySource => {
    const base = tiny("- **N**：「あ」");
    return { ...base, stage: { ...(base.stage as object), cards: { a: { scene: 0, tone } } } };
  };

  test("指定した意味が、カードに出る。指定がなければ null", () => {
    expect(loadStory(stageWith("memory")).card("a").tone).toBe("memory");
    expect(loadStory(tiny("- **N**：「あ」")).card("a").tone).toBeNull();
  });

  test("知らない意味は、読み込みで失敗する（黙って、ふつうの場面にしない）", () => {
    expect(() => loadStory(stageWith("memroy"))).toThrow("memroy");
  });
});

describe("isClipId", () => {
  test("isClipId は、パスを含む名前などを通さない", () => {
    expect(isClipId("v-0123abcd")).toBe(true);
    for (const s of ["v-0123ABCD", "v-0123abc", "../v-0123abcd", "v-0123abcd.wav"]) expect(isClipId(s), s).toBe(false);
  });
});
