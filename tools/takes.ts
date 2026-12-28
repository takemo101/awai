// 本番の声の指定（voices.json）から、台詞と案内の文ごとに、どの声に何を送るかを決める。
// 演技のある役は ElevenLabs（有料。台本の演出の指示に、演技の指定を当てる）、ナレーション・コメント・DM は、
// 端末内の VOICEVOX Nemo、ゲームの案内は Gemini。収録（record-voices.ts）と、ゲームへの取り込み（gen-voices.ts・gen-guide.ts）が使う
import { existsSync } from "node:fs";
import { join } from "node:path";
import { endingText, GUIDE_TEXTS } from "../apps/web/src/guide/messages";
import type { Story } from "../packages/story/src/index";
import { isObject, loadReadings, readJson, root } from "./scenario";
import { type Config, parseVoiceConfig } from "./voice-config";

/** 収録した声（mp3）と index.json の置き場。有料の声は作り直すと同じにならないので、git に入れる */
export const takesDir = join(root, "scenarios/streamer/voices");

export type Take = {
  id: string;
  role: string;
  text: string;
  /** 合成に送る文（読みを直した台詞。ElevenLabs は、演技の指定つき） */
  sent: string;
  /** 収録の内容の印。声・モデル・速さ・送る文のどれかが変わったら、録り直す */
  source: string;
} & (
  | { engine: "elevenlabs"; voiceId: string; model: string }
  | { engine: "voicevox"; speaker: number; speed: number }
  | { engine: "gemini"; voice: string; style: string; model: string }
);

export const loadVoiceConfig = (): Config => parseVoiceConfig(readJson("voices.json"));

export function loadTakes(story: Story): ReadonlyMap<string, Take> {
  const config = loadVoiceConfig();
  const spoken = loadReadings(story);
  const used = new Set<string>();
  const { byCard, byDirection } = config.voicevox.samePerson;
  const fixed = new Set<string>();
  const takes = new Map<string, Take>();
  for (const { id, card, role, text, dir } of story.clips()) {
    const narrator = config.voicevox.roles[role];
    if (narrator) {
      // 声が複数の役（コメント）は、id で割り振る。文の内容で声を分けない
      const speakers = Object.values(narrator.speakers);
      let speaker = speakers[Number.parseInt(id.slice(2), 16) % speakers.length];
      if (role === "C") {
        const key = byDirection[dir] !== undefined ? dir : byCard[card] !== undefined ? card : undefined;
        if (key !== undefined) {
          speaker = byDirection[key] ?? byCard[key];
          fixed.add(key);
        }
      }
      if (speaker === undefined) throw new Error(`voices.json の voicevox.roles.${role}：声がない`);
      const sent = spoken(text);
      const source = `voicevox-nemo-${config.voicevox.version}|${speaker}|${narrator.speed}|${sent}`;
      takes.set(id, { id, role, text, sent, source, engine: "voicevox", speaker, speed: narrator.speed });
      continue;
    }
    const part = config.roles[role];
    if (!part) continue;
    const voiceId = config.voices[part.voice]?.id;
    if (!voiceId) throw new Error(`voices.json の roles.${role}：声「${part.voice}」がない`);
    let tag = part.tag;
    if (dir) {
      const acting = config.directions[dir];
      if (!acting) throw new Error(`voices.json の directions に「${dir}」がない（${role}「${text}」）`);
      used.add(dir);
      tag = acting;
    }
    const sent = `${tag ? `[${tag}] ` : ""}${spoken(text)}`;
    const source = `${config.model}|${voiceId}|${sent}`;
    takes.set(id, { id, role, text, sent, source, engine: "elevenlabs", voiceId, model: config.model });
  }
  const unused = Object.keys(config.directions).filter((d) => !used.has(d));
  if (unused.length > 0) throw new Error(`voices.json の directions：どの台詞の指示でもない「${unused.join("」「")}」`);
  const idle = [...Object.keys(byCard), ...Object.keys(byDirection)].filter((k) => !fixed.has(k));
  if (idle.length > 0) throw new Error(`voices.json の samePerson：どのコメントにも当たらない「${idle.join("」「")}」`);
  for (const [name, text] of guideLines(story)) {
    const id = guideTakeId(name);
    const { model, voice, style } = config.guide;
    const source = `${model}|${voice}|${style}|${text}`;
    takes.set(id, { id, role: "案内", text, sent: text, source, engine: "gemini", voice, style, model });
  }
  return takes;
}

/** ゲームの案内の、声の id と文。固定の文と、結末の画面の分 */
export const guideLines = (story: Story): [string, string][] => [
  ...Object.entries(GUIDE_TEXTS),
  ...story.cards
    .filter((id) => story.isEnding(id))
    .map((id): [string, string] => [`ending-${id}`, endingText(story.card(id).title)]),
];

export const guideTakeId = (name: string): string => `guide-${name}`;

export const takeFile = (id: string): string => join(takesDir, `${id}.mp3`);

/** index.json：収録した声の id → 収録したときの source */
export function readIndex(): Record<string, string> {
  if (!existsSync(join(takesDir, "index.json"))) return {};
  const raw = readJson("voices/index.json");
  if (!isObject(raw)) throw new Error("voices/index.json：オブジェクトではない");
  return Object.fromEntries(
    Object.entries(raw).map(([id, source]) => {
      if (typeof source !== "string") throw new Error(`voices/index.json の「${id}」：文字列ではない`);
      return [id, source];
    }),
  );
}

/** 収録があって、いまの指定のままか。違えば、録り直す（取り込みでは使わない） */
export const isRecorded = (take: Take, index: Readonly<Record<string, string>>): boolean =>
  index[take.id] === take.source && existsSync(takeFile(take.id));
