import { raycast, rayWall, visible, type Wall } from "./geometry";
import type { Band3 } from "./materials";
import { mulberry32 } from "./rng";

export const SPEED_OF_SOUND = 343;

export interface World {
  walls: Wall[];
  /** 平面図に現れない床・天井による損失（2D→擬似3D）。無指定なら壁のみ */
  vertical?: { height: number; alpha: Band3 };
}

export interface TraceOptions {
  rays: number;
  maxBounces: number;
  /** IR の最大長（秒）。これ以降の到来は捨てる */
  maxTime: number;
  /** 鏡像法で厳密に扱う反射次数（以降はレイ+拡散雨） */
  earlyOrder: number;
  seed: number;
  /** 空気吸収（高域ほど距離で減衰） */
  air: boolean;
  /** 聞き手の受音幅 [m]。全経路で共通の定数（相対レベルにのみ効く） */
  listenerWidth: number;
}

export const tapQuality: Readonly<TraceOptions> = Object.freeze({
  rays: 2000,
  maxBounces: 500,
  maxTime: 4,
  earlyOrder: 2,
  seed: 1,
  air: true,
  listenerWidth: 1,
});
/** 足音など連続再生向けの軽量設定 */
export const stepQuality: Readonly<TraceOptions> = Object.freeze({
  rays: 400,
  maxBounces: 200,
  maxTime: 1.5,
  earlyOrder: 1,
  seed: 1,
  air: true,
  listenerWidth: 1,
});

/** 到来のリスト（構造体配列）。e* は帯域エネルギー、az は右が正のラジアン（0=正面）。 */
export class Arrivals {
  n = 0;
  t = new Float64Array(1024);
  e0 = new Float32Array(1024);
  e1 = new Float32Array(1024);
  e2 = new Float32Array(1024);
  az = new Float32Array(1024);
  /** 鏡像法（鏡面）由来か */
  specular = new Uint8Array(1024);

  push(t: number, e0: number, e1: number, e2: number, az: number, specular: boolean): void {
    if (this.n === this.t.length) this.grow();
    const i = this.n++;
    this.t[i] = t;
    this.e0[i] = e0;
    this.e1[i] = e1;
    this.e2[i] = e2;
    this.az[i] = az;
    this.specular[i] = specular ? 1 : 0;
  }

