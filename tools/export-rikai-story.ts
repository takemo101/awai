// rikai の資料（.rikai/<topic>/）の最新版を、scenarios/<name>/ へ書き出す。
// 使い方（リポジトリのルートで）: bun tools/export-rikai-story.ts <topic> <出力先>
//   例: bun tools/export-rikai-story.ts streamer-story scenarios/streamer
// .rikai/ は Git の対象外なので、リポジトリに残る正本は、この書き出し先。
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const [topic, outDir] = process.argv.slice(2);
if (!topic || !outDir) {
  console.error("使い方: bun tools/export-rikai-story.ts <topic> <出力先>");
  process.exit(2);
}

const srcDir = join(".rikai", topic, "pages");
const versionOf = (file: string): number => {
  const m = /^v(\d+)\./.exec(file);
  return m ? Number(m[1]) : -1;
};

const pages = await readdir(srcDir);
const versions: Record<string, number> = {};
const scriptDir = join(outDir, "script");
const withNewline = (text: string) => (text.endsWith("\n") ? text : `${text}\n`);
// 全部のページを読んで確かめてから、消して書く（途中で失敗しても、前の台本が残るように）
const writes: [file: string, body: string][] = [];

for (const page of pages.sort()) {
  const files = await readdir(join(srcDir, page));
  const latest = files.filter((f) => /^v\d+\.(md|flow\.json)$/.test(f)).sort((a, b) => versionOf(b) - versionOf(a))[0];
  if (!latest) throw new Error(`${page}: 版のファイルがない`);
  versions[page] = versionOf(latest);
  const text = await readFile(join(srcDir, page, latest), "utf8");
  if (latest.endsWith(".flow.json")) {
    // JSON は整形して書く（差分が読めるように）
    writes.push([join(outDir, "flow.json"), `${JSON.stringify(JSON.parse(text), null, 2)}\n`]);
  } else if (page === "design-notes" || page === "music-plan") {
    writes.push([join(outDir, `${page}.md`), withNewline(text)]);
  } else {
    writes.push([join(scriptDir, `${page}.md`), withNewline(text)]);
  }
}

await rm(scriptDir, { recursive: true, force: true });
await mkdir(scriptDir, { recursive: true });
for (const [file, body] of writes) await writeFile(file, body);

const source = { topic, versions };
await writeFile(join(outDir, "SOURCE.json"), `${JSON.stringify(source, null, 2)}\n`);
console.log(`書き出した: ${Object.keys(versions).length} ページ → ${outDir}`);
