/** 台詞と選択肢を、比べるための形にそろえる（NFKC・かな・記号と空白を除く）。 */
export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s。、，．,.!?！？…・「」『』"'’“”~〜[\]()（）]/g, "");
}
