import { describe, expect, test } from "vitest";
import {
  type IntroEvent,
  type IntroState,
  initialIntro,
  introReducer,
  type MicFailure,
  micFailureMessage,
} from "../src/intro";

const run = (events: IntroEvent[], from: IntroState = initialIntro): IntroState => events.reduce(introReducer, from);

const atMicrophone = run([{ type: "start" }, { type: "headphonesConfirmed" }]);

describe("導入の状態遷移", () => {
  test("声で進む：開始 → ヘッドホン → マイク許可 → 準備完了（声）", () => {
    expect(run([{ type: "start" }, { type: "headphonesConfirmed" }, { type: "micGranted" }])).toEqual({
      step: "ready",
      mode: "voice",
      micError: null,
    });
  });

  test("マイクが使えなくても、行き止まりにならない（F20）：失敗の説明を出したまま、キーだけで進める", () => {
    for (const reason of ["denied", "not-found", "unavailable"] as const satisfies readonly MicFailure[]) {
      const failed = introReducer(atMicrophone, { type: "micFailed", reason });
      expect(failed).toMatchObject({ step: "microphone", micError: micFailureMessage[reason] });
      expect(introReducer(failed, { type: "useKeysOnly" })).toEqual({ step: "ready", mode: "keys", micError: null });
    }
  });

  test("マイクの失敗のあとでも、もう一度、許可を試せる", () => {
    const failed = introReducer(atMicrophone, { type: "micFailed", reason: "denied" });
    expect(introReducer(failed, { type: "micGranted" })).toMatchObject({ step: "ready", mode: "voice" });
  });

  test("戻る：ヘッドホン → 開始、マイク → ヘッドホン（失敗の表示は消える）", () => {
    const failed = introReducer(atMicrophone, { type: "micFailed", reason: "denied" });
    expect(introReducer(failed, { type: "back" })).toEqual({ step: "headphones", mode: null, micError: null });
    expect(introReducer(run([{ type: "start" }]), { type: "back" }).step).toBe("start");
  });

  test("その状態で起きない操作は、状態を変えない（開始の前にマイク・準備完了からの操作）", () => {
    expect(introReducer(initialIntro, { type: "micGranted" })).toBe(initialIntro);
    expect(introReducer(initialIntro, { type: "useKeysOnly" })).toBe(initialIntro);
    const ready = run([{ type: "start" }, { type: "headphonesConfirmed" }, { type: "useKeysOnly" }]);
    expect(introReducer(ready, { type: "back" })).toBe(ready);
    expect(introReducer(ready, { type: "micGranted" })).toBe(ready);
  });

  test("どの状態からも、イベントの列で、準備完了に着ける（行き止まりがない）", () => {
    const events: IntroEvent[] = [
      { type: "start" },
      { type: "headphonesConfirmed" },
      { type: "micGranted" },
      { type: "micFailed", reason: "denied" },
      { type: "useKeysOnly" },
      { type: "back" },
    ];
    const key = (s: IntroState) => `${s.step}|${s.mode}|${s.micError}`;
    const seen = new Map<string, IntroState>([[key(initialIntro), initialIntro]]);
    for (let frontier = [initialIntro]; frontier.length > 0; ) {
      const next: IntroState[] = [];
      for (const s of frontier) {
        for (const e of events) {
          const n = introReducer(s, e);
          if (!seen.has(key(n))) {
            seen.set(key(n), n);
            next.push(n);
          }
        }
      }
      frontier = next;
    }
    for (const s of seen.values()) {
      if (s.step === "ready") continue;
      // その状態から、準備完了に着く列が、1 つはある（幅優先）
      const reach = new Set([key(s)]);
      let layer = [s];
      let found = false;
      while (layer.length > 0 && !found) {
        const nl: IntroState[] = [];
        for (const t of layer) {
          for (const e of events) {
            const n = introReducer(t, e);
            if (n.step === "ready") found = true;
            if (!reach.has(key(n))) {
              reach.add(key(n));
              nl.push(n);
            }
          }
        }
        layer = nl;
      }
      expect(found, key(s)).toBe(true);
    }
  });
});
