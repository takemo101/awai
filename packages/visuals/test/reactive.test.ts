import { describe, expect, test } from "vitest";
import { BINS, Reactive } from "../src/reactive";

const OPTS = { sampleRate: 48000, fftSize: 2048 };
const N = OPTS.fftSize / 2;
const spec = (v: number) => new Uint8Array(N).fill(v);
/** 低い帯域だけが鳴っているスペクトル */
const lowOnly = (v: number) => {
  const s = new Uint8Array(N);
  s.fill(v, 4, 24);
  return s;
};

function run(r: Reactive, frames: number, s: Uint8Array, startMs: number, stepMs = 16) {
  let t = startMs;
  const out = [];
  for (let i = 0; i < frames; i++) {
    const f = r.update(s, 0, t);
    out.push({ ...f, bins: Float32Array.from(f.bins) });
    t += stepMs;
  }
  return { out, end: t };
}

describe("Reactive", () => {
  test("無音では、輪の呼吸の大きさのままで、きっかけは起きない", () => {
    const r = new Reactive(OPTS);
    const { out } = run(r, 200, spec(0), 0);
    const last = out.at(-1);
    expect(last?.level).toBeCloseTo(0.22, 5);
    expect(last?.pulse ?? 1).toBeLessThan(0.01);
    expect(out.some((f) => f.triggered)).toBe(false);
    expect(Math.max(...(last?.bins ?? [1]))).toBe(0);
  });

  test("声の帯域だけが、その帯域の角度を動かす（低い声は、低域の側だけ）", () => {
    const r = new Reactive(OPTS);
    const { out } = run(r, 120, lowOnly(200), 0);
    const b = out.at(-1)?.bins ?? new Float32Array(BINS);
    const low = b.slice(0, 8).reduce((a, v) => a + v, 0);
    const high = b.slice(24).reduce((a, v) => a + v, 0);
    expect(low).toBeGreaterThan(1);
    expect(high).toBeLessThan(0.05);
    for (const v of b) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  test("声が止むと、なだらかに下がる（一気に消えない）", () => {
    const r = new Reactive(OPTS);
    const loud = run(r, 90, spec(220), 0);
    const before = loud.out.at(-1)?.level ?? 0;
    const quiet = run(r, 3, spec(0), loud.end);
    const after3 = quiet.out.at(-1)?.level ?? 0;
    expect(before).toBeGreaterThan(0.7);
    expect(after3).toBeGreaterThan(before * 0.85); // 3 フレーム（約 50 ms）では、ほとんど変わらない
    const later = run(r, 400, spec(0), quiet.end).out.at(-1)?.level ?? 1;
    expect(later).toBeLessThan(0.3); // 6 秒ほどで、呼吸の大きさへ
  });

  test("強い発声が、10 回/秒で続いても、きっかけは 1 秒に 3 回まで（N4）", () => {
    const r = new Reactive(OPTS);
    const triggers: number[] = [];
    let t = 0;
    for (let i = 0; i < 600; i++) {
      // 100 ms ごとに、強い発声と無音を、交互に（1 フレーム 16 ms）
      const on = Math.floor(t / 100) % 2 === 0;
      const f = r.update(on ? spec(255) : spec(0), 0, t);
      if (f.triggered) triggers.push(t);
      t += 16;
    }
    expect(triggers.length).toBeGreaterThan(5); // 検出自体は働いている
    for (let i = 0; i + 3 < triggers.length; i++)
      expect((triggers[i + 3] ?? 0) - (triggers[i] ?? 0)).toBeGreaterThanOrEqual(1000);
  });

  test("きっかけの光は、1 フレームでは跳ねない（フレーム間の変化が小さい）", () => {
    const r = new Reactive(OPTS);
    run(r, 60, spec(0), 0);
    let prev = 0;
    let maxStep = 0;
    let t = 60 * 16;
    for (let i = 0; i < 90; i++) {
      const f = r.update(spec(255), 0, t);
      maxStep = Math.max(maxStep, Math.abs(f.pulse - prev));
      prev = f.pulse;
      t += 16;
    }
    expect(maxStep).toBeLessThanOrEqual(16 / 160 + 1e-9);
    expect(prev).toBeGreaterThan(0.05); // 動いてはいる
  });

  test("自分のマイクの声も、輪を動かす（再生音がなくても）", () => {
    const r = new Reactive(OPTS);
    let t = 0;
    let f = r.update(spec(0), 0.3, t);
    for (let i = 0; i < 60; i++) {
      t += 16;
      f = r.update(spec(0), 0.3, t);
    }
    expect(f.level).toBeGreaterThan(0.4);
    expect(Math.max(...f.bins)).toBeGreaterThan(0.2);
  });
});
