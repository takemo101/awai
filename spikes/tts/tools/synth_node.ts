/** ブラウザを使わず、Bun（Node 互換）で合成する（ビルド時の事前生成の可否）：`bun tools/synth_node.ts <id> <voice> <out.wav>`。 */
import { writeFileSync } from "node:fs";
import { limitPeak, load } from "chibi-runtime/tts";
import { PHRASES } from "../data/phrases";

const [id = "g1", voice = "mio", out = "/tmp/synth_node.wav"] = process.argv.slice(2);
const phrase = PHRASES.find((p) => p.id === id);
if (!phrase) throw new Error(`文がない：${id}`);
const base = new URL("../public/models", import.meta.url);
const t0 = performance.now();
const speaker = await load("chibi-tts", { base, cache: false });
const loadMs = performance.now() - t0;
const t1 = performance.now();
const { audio, sampleRate } = speaker.speak(phrase.text, { voice });
limitPeak(audio);
const ms = performance.now() - t1;

const pcm = Buffer.alloc(44 + audio.length * 2);
pcm.write("RIFF", 0);
pcm.writeUInt32LE(36 + audio.length * 2, 4);
pcm.write("WAVEfmt ", 8);
pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20);
pcm.writeUInt16LE(1, 22);
pcm.writeUInt32LE(sampleRate, 24);
pcm.writeUInt32LE(sampleRate * 2, 28);
pcm.writeUInt16LE(2, 32);
pcm.writeUInt16LE(16, 34);
pcm.write("data", 36);
pcm.writeUInt32LE(audio.length * 2, 40);
audio.forEach((x, i) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), 44 + i * 2));
writeFileSync(out, pcm);
console.log(`bun: load ${loadMs.toFixed(0)}ms speak ${ms.toFixed(0)}ms ${(audio.length / sampleRate).toFixed(2)}s -> ${out}`);
