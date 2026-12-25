import { describe, expect, it } from "vitest";
import { clampVolume } from "../src/volume";

describe("音量の上限（N5）", () => {
  it("上限の 0.8 を超えない", () => {
    expect(clampVolume(1)).toBe(0.8);
    expect(clampVolume(100)).toBe(0.8);
  });

  it("負の値は 0 にする", () => {
    expect(clampVolume(-0.5)).toBe(0);
  });

  it("範囲内の値は変えない", () => {
    expect(clampVolume(0.3)).toBe(0.3);
  });
});
