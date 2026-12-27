import { describe, expect, test } from "vitest";
import { playCue } from "../src/cue";
import type { Samples } from "../src/samples";

describe("効果音", () => {
  test("読み込んでいない音が混ざっていたら、1 つも鳴らし始めない（止められない音を残さない）", async () => {
    let started = 0;
    const node = { connect: () => node, start: () => started++, stop: () => {}, gain: { value: 0 } };
    // as：鳴らし始めるまでに使う部分だけの偽物
    const ctx = { currentTime: 0, createBufferSource: () => node, createGain: () => node } as unknown as AudioContext;
    const samples: Samples = {
      load: async () => {},
      loaded: () => true,
      keep: () => {},
      get: (id) => {
        if (id === "missing") throw new Error("読み込んでいない音声：missing");
        return { duration: 1 } as AudioBuffer; // as：長さだけ使う
      },
    };
    const sounds = ["ok", "missing"].map((id) => ({ id, db: 0, at: 0, seconds: null }));
    await expect(playCue(ctx, samples, ctx as unknown as AudioNode, sounds)).rejects.toThrow("missing");
    expect(started).toBe(0);
  });
});
