import type { Option } from "./commands";

/** NFKC → カタカナをひらがなへ → 句読点・空白を除去。漢字→かな変換はしない（辞書が必要になるため） */
export function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s。、，．,.!?！？…・「」『』"'’“”~〜\[\]()（）]/g, "");
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

export const surfaceForms = (o: Option): string[] =>
  [...new Set([o.spoken, ...o.vosk.map((p) => p.replaceAll(" ", "")), ...o.aliases].map(normalize))].filter(Boolean);

/**
 * 自由文テキスト（Whisper / Web Speech の出力）を選択肢に写す。
 * 含有（部分一致）または編集距離比 ≤ 0.25 を受理。複数の選択肢が同点なら曖昧として棄却（null）。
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
        if (sim >= 0.75) best = Math.max(best, sim);
      }
    }
    return { id: o.id, score: best };
  });
  scored.sort((a, b) => b.score - a.score);
  const [top, second] = scored;
  if (!top || top.score === 0) return { choice: null, score: 0 };
  if (second && second.score >= top.score - 0.05) return { choice: null, score: top.score };
  return { choice: top.id, score: top.score };
}
