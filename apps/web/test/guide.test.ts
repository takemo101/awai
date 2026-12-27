import { describe, expect, test } from "vitest";
import flow from "../../../scenarios/streamer/flow.json";
import { guideLine, SETTINGS_GUIDE } from "../src/guide/messages";
import { initialSetup, type MicState, type SetupState, type SetupStep } from "../src/setup/flow";

const states: SetupState[] = (["title", "ear", "voice", "text"] satisfies SetupStep[]).flatMap((step) =>
  (["untried", "preparing", "ready", "failed", "skipped"] satisfies MicState[]).flatMap((mic) =>
    ([null, -1] as const).flatMap((earAsking) =>
      ([null, "ok", "wrong"] as const).map((earResult) => ({ ...initialSetup(step), mic, earAsking, earResult })),
    ),
  ),
);

describe("案内の文", () => {
  test("どの画面の文も、読み上げの声が読めない英字・数字を含まない", () => {
    const endings = JSON.stringify(flow).match(/結末：[^"\\]+/g) ?? [];
    expect(endings.length).toBeGreaterThanOrEqual(4);
    const lines = [
      SETTINGS_GUIDE,
      ...states.map((s) => guideLine("setup", s, "").text),
      guideLine("failed", initialSetup(), "").text,
      ...endings.map((title) => guideLine("end", initialSetup(), title).text),
    ];
    expect(lines.filter((text) => /[0-9A-Za-z０-９Ａ-Ｚａ-ｚ/]/.test(text))).toEqual([]);
  });

  test("左右を確かめる音を鳴らした直後の問いは、音が終わるまで待つ", () => {
    const asking = { ...initialSetup("ear"), earAsking: -1 as const };
    expect(guideLine("setup", asking, "").delayMs).toBeGreaterThan(1500);
  });

  test("声の準備中は、どの画面でも読まない（雑音を測るマイクに入らないように）", () => {
    const spoken = states.filter((s) => s.mic === "preparing").map((s) => guideLine("setup", s, "").text);
    expect(spoken.filter((text) => text !== "")).toEqual([]);
  });
});
