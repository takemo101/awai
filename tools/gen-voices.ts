// 範囲の台詞（すべての選択の分かれ方）と選択肢の言葉を、役ごとの声で、macOS の `say` で合成して、
// apps/web/public/voices/ に置く（生成物。git に入れない）。同じ役・速さ・台詞は同じ id なので、変わっていないものは作り直さない。
// 使い方（リポジトリのルートで）: bun tools/gen-voices.ts
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadStory, type Role } from "../packages/story/src/index";

/** 試作の合成音声。声の種類は、あとで差し替える（声優・録音）。速さは、声の id に含まれるので story 側が持つ。 */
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

const root = fileURLToPath(new URL("../", import.meta.url));
const scenario = join(root, "scenarios/streamer");
const readJson = (file: string): unknown => JSON.parse(readFileSync(join(scenario, file), "utf8"));
const story = loadStory({
  flow: readJson("flow.json"),
  stage: readJson("stage.json"),
  vocabulary: readJson("vocabulary.json"),
  scripts: Object.fromEntries(
    readdirSync(join(scenario, "script")).map((f) => [
      f.replace(/\.md$/, ""),
      readFileSync(join(scenario, "script", f), "utf8"),
    ]),
  ),
});

const dir = join(root, "apps/web/public/voices");
mkdirSync(dir, { recursive: true });

const run = (cmd: string[], id: string) => {
  const r = Bun.spawnSync(cmd);
  if (r.exitCode !== 0) throw new Error(`${cmd[0]} に失敗：${id}\n${r.stderr.toString()}`);
};

const manifest: Record<string, { role: Role; text: string; dur: number }> = {};
let made = 0;
for (const { id, role, text, rate } of story.clips()) {
  const wav = join(dir, `${id}.wav`);
  if (!existsSync(wav)) {
    const aiff = join(dir, `${id}.aiff`);
    run(["say", "-v", SAY_VOICE[role], "-r", String(rate), "-o", aiff, "--", text], id);
    run(["afconvert", "-f", "WAVE", "-d", "LEI16@24000", "-c", "1", aiff, wav], id);
    rmSync(aiff);
    made++;
  }
  // 16bit・mono・24 kHz（ヘッダは 44 バイトを仮定。短すぎる音声の検出にだけ使う）
  const dur = (readFileSync(wav).byteLength - 44) / 2 / 24000;
  if (!(dur > 0.25)) throw new Error(`音声が短すぎる（${dur.toFixed(2)}s）：${id} ${role}「${text}」`);
  manifest[id] = { role, text, dur };
}
writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1));
const total = Object.values(manifest).reduce((a, c) => a + c.dur, 0);
console.log(`音声 ${story.clips().length} 本（今回の生成 ${made}）・合計 ${total.toFixed(1)} 秒`);
