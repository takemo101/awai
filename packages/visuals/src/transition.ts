/**
 * 場面の切り替えの見せ方。場面の番号では分けず、前後の「意味」（tone）だけで決める。
 * 見せ方を足すときは、TRANSITIONS に 1 行と、BLEND シェーダーに分岐を 1 つ。
 */

/** 場面の意味。物語の側が指定する（どう見せるかは、ここ）。 */
export type Tone = "memory" | "dawn";

interface TransitionSpec {
  /** BLEND シェーダーの分岐の番号 */
  id: number;
  ms: number;
  /** 中心の輪の半径を、前から後へつなげて、輪が 1 つに見えるようにする */
  joinRing: boolean;
  /** ぼかしを使う（前後の絵の縮小版が要る） */
  blur: boolean;
}

export const TRANSITIONS = {
  /** 輪を残したまま、次の場面の形と色に変わる */
  morph: { id: 0, ms: 2400, joinRing: true, blur: false },
  /** 記憶に入る：輪が波打って中心に引き込まれ、色が抜けて走査線が走る */
  memoryIn: { id: 1, ms: 2800, joinRing: false, blur: false },
  /** 記憶から戻る：強いぼけから、ピントが合う */
  memoryOut: { id: 2, ms: 2800, joinRing: false, blur: true },
  /** 下から光が差して、闇を押し上げる */
  dawn: { id: 3, ms: 4500, joinRing: true, blur: false },
  /** 動きを減らす設定：溶け合わせだけ */
  fade: { id: 4, ms: 1200, joinRing: false, blur: false },
} as const satisfies Record<string, TransitionSpec>;

export type TransitionKind = keyof typeof TRANSITIONS;

export function transitionFor(from: Tone | null, to: Tone | null, reducedMotion: boolean): TransitionKind {
  if (reducedMotion) return "fade";
  if (to === "dawn") return "dawn";
  const enters = to === "memory";
  if ((from === "memory") === enters) return "morph";
  return enters ? "memoryIn" : "memoryOut";
}
