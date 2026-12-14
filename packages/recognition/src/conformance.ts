import type { Option } from "./command";
import type { CommandRecognizer, Recognition } from "./recognizer";

/** 適合確認の 1 件：同じクリップ・同じ選択肢・同じ期待を、どの実装にも流す。 */
export interface ConformanceCase {
  id: string;
  /** その場面で受け付ける選択肢（全場面共通を含む） */
  options: readonly Option[];
  /** 言った選択肢の id。選択肢でない発話（独り言）は `null`（棄却されるべき） */
  expected: string | null;
  /** 16kHz mono の 1 発話 */
  pcm: Float32Array;
}

export type Outcome = "correct" | "wrong" | "reject" | "ood-ok" | "ood-false-accept" | "error";

/** 契約（`CommandRecognizer`）の違反。 */
export type ContractViolation = "choice-not-in-options" | "input-mutated" | "invalid-ms";

export interface CaseResult {
  id: string;
  expected: string | null;
  outcome: Outcome;
  recognition?: Recognition;
  error?: string;
  violations: ContractViolation[];
}

export interface Summary {
  engine: string;
  /**
   * 選択肢を言った試行の数と、その内訳。**例外（`errors`）の件は、含まない**：
   * 正解率（`correct / inN`）は、`errors` が 0 のときだけ、実装どうしを比べられる。
   */
  inN: number;
  correct: number;
  /** 誤選択（別の選択肢に確定）。最も有害 */
  wrong: number;
  /** 棄却（聞き返しで済む） */
  reject: number;
  /** 独り言の試行の数と、選択肢と誤認した数 */
  oodN: number;
  oodFalseAccept: number;
  errors: number;
  /** 契約違反の総数 */
  violations: number;
  /** 認識呼び出しの所要時間（ms）の中央値・95 パーセンタイル。件がなければ NaN */
  p50: number;
  p95: number;
}

export interface ConformanceReport {
  results: CaseResult[];
  summary: Summary;
}

/** `floor(q·n)` 番目の値（偶数件の中央値は上側）。空なら NaN。 */
export function quantile(xs: readonly number[], q: number): number {
  if (xs.length === 0) return Number.NaN;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? Number.NaN;
}

function classify(expected: string | null, choice: string | null): Outcome {
  if (expected === null) return choice === null ? "ood-ok" : "ood-false-accept";
  if (choice === expected) return "correct";
  return choice === null ? "reject" : "wrong";
}

const inputMutated = (pcm: Float32Array, before: Float32Array): boolean =>
  pcm.length !== before.length || pcm.some((v, i) => v !== before[i]);

function checkContract(c: ConformanceCase, before: Float32Array, r: Recognition): ContractViolation[] {
  const violations: ContractViolation[] = [];
  if (r.choice !== null && !c.options.some((o) => o.id === r.choice)) violations.push("choice-not-in-options");
  if (inputMutated(c.pcm, before)) violations.push("input-mutated");
  if (!Number.isFinite(r.ms) || r.ms < 0) violations.push("invalid-ms");
  return violations;
}

/**
 * 同じクリップ・同じ判定を、1 つの実装に流して、結果・契約違反・集計を返す。
 * 実装の `load` は、呼び出し側が済ませておく。入力の不正（期待の id が選択肢にない）は、実装の問題ではないので、例外にする。
 */
export async function runConformance(
  recognizer: CommandRecognizer,
  cases: readonly ConformanceCase[],
): Promise<ConformanceReport> {
  const results: CaseResult[] = [];
  for (const c of cases) {
    if (c.expected !== null && !c.options.some((o) => o.id === c.expected)) {
      throw new Error(`適合確認の入力が不正：${c.id} の期待 ${c.expected} が、選択肢にない`);
    }
    const before = c.pcm.slice();
    try {
      const recognition = await recognizer.recognize(c.pcm, c.options);
      results.push({
        id: c.id,
        expected: c.expected,
        outcome: classify(c.expected, recognition.choice),
        recognition,
        violations: checkContract(c, before, recognition),
      });
    } catch (e) {
      results.push({
        id: c.id,
        expected: c.expected,
        outcome: "error",
        error: e instanceof Error ? e.message : String(e),
        violations: inputMutated(c.pcm, before) ? ["input-mutated"] : [],
      });
    }
  }
  return { results, summary: summarize(recognizer.id, results) };
}

export function summarize(engine: string, results: readonly CaseResult[]): Summary {
  const s: Summary = {
    engine,
    inN: 0,
    correct: 0,
    wrong: 0,
    reject: 0,
    oodN: 0,
    oodFalseAccept: 0,
    errors: 0,
    violations: 0,
    p50: Number.NaN,
    p95: Number.NaN,
  };
  const ms: number[] = [];
  for (const r of results) {
    s.violations += r.violations.length;
    if (r.outcome === "error") {
      s.errors++;
      continue;
    }
    if (r.expected === null) {
      s.oodN++;
      if (r.outcome === "ood-false-accept") s.oodFalseAccept++;
    } else {
      s.inN++;
      if (r.outcome === "correct") s.correct++;
      else if (r.outcome === "wrong") s.wrong++;
      else s.reject++;
    }
    // 契約違反の所要時間は、分位点に入れない
    if (r.recognition && !r.violations.includes("invalid-ms")) ms.push(r.recognition.ms);
  }
  s.p50 = quantile(ms, 0.5);
  s.p95 = quantile(ms, 0.95);
  return s;
}
