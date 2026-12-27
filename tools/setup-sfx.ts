// 効果音を apps/web/public/sfx/ に置く（git に入れない）。
// sfx.json の `pick` の候補（tools/sfx/out/。tools/sfx/generate.py で作る）を写し、心臓の音（S8）は倍音を足して、
// 耳鳴り（S9）は、ここで合成する。
// 使い方（リポジトリのルートで）: bun tools/setup-sfx.ts
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BITRATE, encodeOpus } from "./encode";
import { emptyPublicDir, loadScenario, readJson, root } from "./scenario";
import { thicken } from "./wav";

interface Sound {
  id: string;
  engine: string;
  pick: number;
}

/** 心臓の音：素材はほとんどが 80 Hz より下で、ヘッドホンでも小さく聞こえるので、倍音を足す */
const HEARTBEAT = { id: "S8", drive: 4, peakDb: -6 } as const;

/** 候補を作らず、ここで合成する音（耳鳴り） */
const SYNTHESIZED = "S9";

/** sfx.json のうち、この道具が使う項目だけを確かめる。 */
function parseSounds(spec: unknown): Sound[] {
  if (typeof spec !== "object" || spec === null || !("sounds" in spec) || !Array.isArray(spec.sounds))
    throw new Error("sfx.json: sounds が配列でない");
  return spec.sounds.map((s: unknown, i) => {
    if (
      typeof s === "object" &&
      s !== null &&
      "id" in s &&
      typeof s.id === "string" &&
      "engine" in s &&
      typeof s.engine === "string" &&
      "pick" in s &&
      typeof s.pick === "number"
    )
      return { id: s.id, engine: s.engine, pick: s.pick };
    throw new Error(`sfx.json: sounds[${i}] の id・engine・pick がそろっていない`);
  });
}

/** 耳鳴り：高い正弦波を、急に鳴らさず、ゆっくり立ち上げて消す（N5）。 */
function tinnitus(): Uint8Array {
  const rate = 48000;
  const seconds = 4;
  const fade = 1.5;
  const peak = 10 ** (-20 / 20);
  const samples = rate * seconds;
  const wav = new DataView(new ArrayBuffer(44 + samples * 2));
  const tag = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) wav.setUint8(at + i, text.charCodeAt(i));
  };
  tag(0, "RIFF");
  wav.setUint32(4, 36 + samples * 2, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true); // PCM
  wav.setUint16(22, 1, true); // mono
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  tag(36, "data");
  wav.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) {
    const t = i / rate;
    const envelope = Math.min(1, t / fade, (seconds - t) / fade);
    wav.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * 5800 * t) * envelope * peak * 32767), true);
  }
  return new Uint8Array(wav.buffer);
}

const sounds = parseSounds(readJson("sfx.json"));
const source = (s: Sound) => join(root, "tools/sfx/out", s.engine, `${s.id}-${s.pick}.wav`);

const made = new Set([...sounds.map((s) => s.id), SYNTHESIZED]);
const unknown = loadScenario()
  .sounds()
  .filter((id) => !made.has(id));
if (unknown.length > 0) throw new Error(`sounds.json の音が、sfx.json にない：${unknown.join("・")}`);

const missing = sounds.filter((s) => !existsSync(source(s)));
if (missing.length > 0) {
  throw new Error(
    `効果音の候補がない：${missing.map((s) => `${s.engine} ${s.id}-${s.pick}`).join("・")}\n` +
      "先に作る: uv run tools/sfx/generate.py scenarios/streamer/sfx.json",
  );
}

const dir = emptyPublicDir("sfx");
for (const s of sounds) copyFileSync(source(s), join(dir, `${s.id}.wav`));
const heartbeat = join(dir, `${HEARTBEAT.id}.wav`);
const beat = readFileSync(heartbeat);
thicken(beat, HEARTBEAT.drive, HEARTBEAT.peakDb);
writeFileSync(heartbeat, beat);
writeFileSync(join(dir, `${SYNTHESIZED}.wav`), tinnitus());
for (const id of made) {
  const wav = join(dir, `${id}.wav`);
  encodeOpus(wav, join(dir, `${id}.ogg`), BITRATE.sfx);
  rmSync(wav);
}
console.log(`効果音 ${sounds.length + 1} 本を置いた：${dir}`);
