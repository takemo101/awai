/**
 * 場面ごとの見た目：球の色と、形（二つの塊の離れ具合など）・流れの速さ（ADR-0020）と、周りの飾りの強さ。
 */
export interface Shape {
  /** 大きさ（1 が基準） */
  size: number;
  /** 二つの塊の離れ具合（0 で一つの球） */
  split: number;
  /** 丸（0）から角丸の四角（1）への寄り具合 */
  square: number;
}

export interface Look extends Shape {
  /** 4 色（地・片方の声・もう片方の声・光）を並べた、RGB の 12 個の値 */
  colors: Float32Array;
  /** 中の流れの速さ */
  speed: number;
  /** ひび・走査線・横のずれの強さ（0〜1） */
  crack: number;
  scan: number;
  glitch: number;
  /** 周りの飾りの強さ（scene シェーダーの uFx の順：光の針・粒・波紋・朝の光・格子・通知の点・破線の輪・切り貼りの棒） */
  fx: Float32Array;
}

const FX = ["halo", "dust", "ripple", "rays", "grid", "dots", "dash", "bars"] as const;

type Options = Partial<Omit<Look, "colors" | "fx"> & Record<(typeof FX)[number], number>>;

const look = (colors: string, options: Options = {}): Look => ({
  colors: Float32Array.from(
    colors.split(" ").flatMap((hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)),
  ),
  size: 1,
  split: 0.34,
  square: 0,
  speed: 1,
  crack: 0,
  scan: 0,
  glitch: 0,
  ...options,
  fx: Float32Array.from(FX, (name) => options[name] ?? 0),
});

const LOOK: Record<number, Look> = {
  // 配信
  0: look("#3a1016 #ff7a2f #2f7d5a #ffe3a0", { halo: 0.9, dust: 1 }),
  // 特定が広がる
  1: look("#0d1020 #8ea6d8 #b0283a #f2f5ff", {
    speed: 1.5,
    size: 0.95,
    split: 0.52,
    crack: 1,
    ripple: 1,
    halo: 0.6,
    dust: 0.4,
  }),
  // 選ぶ
  2: look("#2a1b08 #d9a441 #7a4a1e #fff0c8", { speed: 0.5, size: 0.8, split: 0.3, halo: 0.7, dust: 0.5 }),
  // 記憶
  3: look("#1d1712 #9c8466 #5c5348 #e8dcc2", { speed: 0.6, size: 0.95, split: 0.4, scan: 1, halo: 0.6, dust: 0.9 }),
  // 職場
  4: look("#0a1119 #4f6c86 #26333f #c4dcee", { speed: 0.35, size: 0.85, split: 0.62, square: 1, grid: 1 }),
  // 山場
  5: look("#1a0512 #c4213f #4a2a9c #ffb08a", {
    speed: 2.2,
    size: 1.08,
    split: 0.46,
    halo: 1.2,
    dust: 1.2,
    ripple: 0.5,
  }),
  // 朝（二つの声が、一つになる）
  6: look("#53293f #d98d58 #6b9bc0 #eedcae", { speed: 0.8, size: 1.12, split: 0, rays: 1, halo: 0.9, dust: 1.2 }),
  // 作った声
  7: look("#24041c #ff4f9a #38d6d0 #ffe0f2", { speed: 1.3, split: 0.74, dash: 1, halo: 0.6, dust: 0.5 }),
  // 閉じた部屋
  8: look("#05060c #1f2a52 #121a30 #6f8fd8", { speed: 0.25, size: 0.55, split: 0.2, dots: 1 }),
  // 消費される
  9: look("#14100a #d8aa55 #6a55b0 #ffffff", { speed: 1.6, split: 0.56, glitch: 1, crack: 0.5, bars: 1, dust: 0.6 }),
};
const UNKNOWN: Look = look("#141418 #6a6a78 #484854 #c8c8d0", { speed: 0.5 });
export const lookOf = (scene: number): Look => LOOK[scene] ?? UNKNOWN;
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
