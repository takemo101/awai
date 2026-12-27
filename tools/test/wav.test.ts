import { describe, expect, it } from "vitest";
import { activeDb, LOUDNESS, level, readSamples, thicken, toWav } from "../wav";

const tone = (amplitude: number, spike = 0) => {
  const out = Int16Array.from({ length: 4800 }, (_, i) => Math.round(amplitude * Math.sin(i / 8)));
  if (spike) out[100] = spike;
  return out;
};
const peakDb = (s: Int16Array) => 20 * Math.log10(s.reduce((a, v) => Math.max(a, Math.abs(v)), 0) / 32768);

describe("本番の声の音量", () => {
  it("小さすぎる声は上げ、大きすぎる声は下げる", () => {
    expect(activeDb(level(tone(600)))).toBeCloseTo(LOUDNESS.min, 1);
    expect(activeDb(level(tone(20000)))).toBeCloseTo(LOUDNESS.max, 1);
  });

  it("小声の混じる声も、揃えた後に幅へ入る", () => {
    const mixed = Int16Array.from([...tone(600), ...tone(150)]);
    expect(activeDb(level(mixed))).toBeCloseTo(LOUDNESS.min, 1);
  });

  it("瞬間的に大きい点がある声は、上限を超えて持ち上げない", () => {
    expect(peakDb(level(tone(600, 20000)))).toBeLessThanOrEqual(LOUDNESS.peak + 0.01);
  });

  it("書いた WAV を読み戻せる", () => {
    const samples = tone(1000);
    expect(readSamples(toWav(samples))).toEqual(samples);
  });
});

describe("効果音に倍音を足す", () => {
  it("大きく聞こえるようになっても、いちばん大きい点は指定を超えない", () => {
    const wav = toWav(tone(3000, 8000));
    const before = readSamples(wav);
    thicken(wav, 4, -6);
    const after = readSamples(wav);
    expect(peakDb(after)).toBeLessThanOrEqual(-6 + 0.01);
    // 山との差（小さい部分の持ち上がり）が縮まる
    expect(activeDb(after) - peakDb(after)).toBeGreaterThan(activeDb(before) - peakDb(before) + 6);
  });
});
