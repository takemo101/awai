// 叩き・足音の IR 生成時間の計測（N6）。合否には使わない（CPU 負荷で揺れるため、`pnpm test` には入れない）。
// 実行：pnpm bench（中央値を標準出力に出す）。測った値は、docs/verification.md に、環境つきで残す。
import { test } from "vitest";
import { renderIR, stepQuality, tapQuality, trace } from "../src/index";
import { pillarHall, rooms } from "../test/fixtures/rooms";

const RUNS = 7;
const hall = rooms.find((r) => r.id === "hall");
if (!hall) throw new Error("fixture: hall がない");
const targets = [
  ["広間（4 壁）", hall],
  ["柱の広間（52 壁）", pillarHall()],
] as const;
const qualities = [
  ["叩き", tapQuality],
  ["足音", stepQuality],
] as const;

test("IR 生成時間（中央値 ms）", () => {
  const lines: string[] = [];
  for (const [name, room] of targets) {
    for (const [label, q] of qualities) {
      const ms: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const t0 = performance.now();
        const arr = trace(room.world, room.start.x, room.start.y, room.start.facing, { ...q, seed: i + 1 });
        renderIR(arr, q.maxTime);
        ms.push(performance.now() - t0);
      }
      ms.sort((a, b) => a - b);
      lines.push(`${name} ${label}: ${ms[Math.floor(RUNS / 2)]?.toFixed(0)} ms（${RUNS} 回の中央値）`);
    }
  }
  process.stdout.write(`${lines.join("\n")}\n`);
});
