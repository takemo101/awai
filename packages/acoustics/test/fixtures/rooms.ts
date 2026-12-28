import { makeWall, materials, rect, type World } from "../../src/index";

export interface Room {
  id: string;
  world: World;
  start: { x: number; y: number; facing: number };
}

const N = Math.PI / 2;

export const rooms: Room[] = [
  {
    // 小部屋（木）3×4m
    id: "closet",
    world: { walls: rect(0, 0, 3, 4, materials.wood), vertical: { height: 2.5, alpha: [0.15, 0.1, 0.08] } },
    start: { x: 1.5, y: 2, facing: N },
  },
  {
    // 石室 6×8m
    id: "chamber",
    world: { walls: rect(0, 0, 6, 8, materials.ruinStone), vertical: { height: 4, alpha: [0.04, 0.06, 0.09] } },
    start: { x: 3, y: 4, facing: N },
  },
  {
    // 広間（石）10×14m
    id: "hall",
    world: { walls: rect(0, 0, 10, 14, materials.ruinStone), vertical: { height: 5, alpha: [0.04, 0.06, 0.09] } },
    start: { x: 5, y: 7, facing: N },
  },
  {
    // 大空洞（岩）30×40m
    id: "cavern",
    world: { walls: rect(0, 0, 30, 40, materials.rock), vertical: { height: 12, alpha: [0.12, 0.25, 0.35] } },
    start: { x: 15, y: 20, facing: N },
  },
  {
    // 回廊（石）2×30m
    id: "corridor",
    world: { walls: rect(0, 0, 2, 30, materials.ruinStone), vertical: { height: 3, alpha: [0.04, 0.06, 0.09] } },
    start: { x: 1, y: 15, facing: N },
  },
];

/** 広間の北壁に開口（x∈[4,6]）があり、奥行き 20m の通路が延びる。開口方向から遅れたエコーが返る。 */
export function hallWithCorridor(): Room {
  const m = materials.ruinStone;
  const walls = [
    makeWall(0, 0, 10, 0, m),
    makeWall(10, 0, 10, 14, m),
    makeWall(0, 14, 0, 0, m),
    makeWall(0, 14, 4, 14, m),
    makeWall(6, 14, 10, 14, m),
    makeWall(4, 14, 4, 34, m),
    makeWall(6, 14, 6, 34, m),
    makeWall(4, 34, 6, 34, m),
  ];
  return {
    id: "hallCorridor",
    world: { walls, vertical: { height: 5, alpha: [0.04, 0.06, 0.09] } },
    start: { x: 5, y: 7, facing: N },
  };
}

/** 性能計測用: 広間に 12 本の柱（0.8m 角）を置いた 52 壁のマップ */
export function pillarHall(): Room {
  const m = materials.ruinStone;
  const walls = rect(0, 0, 16, 20, m);
  for (let i = 0; i < 12; i++) {
    const cx = 3 + (i % 4) * 3.4,
      cy = 4 + Math.floor(i / 4) * 5.5;
    walls.push(...rect(cx - 0.4, cy - 0.4, cx + 0.4, cy + 0.4, m));
  }
  return {
    id: "pillarHall",
    world: { walls, vertical: { height: 5, alpha: [0.04, 0.06, 0.09] } },
    start: { x: 1.5, y: 2, facing: N },
  };
}
