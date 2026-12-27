// 範囲の台詞（すべての選択の分かれ方）と選択肢の言葉を、役ごとの声で、macOS の `say` で合成して、
// apps/web/public/voices/ に置く（生成物。git に入れない）。声・速さ・読み上げに渡す文が変わっていないものは、作り直さない。
// 使い方（リポジトリのルートで）: bun tools/gen-voices.ts
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Role } from "../packages/story/src/index";
import { loadReadings, loadScenario, publicDir } from "./scenario";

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

const story = loadScenario();

const dir = publicDir("voices");
mkdirSync(dir, { recursive: true });

const run = (cmd: string, args: readonly string[], id: string) => {
  try {
    execFileSync(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
  } catch (e) {
    const why = e instanceof Error && "stderr" in e && e.stderr ? String(e.stderr) : String(e);
    throw new Error(`${cmd} に失敗：${id}\n${why}`);
  }
};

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
const manifest: Record<string, Made> = {};
const rows: string[] = [];
const escapeHtml = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
let made = 0;
for (const { id, card, role, text, rate } of story.clips()) {
  const wav = join(dir, `${id}.wav`);
  const said = spoken(text);
  const source = `${SAY_VOICE[role]}|${rate}|${said}`;
  if (!existsSync(wav) || previous[id]?.source !== source) {
    // 作り直しの途中で止まっても、古い記録で飛ばさないように、先に記録を消しておく
    delete previous[id];
    writeFileSync(manifestFile, JSON.stringify(previous));
    const aiff = join(dir, `${id}.aiff`);
    run("say", ["-v", SAY_VOICE[role], "-r", String(rate), "-o", aiff, "--", said], id);
    run("afconvert", ["-f", "WAVE", "-d", "LEI16@24000", "-c", "1", aiff, wav], id);
    rmSync(aiff);
    made++;
  }
  // 16bit・mono・24 kHz（ヘッダは 44 バイトを仮定。短すぎる音声の検出にだけ使う）
  const dur = (readFileSync(wav).byteLength - 44) / 2 / 24000;
  if (!(dur > 0.25)) throw new Error(`音声が短すぎる（${dur.toFixed(2)}s）：${id} ${role}「${text}」`);
  manifest[id] = { role, text, source, dur };
  previous[id] = manifest[id];
  rows.push(
    `<tr><td>${escapeHtml(card)}</td><td>${escapeHtml(role)}</td><td>${escapeHtml(text)}${said === text ? "" : `<br><small>読み：${escapeHtml(said)}</small>`}</td><td><audio controls preload="none" src="${id}.wav"></audio></td></tr>`,
  );
}
writeFileSync(manifestFile, JSON.stringify(manifest, null, 1));
// 読み違いを聞いて見つけるためのページ（開発サーバーの /voices/index.html）
writeFileSync(
  join(dir, "index.html"),
  `<!doctype html><html lang="ja"><meta charset="utf-8"><title>台詞の読みの確認</title>
<style>body{font:14px/1.6 sans-serif;margin:24px}td{border-bottom:1px solid #ccc;padding:6px 10px;vertical-align:middle}small{color:#b00}</style>
<h1>台詞の読みの確認（${rows.length} 本）</h1><p>読み違いは <code>scenarios/streamer/readings.json</code> に足して、<code>bun tools/gen-voices.ts</code> で作り直す。</p>
<table>${rows.join("\n")}</table></html>
`,
);
const total = Object.values(manifest).reduce((a, c) => a + c.dur, 0);
console.log(`音声 ${story.clips().length} 本（今回の生成 ${made}）・合計 ${total.toFixed(1)} 秒`);
