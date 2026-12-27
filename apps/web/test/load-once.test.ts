import { describe, expect, it, vi } from "vitest";
import { loadOnce } from "../src/load-once";

describe("重い読み込み（認識モデル）", () => {
  it("成功は使い回し、失敗はやり直す", async () => {
    let fail = true;
    const load = vi.fn(async () => {
      if (fail) throw new Error("取得の失敗");
      return {};
    });
    const once = loadOnce(load);
    await expect(once(null)).rejects.toThrow("取得の失敗");
    fail = false;
    const model = await once(null);
    expect(await once(null)).toBe(model);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
