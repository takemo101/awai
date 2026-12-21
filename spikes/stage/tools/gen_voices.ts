// デモの範囲の台詞（すべての選択の分かれ方）を、役ごとの声で、macOS の `say` で合成して、public/voices/ に置く（生成物。git に入れない）。
// 同じ役・速さ・台詞は、同じ id なので、変わっていないものは作り直さない。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { choicesOf, SLICE } from "../src/flow";
import { choiceClip, clipOf, rateFor, roleVoice } from "../src/roles";
import { parseScript } from "../src/script";

const root = new URL("../", import.meta.url).pathname;
const dir = `${root}public/voices`;
mkdirSync(dir, { recursive: true });

const unique = new Map<string, { role: keyof typeof roleVoice; text: string; rate: number }>();
for (const id of SLICE) {
  const cues = parseScript(readFileSync(`${root}../../scenarios/streamer/script/${id}.md`, "utf8"));
  for (const c of cues) {
    if (c.kind !== "line") continue;
    unique.set(clipOf(c), { role: c.role, text: c.text, rate: rateFor(c.role, c.dir) });
  }
  for (const label of choicesOf(id)) unique.set(choiceClip(label), { role: "選択", text: label, rate: roleVoice["選択"].rate });
}

const manifest: Record<string, { role: string; text: string; dur: number }> = {};
let made = 0;
for (const [id, { role, text, rate }] of unique) {
  const wav = `${dir}/${id}.wav`;
  if (!existsSync(wav)) {
    const aiff = `${dir}/${id}.aiff`;
    const say = Bun.spawnSync(["say", "-v", roleVoice[role].voice, "-r", String(rate), "-o", aiff, "--", text]);
    if (say.exitCode !== 0) throw new Error(`say に失敗：${id}\n${say.stderr.toString()}`);
    const conv = Bun.spawnSync(["afconvert", "-f", "WAVE", "-d", "LEI16@24000", "-c", "1", aiff, wav]);
    if (conv.exitCode !== 0) throw new Error(`afconvert に失敗：${id}\n${conv.stderr.toString()}`);
    Bun.spawnSync(["rm", aiff]);
    made++;
  }
  const bytes = readFileSync(wav);
  const dur = (bytes.byteLength - 44) / 2 / 24000; // 16bit・mono・24 kHz（ヘッダは 44 バイトを仮定。短すぎる音声の検出にだけ使う）
  if (!(dur > 0.25)) throw new Error(`音声が短すぎる（${dur.toFixed(2)}s）：${id} ${role}「${text}」`);
  manifest[id] = { role, text, dur };
}
writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 1));
const total = Object.values(manifest).reduce((a, c) => a + c.dur, 0);
console.log(`音声 ${unique.size} 本（今回の生成 ${made}）・合計 ${total.toFixed(1)} 秒`);
