// 効果音を apps/web/public/sfx/ に置く（git に入れない）。
// sfx.json の `pick` の候補（tools/sfx/out/。tools/sfx/generate.py で作る）を写し、心臓の音（S8）は倍音を足して、
// 耳鳴り（S9）は、ここで合成する。`mix` のある音は、候補を下地にして、ほかの音を時刻を決めて重ねる（重ねる音は、配らない）。
// 使い方（リポジトリのルートで）: bun tools/setup-sfx.ts
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BITRATE, encodeOpus } from "./encode";
import { emptyPublicDir, loadScenario, readJson, root } from "./scenario";
import { thicken } from "./wav";

interface Sound {
  id: string;
  engine: string;
  pick: number;
  mix?: Mix;
}

/** 下地（この音の候補）を `bedDb` にして、`parts` を重ねる。長さは下地に合わせる */
interface Mix {
  bedDb: number;
  parts: { id: string; pick?: number; db: number; at?: number }[];
}

/** 心臓の音：素材はほとんどが 80 Hz より下で、ヘッドホンでも小さく聞こえるので、倍音を足す */
const HEARTBEAT = { id: "S8", drive: 4, peakDb: -6 } as const;

/** 候補を作らず、ここで合成する音（耳鳴り） */
const SYNTHESIZED = "S9";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isOptionalNumber = (v: unknown): v is number | undefined => v === undefined || typeof v === "number";

function parseMix(mix: unknown, where: string): Mix {
  if (isObject(mix) && typeof mix.bedDb === "number" && Array.isArray(mix.parts))
    return {
      bedDb: mix.bedDb,
      parts: mix.parts.map((p: unknown) => {
        if (
          isObject(p) &&
          typeof p.id === "string" &&
          typeof p.db === "number" &&
          isOptionalNumber(p.pick) &&
          isOptionalNumber(p.at)
        )
          return { id: p.id, db: p.db, pick: p.pick, at: p.at };
        throw new Error(`${where}.parts の id・db（と pick・at）の形が違う`);
      }),
    };
  throw new Error(`${where} に bedDb と parts がそろっていない`);
}

/** sfx.json のうち、この道具が使う項目だけを確かめる。 */
function parseSounds(spec: unknown): Sound[] {
  if (!isObject(spec) || !Array.isArray(spec.sounds)) throw new Error("sfx.json: sounds が配列でない");
  return spec.sounds.map((s: unknown, i) => {
    if (isObject(s) && typeof s.id === "string" && typeof s.engine === "string" && typeof s.pick === "number")
      return {
        id: s.id,
        engine: s.engine,
        pick: s.pick,
        mix: s.mix === undefined ? undefined : parseMix(s.mix, `sfx.json: sounds[${i}].mix`),
      };
    throw new Error(`sfx.json: sounds[${i}] の id・engine・pick がそろっていない`);
  });
}

/** 下地に音を重ねる。大きな音を急に出さないため（N5）、-6 dBFS で頭を抑える */
function layer(bed: string, mix: Mix, parts: string[], out: string): void {
  const filters = [`[0]volume=${mix.bedDb}dB[a0]`];
  for (const [i, part] of mix.parts.entries())
    filters.push(`[${i + 1}]volume=${part.db}dB,adelay=${Math.round((part.at ?? 0) * 1000)}:all=1[a${i + 1}]`);
  const labels = filters.map((_, i) => `[a${i}]`).join("");
  filters.push(
    `${labels}amix=inputs=${filters.length}:duration=first:normalize=0,alimiter=limit=0.5:level=false:latency=1`,
  );
  execFileSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      ...[bed, ...parts].flatMap((f) => ["-i", f]),
      "-filter_complex",
      filters.join(";"),
      out,
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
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
const source = (s: Sound, pick = s.pick) => join(root, "tools/sfx/out", s.engine, `${s.id}-${pick}.wav`);
const byId = new Map(sounds.map((s) => [s.id, s]));
const partsOf = (mix: Mix) =>
  mix.parts.map((p) => {
    const sound = byId.get(p.id);
    if (!sound) throw new Error(`sfx.json: 重ねる音がない：${p.id}`);
    return source(sound, p.pick);
  });
const onlyParts = new Set(sounds.flatMap((s) => s.mix?.parts.map((p) => p.id) ?? []));
const shipped = sounds.filter((s) => !onlyParts.has(s.id));

const made = new Set([...shipped.map((s) => s.id), SYNTHESIZED]);
const unknown = loadScenario()
  .sounds()
  .filter((id) => !made.has(id));
if (unknown.length > 0) throw new Error(`sounds.json の音が、sfx.json にない：${unknown.join("・")}`);

const missing = sounds
  .flatMap((s) => [source(s), ...(s.mix ? partsOf(s.mix) : [])])
  .filter((file) => !existsSync(file));
if (missing.length > 0) {
  throw new Error(
    `効果音の候補がない：${[...new Set(missing)].join("・")}\n` +
      "先に作る: uv run tools/sfx/generate.py scenarios/streamer/sfx.json",
  );
}

const dir = emptyPublicDir("sfx");
for (const s of shipped) {
  const out = join(dir, `${s.id}.wav`);
  if (s.mix) layer(source(s), s.mix, partsOf(s.mix), out);
  else copyFileSync(source(s), out);
}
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
console.log(`効果音 ${made.size} 本を置いた：${dir}`);
