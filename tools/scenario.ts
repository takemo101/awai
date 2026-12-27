// 開発の道具が、シナリオ（scenarios/<name>/）を読む入口。検査は、story の読み込みがする。
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadStory, type Story } from "../packages/story/src/index";

export const root = fileURLToPath(new URL("../", import.meta.url));
const scenario = join(root, "scenarios/streamer");
export const readJson = (file: string): unknown => JSON.parse(readFileSync(join(scenario, file), "utf8"));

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

/** 生成物の置き場（git に入れない）。 */
export const publicDir = (name: "voices" | "sfx" | "bgm"): string => join(root, "apps/web/public", name);

/** 置き直す前に、空にする。声は、作り直さずに使い回すので、対象にしない。 */
export function emptyPublicDir(name: "sfx" | "bgm"): string {
  const dir = publicDir(name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}
