// 範囲の台詞（すべての選択の分かれ方）と選択肢の言葉を、apps/web/public/voices/ に置く（生成物。git に入れない）。
// 本番の声を収録してある台詞（record-voices.ts）は、音量を揃えて取り込む。ほかは macOS の `say` で合成する。
// 配るのは Ogg Opus。元が変わっていないものは、作り直さない。
// 使い方（リポジトリのルートで）: bun tools/gen-voices.ts
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Role } from "../packages/story/src/index";
import { BITRATE, encodeOpus, ffmpeg } from "./encode";
import { type Echo, loadEchoes, loadReadings, loadScenario, publicDir } from "./scenario";
import { isRecorded, loadTakes, readIndex, takeFile } from "./takes";
import { type VoiceRow, voicePage } from "./voice-page";
import { LEVELING, level, readSamples, toWav, VOICE_RATE } from "./wav";

/** 本番の声がない台詞の、試作の合成音声（公開には使えない）。速さは、声の id に含まれるので story 側が持つ。 */
const SAY_VOICE: Record<Role, string> = {
  N: "Kyoko (Enhanced)",
  I: "Sandy (日本語（日本）)",
  ほし: "Shelley (日本語（日本）)",
  C: "Eddy (日本語（日本）)",
  DM: "Rocko (日本語（日本）)",
  同僚: "Flo (日本語（日本）)",
  事務所: "Reed (日本語（日本）)",
  上司: "Grandpa (日本語（日本）)",
  選択: "Sandy (日本語（日本）)",
};

/**
 * 頭の中で繰り返す言葉の響き（ffmpeg）。近い反射で空間を作り、遅れた返りを重ねる（尾の分は ffmpeg が足す）。
 * `refrain` は約 1 秒おきに言葉が返る（短い言葉向け）。`space` は返りが近い（長い台詞が濁らないように）。
 */
const ROOM = "aecho=0.85:0.75:45|80|130:0.32|0.22|0.15";
const ECHO: Record<Echo, string> = {
  refrain: `${ROOM},aecho=0.9:0.85:950|1900:0.5|0.24`,
  space: `${ROOM},aecho=0.9:0.85:420|840:0.35|0.18`,
};

const story = loadScenario();

const dir = publicDir("voices");
mkdirSync(dir, { recursive: true });

const run = (cmd: "say" | "afconvert", args: readonly string[]) =>
  execFileSync(cmd, args, { stdio: ["ignore", "ignore", "inherit"] });

/** 台詞の元。収録（`mp3`。響きを付けることがある）か、`say` で読む文 */
type Voice = { mp3: string; echo: Echo | undefined } | { role: Role; rate: number; said: string };

/** 台詞 1 本を作って `out`（ogg）に書き、長さ（秒）を返す */
function synthesize(id: string, voice: Voice, out: string): number {
  const wav = join(dir, `${id}.wav`);
  const toPcm = (from: string, to: string) =>
    run("afconvert", ["-f", "WAVE", "-d", `LEI16@${VOICE_RATE}`, "-c", "1", from, to]);
  if ("mp3" in voice) {
    const raw = join(dir, `${id}.raw.wav`);
    if (voice.echo)
      ffmpeg([
        "-i",
        voice.mp3,
        "-af",
        ECHO[voice.echo],
        "-ar",
        String(VOICE_RATE),
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        raw,
      ]);
    else toPcm(voice.mp3, raw);
    writeFileSync(wav, toWav(level(readSamples(readFileSync(raw)))));
    rmSync(raw);
  } else {
    const aiff = join(dir, `${id}.aiff`);
    run("say", ["-v", SAY_VOICE[voice.role], "-r", String(voice.rate), "-o", aiff, "--", voice.said]);
    toPcm(aiff, wav);
    rmSync(aiff);
  }
  // 16bit・mono（ヘッダは 44 バイトを仮定。短すぎる音声の検出にだけ使う）
  const dur = (readFileSync(wav).byteLength - 44) / 2 / VOICE_RATE;
  encodeOpus(wav, out, BITRATE.voice);
  rmSync(wav);
  return dur;
}

interface Made {
  role: Role;
  text: string;
  /** 作ったときの声・速さ・読み上げに渡した文。変わったら作り直す */
  source: string;
  dur: number;
}

const manifestFile = join(dir, "manifest.json");
// この道具が前に書いたもの。作り直しの判定にだけ使う
const previous = (existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : {}) as Record<
  string,
  Partial<Made>
>;
const spoken = loadReadings(story);
const takes = loadTakes(story);
const echoes = loadEchoes(story);
const recorded = readIndex();
/** 本番の声を使う役なのに、収録が無いか古い台詞 */
const unrecorded: string[] = [];
const manifest: Record<string, Made> = {};
const rows: VoiceRow[] = [];
let made = 0;
for (const { id, card, role, text, rate } of story.clips()) {
  const out = join(dir, `${id}.ogg`);
  const said = spoken(text);
  const take = takes.get(id);
  const mp3 = take && isRecorded(take, recorded) ? takeFile(id) : undefined;
  if (take && !mp3) unrecorded.push(id);
  const echo = echoes.get(text);
  const source = mp3
    ? `take|${createHash("sha1").update(readFileSync(mp3)).digest("hex")}|${LEVELING}${echo ? `|${ECHO[echo]}` : ""}`
    : `${SAY_VOICE[role]}|${rate}|${said}`;
  let dur = previous[id]?.dur ?? 0;
  if (!existsSync(out) || previous[id]?.source !== source) {
    // 作り直しの途中で止まっても、古い記録で飛ばさないように、先に記録を消しておく
    delete previous[id];
    writeFileSync(manifestFile, JSON.stringify(previous));
    try {
      dur = synthesize(id, mp3 ? { mp3, echo } : { role, rate, said }, out);
    } catch (e) {
      throw new Error(`音声を作れない：${id}`, { cause: e });
    }
    made++;
  }
  if (!(dur > 0.25)) throw new Error(`音声が短すぎる（${dur.toFixed(2)}s）：${id} ${role}「${text}」`);
  manifest[id] = { role, text, source, dur };
  previous[id] = manifest[id];
  rows.push({ id, card, role, recorded: mp3 !== undefined, text, said });
}
writeFileSync(manifestFile, JSON.stringify(manifest, null, 1));
// 台本から消えた台詞の音は、残さない（公開物に入る）
for (const file of readdirSync(dir))
  if (/^v-[0-9a-f]+\./.test(file) && !(file.endsWith(".ogg") && manifest[file.slice(0, -4)])) rmSync(join(dir, file));
writeFileSync(join(dir, "index.html"), voicePage(rows));
const total = Object.values(manifest).reduce((a, c) => a + c.dur, 0);
console.log(`音声 ${story.clips().length} 本（今回の生成 ${made}）・合計 ${total.toFixed(1)} 秒`);
if (unrecorded.length > 0) {
  console.log(`本番の声がない（say で代用した）台詞 ${unrecorded.length} 本。bun tools/record-voices.ts で収録する`);
  // say の声は公開に使えない（ADR-0019）。配信のときは、ここで止める
  if (process.argv.includes("--takes-only")) process.exitCode = 1;
}
