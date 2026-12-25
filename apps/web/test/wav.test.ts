import { describe, expect, test } from "vitest";
import { encodeWav16, normalizePeak, trimSilence } from "../src/recorder/wav";

describe("収録の整え方", () => {
  const sr = 1000;
  test("前後の無音を切り、余白を残す", () => {
    const s = new Float32Array(1000);
    for (let i = 400; i < 500; i++) s[i] = 0.5;
    const t = trimSilence(s, sr, { threshold: 0.02, padMs: 50 });
    expect(t.length).toBe(100 + 50 + 50);
    expect(t[50]).toBe(0.5);
  });

  test("全体が無音なら、空（収録のやり直しを促す）", () => {
    expect(trimSilence(new Float32Array(500), sr).length).toBe(0);
  });

  test("ピークをそろえる。無音は、そのまま", () => {
    const n = normalizePeak(Float32Array.from([0.1, -0.2, 0.05]), 0.7);
    expect(Math.max(...n.map(Math.abs))).toBeCloseTo(0.7, 5);
    expect(normalizePeak(new Float32Array(4)).every((x) => x === 0)).toBe(true);
  });

  test("WAV のヘッダ・長さ・値（クリップしない）", () => {
    const w = encodeWav16(Float32Array.from([0, 1, -1, 2]), 24000);
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe("RIFF");
    expect(v.getUint32(24, true)).toBe(24000);
    expect(w.length).toBe(44 + 8);
    expect(v.getInt16(44 + 2, true)).toBe(32767);
    expect(v.getInt16(44 + 4, true)).toBe(-32768);
    expect(v.getInt16(44 + 6, true)).toBe(32767); // 範囲外は、張り付く
  });
});
