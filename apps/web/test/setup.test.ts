import { describe, expect, test } from "vitest";
import { canProceed, initialSetup, type SetupEvent, type SetupState, setupReducer } from "../src/setup/flow";

const run = (events: SetupEvent[], from: SetupState = initialSetup()): SetupState => events.reduce(setupReducer, from);

const atEar = run([{ type: "next" }]);
const atVoice = run([{ type: "tonesPlayed", first: -1 }, { type: "earAnswered", side: -1 }, { type: "next" }], atEar);

describe("準備の状態遷移", () => {
  test("声で進む：タイトル → 耳 → 声 → 文字", () => {
    const done = run([{ type: "micRequested" }, { type: "micReady" }, { type: "next" }], atVoice);
    expect(done).toMatchObject({ step: "text", mic: "ready" });
  });

  test("耳の答えがないうちは、先へ進めない（鳴らしただけでも）", () => {
    expect(run([{ type: "next" }], atEar).step).toBe("ear");
    expect(run([{ type: "tonesPlayed", first: 1 }, { type: "next" }], atEar).step).toBe("ear");
    // 鳴らす前の答えは、数えない
    expect(run([{ type: "earAnswered", side: 1 }, { type: "next" }], atEar).step).toBe("ear");
  });

  test("左右を聞き違えても、先へ進める", () => {
    const wrong = run(
      [
        { type: "tonesPlayed", first: -1 },
        { type: "earAnswered", side: 1 },
      ],
      atEar,
    );
    expect(wrong.earResult).toBe("wrong");
    expect(canProceed(wrong)).toBe(true);
    expect(run([{ type: "next" }], wrong).step).toBe("voice");
  });

  test("マイクが使えなくても、先へ進める", () => {
    const failed = run([{ type: "micRequested" }, { type: "micFailed" }], atVoice);
    expect(failed.mic).toBe("failed");
    expect(run([{ type: "next" }], failed).step).toBe("text");
  });

  test("声を使わずに、文字へ進める。準備の途中で決めたなら、あとで届く結果は使わない", () => {
    const skipped = run([{ type: "micRequested" }, { type: "micSkipped" }], atVoice);
    expect(skipped).toMatchObject({ step: "text", mic: "skipped" });
    expect(run([{ type: "micReady" }], skipped).mic).toBe("skipped");
    // 戻って、やはり声を使うこともできる
    const retried = run([{ type: "back" }, { type: "micRequested" }, { type: "micReady" }], skipped);
    expect(retried).toMatchObject({ step: "voice", mic: "ready" });
  });

  test("どの状態からも、イベントの列で、文字の画面に着ける（行き止まりがない）", () => {
    const events: SetupEvent[] = [
      { type: "next" },
      { type: "back" },
      { type: "tonesPlayed", first: -1 },
      { type: "earAnswered", side: 1 },
      { type: "micRequested" },
      { type: "micReady" },
      { type: "micFailed" },
      { type: "micSkipped" },
    ];
    const explore = (from: SetupState) => {
      const seen = new Map([[JSON.stringify(from), from]]);
      // Map の反復は、途中で足した要素も辿る（幅優先）
      for (const state of seen.values()) {
        for (const event of events) {
          const next = setupReducer(state, event);
          if (!seen.has(JSON.stringify(next))) seen.set(JSON.stringify(next), next);
        }
      }
      return [...seen.values()];
    };
    for (const state of explore(initialSetup())) {
      expect(
        explore(state).some((s) => s.step === "text"),
        JSON.stringify(state),
      ).toBe(true);
    }
  });
});
