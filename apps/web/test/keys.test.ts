import { describe, expect, it } from "vitest";
import { type KeyCommand, keyCommand } from "../src/game/keys";

const press = (key: string, mods: Partial<Record<"shiftKey" | "ctrlKey" | "altKey" | "metaKey", boolean>> = {}) => ({
  key,
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...mods,
});

describe("キーの割り当て", () => {
  it.each<[string, number | null, KeyCommand | null]>([
    ["Tab", null, { type: "skipScene" }],
    ["t", null, { type: "mode" }],
    ["S", null, { type: "skipLine" }],
    ["1", null, null],
    ["r", null, null],
    ["3", 2, { type: "choose", index: 2 }],
    ["0", 2, null],
    ["ArrowLeft", 3, { type: "choose", index: 0 }],
    ["ArrowRight", 3, { type: "choose", index: 2 }],
    ["R", 2, { type: "repeat" }],
  ])("%s（選択肢 %s）", (key, count, expected) => {
    expect(keyCommand(press(key), count)).toEqual(expected);
  });

  it.each(["shiftKey", "ctrlKey", "altKey", "metaKey"] as const)("%s つきの Tab は、場面を飛ばさない", (mod) => {
    expect(keyCommand(press("Tab", { [mod]: true }), 2)).toBeNull();
  });

  it.each(["ctrlKey", "altKey", "metaKey"] as const)("%s つきのキーは、選択を決めない", (mod) => {
    for (const key of ["1", "ArrowLeft", "s"]) expect(keyCommand(press(key, { [mod]: true }), 2)).toBeNull();
  });
});
