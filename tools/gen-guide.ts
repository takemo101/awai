// 案内の声（設定の画面・結末など）を、chibi-tts で作って apps/web/public/guide/ に置く（git に入れない）。
// 文は apps/web/src/guide/messages.ts。モデルは tools/.models/（setup-web-assets.sh が取得する）。
// 使い方（リポジトリのルートで）: bun tools/gen-guide.ts
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { limitPeak, load } from "chibi-runtime/tts";
import { endingText, GUIDE_TEXTS } from "../apps/web/src/guide/messages";
import { BITRATE, encodeOpus } from "./encode";
import { emptyPublicDir, loadScenario, root } from "./scenario";
import { activeDb, LOUDNESS, toWav } from "./wav";

const story = loadScenario();
const lines: [string, string][] = [
  ...Object.entries(GUIDE_TEXTS),
  ...story.cards
    .map((id) => story.card(id))
    .filter((card) => card.title.startsWith("結末："))
    .map((card): [string, string] => [`ending-${card.id}`, endingText(card.title)]),
];
const speaker = await load("chibi-tts", { base: pathToFileURL(join(root, "tools/.models")), cache: false });
const dir = emptyPublicDir("guide");
for (const [id, text] of lines) {
  const { audio, sampleRate } = speaker.speak(text, { voice: "mio" });
  if (sampleRate !== 24000 || audio.length === 0) throw new Error(`案内の声が作れない：${id}`);
  limitPeak(audio);
  const samples = Int16Array.from(audio, (x) => Math.round(x * 32767));
  // 物語の声（−19 dBFS 付近）に揃える（合成のままは、それより大きいので、下げるだけ）
  const gain = Math.min(1, 10 ** ((LOUDNESS.min - activeDb(samples)) / 20));
  const wav = join(dir, `${id}.wav`);
  writeFileSync(wav, toWav(samples.map((s) => Math.round(s * gain))));
  encodeOpus(wav, join(dir, `${id}.ogg`), BITRATE.voice);
  rmSync(wav);
}
console.log(`案内の声 ${lines.length} 本を置いた：${dir}`);
