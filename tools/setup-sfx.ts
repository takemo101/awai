// 効果音を apps/web/public/sfx/ に置く（git に入れない）。
// sfx.json の `pick` の候補（tools/sfx/out/。tools/sfx/generate.py で作る）を写し、耳鳴り（S9）は、ここで合成する。
// 使い方（リポジトリのルートで）: bun tools/setup-sfx.ts
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadScenario, readJson, root } from "./scenario";

interface Sound {
  id: string;
  engine: string;
  pick: number;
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

const spec = readJson("sfx.json") as { sounds: Sound[] };
const source = (s: Sound) => join(root, "tools/sfx/out", s.engine, `${s.id}-${s.pick}.wav`);

const made = new Set([...spec.sounds.map((s) => s.id), "S9"]);
const unknown = loadScenario()
  .sounds()
  .filter((id) => !made.has(id));
if (unknown.length > 0) throw new Error(`sounds.json の音が、sfx.json にない：${unknown.join("・")}`);

const missing = spec.sounds.filter((s) => !existsSync(source(s)));
if (missing.length > 0) {
  throw new Error(
    `効果音の候補がない：${missing.map((s) => `${s.engine} ${s.id}-${s.pick}`).join("・")}\n` +
      "先に作る: uv run tools/sfx/generate.py scenarios/streamer/sfx.json",
  );
}

const dir = join(root, "apps/web/public/sfx");
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
for (const s of spec.sounds) copyFileSync(source(s), join(dir, `${s.id}.wav`));
writeFileSync(join(dir, "S9.wav"), tinnitus());
console.log(`効果音 ${spec.sounds.length + 1} 本を置いた：${dir}`);
