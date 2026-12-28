/** いま出す画面。進行の段階から決まる。DOM に触れない。 */

export type Screen = "setup" | "game" | "end" | "failed";

/**
 * 進行につなぐまでは、準備の画面。`phase` は runtime の `SessionView` のもの。
 * ここは tools の型検査（DOM なし）も読むので、runtime を import せず、段階を書き出す（増えれば、呼び出し側の型が合わなくなる）。
 */
export function screenOf(view: { phase: "idle" | "playing" | "ended" | "failed" } | null): Screen {
  if (view === null) return "setup";
  if (view.phase === "ended") return "end";
  return view.phase === "failed" ? "failed" : "game";
}
