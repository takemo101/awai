/** シナリオの JSON（flow・stage・vocabulary）の形の検査。読み込みの境界で一度だけ行う。 */

export interface VoiceForms {
  /** Vosk のグラマー（モデルの語彙の分かち書き。語はすべて、モデルの語彙にある） */
  vosk: readonly string[];
  /** 自由文の認識の出力を照合する、表記ゆれ */
  aliases: readonly string[];
}

export interface Ambience {
  freq: number;
  gain: number;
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
  ambience: ReadonlyMap<number, Ambience>;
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

  const ambience = new Map<number, Ambience>();
  for (const [key, v] of Object.entries(record(stage.ambience, "stage.json の ambience"))) {
    const where = `stage.json の ambience["${key}"]`;
    const a = record(v, where);
    ambience.set(Number(key), { freq: number(a.freq, `${where}.freq`), gain: number(a.gain, `${where}.gain`) });
  }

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
    if (!ambience.has(scene)) fail(where, `場面 ${scene} の環境音（ambience）がない`);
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
    ambience,
  };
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
