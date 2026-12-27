// 本番の声を収録して、scenarios/streamer/voices/ に置く。演技のある役は ElevenLabs（有料。字数を使う）、
// ナレーション・コメント・DM は、端末内の VOICEVOX Nemo（エンジンを先に起動する）、ゲームの案内は Gemini
//（有料。gemini-api の CLI を、認証して使う）。mp3 にするのに ffmpeg が要る。
// 無い台詞と、声・モデル・速さ・送る文が変わった台詞だけを作る。聞いて直したい台詞は、その mp3 を消して、もう一度実行する。
// 使い方（リポジトリのルートで）: bun tools/record-voices.ts [--dry-run]
// ElevenLabs のキー: ~/.config/elevenlabs/elevenlabs.key（または ELEVENLABS_KEY_FILE）
// VOICEVOX Nemo のエンジン: http://127.0.0.1:50121（または VOICEVOX_NEMO_URL）
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadScenario } from "./scenario";
import { loadTakes, loadVoiceConfig, readIndex, type Take, takeFile, takesDir } from "./takes";

const takes = loadTakes(loadScenario());
const index = await readIndex();
const todo = [...takes.values()].filter((t) => index[t.id] !== t.source || !existsSync(takeFile(t.id)));
const paid = todo.filter((t) => t.engine === "elevenlabs");
const local = todo.filter((t) => t.engine === "voicevox");
const guide = todo.filter((t) => t.engine === "gemini");
const chars = paid.reduce((n, t) => n + t.sent.length, 0);
console.log(
  `収録する台詞 ${todo.length} 本（全 ${takes.size} 本）：ElevenLabs ${paid.length} 本・${chars} 字（有料）、VOICEVOX ${local.length} 本、Gemini（案内）${guide.length} 本`,
);

/** 途中で止まっても、欠けた音声や古い記録が残らないように、1 本ずつ書く */
const save = (take: Take, write: (part: string) => void) => {
  const part = `${takeFile(take.id)}.part`;
  write(part);
  renameSync(part, takeFile(take.id));
  index[take.id] = take.source;
  const indexFile = join(takesDir, "index.json");
  writeFileSync(`${indexFile}.part`, `${JSON.stringify(index, Object.keys(index).sort(), 1)}\n`);
  renameSync(`${indexFile}.part`, indexFile);
};

/** WAV を mp3 にして、収録として置く */
const saveWav = (take: Take, write: (wav: string) => void) => {
  const wav = `${takeFile(take.id)}.wav`;
  write(wav);
  save(take, (part) =>
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", wav, "-b:a", "96k", "-f", "mp3", part]),
  );
  rmSync(wav);
};

const ok = async (res: Response, take: Take) => {
  if (!res.ok) throw new Error(`${take.id}「${take.text}」：${res.status} ${(await res.text()).slice(0, 300)}`);
  return res;
};

const recordLocal = async () => {
  const url = process.env.VOICEVOX_NEMO_URL ?? "http://127.0.0.1:50121";
  const version = await fetch(`${url}/version`)
    .then((r) => r.json() as Promise<string>)
    .catch(() => {
      throw new Error(`VOICEVOX Nemo のエンジンに繋がらない（${url}）。engine/run --port 50121 で起動する`);
    });
  const wanted = loadVoiceConfig().voicevox.version;
  if (version !== wanted) throw new Error(`VOICEVOX Nemo の版が違う（${version}。voices.json は ${wanted}）`);
  for (const take of local) {
    if (take.engine !== "voicevox") continue;
    const speaker = `speaker=${take.speaker}`;
    const query = await ok(
      await fetch(`${url}/audio_query?${speaker}&text=${encodeURIComponent(take.sent)}`, { method: "POST" }),
      take,
    );
    const audio = await ok(
      await fetch(`${url}/synthesis?${speaker}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...((await query.json()) as object), speedScale: take.speed }),
      }),
      take,
    );
    const bytes = Buffer.from(await audio.arrayBuffer());
    saveWav(take, (wav) => writeFileSync(wav, bytes));
  }
};

const recordGuide = () => {
  for (const take of guide) {
    if (take.engine !== "gemini") continue;
    saveWav(take, (wav) =>
      execFileSync(
        "gemini-api",
        [
          "tts",
          take.sent,
          "--model",
          take.model,
          "--voice",
          take.voice,
          "--style",
          take.style,
          "--language",
          "ja-JP",
          "--out",
          wav,
        ],
        { stdio: ["ignore", "ignore", "inherit"] },
      ),
    );
  }
};

const recordPaid = async () => {
  const keyFile = process.env.ELEVENLABS_KEY_FILE ?? join(homedir(), ".config/elevenlabs/elevenlabs.key");
  const key = readFileSync(keyFile, "utf8").trim();
  // 形の違う値を fetch に渡すと、エラーの文に値が出ることがあるので、先に止める
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error(`${keyFile}：鍵 1 つだけが入ったファイルではない`);
  let cost = 0;
  for (const take of paid) {
    if (take.engine !== "elevenlabs") continue;
    const res = await ok(
      await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${take.voiceId}?output_format=mp3_44100_128`, {
        method: "POST",
        headers: { "xi-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({ text: take.sent, model_id: take.model, language_code: "ja" }),
      }),
      take,
    );
    const bytes = Buffer.from(await res.arrayBuffer());
    save(take, (part) => writeFileSync(part, bytes));
    cost += Number(res.headers.get("character-cost") ?? 0);
  }
  console.log(`使った字数 ${cost}`);
};

if (!process.argv.includes("--dry-run")) {
  if (local.length > 0) await recordLocal();
  if (guide.length > 0) recordGuide();
  if (paid.length > 0) await recordPaid();
}

const orphans = readdirSync(takesDir).filter((f) => f.endsWith(".mp3") && !takes.has(f.slice(0, -4)));
if (orphans.length > 0) console.log(`台本にない収録 ${orphans.length} 本（消してよい）：${orphans.join(" ")}`);
