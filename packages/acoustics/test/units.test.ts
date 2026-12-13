import { describe, expect, test } from "vitest";
import { Arrivals, convolve, metrics, SAMPLE_RATE, type StereoIR, tapSound, tapThroughIR } from "../src/index";

describe("Arrivals の容量拡張", () => {
  test("初期容量（1024）を超えて足しても、6 本の配列すべての値が、そのまま残る", () => {
    const a = new Arrivals();
    const N = 2500;
    for (let i = 0; i < N; i++) a.push(i * 0.001, i + 0.25, i + 0.5, i + 0.75, i * 0.01, i % 3 === 0);
    expect(a.n).toBe(N);
    for (let i = 0; i < N; i++) {
      expect(a.t[i]).toBeCloseTo(i * 0.001, 9);
      expect(a.e0[i]).toBe(Math.fround(i + 0.25));
      expect(a.e1[i]).toBe(Math.fround(i + 0.5));
      expect(a.e2[i]).toBe(Math.fround(i + 0.75));
      expect(a.az[i]).toBe(Math.fround(i * 0.01));
      expect(a.specular[i]).toBe(i % 3 === 0 ? 1 : 0);
    }
  });
});

describe("叩き音と畳み込み", () => {
  test("convolve は、既知の入力で、定義どおりの畳み込みを返す", () => {
    expect(Array.from(convolve(Float32Array.of(1, 2), Float32Array.of(1, 1, 1)))).toEqual([1, 3, 3, 2]);
  });

  test("tapSound は、決定的で、長さ 40ms・最大値 0.9", () => {
    const x = tapSound(SAMPLE_RATE);
    expect(x.length).toBe(Math.floor(0.04 * SAMPLE_RATE));
    expect(Math.max(...Array.from(x, Math.abs))).toBeCloseTo(0.9, 5);
    expect(tapSound(SAMPLE_RATE)).toEqual(x);
  });

  test("tapThroughIR は、乾いた叩き音に、IR を通した反響を足す", () => {
    const tap = tapSound(SAMPLE_RATE);
    const L = new Float32Array(200);
    const R = new Float32Array(200);
    L[100] = 0.5; // 100 サンプル後に、振幅 0.5 の反響（左だけ）
    const ir: StereoIR = { sampleRate: SAMPLE_RATE, L, R };
    const out = tapThroughIR(ir, 0.05);
    for (const i of [0, 50, 99, 100, 150, 400]) {
      expect(out.L[i]).toBeCloseTo((tap[i] ?? 0) + 0.5 * (tap[i - 100] ?? 0), 5);
      expect(out.R[i]).toBeCloseTo(tap[i] ?? 0, 5); // 右は乾いた音だけ
    }
  });
});

describe("明瞭度 C50", () => {
  const withImpulseAt = (sec: number): number => {
    const L = new Float32Array(SAMPLE_RATE);
    L[Math.floor(sec * SAMPLE_RATE)] = 1;
    return metrics({ sampleRate: SAMPLE_RATE, L, R: L.slice() }, new Arrivals()).c50;
  };

  test("50ms より前の音が強いと正、後ろが強いと負（符号が逆）", () => {
    expect(withImpulseAt(0.01)).toBeGreaterThan(0);
    expect(withImpulseAt(0.2)).toBeLessThan(0);
  });
});
