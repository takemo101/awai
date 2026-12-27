import type { Mixer } from "@sound-adv/audio";
import type { Role, Story } from "@sound-adv/story";
import { describe, expect, it } from "vitest";
import { loadClips } from "../src/assets";

describe("声の読み込み", () => {
  it("1 本失敗したら、そのあとに届いた分の進み具合は知らせない（失敗の表示を消さない）", async () => {
    const later = Promise.withResolvers<void>();
    // as：読み込みに使う部分だけの偽物
    const mixer = {
      load: (id: string) => (id === "bad" ? Promise.reject(new Error("404")) : later.promise),
    } as unknown as Mixer<Role>;
    // as：同上
    const story = { clips: () => [{ id: "bad" }, { id: "good" }] } as unknown as Story;
    const reports: string[] = [];
    await expect(loadClips(mixer, story, new Set(), (t) => reports.push(t))).rejects.toThrow("bad：404");
    later.resolve();
    await later.promise;
    await null;
    expect(reports).toEqual([]);
  });
});
