import type { Mixer } from "@sound-adv/audio";
import type { CardView, Role } from "@sound-adv/story";
import { describe, expect, it } from "vitest";
import { createCardLoader } from "../src/assets";

/** a → b → c の 3 枚。カードごとに、声が 1 本（名前は clip-<カード>） */
const next: Record<string, string | null> = { a: "b", b: "c", c: null };
const card = (id: string): CardView => ({
  id,
  title: id,
  scene: 0,
  tone: null,
  music: null,
  ambience: [],
  enter: [],
  choices: [],
});
const story = {
  card,
  next: (id: string) => next[id] ?? null,
  assets: (id: string) => ({ clips: [`clip-${id}`], sounds: [], music: [] }),
};

/** 読み込んだものを覚える偽物。`fail` の id は失敗する */
function fakeMixer(fail = new Set<string>()) {
  const held = new Set<string>();
  const mixer: Pick<Mixer<Role>, "load" | "loaded" | "keep"> = {
    async load(id) {
      if (fail.has(id)) throw new Error("404");
      held.add(id);
    },
    loaded: (id) => held.has(id),
    keep(ids) {
      for (const id of held) if (!ids.has(id)) held.delete(id);
    },
  };
  return { mixer, held };
}
const settle = async () => {
  for (let i = 0; i < 20; i++) await null;
};

describe("場面ごとの読み込み", () => {
  it("持つのは、いまの場面と次の場面の分だけ。そろっていれば待たせない", async () => {
    const { mixer, held } = fakeMixer();
    const loader = createCardLoader(mixer, story, new Set(), () => {});
    await loader.first("a", () => {});
    await settle();
    expect([...held].sort()).toEqual(["clip-a", "clip-b"]);
    expect(loader.open("b")).toBeNull();
    await settle();
    expect([...held].sort()).toEqual(["clip-b", "clip-c"]);
  });

  it("そろっていない場面は、読み込みを返す", async () => {
    const { mixer, held } = fakeMixer();
    const loader = createCardLoader(mixer, story, new Set(), () => {});
    await loader.open("c");
    expect(held.has("clip-c")).toBe(true);
  });

  it("次の場面の先読みの失敗は、いまの場面を止めない。その場面に入るときに知らせる", async () => {
    const { mixer } = fakeMixer(new Set(["clip-b"]));
    const notes: string[] = [];
    const loader = createCardLoader(mixer, story, new Set(), (e) => notes.push(e));
    await loader.first("a", () => {});
    await settle();
    expect(notes).toHaveLength(1);
    await expect(loader.open("b")).rejects.toThrow("clip-b：404");
  });
});
