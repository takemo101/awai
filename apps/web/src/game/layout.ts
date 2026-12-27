/** 画面上の配置（DOM に触れない）。 */

export interface Size {
  width: number;
  height: number;
}

const ATTEMPTS = 24;

/**
 * コメントの置き場所（px・左上）。画面の外へはみ出さないことを最優先にし、
 * できれば、中心の球を避ける。上は台詞の字幕、下は選択肢の言葉の帯を空ける。
 */
export function placeComment(view: Size, el: Size, rand: () => number): { left: number; top: number } {
  // 現れる瞬間の拡大（scale 1.06）の分も、余白に含める
  const margin = 12 + el.width * 0.03;
  const maxLeft = Math.max(margin, view.width - el.width - margin);
  const minTop = view.height * 0.16;
  const maxTop = Math.max(minTop, view.height * 0.76 - el.height);
  // 球の大きさは、画面の短い辺で決まる（shader の座標と同じ）
  const short = Math.min(view.width, view.height);
  // 二つの塊は、横に広がる
  const orbX = short * 0.36;
  const orbY = short * 0.29;
  let left = margin;
  let top = minTop;
  for (let i = 0; i < ATTEMPTS; i++) {
    left = margin + rand() * (maxLeft - margin);
    top = minTop + rand() * (maxTop - minTop);
    const onOrb =
      left < view.width / 2 + orbX &&
      left + el.width > view.width / 2 - orbX &&
      top < view.height / 2 + orbY &&
      top + el.height > view.height / 2 - orbY;
    if (!onOrb) break;
  }
  return { left, top };
}
