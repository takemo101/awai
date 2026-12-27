import { clipId, rateFor } from "./clip";
import { choiceKey, parseScript, type Role, type ScriptCue, splitAtChoice } from "./script";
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
  | { kind: "line"; role: Role; text: string; dir: string; rate: number; clip: string }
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
}

/** 選択肢の読み上げの clip（役は「選択」） */
const CHOICE_ROLE: Role = "選択";

const toCue = (c: ScriptCue, { lines, musicAt }: CardSounds): Conditional => {
  const music = musicAt.get(c.text);
  const change = music === undefined ? {} : { music };
  if (c.kind === "sfx")
    return { when: c.when, cue: { kind: "sfx", text: c.text, sounds: lines.get(c.text) ?? [], ...change } };
  const { role, text, dir } = c;
  const rate = rateFor(role, dir);
  return { when: c.when, cue: { kind: "line", role, text, dir, rate, clip: clipId(role, text, rate), ...change } };
};

const applicable = (cues: readonly Conditional[], history: ReadonlySet<string>): Cue[] =>
  cues.filter((c) => c.when.every((k) => history.has(k))).map((c) => c.cue);

/** カードの選択肢と、確かめの文の声 */
function choicesOf(
  card: StageCard,
  labels: readonly string[],
  vocabulary: ReadonlyMap<string, VoiceForms>,
  confirmPrompt: string,
): { choices: Choice[]; prompts: ClipSpec[] } {
  const rate = rateFor(CHOICE_ROLE, "");
  const prompts: ClipSpec[] = [];
  const choices = labels.map((label): Choice => {
    const forms = vocabulary.get(label);
    if (!forms) throw new Error(`声の語彙がない選択肢：「${label}」（vocabulary.json に足す）`);
    let prompt: string | null = null;
    if (card.confirm.includes(label)) {
      const text = confirmPrompt.replaceAll("{label}", label);
      prompt = clipId(CHOICE_ROLE, text, rate);
      prompts.push({ id: prompt, card: card.id, role: CHOICE_ROLE, text, dir: "", rate, when: [] });
    }
    return { label, clip: clipId(CHOICE_ROLE, label, rate), forms, confirm: prompt };
  });
  return { choices, prompts };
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

/** シナリオを読み込み、ここで一度だけ検査する。問題があれば、例外（以後の呼び出しは、検査済みのデータだけを扱う）。 */
export function loadStory(src: StorySource): Story {
  const flow = parseFlow(src.flow);
  const stage = parseStage(src.stage, flow);
  const vocabulary = parseVocabulary(src.vocabulary);
  const sounds = parseSounds(src.sounds, stage.cards);
  const soundIds = new Set<string>();
  const musicIds = new Set<string>();

  // 台本の条件が指せる選択（カードから出る、言葉のある線）
  const keys = new Set(flow.edges.flatMap((e) => (e.label === null ? [] : [choiceKey(e.from, e.label)])));
  const cards = new Map<string, Loaded>();
  const clips = new Map<string, ClipSpec>();
  const addClip = (c: ClipSpec) => {
    if (!clips.has(c.id)) clips.set(c.id, c);
  };

  for (const [stageCard, spec] of sounds) {
    const { id, title, scene, tone } = stageCard;
    // 線の言葉（重複なし・並びは、線の並び）
    const labels = [...new Set(flow.edges.flatMap((e) => (e.from === id && e.label !== null ? [e.label] : [])))];
    const { choices, prompts } = choicesOf(stageCard, labels, vocabulary, stage.confirmPrompt);
    const script = readScript(id, src.scripts[id], stage.oldName, keys);
    const split = splitAtChoice(
      script,
      labels.map((label) => choiceKey(id, label)),
    );
    checkSoundRows(id, script, spec);
    const { music, musicAt, ambience, enter, lines } = spec;
    const cardSounds = new Set([...ambience, ...enter, ...[...lines.values()].flat()].map((sound) => sound.id));
    const cardMusic = new Set([...musicAt.values()].flatMap((change) => ("play" in change ? [change.play.id] : [])));
    if (music) cardMusic.add(music.id);
    for (const sound of cardSounds) soundIds.add(sound);
    for (const track of cardMusic) musicIds.add(track);
    const before = split.before.map((c) => toCue(c, spec));
    const after = split.after.map((c) => toCue(c, spec));
    const cardClips = new Set([
      ...[...before, ...after].flatMap(({ cue }) => (cue.kind === "line" ? [cue.clip] : [])),
      ...choices.map((c) => c.clip),
      ...prompts.map((c) => c.id),
    ]);
    const assets = { clips: [...cardClips], sounds: [...cardSounds], music: [...cardMusic] };
    cards.set(id, { view: { id, title, scene, tone, music, ambience, enter, choices }, before, after, assets });

    for (const { when, cue } of [...before, ...after]) {
      if (cue.kind !== "line") continue;
      const { role, text, dir, rate, clip } = cue;
      addClip({ id: clip, card: id, role, text, dir, rate, when });
    }
    const rate = rateFor(CHOICE_ROLE, "");
    for (const c of choices)
      addClip({ id: c.clip, card: id, role: CHOICE_ROLE, text: c.label, dir: "", rate, when: [] });
    for (const p of prompts) addClip(p);
  }

  const loaded = (id: string): Loaded => {
    const card = cards.get(id);
    if (!card) throw new Error(`知らないカード：${id}`);
    return card;
  };
  const clipList = [...clips.values()];
  const soundList = [...soundIds];
  const musicList = [...musicIds];
  const range = stage.cards.map((c) => c.id);

  return {
    start: stage.start,
    cards: range,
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
    sounds: () => soundList,
    music: () => musicList,
    assets: (id) => loaded(id).assets,
  };
}
