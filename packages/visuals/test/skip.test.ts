import { describe, expect, test } from "vitest";
import { SKIP_MS, skipStartAt, skipStrength } from "../src/skip";

describe("場面を飛ばす演出", () => {
  test("連打しても、始め直すのは演出が終わってから（1 秒に 3 回を超えない）", () => {
    let start = -Infinity;
    const starts = new Set<number>();
    for (let now = 0; now < 3000; now += 50) {
      start = skipStartAt(start, now);
      starts.add(start);
    }
    const times = [...starts];
    for (let i = 3; i < times.length; i++) expect((times[i] ?? 0) - (times[i - 3] ?? 0)).toBeGreaterThan(1000);
  });

  test("強さは 0 から上がって 0 へ戻り、急に跳ばない", () => {
    expect([skipStrength(0), skipStrength(SKIP_MS)]).toEqual([0, 0]);
    expect(skipStrength(SKIP_MS / 2)).toBeCloseTo(1);
    for (let t = 0; t <= SKIP_MS; t += 16) expect(Math.abs(skipStrength(t + 16) - skipStrength(t))).toBeLessThan(0.1);
  });
});
