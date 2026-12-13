import { describe, expect, test } from "vitest";
import { SPEED_OF_SOUND as C, type Material, makeWall, metrics, rect, renderIR, trace, type World } from "../src/index";
import { hallWithCorridor, rooms } from "./fixtures/rooms";

const flat = (a: number, scatter = 0.5): Material => ({ name: `flat${a}`, alpha: [a, a, a], scatter });
const NORTH = Math.PI / 2;
const noAir = { air: false, maxTime: 8, rays: 2000 } as const;

function rt60Of(world: World, x: number, y: number, extra = {}) {
  const arr = trace(world, x, y, NORTH, { ...noAir, ...extra });
  const ir = renderIR(arr, 8);
  return metrics(ir, arr).rt60;
}

/** 残響時間の弁別閾の目安（約 5%。ISO 3382-1 附属書 A）。これを超えて理論からずれるものは、聞いて分かる誤差 */
const JND = 0.05;

/** 2D 拡散場の理論残響時間: 反射頻度 cP/(πA) × 反射あたり損失 -ln(1-α) */
const rt2d = (w: number, h: number, alpha: number) =>
  13.8155 / (((C * (2 * (w + h))) / (Math.PI * w * h)) * -Math.log(1 - alpha));

describe("鏡像法（初期反射）", () => {
  test("矩形室で最も近い壁からの最初のエコーが 2d/c に一致し、それより早い鏡面到来は無い", () => {
    const world = { walls: rect(0, 0, 10, 6, flat(0.1, 0.2)) };
    const arr = trace(world, 3, 3, NORTH, { rays: 10, earlyOrder: 1 });
    const spec = [...Array(arr.n).keys()]
      .filter((i) => arr.specular[i])
      .map((i) => arr.t[i]!)
      .sort((a, b) => a - b);
    expect(spec.length).toBe(4); // 4 壁すべてに垂線が降りる
    expect(spec[0]! * C).toBeCloseTo(2 * 3, 6); // 左/下/上の壁 3m（往復 6m）
    expect(spec[3]! * C).toBeCloseTo(2 * 7, 6); // 右の壁 7m
  });

  test("閉じていれば開口方向のエコーは近壁、開けば遠い奥壁から遅れて返る（扉・通路の位置が聞き分けられる）", () => {
    const open = hallWithCorridor();
    const a = trace(open.world, 5, 7, NORTH, { rays: 10, earlyOrder: 1 });
    const front = [...Array(a.n).keys()].filter((i) => a.specular[i] && Math.abs(a.az[i]!) < 0.05);
    expect(front.length).toBe(1);
    expect(a.t[front[0]!]! * C).toBeCloseTo(2 * (34 - 7), 6);

    const closed = { walls: [...open.world.walls, makeWall(4, 14, 6, 14, open.world.walls[0]!.mat)] };
    const b = trace(closed, 5, 7, NORTH, { rays: 10, earlyOrder: 1 });
    const frontB = [...Array(b.n).keys()].filter((i) => b.specular[i] && Math.abs(b.az[i]!) < 0.05);
    expect(frontB.some((i) => Math.abs(b.t[i]! * C - 2 * 27) < 0.01)).toBe(false);
    expect(frontB.some((i) => Math.abs(b.t[i]! * C - 2 * 7) < 0.01)).toBe(true);
  });
});

describe("残響（レイ + 拡散雨）", () => {
  test("2D 理論値（拡散場）に弁別閾（±5%）以内で一致する", () => {
    const alpha = 0.2;
    const world = { walls: rect(0, 0, 12, 8, flat(alpha)) };
    const measured = rt60Of(world, 4.1, 3.3);
    const theory = rt2d(12, 8, alpha);
    expect(measured / theory).toBeGreaterThan(1 - JND);
    expect(measured / theory).toBeLessThan(1 + JND);
  });

  test("部屋を2倍にすると残響時間はほぼ2倍", () => {
    const small = rt60Of({ walls: rect(0, 0, 12, 8, flat(0.2)) }, 4.1, 3.3);
    const big = rt60Of({ walls: rect(0, 0, 24, 16, flat(0.2)) }, 8.2, 6.6);
    expect(big / small).toBeGreaterThan(2 * (1 - JND));
    expect(big / small).toBeLessThan(2 * (1 + JND));
  });

  test("吸収率を上げると理論比どおり残響が短くなる", () => {
    const soft = rt60Of({ walls: rect(0, 0, 12, 8, flat(0.15)) }, 4.1, 3.3);
    const hard = rt60Of({ walls: rect(0, 0, 12, 8, flat(0.05)) }, 4.1, 3.3);
    const expected = Math.log(1 - 0.15) / Math.log(1 - 0.05); // T ∝ 1/(-ln(1-α))
    expect(hard / soft).toBeGreaterThan(expected * (1 - JND));
    expect(hard / soft).toBeLessThan(expected * (1 + JND));
  });

  test("床・天井損失（vertical）は残響を短くする", () => {
    const base = { walls: rect(0, 0, 12, 8, flat(0.05)) };
    const t0 = rt60Of(base, 4.1, 3.3);
    const t1 = rt60Of({ ...base, vertical: { height: 3, alpha: [0.3, 0.3, 0.3] } }, 4.1, 3.3);
    expect(t1).toBeLessThan(t0 * 0.7);
  });
});

