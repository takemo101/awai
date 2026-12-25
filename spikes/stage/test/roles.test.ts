import { describe, expect, test } from "bun:test";
import { choicePan } from "../src/roles";

const positions = (count: number) => Array.from({ length: count }, (_, i) => choicePan(i, count));

describe("choicePan", () => {
  test.each([2, 3, 4])("%i 択は、左から右へ、左右対称に、均等に並ぶ", (count) => {
    const p = positions(count);
    const step = (p[1] ?? 0) - (p[0] ?? 0);
    expect(p[0]).toBeLessThan(-0.5);
    expect(step).toBeGreaterThan(0);
    for (let i = 1; i < count; i++) expect((p[i] ?? 0) - (p[i - 1] ?? 0)).toBeCloseTo(step);
    for (let i = 0; i < count; i++) expect(p[i] ?? 0).toBeCloseTo(-(p[count - 1 - i] ?? 0));
    expect(Math.abs(p[0] ?? 0)).toBeLessThanOrEqual(1);
  });
  test("1 つだけなら中央", () => expect(choicePan(0, 1)).toBe(0));
});
