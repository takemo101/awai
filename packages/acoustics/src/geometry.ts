import type { Material } from "./materials";

export interface Wall {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** 単位法線（向きは任意。反射時に入射側へ揃える） */
  nx: number;
  ny: number;
  mat: Material;
}

export function makeWall(ax: number, ay: number, bx: number, by: number, mat: Material): Wall {
  const dx = bx - ax,
    dy = by - ay,
    l = Math.hypot(dx, dy);
  return { ax, ay, bx, by, nx: -dy / l, ny: dx / l, mat };
}

/** o + t·d と壁の交点パラメータ t（交差しなければ Infinity）。d は単位ベクトル。 */
export function rayWall(ox: number, oy: number, dx: number, dy: number, w: Wall): number {
  const ex = w.bx - w.ax,
    ey = w.by - w.ay;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-12) return Infinity;
  const rx = w.ax - ox,
    ry = w.ay - oy;
  const t = (rx * ey - ry * ex) / den;
  const u = (rx * dy - ry * dx) / den;
  return t > 1e-7 && u >= 0 && u <= 1 ? t : Infinity;
}

export interface Hit {
  t: number;
  wall: number;
}

/** 最近接の壁。skip は直前に反射した壁（自己ヒット回避）。 */
export function raycast(walls: Wall[], ox: number, oy: number, dx: number, dy: number, skip = -1): Hit | null {
  let best = Infinity,
    bi = -1;
  for (let i = 0; i < walls.length; i++) {
    if (i === skip) continue;
    const t = rayWall(ox, oy, dx, dy, walls[i]!);
    if (t < best) {
      best = t;
      bi = i;
    }
  }
  return bi < 0 ? null : { t: best, wall: bi };
}

/** 点 (px,py) から (qx,qy) が壁に遮られず見通せるか。skip の壁は無視。 */
export function visible(walls: Wall[], px: number, py: number, qx: number, qy: number, skip = -1): boolean {
  const dx = qx - px,
    dy = qy - py,
    d = Math.hypot(dx, dy);
  if (d < 1e-9) return true;
  const ux = dx / d,
    uy = dy / d;
  for (let i = 0; i < walls.length; i++) {
    if (i === skip) continue;
    if (rayWall(px, py, ux, uy, walls[i]!) < d - 1e-6) return false;
  }
  return true;
}

/** 軸に平行な矩形の 4 壁（外向きの法線の向きは問わない） */
export function rect(x0: number, y0: number, x1: number, y1: number, mat: Material): Wall[] {
  return [
    makeWall(x0, y0, x1, y0, mat),
    makeWall(x1, y0, x1, y1, mat),
    makeWall(x1, y1, x0, y1, mat),
    makeWall(x0, y1, x0, y0, mat),
  ];
}
