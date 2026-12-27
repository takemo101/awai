/** 場面ごとの、中心の輪の半径（輪のない場面は 0）と、仕上げ：光の尾（decay 0 で尾なし）・にじみ・放射光・色収差。 */
export interface Look {
  ring: number;
  decay: number;
  bloom: number;
  streak: number;
  ab: number;
}
const LOOK: Record<number, Look> = {
  0: { ring: 0.2, decay: 0.9, bloom: 0.36, streak: 0.5, ab: 0.002 },
  1: { ring: 0.16, decay: 0.925, bloom: 0.34, streak: 0.4, ab: 0.003 },
  2: { ring: 0.105, decay: 0.88, bloom: 0.36, streak: 0.3, ab: 0.002 },
  3: { ring: 0.19, decay: 0.55, bloom: 0.3, streak: 0.1, ab: 0.002 },
  4: { ring: 0.12, decay: 0.45, bloom: 0.25, streak: 0.05, ab: 0.001 },
  5: { ring: 0.09, decay: 0.9, bloom: 0.38, streak: 0.4, ab: 0.002 },
  6: { ring: 0.2, decay: 0.93, bloom: 0.6, streak: 0.6, ab: 0.002 },
  7: { ring: 0.2, decay: 0.9, bloom: 0.45, streak: 0.45, ab: 0.003 },
  8: { ring: 0, decay: 0.85, bloom: 0.6, streak: 0, ab: 0.001 },
  9: { ring: 0, decay: 0, bloom: 0.15, streak: 0, ab: 0 },
};
export const UNKNOWN: Look = { ring: 0, decay: 0, bloom: 0.35, streak: 0, ab: 0 };
export const lookOf = (scene: number): Look => LOOK[scene] ?? UNKNOWN;
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
