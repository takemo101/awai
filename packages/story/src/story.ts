import { clipId, rateFor } from "./clip";
import { parseScript, type Role, type ScriptCue, splitAtChoice } from "./script";
import { type Ambience, parseFlow, parseStage, parseVocabulary, type VoiceForms } from "./source";

export type Cue =
  { kind: "line"; role: Role; text: string; dir: string; rate: number; clip: string } | { kind: "sfx"; text: string };

export interface Choice {
  label: string;
  clip: string;
  forms: VoiceForms;
}

export interface CardView {
  id: string;
  scene: number;
  ambience: Ambience;
  choices: readonly Choice[];
}

export interface ClipSpec {
  id: string;
  card: string;
  role: Role;
  text: string;
  /** 演出の指示（収録の参考。「小さく」など） */
  dir: string;
  rate: number;
  /** この選択をした人にだけ流す（なければ、いつも） */
  when: string | null;
}

export interface Story {
  readonly start: string;
  /** このデモで通す範囲（順） */
  readonly cards: readonly string[];
  /** 知らない・範囲の外の id は、例外 */
  card(id: string): CardView;
  /** 選択の前の台詞（選択のない場面は、すべて） */
  before(id: string, history: ReadonlySet<string>): readonly Cue[];
  /** 選択のあとの台詞。`history` には、選んだ言葉も含める */
  after(id: string, history: ReadonlySet<string>): readonly Cue[];
  /** 次のカード。物語・範囲の終わりなら null */
  next(id: string, choice: string | null): string | null;
  /** 範囲で鳴らしうる声を、台本の順に（同じ id は、最初の 1 つ）。選択肢の言葉も含める */
  clips(): readonly ClipSpec[];
}

export interface StorySource {
  flow: unknown;
  stage: unknown;
  vocabulary: unknown;
  /** カード id → 台本の Markdown */
  scripts: Readonly<Record<string, string>>;
}

interface Conditional {
  when: string | null;
  cue: Cue;
}

interface Loaded {
  view: CardView;
  before: readonly Conditional[];
  after: readonly Conditional[];
}

/** 選択肢の読み上げの clip（役は「選択」） */
const CHOICE_ROLE: Role = "選択";

const toCue = (c: ScriptCue): Conditional => {
  if (c.kind === "sfx") return { when: c.when, cue: { kind: "sfx", text: c.text } };
  const { role, text, dir } = c;
  const rate = rateFor(role, dir);
  return { when: c.when, cue: { kind: "line", role, text, dir, rate, clip: clipId(role, text, rate) } };
};

const applicable = (cues: readonly Conditional[], history: ReadonlySet<string>): Cue[] =>
  cues.filter((c) => c.when === null || history.has(c.when)).map((c) => c.cue);

/** シナリオを読み込み、ここで一度だけ検査する。問題があれば、例外（以後の呼び出しは、検査済みのデータだけを扱う）。 */
export function loadStory(src: StorySource): Story {
  const flow = parseFlow(src.flow);
  const stage = parseStage(src.stage, flow);
  const vocabulary = parseVocabulary(src.vocabulary);

  const cards = new Map<string, Loaded>();
  const clips = new Map<string, ClipSpec>();
  const addClip = (c: ClipSpec) => {
    if (!clips.has(c.id)) clips.set(c.id, c);
  };

  for (const [id, scene] of stage.scenes) {
    // 線の言葉（重複なし・並びは、線の並び）
    const labels = new Set<string>();
    for (const e of flow.edges) if (e.from === id && e.label !== null) labels.add(e.label);
    const choices = [...labels].map((label): Choice => {
      const forms = vocabulary.get(label);
      if (!forms) throw new Error(`声の語彙がない選択肢：「${label}」（vocabulary.json に足す）`);
      return { label, clip: clipId(CHOICE_ROLE, label, rateFor(CHOICE_ROLE, "")), forms };
    });
    // parseStage が場面ごとの環境音を確かめているので、ここで欠けることはない
    const ambience = stage.ambience.get(scene) as Ambience;

    const md = src.scripts[id];
    if (typeof md !== "string") throw new Error(`台本がない：script/${id}.md`);
    let script: ScriptCue[];
    try {
      script = parseScript(md, stage.oldName);
    } catch (e) {
      throw new Error(`script/${id}.md：${e instanceof Error ? e.message : String(e)}`);
    }
    const split = splitAtChoice(script, [...labels]);
    const before = split.before.map(toCue);
    const after = split.after.map(toCue);
    cards.set(id, { view: { id, scene, ambience, choices }, before, after });

    for (const { when, cue } of [...before, ...after]) {
      if (cue.kind !== "line") continue;
      const { role, text, dir, rate, clip } = cue;
      addClip({ id: clip, card: id, role, text, dir, rate, when });
    }
    for (const c of choices) {
      const rate = rateFor(CHOICE_ROLE, "");
      addClip({ id: c.clip, card: id, role: CHOICE_ROLE, text: c.label, dir: "", rate, when: null });
    }
  }

  const loaded = (id: string): Loaded => {
    const card = cards.get(id);
    if (!card) throw new Error(`知らないカード：${id}`);
    return card;
  };
  const clipList = [...clips.values()];

  return {
    start: stage.start,
    cards: stage.range,
    card: (id) => loaded(id).view,
    before: (id, history) => applicable(loaded(id).before, history),
    after: (id, history) => applicable(loaded(id).after, history),
    next(id, choice) {
      loaded(id);
      // 選択があれば、その言葉の線。なければ、ラベルのない線
      const to = flow.edges.find((e) => e.from === id && e.label === choice)?.to;
      return to !== undefined && cards.has(to) ? to : null;
    },
    clips: () => clipList,
  };
}
