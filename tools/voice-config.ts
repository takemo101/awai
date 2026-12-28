// voices.json の形の検査。台本との突き合わせ（声・指示の有無、当たらない指定）は、takes.ts がする。
// ここで使わない項目（声の説明など）は、あってよい
import { isObject } from "./scenario";

export interface Config {
  model: string;
  guide: { model: string; voice: string; style: string };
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

const object = (value: unknown, at: string): Record<string, unknown> => {
  if (!isObject(value)) throw new Error(`voices.json の ${at}：オブジェクトではない`);
  return value;
};

const string = (value: unknown, at: string): string => {
  if (typeof value !== "string") throw new Error(`voices.json の ${at}：文字列ではない`);
  return value;
};

const number = (value: unknown, at: string): number => {
  if (typeof value !== "number") throw new Error(`voices.json の ${at}：数ではない`);
  return value;
};

/** どの名前でも持てる表。値を 1 つずつ確かめる */
const table = <T>(value: unknown, at: string, item: (v: unknown, at: string) => T): Record<string, T> =>
  Object.fromEntries(Object.entries(object(value, at)).map(([name, v]) => [name, item(v, `${at}.${name}`)]));

export function parseVoiceConfig(raw: unknown): Config {
  const top = object(raw, "全体");
  const guide = object(top.guide, "guide");
  const voicevox = object(top.voicevox, "voicevox");
  const samePerson = object(voicevox.samePerson, "voicevox.samePerson");
  return {
    model: string(top.model, "model"),
    guide: {
      model: string(guide.model, "guide.model"),
      voice: string(guide.voice, "guide.voice"),
      style: string(guide.style, "guide.style"),
    },
    voices: table(top.voices, "voices", (v, at) => ({ id: string(object(v, at).id, `${at}.id`) })),
    roles: table(top.roles, "roles", (v, at) => {
      const part = object(v, at);
      return { voice: string(part.voice, `${at}.voice`), tag: string(part.tag, `${at}.tag`) };
    }),
    directions: table(top.directions, "directions", string),
    voicevox: {
      version: string(voicevox.version, "voicevox.version"),
      roles: table(voicevox.roles, "voicevox.roles", (v, at) => {
        const narrator = object(v, at);
        return {
          speakers: table(narrator.speakers, `${at}.speakers`, number),
          speed: number(narrator.speed, `${at}.speed`),
        };
      }),
      samePerson: {
        byCard: table(samePerson.byCard, "voicevox.samePerson.byCard", number),
        byDirection: table(samePerson.byDirection, "voicevox.samePerson.byDirection", number),
      },
    },
  };
}
