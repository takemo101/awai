import { clipId, rateFor } from "./clip";
import { choiceKey, parseScript, type Role, type ScriptCue, type ScriptLine, splitAtChoice } from "./script";
import {
  type AmbienceLayer,
  type CardSounds,
  fail,
  type Music,
  type MusicChange,
  parseFlow,
  parseSounds,
  parseStage,
  parseVocabulary,
  type SoundCue,
  type StageCard,
  type Tone,
  type VoiceForms,
} from "./source";

export type Cue = (
  | { kind: "line"; role: Role; text: string; clip: string }
  /** 音の指定・沈黙。`sounds` が空なら、間だけ置く */
  | { kind: "sfx"; text: string; sounds: readonly SoundCue[] }
) & {
  /** この行に来たときの、曲の変化 */
  music?: MusicChange;
};

export interface Choice {
  label: string;
  clip: string;
  forms: VoiceForms;
  /** もう一度選んで確かめる選択肢なら、そのとき読み上げる声。そうでなければ null */
  confirm: string | null;
}

export interface CardView {
  id: string;
  title: string;
  scene: number;
  /** 場面の意味（stage.json の tone）。なければ null */
  tone: Tone | null;
  /** 場面の始まりの曲。null なら、曲を消す */
  music: Music | null;
  /** 場面の間、鳴らし続ける音 */
  ambience: readonly AmbienceLayer[];
  /** 場面の始まりに鳴らす音 */
  enter: readonly SoundCue[];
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
  /** これらの選択をすべてした人にだけ流す（空なら、いつも） */
  when: readonly string[];
}

export interface Story {
  readonly start: string;
  /** このデモで通す範囲（順） */
  readonly cards: readonly string[];
  /** 知らない・範囲の外の id は、例外 */
  card(id: string): CardView;
  /** 選択の前の台詞（選択のない場面は、すべて）。`history` は、それまでの選択の鍵（`choiceKey`） */
  before(id: string, history: ReadonlySet<string>): readonly Cue[];
  /** 選択のあとの台詞。`history` には、いま選んだものも含める */
  after(id: string, history: ReadonlySet<string>): readonly Cue[];
  /** 次のカード。物語・範囲の終わりなら null */
  next(id: string, choice: string | null): string | null;
  /** 結末のカードか（選択肢も、次のカードもない） */
  isEnding(id: string): boolean;
  /** 範囲で鳴らしうる声を、台本の順に（同じ id は、最初の 1 つ）。選択肢の言葉と、確かめの文も含める */
  clips(): readonly ClipSpec[];
  /** 範囲で鳴らしうる効果音の id（重複なし） */
  sounds(): readonly string[];
  /** 範囲で鳴らしうる曲の id（重複なし） */
  music(): readonly string[];
  /** このカードで鳴らしうる声・効果音・曲の id（条件つきの台詞も含む。重複なし） */
  assets(id: string): CardAssets;
}

export interface CardAssets {
  clips: readonly string[];
  sounds: readonly string[];
  music: readonly string[];
}

export interface StorySource {
  flow: unknown;
  stage: unknown;
  vocabulary: unknown;
  sounds: unknown;
  /** カード id → 台本の Markdown */
  scripts: Readonly<Record<string, string>>;
}

interface Conditional {
  when: readonly string[];
  cue: Cue;
}

interface Loaded {
  view: CardView;
  before: readonly Conditional[];
  after: readonly Conditional[];
  assets: CardAssets;
  /** このカードで鳴らしうる声（台詞・選択肢の言葉・確かめの文の順。同じ id も、そのまま並ぶ） */
  clips: readonly ClipSpec[];
}

/** 重複を除く（並びは、最初に出た順） */
const unique = (ids: readonly string[]): string[] => [...new Set(ids)];

/** 選択肢の読み上げの clip（役は「選択」） */
const CHOICE_ROLE: Role = "選択";

/** 台詞の行の声 */
const lineClip = (card: string, { role, text, dir, when }: ScriptLine): ClipSpec => {
  const rate = rateFor(role, dir);
  return { id: clipId(role, text, rate), card, role, text, dir, rate, when };
};

const applicable = (cues: readonly Conditional[], history: ReadonlySet<string>): Cue[] =>
  cues.filter((c) => c.when.every((k) => history.has(k))).map((c) => c.cue);

/** カードの選択肢と、その声（言葉、確かめの文の順） */
function choicesOf(
  card: StageCard,
  labels: readonly string[],
  vocabulary: ReadonlyMap<string, VoiceForms>,
  confirmPrompt: string,
): { choices: Choice[]; clips: ClipSpec[] } {
  const rate = rateFor(CHOICE_ROLE, "");
  const spec = (text: string): ClipSpec => ({
    id: clipId(CHOICE_ROLE, text, rate),
    card: card.id,
    role: CHOICE_ROLE,
    text,
    dir: "",
    rate,
    when: [],
  });
  const words: ClipSpec[] = [];
  const prompts: ClipSpec[] = [];
  const choices = labels.map((label): Choice => {
    const forms = vocabulary.get(label);
    if (!forms) throw new Error(`声の語彙がない選択肢：「${label}」（vocabulary.json に足す）`);
    const word = spec(label);
    words.push(word);
    let confirm: string | null = null;
    if (card.confirm.includes(label)) {
      const prompt = spec(confirmPrompt.replaceAll("{label}", label));
      prompts.push(prompt);
      confirm = prompt.id;
    }
    return { label, clip: word.id, forms, confirm };
  });
  return { choices, clips: [...words, ...prompts] };
}

