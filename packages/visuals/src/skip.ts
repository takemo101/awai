// 場面を飛ばしたとき（早送り）と、飛ばせないとき（首を振る）の演出の、時間の計算。明るさは変えず、横に動いて戻る。
//
// 光過敏への配慮（SPEC N4）：強さは 0 から滑らかに上げて下げる。演出の途中で次が来ても、やり直さない（1 秒に 3 回以下）。

export const SKIP_MS = 700;
export const SHAKE_MS = 500;

/** 演出の始まりの時刻。途中なら、前の始まりのまま。 */
export const skipStartAt = (previous: number, now: number): number => (now - previous >= SKIP_MS ? now : previous);

/** 始まりからの経過（ms）に対する強さ（0〜1）。 */
export const skipStrength = (elapsed: number): number =>
  elapsed <= 0 || elapsed >= SKIP_MS ? 0 : Math.sin((Math.PI * elapsed) / SKIP_MS);

/** 飛ばせないときの揺れ幅（画面の幅を 1）。1 往復半で、小さくなって止まる（1 秒に 3 往復以下）。 */
export const shakeOffset = (elapsed: number): number =>
  elapsed <= 0 || elapsed >= SHAKE_MS
    ? 0
    : 0.018 * (1 - elapsed / SHAKE_MS) * Math.sin((3 * Math.PI * elapsed) / SHAKE_MS);
