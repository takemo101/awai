/** シナリオの JSON（flow・stage・vocabulary・sounds）の形の検査。読み込みの境界で一度だけ行う。 */

export interface VoiceForms {
  /** Vosk のグラマー（モデルの語彙の分かち書き。語はすべて、モデルの語彙にある） */
  vosk: readonly string[];
  /** 自由文の認識の出力を照合する、表記ゆれ */
  aliases: readonly string[];
}

/** 鳴らし続ける音の 1 層。`id` は効果音の id（sfx.json）。`db` は、素材の音量からの増減。 */
export interface AmbienceLayer {
  id: string;
  db: number;
}

/** 一度だけ鳴らす音。`at` は鳴らし始めるまでの秒。`seconds` があれば、その長さで消え入る。 */
export interface SoundCue {
  id: string;
  db: number;
  at: number;
  seconds: number | null;
}

/** 曲（1 本ずつ鳴る）。同じ指定（音量のほか）が続けば、途切れない。 */
export interface Music {
  id: string;
  db: number;
  /** 繰り返すか。繰り返さない曲は、物語が終わっても最後まで流れる */
  loop: boolean;
  /** こもらせる（低域通過の周波数 Hz）。null なら、そのまま */
  muffle: number | null;
  /** 再生の速さ（音の高さも変わる）。1 はそのまま */
  rate: number;
  /** 音の高さを揺らす幅（セント）。0 は揺らさない */
  wobble: number;
}

export const MUSIC_STOPS = ["fade", "cut", "tape"] as const;
export type MusicStop = (typeof MUSIC_STOPS)[number];
const isStop = (s: string): s is MusicStop => (MUSIC_STOPS as readonly string[]).includes(s);

/** 曲を替える・止める。 */
export type MusicChange = { play: Music } | { stop: MusicStop };

export interface CardSounds {
  /** 場面の始まりの曲。null なら、曲を消す */
  music: Music | null;
  /** 台本の行（台詞・音の行の全文）に来たときの、曲の変化 */
  musicAt: ReadonlyMap<string, MusicChange>;
  ambience: readonly AmbienceLayer[];
  /** 場面の始まりに鳴らす（終わるのを待たない） */
  enter: readonly SoundCue[];
  /** 台本の音の行（「（音）…」の全文）→ 鳴らす音（終わるまで待つ） */
  lines: ReadonlyMap<string, readonly SoundCue[]>;
}

export interface Edge {
  from: string;
  to: string;
  label: string | null;
}

export interface Flow {
  /** カード id → 見出し */
  cards: ReadonlyMap<string, string>;
  edges: readonly Edge[];
}

/** カードの場面の意味。画面は、前後の意味の違いで、切り替えの見せ方を決める（どう見せるかは、画面の側）。 */
export const TONES = ["memory", "dawn"] as const;
export type Tone = (typeof TONES)[number];
const isTone = (s: string): s is Tone => (TONES as readonly string[]).includes(s);

export interface Stage {
  start: string;
  range: readonly string[];
  oldName: string;
  scenes: ReadonlyMap<string, number>;
  /** 場面に意味があるカードだけ */
  tones: ReadonlyMap<string, Tone>;
  /** 結末へ直行するので、もう一度選んで確かめる選択肢（カード id → 言葉） */
  confirm: ReadonlyMap<string, readonly string[]>;
  /** 確かめるときに読み上げる文（`{label}` に言葉が入る） */
  confirmPrompt: string;
}

const fail = (where: string, what: string): never => {
  throw new Error(`${where}：${what}`);
};

const record = (v: unknown, where: string): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : fail(where, "オブジェクトではない");

const array = (v: unknown, where: string): unknown[] => (Array.isArray(v) ? v : fail(where, "配列ではない"));

const string = (v: unknown, where: string): string =>
  typeof v === "string" && v !== "" ? v : fail(where, "空でない文字列ではない");

const number = (v: unknown, where: string): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fail(where, "数ではない");

const strings = (v: unknown, where: string): string[] => array(v, where).map((x, i) => string(x, `${where}[${i}]`));

export function parseFlow(raw: unknown): Flow {
  const flow = record(raw, "flow.json");
  const cards = new Map<string, string>();
  for (const [i, c] of array(flow.cards, "flow.json の cards").entries()) {
    const where = `flow.json の cards[${i}]`;
    const card = record(c, where);
    const id = string(card.id, `${where}.id`);
    if (cards.has(id)) fail(where, `カード「${id}」が重複している`);
    cards.set(id, string(card.title, `${where}.title`));
  }
  const edges = array(flow.edges, "flow.json の edges").map((e, i): Edge => {
    const where = `flow.json の edges[${i}]`;
    const edge = record(e, where);
    const from = string(edge.from, `${where}.from`);
    const to = string(edge.to, `${where}.to`);
    for (const id of [from, to]) if (!cards.has(id)) fail(where, `知らないカード「${id}」につながる線がある`);
    return { from, to, label: edge.label === undefined ? null : string(edge.label, `${where}.label`) };
  });
  return { cards, edges };
}

