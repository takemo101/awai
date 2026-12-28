import { describe, expect, test } from "vitest";
import { createTimeline } from "../src/timeline";
import { TRANSITIONS } from "../src/transition";

describe("画面の時間の状態", () => {
  test("切り替えの進み具合は 0〜1 に収まる（描画の時刻が、開始より前でも）", () => {
    const t = createTimeline(false);
    t.setScene(1, null, 1000);
    expect(t.at(990).k).toBe(0);
    expect(t.at(1000 + TRANSITIONS.morph.ms / 2)).toMatchObject({ k: 0.5, transition: { from: 0 }, scene: 1 });
    expect(t.at(1_000_000)).toMatchObject({ k: 1, transition: null, scene: 1 });
  });

  test("動きを減らす設定では、どの切り替えも溶け合わせだけ（N4）", () => {
    const t = createTimeline(true);
    t.setScene(6, "dawn", 100);
    expect(t.at(100)).toMatchObject({ transition: { spec: TRANSITIONS.fade } });
  });

  test("切り替えの途中で次へ移るときだけ、出ている絵から切り替える（番号は、毎回新しい）", () => {
    const t = createTimeline(false);
    t.setScene(1, null, 100);
    const held = (now: number) => t.at(now).transition?.held;
    expect(held(200)).toBe(0);
    t.setScene(2, null, 300);
    const first = held(300) ?? 0;
    t.setScene(4, null, 400);
    const second = held(400) ?? 0;
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(first);
    expect(t.at(1_000_000).transition).toBeNull();
    t.setScene(5, null, 1_000_100);
    expect(held(1_000_100)).toBe(0);
  });
});
