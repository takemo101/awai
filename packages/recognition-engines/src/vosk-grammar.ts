import { normalize, type Option } from "@sound-adv/recognition";

/** グラマー（デコーダに渡す語句の並び）と、デコーダの出力 → 選択肢の id の対応。 */
export interface Grammar {
  /** `[unk]` を含む、デコーダに渡す語句 */
  phrases: string[];
  /** 正規化した語句 → 選択肢の id。**2 つの選択肢が同じ語句を持つときは、null（棄却）** */
  table: ReadonlyMap<string, string | null>;
}

export function buildGrammar(options: readonly Option[]): Grammar {
  const table = new Map<string, string | null>();
  for (const o of options) {
    for (const p of o.vosk) {
      const key = normalize(p);
      const prev = table.get(key);
      table.set(key, prev === undefined || prev === o.id ? o.id : null);
    }
  }
  return { phrases: [...options.flatMap((o) => o.vosk), "[unk]"], table };
}

/**
 * デコーダの出力（語句の並び。分かち書き）を、選択肢の id にする。
 * **`[unk]` を取り除かずに照合する**：語句の並びが許されるので、「回廊 へ [unk]」（「回廊へは行かない」の聞き違いなど）は、表のどの語句とも一致せず、棄却になる（誤選択より棄却）。
 */
export function choiceFromGrammarText(text: string, grammar: Grammar): string | null {
  const heard = normalize(text);
  if (!heard) return null;
  return grammar.table.get(heard) ?? null;
}
