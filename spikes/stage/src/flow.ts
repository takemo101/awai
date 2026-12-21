import flowJson from "../../../scenarios/streamer/flow.json";

export interface Card {
  id: string;
  kind: string;
  title: string;
  summary: string;
  tag: string;
}

export interface Edge {
  from: string;
  to: string;
  label?: string;
}

export interface Flow {
  cards: Card[];
  edges: Edge[];
}

export const flow: Flow = flowJson as Flow;

/** このデモで通す範囲：配信の始まり〜母のメッセージ（そのあとは、物語の続きがあることだけを伝える）。 */
export const SLICE = ["begin", "open", "comment", "react", "spread", "recall", "flash-flame", "flash-work", "numb", "mother"] as const;
export const START = "begin";

export const cardOf = (id: string): Card => {
  const c = flow.cards.find((x) => x.id === id);
  if (!c) throw new Error(`知らないカード：${id}`);
  return c;
};

/** そのカードから出る、ラベルつきの線の言葉（重複なし・並びは、線の並び）。 */
export function choicesOf(id: string): string[] {
  const labels = flow.edges.filter((e) => e.from === id && e.label !== undefined).map((e) => e.label ?? "");
  return [...new Set(labels)];
}

/** 次のカード。選択があれば、その言葉の線。なければ、ラベルのない線。なければ null（結末）。 */
export function nextOf(id: string, choice: string | null): string | null {
  const out = flow.edges.filter((e) => e.from === id);
  const hit = choice !== null ? out.find((e) => e.label === choice) : out.find((e) => e.label === undefined);
  return hit?.to ?? null;
}
