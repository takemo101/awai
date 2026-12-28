/** 画面上の配置（DOM に触れない）。 */

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  left: number;
  top: number;
}

/** 文字どうしの間に空ける余白（現れる・消えるときの上下の動きの分も含む） */
const GAP = 10;
const COLUMNS = 7;

/** 2 つの矩形が、`gap` より近いか（0 なら、重なっているか） */
export const meets = (a: Rect, b: Rect, gap: number): boolean =>
  a.left < b.left + b.width + gap &&
  a.left + a.width + gap > b.left &&
  a.top < b.top + b.height + gap &&
  a.top + a.height + gap > b.top;

/**
 * コメントの置き場所（px・左上）。画面の外へはみ出さず、ほかの文字（`taken`）に重ならない所から選ぶ。
 * できれば、中心の球を避ける。上は台詞の字幕、下は選択肢の言葉の帯を空ける。空きがなければ null。
 */
export function placeComment(view: Size, el: Size, taken: readonly Rect[], rand: () => number): Rect | null {
  // 現れる瞬間の拡大（scale 1.06）の分も、余白に含める
  const margin = 12 + el.width * 0.03;
  const maxLeft = Math.max(margin, view.width - el.width - margin);
  // 低い画面でも、字幕の 2〜3 行の下から置く
  const minTop = Math.max(view.height * 0.16, Math.min(168, view.height * 0.3));
  const maxTop = Math.max(minTop, view.height * 0.76 - el.height);
  // 球の大きさは、画面の短い辺で決まる（shader の座標と同じ）。二つの塊は、横に広がる
  const short = Math.min(view.width, view.height);
  const orb: Rect = {
    left: view.width / 2 - short * 0.36,
    top: view.height / 2 - short * 0.29,
    width: short * 0.72,
    height: short * 0.58,
  };
  const clear: Rect[] = [];
  const onOrb: Rect[] = [];
  // 横は、何本かの位置（毎回ずらす）を調べる
  const shift = rand();
  const lefts = Array.from({ length: COLUMNS }, (_, i) => margin + ((i + shift) / COLUMNS) * (maxLeft - margin));
  lefts.push(margin, maxLeft);
  // 縦は、帯の端・球の上下・ほかの文字の上下に詰める（半端な隙間を作らず、多く並べられるように）
  const tops = [
    minTop,
    maxTop,
    orb.top - el.height - 1,
    orb.top + orb.height,
    ...taken.flatMap((other) => [other.top + other.height + GAP, other.top - el.height - GAP - 0.01]),
  ].filter((top) => top >= minTop && top <= maxTop);
  for (const top of tops) {
    for (const left of lefts) {
      const at: Rect = { left, top, width: el.width, height: el.height };
      if (taken.some((other) => meets(at, other, GAP))) continue;
      (meets(at, orb, 0) ? onOrb : clear).push(at);
    }
  }
  const free = clear.length > 0 ? clear : onOrb;
  return free[Math.min(free.length - 1, Math.floor(rand() * free.length))] ?? null;
}

/**
 * `placeComment` で置けるまで、古いコメントから消して空ける。`fixed` は消せない文字、`others` は出ているコメント（古い順）。
 * `dropped` は、消す数（先頭から）。全部消しても置けなければ、`at` は null。
 */
export function placeWithRoom(
  view: Size,
  el: Size,
  fixed: readonly Rect[],
  others: readonly Rect[],
  rand: () => number,
): { at: Rect | null; dropped: number } {
  let dropped = 0;
  let at = placeComment(view, el, [...fixed, ...others], rand);
  while (!at && dropped < others.length) {
    dropped++;
    at = placeComment(view, el, [...fixed, ...others.slice(dropped)], rand);
  }
  return { at, dropped };
}
