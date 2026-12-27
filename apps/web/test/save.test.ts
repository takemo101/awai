import type { CardView, Story } from "@sound-adv/story";
import { describe, expect, test } from "vitest";
import { createSave } from "../src/save";

const card = (id: string, labels: string[]): CardView => ({
  id,
  title: id,
  scene: 0,
  tone: null,
  music: null,
  ambience: [],
  enter: [],
  choices: labels.map((label) => ({ label, clip: label, forms: { vosk: [label], aliases: [] }, confirm: null })),
});
const cards: Record<string, CardView> = { a: card("a", ["x", "y"]), b: card("b", []) };
const story = { start: "a", cards: ["a", "b"], card: (id: string) => cards[id] } as unknown as Story;

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
};

describe("続きの保存", () => {
  test("残した場面と選択を、次に読める", () => {
    const storage = memory();
    createSave(
      () => storage,
      () => {},
    ).saveProgress(story, { card: "b", history: ["a=x"] });
    expect(
      createSave(
        () => storage,
        () => {},
      ).progress(story),
    ).toEqual({ card: "b", history: ["a=x"] });
  });

  test("最初の場面に戻ったら、続きは消える", () => {
    const storage = memory();
    const kept = createSave(
      () => storage,
      () => {},
    );
    kept.saveProgress(story, { card: "b", history: ["a=x"] });
    kept.saveProgress(story, { card: "a", history: [] });
    expect(kept.progress(story)).toBeNull();
  });

  test.each([
    ["壊れた JSON", "{"],
    ["形が違う", "[1]"],
    ["物語にない場面", '{"card":"z","history":[]}'],
    ["物語にない選択", '{"card":"b","history":["a=z"]}'],
    ["文字列でない選択", '{"card":"b","history":[1]}'],
  ])("%s は、続きにしない", (_name, stored) => {
    const storage = memory();
    storage.setItem("awai:progress:v1", stored);
    expect(
      createSave(
        () => storage,
        () => {},
      ).progress(story),
    ).toBeNull();
  });

  test("保存が使えなくても、例外にせず、理由を記録する", () => {
    const notes: string[] = [];
    const save = createSave(
      () => {
        throw new Error("blocked");
      },
      (entry) => notes.push(entry),
    );
    save.saveProgress(story, { card: "b", history: [] });
    expect(save.progress(story)).toBeNull();
    expect(save.preferences()).toEqual({});
    expect(notes.every((n) => n.startsWith("save:error:"))).toBe(true);
    expect(notes.length).toBeGreaterThan(0);
  });

  test("覚えた音量は、上限を超えさせない。知らない文字の段階は使わない", () => {
    const storage = memory();
    storage.setItem("awai:preferences:v1", '{"mode":"toString","volume":100}');
    expect(
      createSave(
        () => storage,
        () => {},
      ).preferences(),
    ).toEqual({ volume: 80 });
  });
});
