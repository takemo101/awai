/** 遊んでいる画面のキーの割り当て（ADR-0015・F25）。DOM に触れない。 */
export type KeyCommand =
  | { type: "mode" }
  | { type: "skipLine" }
  | { type: "skipScene" }
  | { type: "repeat" }
  | { type: "choose"; index: number };

/** `choiceCount` は、選択肢が出ていなければ null。当てはまるものがなければ null。 */
export function keyCommand(
  e: Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey">,
  choiceCount: number | null,
): KeyCommand | null {
  const { key } = e;
  // Ctrl・Alt・⌘ の組み合わせは、ブラウザの操作（タブの切り替え・戻る）。選択を決めない
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  // Tab は場面を飛ばす。Shift+Tab は、ボタンへの移動（設定を開くなど）に残す
  if (key === "Tab") return e.shiftKey ? null : { type: "skipScene" };
  if (key === "t" || key === "T") return { type: "mode" };
  if (key === "s" || key === "S") return { type: "skipLine" };
  if (choiceCount === null) return null;
  if (/^[1-9]$/.test(key)) return { type: "choose", index: Number(key) - 1 };
  if (key === "ArrowLeft") return { type: "choose", index: 0 };
  if (key === "ArrowRight") return { type: "choose", index: choiceCount - 1 };
  if (key === "r" || key === "R") return { type: "repeat" };
  return null;
}