/** 台本を読み、条件が指す選択があることを確かめる。 */
function readScript(id: string, md: string | undefined, oldName: string, keys: ReadonlySet<string>): ScriptCue[] {
  if (typeof md !== "string") throw new Error(`台本がない：script/${id}.md`);
  const where = `script/${id}.md`;
  let script: ScriptCue[];
  try {
    script = parseScript(md, oldName);
  } catch (e) {
    fail(where, e instanceof Error ? e.message : String(e));
  }
  for (const key of script.flatMap((c) => c.when)) {
    if (!keys.has(key)) fail(where, `条件 [${key}] の選択がない`);
  }
  return script;
}

/** 音の指定の行が、台本にあることを確かめる（行の文が変わって、音や曲の変化が黙って消えないように）。 */
function checkSoundRows(id: string, script: readonly ScriptCue[], { lines, musicAt }: CardSounds): void {
  const where = `sounds.json の cards["${id}"]`;
  for (const text of lines.keys()) {
    if (!script.some((c) => c.kind === "sfx" && c.text === text)) fail(where, `台本にない音の行「${text}」`);
  }
  for (const text of musicAt.keys()) {
    if (!script.some((c) => c.text === text)) fail(where, `曲を変える行が、台本にない「${text}」`);
  }
}

/** 1 枚のカードの、画面に出す情報・台詞・鳴らしうる音 */
function loadCard(
  { id, title, scene, tone }: StageCard,
  { music, musicAt, ambience, enter, lines }: CardSounds,
  script: { before: readonly ScriptCue[]; after: readonly ScriptCue[] },
  spoken: { choices: readonly Choice[]; clips: readonly ClipSpec[] },
): Loaded {
  const lineClips: ClipSpec[] = [];
  const toCue = (c: ScriptCue): Conditional => {
    const change = musicAt.get(c.text);
    const extra = change === undefined ? {} : { music: change };
    if (c.kind === "sfx")
      return { when: c.when, cue: { kind: "sfx", text: c.text, sounds: lines.get(c.text) ?? [], ...extra } };
    const clip = lineClip(id, c);
    lineClips.push(clip);
    return { when: c.when, cue: { kind: "line", role: c.role, text: c.text, clip: clip.id, ...extra } };
  };
  const before = script.before.map(toCue);
  const after = script.after.map(toCue);
  const clips = [...lineClips, ...spoken.clips];
  const sounds = [...ambience, ...enter, ...[...lines.values()].flat()].map((sound) => sound.id);
  const tracks = [...musicAt.values()].flatMap((change) => ("play" in change ? [change.play.id] : []));
  if (music) tracks.push(music.id);
  return {
    view: { id, title, scene, tone, music, ambience, enter, choices: spoken.choices },
    before,
    after,
    assets: { clips: unique(clips.map((c) => c.id)), sounds: unique(sounds), music: unique(tracks) },
    clips,
  };
}

/** シナリオを読み込み、ここで一度だけ検査する。問題があれば、例外（以後の呼び出しは、検査済みのデータだけを扱う）。 */
export function loadStory(src: StorySource): Story {
  const flow = parseFlow(src.flow);
  const stage = parseStage(src.stage, flow);
  const vocabulary = parseVocabulary(src.vocabulary);
  const sounds = parseSounds(src.sounds, stage.cards);

  // 台本の条件が指せる選択（カードから出る、言葉のある線）
  const keys = new Set(flow.edges.flatMap((e) => (e.label === null ? [] : [choiceKey(e.from, e.label)])));
  const cards = new Map<string, Loaded>();

  for (const [stageCard, spec] of sounds) {
    const { id } = stageCard;
    // 線の言葉（重複なし・並びは、線の並び）
    const labels = unique(flow.edges.flatMap((e) => (e.from === id && e.label !== null ? [e.label] : [])));
    const spoken = choicesOf(stageCard, labels, vocabulary, stage.confirmPrompt);
    const script = readScript(id, src.scripts[id], stage.oldName, keys);
    const split = splitAtChoice(
      script,
      labels.map((label) => choiceKey(id, label)),
    );
    checkSoundRows(id, script, spec);
    cards.set(id, loadCard(stageCard, spec, split, spoken));
  }

  const loaded = (id: string): Loaded => {
    const card = cards.get(id);
    if (!card) throw new Error(`知らないカード：${id}`);
    return card;
  };
  const next = (id: string, choice: string | null): string | null => {
    loaded(id);
    // 選択があれば、その言葉の線。なければ、ラベルのない線
    const to = flow.edges.find((e) => e.from === id && e.label === choice)?.to;
    return to !== undefined && cards.has(to) ? to : null;
  };
  // 範囲全体の一覧は、カードごとの一覧を、範囲の順につないだもの（同じ id は、最初の 1 つ）
  const all = [...cards.values()];
  const clips = new Map<string, ClipSpec>();
  for (const c of all.flatMap((card) => card.clips)) if (!clips.has(c.id)) clips.set(c.id, c);
  const clipList = [...clips.values()];
  const soundList = unique(all.flatMap((card) => card.assets.sounds));
  const musicList = unique(all.flatMap((card) => card.assets.music));
  const range = stage.cards.map((c) => c.id);

  return {
    start: stage.start,
    cards: range,
    card: (id) => loaded(id).view,
    before: (id, history) => applicable(loaded(id).before, history),
    after: (id, history) => applicable(loaded(id).after, history),
    next,
    isEnding: (id) => loaded(id).view.choices.length === 0 && next(id, null) === null,
    clips: () => clipList,
    sounds: () => soundList,
    music: () => musicList,
    assets: (id) => loaded(id).assets,
  };
}
