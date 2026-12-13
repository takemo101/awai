/** 各テスト部屋の客観指標と生成時間を表にする: bun tools/report.ts */
import { rooms, hallWithCorridor, pillarHall } from "../src/core/rooms";
import { trace, tapQuality, stepQuality } from "../src/core/trace";
import { renderIR } from "../src/core/render";
import { metrics } from "../src/core/metrics";

const f = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "-");
console.log("| room | firstEcho ms | RT60 s | EDT s | C50 dB | RT lo/mid/hi s | hi/lo | arrivals |");
console.log("| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |");
for (const r of [...rooms, hallWithCorridor()]) {
  const arr = trace(r.world, r.start.x, r.start.y, r.start.facing, { maxTime: 8 });
  const m = metrics(renderIR(arr, 8), arr);
  console.log(`| ${r.id} | ${f(m.firstEchoMs, 1)} | ${f(m.rt60)} | ${f(m.edt)} | ${f(m.c50, 1)} | ${m.rtBands.map((x) => f(x)).join(" / ")} | ${f(m.rtBands[2] / m.rtBands[0])} | ${arr.n} |`);
}

console.log("\n生成時間（trace + renderIR, 5 回の中央値）");
console.log("| map | quality | rays | ms |");
console.log("| --- | --- | ---: | ---: |");
for (const r of [rooms[2]!, pillarHall()]) {
  for (const [name, q] of [["tap", tapQuality], ["step", stepQuality]] as const) {
    const ts: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      const arr = trace(r.world, r.start.x, r.start.y, r.start.facing, { ...q, seed: i + 1 });
      renderIR(arr, q.maxTime);
      ts.push(performance.now() - t0);
    }
    ts.sort((a, b) => a - b);
    console.log(`| ${r.id} (${r.world.walls.length} walls) | ${name} | ${q.rays} | ${ts[2]!.toFixed(0)} |`);
  }
}
