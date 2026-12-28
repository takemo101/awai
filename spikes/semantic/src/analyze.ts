import { matchOption, type Option } from "../../../packages/recognition/src/index";
import { type CommandSet, sceneOptions } from "../../../packages/recognition/test/fixtures/commands";
import { OTHER } from "../data/scenes";
import type { CaseResult } from "./web/run";

/** 判定の規則。method が "A" なら、今の照合。 */
export interface Rule {
  method: string;
  temp: string;
  /** 最大確率の下限（0 なら、見ない） */
  prob: number;
  /** 予測集合が 2 つ以上なら棄却 */
  useSet: boolean;
}

export const ruleName = (r: Rule): string =>
  r.method === "A" ? "A 今の照合（matchOption）" : `${r.method}@T=${r.temp}${r.prob > 0 ? ` p≥${r.prob}` : ""}${r.useSet ? " +集合" : ""}`;

export function decide(set: CommandSet, c: CaseResult, r: Rule): string {
  if (r.method === "A") {
    const scene = set.scenes.find((s) => s.id === c.scene);
    if (!scene) throw new Error(`場面がない：${c.scene}`);
    const options: Option[] = sceneOptions(set, scene);
    return matchOption(c.text, options).choice ?? OTHER;
  }
  const p = c.preds[`${r.method}@${r.temp}`];
  if (!p) throw new Error(`予測がない：${r.method}@${r.temp}`);
  if (p.key === OTHER) return OTHER;
  if (r.useSet && p.set.length > 1) return OTHER;
  if ((p.probs[p.key] ?? 0) < r.prob) return OTHER;
  return p.key;
}

export interface Summary {
  inN: number;
  correct: number;
  wrong: number;
  reject: number;
  otherN: number;
  falseAccept: number;
}

export const emptySummary = (): Summary => ({ inN: 0, correct: 0, wrong: 0, reject: 0, otherN: 0, falseAccept: 0 });

export function summarize(set: CommandSet, cases: readonly CaseResult[], r: Rule): Summary {
  const s = emptySummary();
  for (const c of cases) {
    const got = decide(set, c, r);
    if (c.expected === OTHER) {
      s.otherN++;
      if (got !== OTHER) s.falseAccept++;
    } else {
      s.inN++;
      if (got === c.expected) s.correct++;
      else if (got === OTHER) s.reject++;
      else s.wrong++;
    }
  }
  return s;
}

export const add = (a: Summary, b: Summary): Summary => ({
  inN: a.inN + b.inN,
  correct: a.correct + b.correct,
  wrong: a.wrong + b.wrong,
  reject: a.reject + b.reject,
  otherN: a.otherN + b.otherN,
  falseAccept: a.falseAccept + b.falseAccept,
});

export const misconfirmed = (s: Summary): number => s.wrong + s.falseAccept;
export const confirmed = (s: Summary): number => s.correct + s.wrong + s.falseAccept;
export const misRate = (s: Summary): number => (confirmed(s) === 0 ? 0 : misconfirmed(s) / confirmed(s));

export const pct = (a: number, b: number): string => (b ? `${((100 * a) / b).toFixed(1)}%` : "-");

export function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? Number.NaN;
}

/** 場面・種類ごとに、並びの偶奇で、2 つの組に分ける（重複なく）。 */
export function folds(cases: readonly CaseResult[]): [CaseResult[], CaseResult[]] {
  const seen = new Map<string, number>();
  const a: CaseResult[] = [];
  const b: CaseResult[] = [];
  for (const c of cases) {
    const key = `${c.scene}/${c.kind}/${c.expected === OTHER ? "o" : "i"}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    (n % 2 === 0 ? a : b).push(c);
  }
  return [a, b];
}

export function candidates(methods: string[], temps: string[]): Rule[] {
  const out: Rule[] = [];
  for (const method of methods) {
    for (const temp of temps) {
      for (const prob of [0, 0.5, 0.7, 0.9, 0.97]) {
        for (const useSet of [false, true]) out.push({ method, temp, prob, useSet });
      }
    }
  }
  return out;
}

/** 選び方：誤確定の割合が上限以下のものの中で、正解が最も多い規則。なければ、誤確定の割合が最小のもの。 */
export function select(set: CommandSet, dev: readonly CaseResult[], rules: Rule[], maxMisRate: number): Rule {
  const scored = rules.map((r) => ({ r, s: summarize(set, dev, r) }));
  const ok = scored.filter((x) => confirmed(x.s) > 0 && misRate(x.s) <= maxMisRate);
  const pool = ok.length > 0 ? ok : scored;
  pool.sort((x, y) => (ok.length > 0 ? y.s.correct - x.s.correct || y.r.prob - x.r.prob : misRate(x.s) - misRate(y.s) || y.s.correct - x.s.correct));
  const best = pool[0];
  if (!best) throw new Error("候補がない");
  return best.r;
}