describe("定位（左右）", () => {
  test("左の壁に近いとき、最初の強いエコーは左耳が先で大きい（ITD + ILD）", () => {
    const world = { walls: rect(0, 0, 10, 20, flat(0.1, 0.2)) };
    const arr = trace(world, 1, 10, NORTH, { rays: 200, earlyOrder: 1 });
    const ir = renderIR(arr, 0.05);
    const win = Math.floor(0.008 * ir.sampleRate);
    const peak = (x: Float32Array) => {
      let bi = 0;
      for (let i = 0; i < win; i++) if (Math.abs(x[i]!) > Math.abs(x[bi]!)) bi = i;
      return bi;
    };
    const l = peak(ir.L),
      r = peak(ir.R);
    expect(r - l).toBeGreaterThanOrEqual(14); // ≥0.3ms（最大 ITD ≈ 0.66ms）
    expect(Math.abs(ir.L[l]!)).toBeGreaterThan(Math.abs(ir.R[r]!));
  });

  test("右の壁なら逆になる", () => {
    const world = { walls: rect(0, 0, 10, 20, flat(0.1, 0.2)) };
    const arr = trace(world, 9, 10, NORTH, { rays: 200, earlyOrder: 1 });
    const ir = renderIR(arr, 0.05);
    const win = Math.floor(0.008 * ir.sampleRate);
    const peak = (x: Float32Array) => {
      let bi = 0;
      for (let i = 0; i < win; i++) if (Math.abs(x[i]!) > Math.abs(x[bi]!)) bi = i;
      return bi;
    };
    expect(peak(ir.L) - peak(ir.R)).toBeGreaterThanOrEqual(14);
  });
});

describe("再現性と部屋の識別", () => {
  test("同じシードで、到来列も IR も、すべて同一（N8）。別シードでは変わる", () => {
    const w = rooms[2]!.world;
    const a = trace(w, 5, 7, NORTH, { seed: 3 }),
      b = trace(w, 5, 7, NORTH, { seed: 3 });
    expect(b.n).toBe(a.n);
    for (const k of ["t", "e0", "e1", "e2", "az", "specular"] as const) {
      expect(Array.from(b[k].subarray(0, b.n))).toEqual(Array.from(a[k].subarray(0, a.n)));
    }
    const irA = renderIR(a, 2, 7),
      irB = renderIR(b, 2, 7);
    expect(irB.L).toEqual(irA.L);
    expect(irB.R).toEqual(irA.R);
    // 拡散到来の符号はシードで決まる：別のシードの IR は、一致しない
    const irC = renderIR(a, 2, 8);
    expect(irC.L).not.toEqual(irA.L);
  });

  test("別シードでも残響はほぼ同じ（統計的な安定。±10%）", () => {
    const w = rooms[2]!.world;
    const rt = (seed: number) => {
      const x = trace(w, 5, 7, NORTH, { seed });
      return metrics(renderIR(x, 4), x).rt60;
    };
    expect(Math.abs(rt(3) / rt(4) - 1)).toBeLessThan(0.1);
  });

  test("最初のエコーは、最も近い壁までの往復時間（2d/c）で、部屋が大きいほど遅い", () => {
    // 開始位置から最も近い壁までの距離 [m]。幾何で決まる（小部屋 1.5・石室 3・広間 5・大空洞 15）
    const nearest: Record<string, number> = { closet: 1.5, chamber: 3, hall: 5, cavern: 15 };
    const first = Object.keys(nearest).map((id) => {
      const r = rooms.find((x) => x.id === id)!;
      const arr = trace(r.world, r.start.x, r.start.y, r.start.facing, { rays: 200 });
      return metrics(renderIR(arr, 0.2), arr).firstEchoMs;
    });
    Object.values(nearest).forEach((d, i) => {
      expect(first[i]!).toBeCloseTo(((2 * d) / C) * 1000, 3);
    });
  });

  test("岩（高域吸収大）の大空洞は石の広間より、高域の残響が低域に比べて短い（暗い響き）", () => {
    const ratio = (id: string) => {
      const r = rooms.find((x) => x.id === id)!;
      const arr = trace(r.world, r.start.x, r.start.y, r.start.facing, { maxTime: 8 });
      const [lo, , hi] = metrics(renderIR(arr, 8), arr).rtBands;
      return hi / lo;
    };
    expect(ratio("cavern")).toBeLessThan(ratio("hall") * 0.9);
  });
});
