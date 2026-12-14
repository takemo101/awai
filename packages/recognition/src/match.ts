import type { Option } from "./command";

/** NFKC → 小文字 → カタカナをひらがなへ → 句読点・空白を除去。漢字→かな変換はしない（辞書が必要になるため）。 */
export function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s。、，．,.!?！？…・「」『』"'’“”~〜[\]()（）]/g, "");
}

function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution = (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      cur.push(Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, substitution));
    }
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** 選択肢の、照合に使う表記（正規化済み・重複なし）。 */
export const surfaceForms = (o: Option): string[] =>
  [...new Set([o.spoken, ...o.vosk.map((p) => p.replaceAll(" ", "")), ...o.aliases].map(normalize))].filter(Boolean);

/** 編集距離の類似度（1 − 距離/長さ）が、これ以上なら、近い表記として受理する。 */
const MIN_SIMILARITY = 0.75;
/** 1 位と 2 位の点の差が、これ以内なら、曖昧として棄却する。 */
const AMBIGUITY_MARGIN = 0.05;

/**
 * 自由文テキスト（書き起こし）を選択肢に写す。
 * 含有（部分一致）または類似度 ≥ 0.75（編集距離比 ≤ 0.25）を受理。複数の選択肢が同点なら曖昧として棄却（`choice: null`）。
 * 別の選択肢への誤確定は、棄却より悪い（F3）ので、迷ったら棄却する。
 */
export function matchOption(text: string, options: readonly Option[]): { choice: string | null; score: number } {
  const t = normalize(text);
  if (!t) return { choice: null, score: 0 };
  const scored = options.map((o) => {
    let best = 0;
    for (const f of surfaceForms(o)) {
      if (t.includes(f)) best = Math.max(best, 1);
      else {
        const sim = 1 - levenshtein(t, f) / Math.max(t.length, f.length);
        if (sim >= MIN_SIMILARITY) best = Math.max(best, sim);
      }
    }
    return { id: o.id, score: best };
  });
  scored.sort((a, b) => b.score - a.score);
  const [top, second] = scored;
  if (!top || top.score === 0) return { choice: null, score: 0 };
  if (second && second.score >= top.score - AMBIGUITY_MARGIN) return { choice: null, score: top.score };
  return { choice: top.id, score: top.score };
}
