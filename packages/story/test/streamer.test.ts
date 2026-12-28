/// <reference types="node" />
/** 配信者の物語（scenarios/streamer）の内容のテスト。読み込み器のテストは story.test.ts。 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { type Cue, choiceKey, isClipId, loadStory, type Story, type StorySource } from "../src/index";

const root = new URL("../../../scenarios/streamer/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const source: StorySource = {
  flow: JSON.parse(read("flow.json")),
  stage: JSON.parse(read("stage.json")),
  vocabulary: JSON.parse(read("vocabulary.json")),
  sounds: JSON.parse(read("sounds.json")),
  scripts: Object.fromEntries(
    readdirSync(new URL("script/", root)).map((f) => [f.replace(/\.md$/, ""), read(`script/${f}`)]),
  ),
};
const story = loadStory(source);

type Line = Extract<Cue, { kind: "line" }>;
const lines = (cues: readonly Cue[]): Line[] => cues.filter((c): c is Line => c.kind === "line");
const texts = (cues: readonly Cue[]) => lines(cues).map((l) => l.text);

/** すべての選択をした人の履歴（条件つきの台詞も、すべて流れる） */
const everything = new Set(story.cards.flatMap((id) => story.card(id).choices.map((c) => choiceKey(id, c.label))));
const all = (s: Story, id: string) => [...s.before(id, everything), ...s.after(id, everything)];

describe("台本", () => {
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
    const begin = story.clips().filter((c) => c.card === "begin");
    expect(begin[0]).toMatchObject({ role: "N", dir: "" });
    expect(begin[0]?.text.startsWith("昼の二時")).toBe(true);
    const shy = begin.find((c) => c.role === "ほし" && c.dir.includes("ふるえる"));
    expect(shy?.text).toContain("はじめまして");
  });

  test("［旧名］は、仮の名前に置き換える（台本の記号を、そのまま読み上げない）", () => {
    const text = texts(all(story, "comment")).join("");
    expect(text).not.toContain("［旧名］");
    expect(text).toContain("ゆず");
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

  test("次の場面：ラベルのある線は選択の言葉で、なければ、ラベルのない線。結末の先は null", () => {
    expect(story.next("open", null)).toBe("comment");
    expect(story.next("recall", "思い出す")).toBe("flash-flame");
    expect(story.next("recall", "休む")).toBe("numb");
    expect(story.next("climax", "伝える")).toBe("end-voice");
    expect(story.next("end-voice", null)).toBeNull();
  });

  test("知らないカードは、例外", () => {
    expect(() => story.card("nope")).toThrow("知らないカード");
    expect(() => story.before("nope", new Set())).toThrow("知らないカード");
  });

  test("react：選ぶ前は「なんて、答える？」だけ。選んだ答えの台詞だけが、あとに残る", () => {
    expect(texts(story.before("react", new Set()))).toEqual(["なんて、答える？"]);
    const after = texts(story.after("react", new Set(["react=人違い"])));
    expect(after).toContain("人違いですよ。よく、言われるんですけど");
    expect(after).not.toContain("……あはは。それでね、袋が");
    expect(after).not.toContain("……そう、です。たぶん、その人です");
  });

  test("spread：最初の答えで、反応のコメントが変わる", () => {
    const deny = texts(story.before("spread", new Set(["react=人違い"])));
    const admit = texts(story.before("spread", new Set(["react=認める"])));
    expect(deny).toContain("切り抜き用に録画してる");
    expect(deny).not.toContain("本人確定");
    expect(admit).toContain("本人確定");
    // 共通の台詞は、どちらにも残る
    expect(deny).toContain("まとめ出てるよ");
    expect(admit).toContain("まとめ出てるよ");
  });

  test("同じ言葉の選択でも、カードが違えば、別の記録（記憶で「休む」と言っても、休んだ版の結末にはならない）", () => {
    const rest = "今日は、寝ます。……ありがとう";
    expect(texts(story.before("end-room", new Set(["recall=休む"])))).not.toContain(rest);
    expect(texts(story.before("end-room", new Set(["fan-dm=休む"])))).toContain(rest);
    // 配信のしかたの「終了」は、山場の「終了」の台詞を出さない
    expect(texts(story.before("end-room", new Set(["main-fork=終了", "close-stream=無視"])))).not.toContain(
      "……最後まで、言えたんだけどな",
    );
  });

  test("山場の「伝える」は、それまでの選択に応じた前置きが入る", () => {
    const said = texts(story.after("climax", new Set(["climax=伝える", "recall=思い出す", "mask-test=認める"])));
    expect(said.slice(0, 2)).toEqual([
      "あのとき、私、何も言えなかったんです",
      "この声も、作った声も、私が出してる声です",
    ]);
    expect(said).not.toContain("まだ、話せないこともあります");
  });

  test("結末へ直行する選択肢だけに、確かめの声がつく", () => {
    const confirmed = story.cards.flatMap((id) =>
      story.card(id).choices.flatMap((c) => (c.confirm === null ? [] : [choiceKey(id, c.label)])),
    );
    expect(confirmed).toEqual([
      "dm-offer=受ける",
      "close-stream=無視",
      "fan-dm=休む",
      "mask-test=押し通す",
      "climax=反論",
      "climax=終了",
    ]);
    const prompt = story.clips().find((c) => c.id === story.card("dm-offer").choices[0]?.confirm);
    expect(prompt?.text).toContain("受ける");
  });

  test("どの分岐を選んでも結末で終わり、全カードと全部の声が、いずれかの経路で使われる", () => {
    const heard = new Set<string>();
    const visited = new Set<string>();
    const endings = new Set<string>();
    const note = (cues: readonly Cue[]) => {
      for (const l of lines(cues)) heard.add(l.clip);
    };
    const walk = (id: string, history: ReadonlySet<string>, path: readonly string[]) => {
      expect(path, "同じ場面へ戻らない").not.toContain(id);
      visited.add(id);
      note(story.before(id, history));
      const { choices } = story.card(id);
      for (const choice of choices.length > 0 ? choices : [null]) {
        let next = history;
        if (choice) {
          heard.add(choice.clip);
          if (choice.confirm !== null) heard.add(choice.confirm);
          next = new Set([...history, choiceKey(id, choice.label)]);
          note(story.after(id, next));
        }
        const to = story.next(id, choice?.label ?? null);
        if (to === null) endings.add(id);
        else walk(to, next, [...path, id]);
      }
    };
    walk(story.start, new Set(), []);
    expect([...endings].sort()).toEqual(["end-consumed", "end-mask", "end-room", "end-voice"]);
    expect(story.cards.filter((id) => story.isEnding(id)).sort()).toEqual([...endings].sort());
    expect(visited).toEqual(new Set(story.cards));
    expect(
      story
        .clips()
        .filter((c) => !heard.has(c.id))
        .map((c) => c.text),
    ).toEqual([]);
  });
});

