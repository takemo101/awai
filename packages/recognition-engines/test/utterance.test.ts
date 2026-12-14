import { describe, expect, test } from "vitest";
import { type UtteranceConfig, UtteranceDetector, type UtteranceEvent } from "../src/utterance";

const SR = 16000;
const FRAME = 320; // 20ms
const config: UtteranceConfig = { sampleRate: SR, noiseFloor: 0.002 };

/** 一定の振幅の矩形波（RMS = amp）。 */
function frame(amp: number, size = FRAME): Float32Array {
  return new Float32Array(size).fill(amp);
}

function feed(d: UtteranceDetector, frames: Float32Array[]): UtteranceEvent[] {
  return frames.flatMap((f) => d.push(f));
}

const repeat = (n: number, make: (i: number) => Float32Array): Float32Array[] =>
  Array.from({ length: n }, (_, i) => make(i));

describe("UtteranceDetector", () => {
  test("発声 1 つを、語頭の余白と語尾の無音つきで 1 回だけ返す", () => {
    const d = new UtteranceDetector(config);
    const quiet = () => frame(0.001);
    const loud = () => frame(0.2);
    const events = feed(d, [...repeat(50, quiet), ...repeat(25, loud), ...repeat(40, quiet)]);
    expect(events.map((e) => e.type)).toEqual(["start", "utterance"]);
    const u = events[1];
    if (u?.type !== "utterance") throw new Error("utterance でない");
    // 語頭 300ms（15 フレーム）+ 発声 500ms（25）+ 語尾の無音 500ms（25）
    expect(u.pcm.length).toBe((15 + 25 + 25) * FRAME);
    expect(u.sampleRate).toBe(SR);
  });

  test("短い音（咳・クリック）は、発話にせず、捨てる", () => {
    const d = new UtteranceDetector(config);
    const events = feed(d, [
      ...repeat(20, () => frame(0.001)),
      ...repeat(3, () => frame(0.2)),
      ...repeat(40, () => frame(0.001)),
    ]);
    expect(events.map((e) => e.type)).toEqual(["start", "discard"]);
    expect(d.isSpeaking).toBe(false);
  });

  test("続く発声は、最大の長さで区切る", () => {
    const d = new UtteranceDetector({ ...config, maxUtteranceMs: 1000 });
    const events = feed(
      d,
      repeat(120, () => frame(0.2)),
    );
    const utterances = events.filter((e) => e.type === "utterance");
    expect(utterances.length).toBeGreaterThanOrEqual(2);
    for (const u of utterances)
      if (u.type === "utterance") expect(u.pcm.length).toBeLessThanOrEqual((1000 / 20 + 1) * FRAME);
  });

  test("ノイズフロアが高いと、しきい値が上がり、小さな声は拾わない", () => {
    const noisy = new UtteranceDetector({ ...config, noiseFloor: 0.05 }); // しきい値 0.2
    expect(noisy.threshold).toBeCloseTo(0.2);
    expect(
      feed(
        noisy,
        repeat(60, () => frame(0.1)),
      ),
    ).toEqual([]);
    const quiet = new UtteranceDetector(config);
    expect(quiet.threshold).toBeCloseTo(0.012);
    expect(
      feed(
        quiet,
        repeat(60, () => frame(0.1)),
      ).some((e) => e.type === "start"),
    ).toBe(true);
  });

  test("フレームの長さが一定でなくても、時間で数える", () => {
    const d = new UtteranceDetector(config);
    const events = feed(d, [
      ...repeat(100, () => frame(0.001, 160)), // 10ms × 100 = 1s
      ...repeat(50, () => frame(0.2, 160)), // 500ms
      ...repeat(100, () => frame(0.001, 160)), // 1s
    ]);
    expect(events.map((e) => e.type)).toEqual(["start", "utterance"]);
  });

  test("reset は、発声の途中を捨てる", () => {
    const d = new UtteranceDetector(config);
    feed(
      d,
      repeat(10, () => frame(0.2)),
    );
    expect(d.isSpeaking).toBe(true);
    d.reset();
    expect(d.isSpeaking).toBe(false);
    expect(
      feed(
        d,
        repeat(40, () => frame(0.001)),
      ),
    ).toEqual([]);
  });
});
