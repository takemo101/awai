import { Compiler, Story } from "inkjs/full";
import { validateChoicePrompt } from "./choices";
import { isRole, type Role } from "./roles";

/** ink の 1 行（台詞）。タグは、読み込みの境界で、一度だけ検査して、この形にする。 */
export interface StoryLine {
  role: Role;
  text: string;
  /** 直前の間（ms）。null なら役の既定 */
  gapMs: number | null;
  /** 定位の角度（度。負が左・正が右・0 が正面） */
  pos: number;
  /** 無線の電波（0〜1） */
  sig: number;
  /** この台詞から切り替える環境音 */
  amb: Ambience | null;
  /** この台詞の頭で鳴らす効果音 */
  sfx: Sfx | null;
  /** 結末の id（最後の台詞） */
  end: string | null;
}

const AMBIENCES = ["cave", "water", "wind", "hall"] as const;
const SFXS = ["rumble", "splash", "steps"] as const;
export type Ambience = (typeof AMBIENCES)[number];
export type Sfx = (typeof SFXS)[number];
const isAmbience = (s: string): s is Ambience => (AMBIENCES as readonly string[]).includes(s);
const isSfx = (s: string): s is Sfx => (SFXS as readonly string[]).includes(s);

function tagMap(tags: readonly string[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const t of tags) {
    const i = t.indexOf(":");
    if (i < 1) throw new Error(`タグの形が不正：「${t}」（key:value）`);
    const k = t.slice(0, i).trim();
    if (m.has(k)) throw new Error(`タグ ${k} が重複している`);
    m.set(k, t.slice(i + 1).trim());
  }
  return m;
}

function num(m: Map<string, string>, key: string, lo: number, hi: number, dflt: number, line: string): number {
  const v = m.get(key);
  if (v === undefined) return dflt;
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`タグ ${key}:${v} が範囲外（${lo}〜${hi}）：「${line}」`);
  return n;
}

export function parseLine(text: string, tags: readonly string[]): StoryLine {
  const m = tagMap(tags);
  const who = m.get("who");
  if (!who || !isRole(who)) throw new Error(`who が不正または未指定：「${text}」`);
  const ambTag = m.get("amb");
  if (ambTag !== undefined && !isAmbience(ambTag)) throw new Error(`amb:${ambTag} は未定義：「${text}」`);
  const sfxTag = m.get("sfx");
  if (sfxTag !== undefined && !isSfx(sfxTag)) throw new Error(`sfx:${sfxTag} は未定義：「${text}」`);
  for (const k of m.keys()) {
    if (!["who", "gap", "pos", "sig", "amb", "sfx", "end"].includes(k)) throw new Error(`未知のタグ ${k}：「${text}」`);
  }
  return {
    role: who,
    text,
    gapMs: m.has("gap") ? num(m, "gap", 0, 5000, 0, text) : null,
    pos: num(m, "pos", -90, 90, 0, text),
    sig: num(m, "sig", 0, 1, 1, text),
    amb: ambTag ?? null,
    sfx: sfxTag ?? null,
    end: m.get("end") ?? null,
  };
}

export function compileInk(source: string): string {
  const compiler = new Compiler(source);
  const story = compiler.Compile();
  const errors = [...compiler.errors];
  if (errors.length > 0) throw new Error(`ink のコンパイルに失敗：\n${errors.join("\n")}`);
  return story.ToJson() ?? "";
}

export const newStory = (json: string): Story => new Story(json);

export interface Block {
  lines: StoryLine[];
  /** 選択肢の文言（ink の `* [..]` の中身）。空なら、物語の終わり */
  choices: string[];
}

/** 選択肢か終わりまで進めて、そこまでの台詞を返す。 */
export function readBlock(story: Story): Block {
  const lines: StoryLine[] = [];
  while (story.canContinue) {
    const text = (story.Continue() ?? "").trim();
    if (text !== "") lines.push(parseLine(text, story.currentTags ?? []));
  }
  const choices = story.currentChoices.map((c) => c.text);
  if (choices.length > 0) validateChoicePrompt(lines, choices);
  return { lines, choices };
}

export interface StoryPath {
  /** 選んだ選択肢の文言 */
  choices: string[];
  lines: StoryLine[];
  /** 結末の id */
  end: string;
}

/** すべての選択の組み合わせを、1 回ずつたどる（砂時計型の合流を、展開する）。 */
export function enumeratePaths(json: string): StoryPath[] {
  const story = newStory(json);
  const paths: StoryPath[] = [];
  const walk = (choices: string[], lines: StoryLine[]): void => {
    const block = readBlock(story);
    const all = [...lines, ...block.lines];
    if (block.choices.length === 0) {
      const end = all.at(-1)?.end;
      if (!end) throw new Error(`結末の id（end タグ）がない：${choices.join(" → ")}`);
      paths.push({ choices, lines: all, end });
      return;
    }
    const saved = story.state.toJson();
    block.choices.forEach((label, i) => {
      story.state.LoadJson(saved);
      story.ChooseChoiceIndex(i);
      walk([...choices, label], all);
    });
  };
  walk([], []);
  return paths;
}
