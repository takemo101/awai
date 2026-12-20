/** out/results-*.json を、記録の形（表）にする：`bun tools/analyze.ts`。 */
import { readFileSync } from "node:fs";

interface VoiceRes { ms: number; sec: number; rtfx: number; deterministic: boolean; error?: string }
interface Row { id: string; category: string; text: string; tokens: string; reading: string; expected: string | null; readOk: boolean | null; error?: string; voices: Record<string, VoiceRes> }
interface AsrRow { id: string; category: string; text: string; source: string; heard: string; cer: number; exact: boolean }
interface Result {
  env: { mode: string; cache: boolean; ua: string; cores: number };
  info: { loadMs: number; voices: string[]; sampleRate: number; wasmMB: { tts: number; yomi: number } };
  downloads: { file: string; body: number }[];
  firstSentenceMs: number;
  loadLagMs: number;
  synthMaxLagMs: number;
  rtfxMedian: number;
  rtfxMin: number;
  rows: Row[];
  asr: { engine: string; rows: AsrRow[] } | null;
}

const load = (name: string): Result => JSON.parse(readFileSync(new URL(`../out/${name}`, import.meta.url), "utf8")) as Result;
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const f = (x: number, d = 1): string => x.toFixed(d);

for (const name of ["results-main.json", "results-worker.json", "results-main-nocache.json"]) {
  const r = load(name);
  console.log(`\n## ${name}（${r.env.mode}・cache=${r.env.cache}）`);
  console.log(`読み込み ${f(r.info.loadMs, 0)}ms・初回の 1 文 ${f(r.firstSentenceMs, 0)}ms・主スレッドの最大の停止（読み込み）${f(r.loadLagMs, 0)}ms・（合成）${f(r.synthMaxLagMs, 0)}ms・RTFx 中央値 ${f(r.rtfxMedian)}・最小 ${f(r.rtfxMin)}`);
  console.log(`wasm メモリ tts ${f(r.info.wasmMB.tts)}MB・yomi ${f(r.info.wasmMB.yomi)}MB・転送 ${f(r.downloads.reduce((a, d) => a + d.body, 0) / 1048576, 2)}MB（${r.downloads.map((d) => `${d.file} ${f(d.body / 1048576, 2)}`).join("・")}）`);
}

const r = load("results-main.json");
const ok = r.rows.filter((x) => !x.error || x.readOk !== null);

console.log("\n## 読み（chibi-yomi）：期待の読みとの一致（発音どおり）");
const cats = [...new Set(r.rows.map((x) => x.category))];
for (const c of cats) {
  const xs = r.rows.filter((x) => x.category === c && x.readOk !== null);
  if (xs.length) console.log(`${c}：${xs.filter((x) => x.readOk).length}/${xs.length}`);
}
const rtotal = ok.filter((x) => x.readOk !== null);
console.log(`合計：${rtotal.filter((x) => x.readOk).length}/${rtotal.length}`);
console.log("不一致：");
for (const x of r.rows.filter((y) => y.readOk === false)) console.log(`  [${x.id}] 「${x.text}」 期待 ${x.expected} ／ 実際 ${x.reading}`);
console.log("例外・エラー：");
for (const x of r.rows.filter((y) => y.error || Object.values(y.voices).some((v) => v.error))) console.log(`  [${x.id}] 「${x.text}」 ${x.error ?? Object.values(x.voices).find((v) => v.error)?.error}`);

console.log("\n## 速さ（文の長さ別。mio・yamato の中央値）");
const speak = r.rows.flatMap((x) => Object.values(x.voices).map((v) => ({ id: x.id, ...v }))).filter((v) => !v.error && v.sec > 0.5);
for (const [lo, hi] of [[0.5, 2], [2, 5], [5, 30]] as const) {
  const xs = speak.filter((v) => v.sec >= lo && v.sec < hi);
  if (xs.length) console.log(`音声 ${lo}〜${hi}s：${xs.length} 件・合成 中央値 ${f(median(xs.map((v) => v.ms)), 0)}ms・最大 ${f(Math.max(...xs.map((v) => v.ms)), 0)}ms・RTFx 中央値 ${f(median(xs.map((v) => v.rtfx)))}`);
}
const nd = r.rows.flatMap((x) => Object.entries(x.voices).filter(([, v]) => !v.error && !v.deterministic).map(([k]) => `${x.id}/${k}`));
console.log(`同じ入力で、音声が毎回同じか：${nd.length === 0 ? "すべて同じ" : `違う ${nd.join(",")}`}`);

if (r.asr) {
  console.log(`\n## ASR の往復（${r.asr.engine}）：合成音声を書き起こして、元の文と比べる（CER は低いほど良い）`);
  const sources = ["chibi-mio", "chibi-yamato", "say-kyoko"];
  const header = ["分類", ...sources.map((s) => `${s} CER／一致`)];
  console.log(`| ${header.join(" | ")} |\n|${header.map(() => "---").join("|")}|`);
  for (const c of [...new Set(r.asr.rows.map((x) => x.category)), "全体"]) {
    const cells = sources.map((s) => {
      const xs = r.asr?.rows.filter((x) => x.source === s && (c === "全体" || x.category === c)) ?? [];
      return `${f(mean(xs.map((x) => x.cer)) * 100)}%／${xs.filter((x) => x.exact).length}/${xs.length}`;
    });
    console.log(`| ${c} | ${cells.join(" | ")} |`);
  }
  console.log("\nchibi（mio か yamato）が、say より CER が 0.2 以上悪い文：");
  for (const id of [...new Set(r.asr.rows.map((x) => x.id))]) {
    const get = (s: string) => r.asr?.rows.find((x) => x.id === id && x.source === s);
    const say = get("say-kyoko");
    for (const s of ["chibi-mio", "chibi-yamato"]) {
      const c = get(s);
      if (c && say && c.cer - say.cer >= 0.2) console.log(`  [${id}] ${s} CER ${f(c.cer * 100, 0)}% 「${c.heard}」 ／ say ${f(say.cer * 100, 0)}% 「${say.heard}」 ／ 元「${c.text}」`);
    }
  }
}
