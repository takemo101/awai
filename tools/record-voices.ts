// 本番の声を ElevenLabs で収録して、scenarios/streamer/voices/ に置く（有料。字数を使う）。
// 無い台詞と、声・モデル・送る文が変わった台詞だけを作る。聞いて直したい台詞は、その mp3 を消して、もう一度実行する。
// 使い方（リポジトリのルートで）: bun tools/record-voices.ts [--dry-run]
// キー: ~/.config/elevenlabs/elevenlabs.key（または ELEVENLABS_KEY_FILE）
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadScenario } from "./scenario";
import { loadTakes, readIndex, takeFile, takesDir } from "./takes";

const takes = loadTakes(loadScenario());
const index = await readIndex();
const todo = [...takes.values()].filter((t) => index[t.id] !== t.source || !existsSync(takeFile(t.id)));
const chars = todo.reduce((n, t) => n + t.sent.length, 0);
console.log(`収録する台詞 ${todo.length} 本・${chars} 字（全 ${takes.size} 本）`);

if (!process.argv.includes("--dry-run") && todo.length > 0) {
  const keyFile = process.env.ELEVENLABS_KEY_FILE ?? join(homedir(), ".config/elevenlabs/elevenlabs.key");
  const key = readFileSync(keyFile, "utf8").trim();
  // 形の違う値を fetch に渡すと、エラーの文に値が出ることがあるので、先に止める
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error(`${keyFile}：鍵 1 つだけが入ったファイルではない`);
  let cost = 0;
  for (const take of todo) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${take.voiceId}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ text: take.sent, model_id: take.model, language_code: "ja" }),
    });
    if (!res.ok) throw new Error(`${take.id}「${take.text}」：${res.status} ${(await res.text()).slice(0, 300)}`);
    // 途中で止まっても、欠けた音声や古い記録が残らないように、1 本ずつ書く
    const part = `${takeFile(take.id)}.part`;
    writeFileSync(part, Buffer.from(await res.arrayBuffer()));
    renameSync(part, takeFile(take.id));
    index[take.id] = take.source;
    const indexFile = join(takesDir, "index.json");
    writeFileSync(`${indexFile}.part`, `${JSON.stringify(index, Object.keys(index).sort(), 1)}\n`);
    renameSync(`${indexFile}.part`, indexFile);
    cost += Number(res.headers.get("character-cost") ?? 0);
  }
  console.log(`使った字数 ${cost}`);
}

const orphans = readdirSync(takesDir).filter((f) => f.endsWith(".mp3") && !takes.has(f.slice(0, -4)));
if (orphans.length > 0) console.log(`台本にない収録 ${orphans.length} 本（消してよい）：${orphans.join(" ")}`);
