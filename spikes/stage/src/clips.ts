import { choicesOf, SLICE } from "./flow";
import { choiceClip, clipOf } from "./roles";
import { type Line, parseScript, type Role } from "./script";

/** 収録・読み込みの 1 単位（デモの範囲の、鳴らす声 1 本）。 */
export interface ClipInfo {
  id: string;
  card: string;
  role: Role;
  text: string;
  /** 演出の指示（収録の参考。「小さく」など） */
  dir: string;
  /** この選択をした人にだけ流す（なければ、いつも） */
  when: string | null;
}

/** デモの範囲で鳴らす声を、台本の順に（同じ id は、最初の 1 つ）。選択肢の言葉も含める。 */
export function clipList(scriptOf: (card: string) => string): ClipInfo[] {
  const seen = new Set<string>();
  const out: ClipInfo[] = [];
  const add = (c: ClipInfo) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    out.push(c);
  };
  for (const card of SLICE) {
    for (const c of parseScript(scriptOf(card))) {
      if (c.kind !== "line") continue;
      const l: Line = c;
      add({ id: clipOf(l), card, role: l.role, text: l.text, dir: l.dir, when: l.when });
    }
    for (const label of choicesOf(card)) add({ id: choiceClip(label), card, role: "選択", text: label, dir: "", when: null });
  }
  return out;
}
