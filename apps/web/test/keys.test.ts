import { describe, expect, it } from "vitest";
import { type KeyCommand, keyAction, keyCommand } from "../src/game/keys";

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

describe("キーを押したときの動き（誤って選ばない）", () => {
  const playing = { playing: true, settingsOpen: false, choiceCount: 2 };
  const nothing = { command: null, preventDefault: false };

  it.each(["1", "ArrowLeft", "s", "r", "t"])("%s の長押しの繰り返しは、何もしない", (key) => {
    expect(keyAction({ ...press(key), repeat: true }, playing)).toEqual(nothing);
  });

  it("Tab の長押しは、飛ばさないが、ボタンへの移動もさせない", () => {
    expect(keyAction({ ...press("Tab"), repeat: true }, playing)).toEqual({ command: null, preventDefault: true });
  });

  it.each(["1", "ArrowRight", "Tab", "t"])("設定を開いている間の %s は、何もしない", (key) => {
    expect(keyAction({ ...press(key), repeat: false }, { ...playing, settingsOpen: true })).toEqual(nothing);
  });

  it("遊んでいる画面の外では、文字の切り替えだけが効く（Tab の移動は止めない）", () => {
    const outside = { ...playing, playing: false };
    for (const key of ["1", "Tab", "s", "r"]) {
      expect(keyAction({ ...press(key), repeat: false }, outside)).toEqual(nothing);
    }
    expect(keyAction({ ...press("t"), repeat: false }, outside)).toEqual({
      command: { type: "mode" },
      preventDefault: false,
    });
  });
});