export function parseStage(raw: unknown, flow: Flow): Stage {
  const stage = record(raw, "stage.json");
  const range = strings(stage.range, "stage.json の range");
  if (new Set(range).size !== range.length) fail("stage.json の range", "カードが重複している");
  const start = string(stage.start, "stage.json の start");
  if (!range.includes(start)) fail("stage.json の start", `「${start}」が range にない`);

  const cards = record(stage.cards, "stage.json の cards");
  const scenes = new Map<string, number>();
  const tones = new Map<string, Tone>();
  const confirm = new Map<string, readonly string[]>();
  for (const id of range) {
    if (!flow.cards.has(id)) fail("stage.json の range", `「${id}」が flow.json にない`);
    const where = `stage.json の cards["${id}"]`;
    const card = record(cards[id], where);
    const scene = number(card.scene, `${where}.scene`);
    if (card.confirm !== undefined) confirm.set(id, strings(card.confirm, `${where}.confirm`));
    if (card.tone !== undefined) {
      const tone = string(card.tone, `${where}.tone`);
      if (!isTone(tone)) fail(`${where}.tone`, `知らない意味「${tone}」（${TONES.join("・")}）`);
      else tones.set(id, tone);
    }
    scenes.set(id, scene);
  }
  const confirmPrompt = string(stage.confirmPrompt, "stage.json の confirmPrompt");
  if (!confirmPrompt.includes("{label}")) fail("stage.json の confirmPrompt", "{label} がない");
  return {
    start,
    range,
    oldName: string(stage.oldName, "stage.json の oldName"),
    scenes,
    tones,
    confirm,
    confirmPrompt,
  };
}

/** 音量の増減の幅（dB）。大きくしすぎない（N5）。 */
const DB_RANGE = { min: -60, max: 6 };

const gain = (v: unknown, where: string): number => {
  const db = number(v, where);
  return db >= DB_RANGE.min && db <= DB_RANGE.max ? db : fail(where, `${DB_RANGE.min}〜${DB_RANGE.max} dB の外`);
};

const soundCues = (v: unknown, where: string): SoundCue[] =>
  array(v, where).map((x, i) => {
    const at = `${where}[${i}]`;
    const cue = record(x, at);
    const start = cue.at === undefined ? 0 : number(cue.at, `${at}.at`);
    if (start < 0) fail(`${at}.at`, "負の値");
    const seconds = cue.seconds === undefined ? null : number(cue.seconds, `${at}.seconds`);
    if (seconds !== null && seconds <= 0) fail(`${at}.seconds`, "0 以下");
    return { id: string(cue.id, `${at}.id`), db: gain(cue.db, `${at}.db`), at: start, seconds };
  });

const music = (v: unknown, where: string): Music => {
  const m = record(v, where);
  const loop = m.loop === undefined ? true : m.loop;
  if (typeof loop !== "boolean") return fail(`${where}.loop`, "true か false ではない");
  const muffle = m.muffle === undefined ? null : number(m.muffle, `${where}.muffle`);
  if (muffle !== null && muffle <= 0) fail(`${where}.muffle`, "0 以下");
  const rate = m.rate === undefined ? 1 : number(m.rate, `${where}.rate`);
  if (rate < 0.5 || rate > 2) fail(`${where}.rate`, "0.5〜2 の外");
  const wobble = m.wobble === undefined ? 0 : number(m.wobble, `${where}.wobble`);
  if (wobble < 0 || wobble > 100) fail(`${where}.wobble`, "0〜100 の外");
  return { id: string(m.id, `${where}.id`), db: gain(m.db, `${where}.db`), loop, muffle, rate, wobble };
};

const musicChange = (v: unknown, where: string): MusicChange => {
  const change = record(v, where);
  if (change.stop === undefined) return { play: music(change, where) };
  const stop = string(change.stop, `${where}.stop`);
  return isStop(stop) ? { stop } : fail(`${where}.stop`, `${MUSIC_STOPS.join("・")} のどれでもない`);
};

/** 範囲のすべてのカードに指定がある（音を置かないカードも、`ambience: []` と書く）。 */
export function parseSounds(raw: unknown, range: readonly string[]): ReadonlyMap<string, CardSounds> {
  const cards = record(record(raw, "sounds.json").cards, "sounds.json の cards");
  for (const id of Object.keys(cards))
    if (!range.includes(id)) fail("sounds.json の cards", `「${id}」が range にない`);
  const out = new Map<string, CardSounds>();
  for (const id of range) {
    const where = `sounds.json の cards["${id}"]`;
    const card = record(cards[id], where);
    const ambience = array(card.ambience, `${where}.ambience`).map((x, i) => {
      const at = `${where}.ambience[${i}]`;
      const layer = record(x, at);
      return { id: string(layer.id, `${at}.id`), db: gain(layer.db, `${at}.db`) };
    });
    if (new Set(ambience.map((l) => l.id)).size !== ambience.length) fail(`${where}.ambience`, "同じ音が重複している");
    const enter = card.enter === undefined ? [] : soundCues(card.enter, `${where}.enter`);
    const lines = new Map<string, readonly SoundCue[]>();
    if (card.lines !== undefined) {
      for (const [text, v] of Object.entries(record(card.lines, `${where}.lines`)))
        lines.set(text, soundCues(v, `${where}.lines["${text}"]`));
    }
    const musicAt = new Map<string, MusicChange>();
    if (card.musicAt !== undefined) {
      for (const [text, v] of Object.entries(record(card.musicAt, `${where}.musicAt`)))
        musicAt.set(text, musicChange(v, `${where}.musicAt["${text}"]`));
    }
    const start = card.music === undefined ? null : music(card.music, `${where}.music`);
    out.set(id, { music: start, musicAt, ambience, enter, lines });
  }
  return out;
}

export function parseVocabulary(raw: unknown): ReadonlyMap<string, VoiceForms> {
  const out = new Map<string, VoiceForms>();
  for (const [label, v] of Object.entries(record(raw, "vocabulary.json"))) {
    const where = `vocabulary.json の「${label}」`;
    const forms = record(v, where);
    const vosk = strings(forms.vosk, `${where}.vosk`);
    if (vosk.length === 0) fail(`${where}.vosk`, "空");
    out.set(label, { vosk, aliases: strings(forms.aliases, `${where}.aliases`) });
  }
  return out;
}
