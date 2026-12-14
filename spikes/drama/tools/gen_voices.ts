// 台本の台詞を、macOS の `say` で合成して、public/voices/ に置く（生成物。git に入れない）。
// 同じ役・同じ台詞は、同じ id（clipId）なので、変わっていないものは作り直さない。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { allPrompts } from "../src/prompts";
import { clipId, roleVoice } from "../src/roles";
import { compileInk, enumeratePaths } from "../src/story";
import { durationOf, readWav } from "../src/wav";

const root = new URL("../", import.meta.url).pathname;
const dir = `${root}public/voices`;
mkdirSync(dir, { recursive: true });

const paths = enumeratePaths(compileInk(readFileSync(`${root}script/episode.ink`, "utf8")));
const unique = new Map<string, { role: keyof typeof roleVoice; text: string }>();
for (const p of paths) for (const l of p.lines) unique.set(clipId(l.role, l.text), { role: l.role, text: l.text });
for (const l of allPrompts) unique.set(clipId(l.role, l.text), { role: l.role, text: l.text }); // 台本の外の、固定の聞き返し

const manifest: Record<string, { role: string; text: string; dur: number }> = {};
let made = 0;
for (const [id, { role, text }] of unique) {
  const wav = `${dir}/${id}.wav`;
  if (!existsSync(wav)) {
    const { voice, rate } = roleVoice[role];
    const aiff = `${dir}/${id}.aiff`;
    const say = Bun.spawnSync(["say", "-v", voice, "-r", String(rate), "-o", aiff, "--", text]);
    if (say.exitCode !== 0) throw new Error(`say に失敗：${id}\n${say.stderr.toString()}`);
    const conv = Bun.spawnSync(["afconvert", "-f", "WAVE", "-d", "LEI16@24000", "-c", "1", aiff, wav]);
    if (conv.exitCode !== 0) throw new Error(`afconvert に失敗：${id}\n${conv.stderr.toString()}`);
    Bun.spawnSync(["rm", aiff]);
    made++;
  }
  const dur = durationOf(readWav(new Uint8Array(readFileSync(wav))));
  if (!(dur > 0.3)) throw new Error(`音声が短すぎる（${dur.toFixed(2)}s）：${id}「${text}」`);
  manifest[id] = { role, text, dur };
}
writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 1));
const total = Object.values(manifest).reduce((a, c) => a + c.dur, 0);
console.log(`音声 ${unique.size} 本（今回の生成 ${made}）・合計 ${total.toFixed(1)} 秒`);
for (const p of paths) {
  const sum = p.lines.reduce((a, l) => a + (manifest[clipId(l.role, l.text)]?.dur ?? 0), 0);
  console.log(`  ${p.end.padEnd(9)} ${p.choices.join(" → ").padEnd(24)} 台詞 ${p.lines.length} 行・音声 ${sum.toFixed(1)} 秒`);
}
