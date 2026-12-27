import { describe, expect, test } from "vitest";
import { FLOOR, Reactive } from "../src/reactive";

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
  test("無音では、球の呼吸の大きさのままで、ふくらまない", () => {
    const r = new Reactive(OPTS);
    const { out } = run(r, 200, spec(0), 0);
    const last = out.at(-1);
    expect(last).toMatchObject({ level: FLOOR, bass: 0, treble: 0 });
    expect(Math.max(...(last?.bins ?? [1]))).toBe(0);
  });

  test("低い声は、低い帯域だけを動かす", () => {
    const r = new Reactive(OPTS);
    const last = run(r, 120, lowOnly(200), 0).out.at(-1);
    expect(last?.bass ?? 0).toBeGreaterThan(0.2);
    expect(last?.treble ?? 1).toBeLessThan(0.01);
    expect(last?.bass ?? 2).toBeLessThanOrEqual(1);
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

  test("強い発声と無音が細かく入れ替わっても、明るさと球の大きさは大きく明滅しない（N4）", () => {
    const r = new Reactive(OPTS);
    const seen: { bins: Float32Array; level: number; bass: number; treble: number }[] = [];
    let t = 0;
    for (let i = 0; i < 600; i++) {
      // 100 ms ごとに交互（1 秒に 5 回）。1 フレーム 16 ms
      const f = r.update(Math.floor(t / 100) % 2 === 0 ? spec(255) : spec(0), 0, t);
      if (t > 3000) seen.push({ ...f, bins: Float32Array.from(f.bins) });
      t += 16;
    }
    // 入力は 0〜1 を行き来するが、明るさの振れは 2 割、ふくらみの振れは 3 割に収まる
    const swing = (key: "level" | "bass" | "treble") => {
      const values = seen.map((f) => f[key]);
      return Math.max(...values) - Math.min(...values);
    };
    expect(swing("level")).toBeLessThan(0.2);
    expect(swing("bass")).toBeLessThan(0.3);
    expect(swing("treble")).toBeLessThan(0.3);
    // 細い光の針は、さらにゆっくり
    for (let i = 0; i < 32; i++) {
      const values = seen.map((f) => f.bins[i] ?? 0);
      expect(Math.max(...values) - Math.min(...values)).toBeLessThan(0.15);
    }
  });

  test("自分のマイクの声も、球を動かす（再生音がなくても）", () => {
    const r = new Reactive(OPTS);
    let t = 0;
    let f = r.update(spec(0), 0.3, t);
    for (let i = 0; i < 60; i++) {
      t += 16;
      f = r.update(spec(0), 0.3, t);
    }
    expect(f.level).toBeGreaterThan(0.4);
    expect(f.bass).toBeGreaterThan(0.1);
  });
});
