import { describe, expect, test } from "bun:test";
import { bandFraction, complement, correlation, itdMs, levelDiffDb, tailRatioDb } from "../src/metrics";

const SR = 48000;
const sine = (f: number, sec: number, amp = 0.5): Float32Array =>
  Float32Array.from({ length: Math.floor(sec * SR) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR));

describe("測定の道具（既知の信号で、正しさを確かめる）", () => {
  test("帯域の割合：1kHz の正弦波は、300〜3400Hz にほぼ全部。100Hz は、ほぼゼロ", () => {
    expect(bandFraction(sine(1000, 1), SR, 300, 3400)).toBeGreaterThan(0.99);
    expect(bandFraction(sine(100, 1), SR, 300, 3400)).toBeLessThan(0.01);
    const high = sine(6000, 1);
    const mix = Float32Array.from(sine(1000, 1), (v, i) => v + (high[i] ?? 0));
    expect(bandFraction(mix, SR, 300, 3400)).toBeCloseTo(0.5, 1);
  });

  test("左右の相関：同じ信号は 1、逆相は -1、無関係な信号は 0 に近い", () => {
    const a = sine(440, 1);
    expect(correlation(a, a)).toBeCloseTo(1, 6);
    expect(correlation(a, a.map((v) => -v))).toBeCloseTo(-1, 6);
    expect(Math.abs(correlation(a, sine(997, 1)))).toBeLessThan(0.05);
  });

  test("左右のレベル差：左が 2 倍の振幅なら +6.02dB", () => {
    const a = sine(440, 1, 0.4);
    expect(levelDiffDb(a, a.map((v) => v / 2))).toBeCloseTo(6.02, 1);
  });

  test("残響の尾：台詞のあとに尾が残る信号は、止まる信号より、大きい", () => {
    const dry = new Float32Array(SR * 3);
    dry.set(sine(500, 1), 0); // 0〜1s だけ鳴って、止まる
    const wet = Float32Array.from(dry);
    for (let i = SR; i < SR * 2; i++) wet[i] = 0.1 * Math.exp(-(i - SR) / (SR * 0.3)) * Math.sin(i / 7);
    const spans = [{ start: 0, end: 1 }];
    expect(tailRatioDb(wet, SR, spans)).toBeGreaterThan(tailRatioDb(dry, SR, spans) + 20);
  });

  test("残響の尾：次の台詞が近くて、窓に重なる台詞は、数えない（次の声を、尾と取り違えない）", () => {
    const x = new Float32Array(SR * 4);
    x.set(sine(500, 1), 0);
    x.set(sine(500, 1), Math.floor(1.2 * SR)); // 1 つ目の直後（尾の窓の中）に、次の声
    const near = [{ start: 0, end: 1 }, { start: 1.2, end: 2.2 }];
    const unaware = [{ start: 0, end: 1 }]; // 次の台詞を知らない：次の声を、尾として数えてしまう
    expect(tailRatioDb(x, SR, near)).toBeLessThan(-40); // 1 つ目は数えず、2 つ目の尾（無音）だけ
    expect(tailRatioDb(x, SR, unaware)).toBeGreaterThan(-10);
  });

  test("両耳の時間差：右が 0.4ms 遅れていれば +0.4ms（左の音源）。左が遅れれば負", () => {
    const base = Float32Array.from({ length: SR }, (_, i) => Math.sin(i * 0.37) * Math.sin(i * 0.011) + Math.sin(i * 1.3));
    const lag = Math.round(0.0004 * SR);
    const delayed = new Float32Array(SR);
    delayed.set(base.subarray(0, SR - lag), lag);
    expect(itdMs(base, delayed, SR)).toBeCloseTo(0.4, 1);
    expect(itdMs(delayed, base, SR)).toBeCloseTo(-0.4, 1);
    expect(itdMs(base, base, SR)).toBe(0);
  });

  test("補集合：区間の外側だけを返し、短すぎる隙間は捨てる", () => {
    expect(
      complement([{ start: 1, end: 2 }, { start: 2.1, end: 3 }, { start: 5, end: 6 }], 8),
    ).toEqual([
      { start: 0, end: 1 },
      { start: 3, end: 5 },
      { start: 6, end: 8 },
    ]);
  });
});
