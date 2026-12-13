import type { Recognition } from "./engines/types";

export type Expected = string | "ood" | "silence";

export interface Trial {
  n: number;
  sceneId: string;
  expected: Expected;
  /** VAD が発声を検出したか */
  voiced: boolean;
  clip: Float32Array | null;
  results: Record<string, Recognition | { error: string }>;
}

export type Outcome = "correct" | "wrong" | "reject" | "ood-ok" | "ood-false-accept" | "silence-ok" | "silence-false-trigger" | "error";

export function outcomeOf(t: Trial, engineId: string): Outcome | null {
  const r = t.results[engineId];
  if (t.expected === "silence") return t.voiced ? "silence-false-trigger" : "silence-ok";
  if (!r) return t.voiced ? null : t.expected === "ood" ? "ood-ok" : "reject";
  if ("error" in r) return "error";
  if (t.expected === "ood") return r.choice ? "ood-false-accept" : "ood-ok";
  return r.choice === t.expected ? "correct" : r.choice ? "wrong" : "reject";
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "-");
export const quantile = (xs: number[], q: number): number => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};

export interface EngineSummary {
  engine: string;
  inN: number; correct: number; wrong: number; reject: number;
  oodN: number; oodFalseAccept: number;
  silenceN: number; silenceFalseTrigger: number;
  p50: number; p95: number;
}

export function summarize(trials: Trial[], engineId: string): EngineSummary {
  const s: EngineSummary = { engine: engineId, inN: 0, correct: 0, wrong: 0, reject: 0, oodN: 0, oodFalseAccept: 0, silenceN: 0, silenceFalseTrigger: 0, p50: NaN, p95: NaN };
  const ms: number[] = [];
  for (const t of trials) {
    const o = outcomeOf(t, engineId);
    if (!o) continue;
    if (t.expected === "silence") { s.silenceN++; s.silenceFalseTrigger += +(o === "silence-false-trigger"); continue; }
    if (t.expected === "ood") { s.oodN++; s.oodFalseAccept += +(o === "ood-false-accept"); }
    else { s.inN++; if (o === "correct") s.correct++; else if (o === "wrong") s.wrong++; else s.reject++; }
    const r = t.results[engineId];
    if (r && !("error" in r)) ms.push(r.ms);
  }
  s.p50 = quantile(ms, 0.5);
  s.p95 = quantile(ms, 0.95);
  return s;
}

export function summaryTable(trials: Trial[], engineIds: string[]): string {
  const rows = engineIds.map((id) => {
    const s = summarize(trials, id);
    const cls = s.inN && s.correct / s.inN >= 0.95 ? "ok" : s.inN && s.correct / s.inN >= 0.85 ? "warn" : "ng";
    return `<tr><td>${id}</td>
      <td class="num ${cls}">${pct(s.correct, s.inN)}</td><td class="num ${s.wrong ? "ng" : "ok"}">${pct(s.wrong, s.inN)}</td><td class="num">${pct(s.reject, s.inN)}</td>
      <td class="num">${s.inN}</td>
      <td class="num ${s.oodFalseAccept ? "ng" : "ok"}">${pct(s.oodFalseAccept, s.oodN)}</td><td class="num">${s.oodN}</td>
      <td class="num ${s.silenceFalseTrigger ? "ng" : "ok"}">${s.silenceFalseTrigger}/${s.silenceN}</td>
      <td class="num">${Number.isNaN(s.p50) ? "-" : Math.round(s.p50)}</td><td class="num">${Number.isNaN(s.p95) ? "-" : Math.round(s.p95)}</td></tr>`;
  });
  return `<table><thead><tr><th>engine</th><th class="num">正解</th><th class="num">誤選択</th><th class="num">棄却</th><th class="num">n</th><th class="num">OOD誤受理</th><th class="num">n</th><th class="num">無音誤検出</th><th class="num">p50 ms</th><th class="num">p95 ms</th></tr></thead><tbody>${rows.join("")}</tbody></table>
  <small>正解/誤選択/棄却: 選択肢を言った試行。誤選択＝別の分岐に進んだ（最も有害）。棄却＝聞き返しで済む。OOD誤受理＝独り言を選択肢と誤認。レイテンシは発声終了後にバッチ投入した認識呼び出しの所要時間（Web Speech のみ発声終了→結果）。</small>`;
}

export function perCommandTable(trials: Trial[], engineIds: string[]): string {
  const labels = [...new Set(trials.filter((t) => t.expected !== "silence").map((t) => t.expected))].sort();
  const head = engineIds.map((id) => `<th>${id}（正解 / 主な誤り）</th>`).join("");
  const body = labels.map((lab) => {
    const cells = engineIds.map((id) => {
      const ts = trials.filter((t) => t.expected === lab && outcomeOf(t, id));
      const bad = new Map<string, number>();
      let ok = 0;
      for (const t of ts) {
        const o = outcomeOf(t, id);
        if (o === "correct" || o === "ood-ok") { ok++; continue; }
        const r = t.results[id];
        const got = r && !("error" in r) && r.choice ? `→${r.choice}` : t.voiced ? "棄却" : "無検出";
        bad.set(got, (bad.get(got) ?? 0) + 1);
      }
      const why = [...bad].map(([k, v]) => `${k}×${v}`).join(" ");
      return `<td>${ok}/${ts.length} <span class="${ok === ts.length ? "ok" : "ng"}">${why}</span></td>`;
    });
    return `<tr><td>${lab}</td>${cells.join("")}</tr>`;
  });
  return `<table><thead><tr><th>期待</th>${head}</tr></thead><tbody>${body.join("")}</tbody></table>`;
}