  private grow(): void {
    const m = this.t.length * 2;
    const f32 = (a: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> => {
      const b = new Float32Array(m);
      b.set(a);
      return b;
    };
    const t = new Float64Array(m);
    t.set(this.t);
    this.t = t;
    this.e0 = f32(this.e0);
    this.e1 = f32(this.e1);
    this.e2 = f32(this.e2);
    this.az = f32(this.az);
    const s = new Uint8Array(m);
    s.set(this.specular);
    this.specular = s;
  }
}

// 空気吸収（エネルギー/m）。~0.03 dB/m @4kHz 相当を高域に割り当てる
const AIR: Band3 = [0, 0.0008, 0.006];

/** 到来方向（聞き手の向き facing に対し右が正） */
const azimuth = (dx: number, dy: number, facing: number): number => {
  const rel = Math.atan2(dy, dx) - facing; // 反時計回りが正（左）
  const r = -rel; // 右を正にする
  return Math.atan2(Math.sin(r), Math.cos(r));
};

/** 床・天井との反射による損失率 = c·(-ln(1-α))/(2h)  [1/s]。帯域ごとに、1 回の trace で一度だけ求める */
function verticalLoss({ vertical }: World): Band3 | undefined {
  if (!vertical) return undefined;
  const rate = (a: number) => (SPEED_OF_SOUND * -Math.log(1 - Math.min(a, 0.999))) / (2 * vertical.height);
  return [rate(vertical.alpha[0]), rate(vertical.alpha[1]), rate(vertical.alpha[2])];
}

/** 経路の長さに応じた空気吸収と床・天井の損失を掛けて、到来を足す（帯域エネルギーは、到来ごとの確保を避けて数値で渡す） */
function finalize(
  out: Arrivals,
  pathLen: number,
  e0: number,
  e1: number,
  e2: number,
  az: number,
  loss: Band3 | undefined,
  o: TraceOptions,
  specular: boolean,
): void {
  const t = pathLen / SPEED_OF_SOUND;
  if (t >= o.maxTime) return;
  if (o.air) {
    e0 *= Math.exp(-AIR[0] * pathLen);
    e1 *= Math.exp(-AIR[1] * pathLen);
    e2 *= Math.exp(-AIR[2] * pathLen);
  }
  if (loss) {
    e0 *= Math.exp(-loss[0] * t);
    e1 *= Math.exp(-loss[1] * t);
    e2 *= Math.exp(-loss[2] * t);
  }
  out.push(t, e0, e1, e2, az, specular);
}

/** 鏡像法（音源=聞き手の位置 P）。order 次までの鏡面反射経路を検証付きで列挙する。 */
function imageSourceArrivals(
  world: World,
  px: number,
  py: number,
  facing: number,
  o: TraceOptions,
  loss: Band3 | undefined,
  out: Arrivals,
): void {
  const { walls } = world;
  const chain: number[] = [];
  const imgX: number[] = [px];
  const imgY: number[] = [py];

  const validate = (): { az: number } | null => {
    const n = chain.length;
    let cx = px,
      cy = py,
      az = 0;
    for (let j = n; j >= 1; j--) {
      const tx = imgX[j]! - cx,
        ty = imgY[j]! - cy,
        d = Math.hypot(tx, ty);
      if (d < 1e-9) return null;
      const ux = tx / d,
        uy = ty / d;
      const wi = chain[j - 1]!;
      const t = rayWall(cx, cy, ux, uy, walls[wi]!);
      if (!(t < d)) return null;
      const hit = raycast(walls, cx, cy, ux, uy);
      if (!hit || hit.wall !== wi || Math.abs(hit.t - t) > 1e-6) return null;
      if (j === n) az = azimuth(ux, uy, facing);
      cx += ux * t;
      cy += uy * t;
    }
    return visible(walls, cx, cy, px, py, chain[0]!) ? { az } : null;
  };

  const rec = (depth: number): void => {
    if (depth > 0) {
      const v = validate();
      if (v) {
        const ix = imgX[depth]!,
          iy = imgY[depth]!;
        const L = Math.hypot(ix - px, iy - py);
        const e: Band3 = [1, 1, 1];
        for (const wi of chain) {
          const m = walls[wi]!.mat;
          for (let b = 0; b < 3; b++) e[b] = e[b]! * (1 - m.alpha[b]!) * (1 - m.scatter);
        }
        const g = o.listenerWidth / (2 * Math.PI * L);
        finalize(out, L, e[0]! * g, e[1]! * g, e[2]! * g, v.az, loss, o, true);
      }
    }
    if (depth === o.earlyOrder) return;
    for (let w = 0; w < walls.length; w++) {
      if (depth > 0 && w === chain[depth - 1]) continue;
      const W = walls[w]!;
      const d = (imgX[depth]! - W.ax) * W.nx + (imgY[depth]! - W.ay) * W.ny;
      chain.push(w);
      imgX.push(imgX[depth]! - 2 * d * W.nx);
      imgY.push(imgY[depth]! - 2 * d * W.ny);
      rec(depth + 1);
      chain.pop();
      imgX.pop();
      imgY.pop();
    }
  };
  rec(0);
}

/** レイトレーシング + 拡散雨。鏡像法が扱う次数までは、拡散成分だけを足す。 */
function rayArrivals(
  world: World,
  px: number,
  py: number,
  facing: number,
  o: TraceOptions,
  loss: Band3 | undefined,
  out: Arrivals,
): void {
  const { walls } = world;
  const rnd = mulberry32(o.seed);
  const w = o.listenerWidth;
  const e: Band3 = [0, 0, 0];
  for (let r = 0; r < o.rays; r++) {
    const th = (2 * Math.PI * (r + rnd())) / o.rays;
    let dx = Math.cos(th),
      dy = Math.sin(th);
    let ox = px,
      oy = py,
      L = 0,
      last = -1;
    e[0] = e[1] = e[2] = 1 / o.rays;
    for (let b = 1; b <= o.maxBounces; b++) {
      const hit = raycast(walls, ox, oy, dx, dy, last);
      if (!hit) break;
      L += hit.t;
      if (L / SPEED_OF_SOUND >= o.maxTime) break;
      const W = walls[hit.wall]!;
      const hx = ox + dx * hit.t,
        hy = oy + dy * hit.t;
      let nx = W.nx,
        ny = W.ny;
      if (nx * dx + ny * dy > 0) {
        nx = -nx;
        ny = -ny;
      }
      const m = W.mat;
      e[0] *= 1 - m.alpha[0];
      e[1] *= 1 - m.alpha[1];
      e[2] *= 1 - m.alpha[2];
      if (Math.max(e[0], e[1], e[2]) < 1e-7 / o.rays) break; // 初期の -70dB 以下は打ち切り

      // 拡散雨: この反射点から聞き手への寄与
      const tx = px - hx,
        ty = py - hy,
        d = Math.hypot(tx, ty);
      if (d > 1e-3) {
        const cosphi = (tx * nx + ty * ny) / d;
        if (cosphi > 0 && visible(walls, hx + nx * 1e-5, hy + ny * 1e-5, px, py, hit.wall)) {
          const weight = b <= o.earlyOrder ? m.scatter : 1;
          const g = (weight * cosphi * w) / (2 * d);
          if (g > 0) finalize(out, L + d, e[0] * g, e[1] * g, e[2] * g, azimuth(-tx, -ty, facing), loss, o, false);
        }
      }
      // 次の方向: 拡散(Lambert)または鏡面
      if (rnd() < m.scatter) {
        const phi = Math.asin(2 * rnd() - 1);
        const c = Math.cos(phi),
          s = Math.sin(phi);
        dx = nx * c - ny * s;
        dy = ny * c + nx * s;
      } else {
        const dn = dx * nx + dy * ny;
        dx -= 2 * dn * nx;
        dy -= 2 * dn * ny;
      }
      ox = hx;
      oy = hy;
      last = hit.wall;
    }
  }
}

/**
 * 聞き手位置 (px,py)・向き facing から発した「叩き音」に対する到来列を求める。
 * 初期反射は鏡像法（鏡面成分）、それ以降と拡散成分はレイトレーシング + 拡散雨（Schröder 方式）。
 */
export function trace(
  world: World,
  px: number,
  py: number,
  facing: number,
  opts: Partial<TraceOptions> = {},
): Arrivals {
  const o = { ...tapQuality, ...opts };
  const out = new Arrivals();
  const loss = verticalLoss(world);
  if (o.earlyOrder > 0) imageSourceArrivals(world, px, py, facing, o, loss, out);
  rayArrivals(world, px, py, facing, o, loss, out);
  return out;
}
