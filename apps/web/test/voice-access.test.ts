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

  it("開けなければ、遊ぶ人向けの理由を返し、例外の中身は記録だけに残す", async () => {
    const notes: string[] = [];
    const access = createVoiceAccess(
      async () => {
        throw new DOMException("Permission denied", "NotAllowedError");
      },
      (entry) => notes.push(entry),
    );
    await expect(access.prepare(() => {})).resolves.toEqual({ ok: false, reason: "マイクが許可されていません" });
    expect(notes).toEqual(["voice:off:Permission denied"]);
  });

  it("閉じたあとの準備は、開き直す。準備中に閉じてすぐ使うと決めたら、届く一式を使う", async () => {
    const open = vi.fn(async () => rig());
    const access = createVoiceAccess(open, () => {});
    await access.prepare(() => {});
    access.close();
    await access.prepare(() => {});
    expect(open).toHaveBeenCalledTimes(2);
    access.close();
    const pending = access.prepare(() => {});
    access.close();
    const again = access.prepare(() => {});
    expect(again).toBe(pending);
    await again;
    expect(access.level()).toBe(0.5);
  });

  it("使わないと決めたあとに準備が失敗しても、次の準備は開き直す", async () => {
    let fail: (e: Error) => void = () => {};
    const open = vi.fn(
      () =>
        new Promise<VoiceRig>((_, reject) => {
          fail = reject;
        }),
    );
    const access = createVoiceAccess(open, () => {});
    const first = access.prepare(() => {});
    access.close();
    fail(new Error("時間切れ"));
    await first;
    void access.prepare(() => {});
    expect(open).toHaveBeenCalledTimes(2);
  });
});
