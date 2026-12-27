// 本番の声（有料の TTS）の指定。voices.json（役ごとの声と、台本の演出の指示に当てる演技の指定）から、
// 台詞ごとに送る文を決める。収録（record-voices.ts）と、ゲームへの取り込み（gen-voices.ts）が使う
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Story } from "../packages/story/src/index";
import { loadReadings, readJson, root } from "./scenario";

/** 収録した声（mp3）と index.json の置き場。有料で、作り直すと同じ声にならないので、git に入れる */
export const takesDir = join(root, "scenarios/streamer/voices");

export interface Take {
  id: string;
  role: string;
  text: string;
  voiceId: string;
  model: string;
  /** 合成に送る文（演技の指定と、読みを直した台詞） */
  sent: string;
  /** 収録の内容の印。声・モデル・送る文のどれかが変わったら、録り直す */
  source: string;
}

interface Config {
  model: string;
  voices: Record<string, { id: string }>;
  roles: Record<string, { voice: string; tag: string }>;
  directions: Record<string, string>;
}

export function loadTakes(story: Story): ReadonlyMap<string, Take> {
  const config = readJson("voices.json") as Config;
  const spoken = loadReadings(story);
  const used = new Set<string>();
  const takes = new Map<string, Take>();
  for (const { id, role, text, dir } of story.clips()) {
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
    takes.set(id, { id, role, text, voiceId, model: config.model, sent, source: `${config.model}|${voiceId}|${sent}` });
  }
  const unused = Object.keys(config.directions).filter((d) => !used.has(d));
  if (unused.length > 0) throw new Error(`voices.json の directions：どの台詞の指示でもない「${unused.join("」「")}」`);
  return takes;
}

export const takeFile = (id: string): string => join(takesDir, `${id}.mp3`);

/** index.json：収録した声の id → 収録したときの source */
export const readIndex = async (): Promise<Record<string, string>> => {
  const file = join(takesDir, "index.json");
  return existsSync(file) ? ((await import(file, { with: { type: "json" } })).default as Record<string, string>) : {};
};
