// 曲を apps/web/public/bgm/ に置く（git に入れない）。曲の zip（M1.wav …。scenarios/streamer/bgm.md）から、
// 物語で鳴らす曲を取り出す。
// 使い方（リポジトリのルートで）: bun tools/setup-bgm.ts [zip のパス]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadScenario, root } from "./scenario";

const zip = resolve(process.argv[2] ?? join(root, "awai-piano-ambient-M1-M6.zip"));
if (!existsSync(zip)) throw new Error(`曲の zip がない：${zip}`);

const ids = loadScenario().music();
const dir = join(root, "apps/web/public/bgm");
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
// zip にない曲があれば、unzip が失敗する
execFileSync("unzip", ["-q", "-j", zip, ...ids.map((id) => `${id}.wav`), "-d", dir], { stdio: "inherit" });
console.log(`曲 ${ids.length} 本を置いた：${dir}`);
