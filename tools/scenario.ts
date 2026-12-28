// 開発の道具が、シナリオ（scenarios/<name>/）を読む入口。検査は、story の読み込みがする。
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadStory, type Story } from "../packages/story/src/index";

export const root = fileURLToPath(new URL("../", import.meta.url));
const scenario = join(root, "scenarios/streamer");
export const readJson = (file: string): unknown => JSON.parse(readFileSync(join(scenario, file), "utf8"));

/** JSON の値が、配列でないオブジェクトか */
export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const loadScenario = (): Story =>
  loadStory({
    flow: readJson("flow.json"),
    stage: readJson("stage.json"),
    vocabulary: readJson("vocabulary.json"),
    sounds: readJson("sounds.json"),
    scripts: Object.fromEntries(
      readdirSync(join(scenario, "script")).map((f) => [
        f.replace(/\.md$/, ""),
        readFileSync(join(scenario, "script", f), "utf8"),
      ]),
    ),
  });

/**
 * 読みの指定（readings.json：台本の表記 → 読み上げに渡す書き方）。画面の文と台本は変えず、合成に渡す文だけを直す。
 * どの台詞にもない表記は、書き間違いか台本の変更なので、止める。
 */
export function loadReadings(story: Story): (text: string) => string {
  const raw = readJson("readings.json");
  if (typeof raw !== "object" || raw === null) throw new Error("readings.json：オブジェクトではない");
  const texts = story.clips().map((c) => c.text);
  const entries = Object.entries(raw).map(([written, said]): [string, string] => {
    if (typeof said !== "string" || said === "") throw new Error(`readings.json の「${written}」：読みが空`);
    if (!texts.some((t) => t.includes(written))) throw new Error(`readings.json の「${written}」：どの台詞にもない`);
    return [written, said];
  });
  // 長い表記から当てる（短い表記が、長い表記の中を先に書き換えないように）
  entries.sort(([a], [b]) => b.length - a.length);
  return (text) => entries.reduce((t, [written, said]) => t.replaceAll(written, said), text);
}

/** 生成物の置き場（git に入れない）。 */
export const publicDir = (name: "voices" | "sfx" | "bgm" | "guide"): string => join(root, "apps/web/public", name);

/** 置き直す前に、空にする。声は、作り直さずに使い回すので、対象にしない。 */
export function emptyPublicDir(name: "sfx" | "bgm" | "guide"): string {
  const dir = publicDir(name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** 響きの種類（echoes.json の値）。`refrain` は言い終わってから言葉が返る、`space` は近い響き */
export type Echo = "refrain" | "space";

/** 響きを付ける台詞（echoes.json：台本の表記 → 響きの種類）。頭の中で繰り返す言葉 */
export function loadEchoes(story: Story): ReadonlyMap<string, Echo> {
  const raw = readJson("echoes.json");
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new Error("echoes.json：オブジェクトではない");
  const texts = new Set(story.clips().map((c) => c.text));
  return new Map(
    Object.entries(raw).map(([text, echo]) => {
      if (echo !== "refrain" && echo !== "space") throw new Error(`echoes.json の「${text}」：知らない響き`);
      if (!texts.has(text)) throw new Error(`echoes.json の「${text}」：台詞にない`);
      return [text, echo];
    }),
  );
}
