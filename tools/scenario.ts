// 開発の道具が、シナリオ（scenarios/<name>/）を読む入口。検査は、story の読み込みがする。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadStory, type Story } from "../packages/story/src/index";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const scenario = join(root, "scenarios/streamer");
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
