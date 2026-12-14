// out/results.json（ブラウザの評価）を集計する。実行：bun tools/report.ts
import { readFileSync } from "node:fs";
import { commands } from "../../../packages/recognition/test/fixtures/commands";
import { OTHER } from "../data/scenes";
import { add, candidates, confirmed, decide, emptySummary, folds, misconfirmed, misRate, pct, quantile, type Rule, ruleName, select, summarize } from "../src/analyze";
import type { Report } from "../src/web/run";

const report = JSON.parse(readFileSync(new URL("../out/results.json", import.meta.url), "utf8")) as Report;
const cs = report.cases;
const methods = ["zero", "head1", "head2"];
const temps = [...new Set(Object.keys(cs[0]?.preds ?? {}).map((k) => k.split("@")[1] ?? ""))];
const A: Rule = { method: "A", temp: "", prob: 0, useSet: false };
const row = (name: string, s: ReturnType<typeof summarize>) =>
  `| ${name} | ${pct(s.correct, s.inN)} | ${pct(s.wrong, s.inN)} | ${pct(s.reject, s.inN)} | ${pct(s.falseAccept, s.otherN)} | ${misconfirmed(s)} / ${confirmed(s)}（${(100 * misRate(s)).toFixed(1)}%） |`;
const header = "| 方式 | 正解 | 誤選択 | 棄却 | 誤受理（その他→選択肢） | 誤確定 / 確定 |\n|---|---|---|---|---|---|";

console.log(`評価 ${cs.length} 件（選択肢を言った ${cs.filter((c) => c.expected !== OTHER).length}・その他 ${cs.filter((c) => c.expected === OTHER).length}）・${JSON.stringify(report.env.adapter)}・モデル読み込み ${(report.timings.modelLoadMs as number).toFixed(0)}ms`);
console.log(`学習例の数：${JSON.stringify(report.trainCounts)}`);

console.log(`\n## 規則を固定した場合（全件。調整なし）\n${header}`);
const fixed: Rule[] = [
  A,
  { method: "zero", temp: "default", prob: 0, useSet: false },
  { method: "zero", temp: "default", prob: 0, useSet: true },
  { method: "head1", temp: "default", prob: 0, useSet: false },
  { method: "head2", temp: "default", prob: 0, useSet: false },
];
for (const r of fixed) console.log(row(ruleName(r), summarize(commands, cs, r)));

console.log(`\n## 温度・確率の下限（全件の格子。参考：同じデータで調整した値で、過大評価）\n${header}`);
const all = candidates(methods, temps);
for (const m of methods) {
  const best = all
    .filter((r) => r.method === m)
    .map((r) => ({ r, s: summarize(commands, cs, r) }))
    .filter((x) => confirmed(x.s) > 0 && misRate(x.s) <= 0.03)
    .sort((x, y) => y.s.correct - x.s.correct)[0];
  if (best) console.log(row(`${ruleName(best.r)}（誤確定 3% 以下で、正解が最大）`, best.s));
  else console.log(`| ${m}：誤確定 3% 以下の規則なし | | | | | |`);
}

console.log(`\n## 2 分割の交差検証（片方で規則を選び、もう片方で評価。誤確定の上限 3%）\n${header}`);
const [f1, f2] = folds(cs);
for (const m of [...methods, "all"]) {
  const pool = m === "all" ? all : all.filter((r) => r.method === m);
  let total = emptySummary();
  const chosen: string[] = [];
  for (const [dev, test] of [[f1, f2], [f2, f1]] as const) {
    const r = select(commands, dev, pool, 0.03);
    chosen.push(ruleName(r));
    total = add(total, summarize(commands, test, r));
  }
  console.log(row(`${m === "all" ? "どの方式でも選べる" : m}（選ばれた規則：${chosen.join(" ／ ")}）`, total));
}
{
  let total = emptySummary();
  for (const test of [f1, f2]) total = add(total, summarize(commands, test, A));
  console.log(row("A 今の照合（調整なし。比較用に同じ分割で合算）", total));
}

console.log("\n## 種類別（交差検証で選ばれた head2 の規則を、全件で適用 ＝ 参考。A と比較）");
const [d1] = [f1];
const rHead2 = select(commands, d1, all.filter((r) => r.method === "head2"), 0.03);
const kinds = [...new Set(cs.map((c) => c.kind))];
console.log(`規則：${ruleName(rHead2)}（片方の組で選択）\n| 種類 | n | A | ${ruleName(rHead2)} |\n|---|---|---|---|`);
for (const k of kinds) {
  const sub = cs.filter((c) => c.kind === k);
  const okA = sub.filter((c) => decide(commands, c, A) === c.expected).length;
  const okH = sub.filter((c) => decide(commands, c, rHead2) === c.expected).length;
  console.log(`| ${k} | ${sub.length} | ${okA}/${sub.length} | ${okH}/${sub.length} |`);
}

console.log("\n## 遅延（1 回の evaluateChoice。WebGPU）");
for (const m of methods) {
  const ms = cs.flatMap((c) => Object.entries(c.preds).filter(([k]) => k.startsWith(`${m}@`)).map(([, p]) => p.ms));
  console.log(`${m}：p50 ${quantile(ms, 0.5).toFixed(1)}ms・p95 ${quantile(ms, 0.95).toFixed(1)}ms・最大 ${Math.max(...ms).toFixed(1)}ms`);
}
console.log(`固定ヘッドの大きさ：${JSON.stringify(report.headBytes)}`);
console.log(`書き出し：${JSON.stringify(Object.fromEntries(Object.entries(report.timings.exportMs as Record<string, number>).map(([k, v]) => [k, Math.round(v)])))}ms`);

// ---- 組み合わせ（探索的。規則は、結果を見る前に決めた 2 つ。全件に適用：調整は、温度 default・確率の下限なしだけ）
console.log(`\n## 組み合わせ（今の照合 A と、固定ヘッド head2 の併用。探索的）\n${header}`);
const H2: Rule = { method: "head2", temp: "default", prob: 0, useSet: false };
const combos: [string, (c: (typeof cs)[number]) => string][] = [
  ["AND：A と head2 が、同じ選択肢のときだけ確定", (c) => { const a = decide(commands, c, A); const h = decide(commands, c, H2); return a === h ? a : OTHER; }],
  ["拒否権：A が確定し、head2 が「その他」でないときだけ確定", (c) => { const a = decide(commands, c, A); const h = decide(commands, c, H2); return a !== OTHER && h !== OTHER ? a : OTHER; }],
  ["OR：A が確定すればそれ。棄却なら head2", (c) => { const a = decide(commands, c, A); return a !== OTHER ? a : decide(commands, c, H2); }],
];
for (const [name, fn] of combos) {
  const s = emptySummary();
  for (const c of cs) {
    const got = fn(c);
    if (c.expected === OTHER) { s.otherN++; if (got !== OTHER) s.falseAccept++; }
    else { s.inN++; if (got === c.expected) s.correct++; else if (got === OTHER) s.reject++; else s.wrong++; }
  }
  console.log(row(name, s));
}
console.log("\n誤確定の中身（head2 default）：");
for (const c of cs) {
  const got = decide(commands, c, H2);
  const bad = c.expected === OTHER ? got !== OTHER : got !== c.expected && got !== OTHER;
  if (bad) console.log(`  [${c.scene}/${c.kind}] 「${c.text}」 期待 ${c.expected} → ${got}`);
}
