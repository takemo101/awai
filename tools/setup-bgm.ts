// 曲を apps/web/public/bgm/ に置く（git に入れない）。曲の zip（M1.wav …。scenarios/streamer/bgm.md）から、
// 物語で鳴らす曲を取り出す。
// 使い方（リポジトリのルートで）: bun tools/setup-bgm.ts [zip のパス]
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { BITRATE, encodeOpus } from "./encode";
import { emptyPublicDir, loadScenario, root } from "./scenario";

const zip = resolve(process.argv[2] ?? join(root, "awai-piano-ambient-M1-M6.zip"));
if (!existsSync(zip)) throw new Error(`曲の zip がない：${zip}`);

const ids = loadScenario().music();
const dir = emptyPublicDir("bgm");
// zip にない曲があれば、unzip が失敗する
execFileSync("unzip", ["-q", "-j", zip, ...ids.map((id) => `${id}.wav`), "-d", dir], { stdio: "inherit" });
for (const id of ids) {
  const wav = join(dir, `${id}.wav`);
  encodeOpus(wav, join(dir, `${id}.ogg`), BITRATE.music);
  rmSync(wav);
}
console.log(`曲 ${ids.length} 本を置いた：${dir}`);
