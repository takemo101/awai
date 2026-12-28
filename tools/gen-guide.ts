// ゲームの案内の声（設定の画面・結末など）を、収録（record-voices.ts）から apps/web/public/guide/ に置く（git に入れない）。
// 文は apps/web/src/guide/messages.ts。
// 使い方（リポジトリのルートで）: bun tools/gen-guide.ts
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BITRATE, encodeOpus, ffmpeg } from "./encode";
import { emptyPublicDir, loadScenario } from "./scenario";
import { guideLines, guideTakeId, isRecorded, loadTakes, readIndex, takeFile } from "./takes";
import { LOUDNESS, level, readSamples, toWav, VOICE_RATE } from "./wav";

const story = loadScenario();
const takes = loadTakes(story);
const recorded = readIndex();
const lines = guideLines(story);
const missing = lines.filter(([name]) => {
  const take = takes.get(guideTakeId(name));
  return !take || !isRecorded(take, recorded);
});
if (missing.length > 0)
  throw new Error(
    `案内の声の収録がないか、古い：${missing.map(([name]) => name).join("・")}（bun tools/record-voices.ts）`,
  );
const dir = emptyPublicDir("guide");
for (const [name] of lines) {
  const wav = join(dir, `${name}.wav`);
  ffmpeg(["-i", takeFile(guideTakeId(name)), "-ar", String(VOICE_RATE), "-ac", "1", wav]);
  // 物語の声の幅の下（−19 dBFS）に揃える
  writeFileSync(wav, toWav(level(readSamples(readFileSync(wav)), { ...LOUDNESS, max: LOUDNESS.min })));
  encodeOpus(wav, join(dir, `${name}.ogg`), BITRATE.voice);
  rmSync(wav);
}
console.log(`案内の声 ${lines.length} 本を置いた：${dir}`);
