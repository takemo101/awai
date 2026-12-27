// 本番の声の指定（voices.json）から、台詞ごとに、どの声に何を送るかを決める。
// 演技のある役は ElevenLabs（有料。台本の演出の指示に、演技の指定を当てる）、ナレーション・コメント・DM は、
// 端末内の VOICEVOX Nemo。収録（record-voices.ts）と、ゲームへの取り込み（gen-voices.ts）が使う
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Story } from "../packages/story/src/index";
import { loadReadings, readJson, root } from "./scenario";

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
} & ({ engine: "elevenlabs"; voiceId: string; model: string } | { engine: "voicevox"; speaker: number; speed: number });

interface Config {
  model: string;
  voices: Record<string, { id: string }>;
  roles: Record<string, { voice: string; tag: string }>;
  directions: Record<string, string>;
  voicevox: {
    version: string;
    roles: Record<string, { speakers: Record<string, number>; speed: number }>;
    /** 台本で同じ人と分かるコメントは、割り振らずに声を決める（演出の指示が、場面より先） */
    samePerson: { byCard: Record<string, number>; byDirection: Record<string, number> };
  };
}

export const loadVoiceConfig = (): Config => readJson("voices.json") as Config;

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
  return takes;
}

export const takeFile = (id: string): string => join(takesDir, `${id}.mp3`);

/** index.json：収録した声の id → 収録したときの source */
export const readIndex = async (): Promise<Record<string, string>> => {
  const file = join(takesDir, "index.json");
  return existsSync(file) ? ((await import(file, { with: { type: "json" } })).default as Record<string, string>) : {};
};
