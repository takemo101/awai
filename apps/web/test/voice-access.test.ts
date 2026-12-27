import { describe, expect, it, vi } from "vitest";
import type { VoiceRig } from "../src/voice";
import { createVoiceAccess } from "../src/voice-access";

const rig = (): VoiceRig => ({
  port: { listen: () => () => {} },
  engine: "fake",
  level: () => 0.5,
  stop: vi.fn(async () => {}),
});

describe("声の一式の持ち主", () => {
  it("何度準備しても、開くのは 1 回だけ", async () => {
    const opened = rig();
    const open = vi.fn(async () => opened);
    const access = createVoiceAccess(open, () => {});
    const [a, b] = await Promise.all([access.prepare(() => {}), access.prepare(() => {})]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ ok: true, port: opened.port });
    expect(b).toBe(a);
    expect(access.level()).toBe(0.5);
    access.close();
    expect(opened.stop).toHaveBeenCalledTimes(1);
    expect(access.level()).toBe(0);
  });

  it("準備中に閉じたら、届いた一式を止める", async () => {
    const opened = rig();
    let arrive: (r: VoiceRig) => void = () => {};
    const access = createVoiceAccess(
      () =>
        new Promise<VoiceRig>((done) => {
          arrive = done;
        }),
      () => {},
    );
    const pending = access.prepare(() => {});
    access.close();
    arrive(opened);
    await pending;
    expect(opened.stop).toHaveBeenCalledTimes(1);
    expect(access.level()).toBe(0);
  });

  it("開けなければ、理由を返して記録する", async () => {
    const notes: string[] = [];
    const access = createVoiceAccess(
      async () => {
        throw new Error("拒否");
      },
      (entry) => notes.push(entry),
    );
    await expect(access.prepare(() => {})).resolves.toEqual({ ok: false, reason: "拒否" });
    expect(notes).toEqual(["voice:off:拒否"]);
  });
});