describe("効果音", () => {
  test("実際のシナリオの音は、すべて素材の指定（sfx.json と耳鳴り）にある", () => {
    const sfx = JSON.parse(read("sfx.json")) as { sounds: { id: string }[] };
    const made = new Set([...sfx.sounds.map((x) => x.id), "S9"]);
    expect(story.sounds().filter((id) => !made.has(id))).toEqual([]);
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
      ...story.card(id).choices.flatMap((c) => (c.confirm === null ? [c.clip] : [c.clip, c.confirm])),
    ]);
    expect(new Set(ids)).toEqual(new Set(played));
  });
});

describe("場面ごとの音の一覧（先に読み込む分）", () => {
  test("どのカードも、鳴らしうる声・効果音・曲が、すべて一覧にある（漏れると、鳴らすときに止まる）", () => {
    for (const id of story.cards) {
      const { choices, music, ambience, enter } = story.card(id);
      const cues = all(story, id);
      const assets = story.assets(id);
      const clips = [
        ...lines(cues).map((l) => l.clip),
        ...choices.flatMap((c) => (c.confirm === null ? [c.clip] : [c.clip, c.confirm])),
      ];
      const sounds = [...ambience, ...enter, ...cues.flatMap((c) => (c.kind === "sfx" ? c.sounds : []))].map(
        (s) => s.id,
      );
      const tracks = [
        ...(music ? [music.id] : []),
        ...cues.flatMap((c) => (c.music && "play" in c.music ? [c.music.play.id] : [])),
      ];
      expect(clips.filter((c) => !assets.clips.includes(c))).toEqual([]);
      expect(sounds.filter((s) => !assets.sounds.includes(s))).toEqual([]);
      expect(tracks.filter((t) => !assets.music.includes(t))).toEqual([]);
    }
  });
});
