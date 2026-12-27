// ゲームの案内の声（設定の画面・結末など）を、収録（record-voices.ts）から apps/web/public/guide/ に置く（git に入れない）。
// 文は apps/web/src/guide/messages.ts。
// 使い方（リポジトリのルートで）: bun tools/gen-guide.ts
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BITRATE, encodeOpus } from "./encode";
import { emptyPublicDir, loadScenario } from "./scenario";
import { guideLines, guideTakeId, loadTakes, readIndex, takeFile } from "./takes";
import { activeDb, LOUDNESS, readSamples, toWav } from "./wav";

const story = loadScenario();
const takes = loadTakes(story);
const recorded = await readIndex();
const lines = guideLines(story);
const missing = lines.filter(([name]) => {
  const id = guideTakeId(name);
  return recorded[id] !== takes.get(id)?.source || !existsSync(takeFile(id));
});
if (missing.length > 0)
  throw new Error(
    `案内の声の収録がないか、古い：${missing.map(([name]) => name).join("・")}（bun tools/record-voices.ts）`,
  );
const dir = emptyPublicDir("guide");
for (const [name] of lines) {
  const wav = join(dir, `${name}.wav`);
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-i",
    takeFile(guideTakeId(name)),
    "-ar",
    "24000",
    "-ac",
    "1",
    wav,
  ]);
  const samples = readSamples(readFileSync(wav));
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  // 物語の声（−19 dBFS 付近）に揃える。いちばん大きい点が上限を超える分は上げない
  const gain = Math.min(10 ** ((LOUDNESS.min - activeDb(samples)) / 20), (10 ** (LOUDNESS.peak / 20) * 32767) / peak);
  writeFileSync(wav, toWav(samples.map((s) => Math.round(s * gain))));
  encodeOpus(wav, join(dir, `${name}.ogg`), BITRATE.voice);
  rmSync(wav);
}
console.log(`案内の声 ${lines.length} 本を置いた：${dir}`);
