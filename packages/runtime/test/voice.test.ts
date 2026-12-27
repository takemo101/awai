import type { FrameSource } from "@sound-adv/audio";
import type { CommandRecognizer, Recognition } from "@sound-adv/recognition";
import type { Choice } from "@sound-adv/story";
import { describe, expect, test } from "vitest";
import { createVoice, type VoiceEvent } from "../src";

const SAMPLE_RATE = 16000;
const choices: Choice[] = ["流す", "認める"].map((label) => ({
  label,
  clip: label,
  forms: { vosk: [label], aliases: [] },
  confirm: null,
}));

function fakeSource() {
  let handler: ((f: Float32Array) => void) | null = null;
  const source: FrameSource = {
    sampleRate: SAMPLE_RATE,
    subscribe(h) {
      handler = h;
      return () => {
        handler = null;
      };
    },
    stop: async () => {},
  };
  const push = (level: number, ms: number) => {
    for (let t = 0; t < ms; t += 64) handler?.(new Float32Array(1024).fill(level));
  };
  /** 静けさ → 声 → 静けさ（発声 1 つ） */
  const utter = () => {
    push(0, 320);
    push(0.2, 640);
    push(0, 800);
  };
  return { source, push, utter };
}

/** 認識の結果を、テストが後から渡す。 */
function fakeRecognizer() {
  const calls: ((choice: string | null) => void)[] = [];
  const recognizer: CommandRecognizer = {
    id: "fake",
    label: "fake",
    load: async () => {},
    recognize() {
      const { promise, resolve } = Promise.withResolvers<Recognition>();
      calls.push((choice) => resolve({ text: choice ?? "んー", choice, ms: 1 }));
      return promise;
    },
  };
  return { recognizer, calls };
}

/** 解決済みの約束の続きを、順に走らせる（実時間は使わない）。 */
const flush = async () => {
  for (let i = 0; i < 10; i++) await null;
};

function open() {
  const mic = fakeSource();
  const engine = fakeRecognizer();
  const events: VoiceEvent[] = [];
  const voice = createVoice(mic.source, engine.recognizer, 0.001, async (pcm) => pcm);
  const close = voice.listen(choices, (e) => events.push(e));
  return { mic, engine, events, close };
}

describe("声の窓", () => {
  test("発声 1 つを認識して、選択肢の番号・もう一度・棄却を返す", async () => {
    const h = open();
    for (const [choice, expected] of [
      ["c1", { type: "pick", index: 1 }],
      ["again", { type: "again" }],
      [null, { type: "reject" }],
    ] as const) {
      h.events.length = 0;
      h.mic.utter();
      await flush();
      h.engine.calls.at(-1)?.(choice);
      await flush();
      expect(h.events.filter((e) => e.type !== "busy")).toMatchObject([{ type: "heard" }, expected]);
    }
  });

  test("話し始めから認識の結果が出るまでを、ひと続きの「受けている」として知らせる", async () => {
    const h = open();
    const busy = () => h.events.flatMap((e) => (e.type === "busy" ? [e.busy] : []));
    h.mic.push(0, 320);
    h.mic.push(0.2, 320);
    expect(busy()).toEqual([true]);
    h.mic.push(0, 800);
    await flush();
    expect(busy()).toEqual([true]);
    h.engine.calls[0]?.(null);
    await flush();
    expect(busy()).toEqual([true, false]);
    // 短すぎる音（咳）は、受け終わりだけを知らせる
    h.mic.push(0.2, 64);
    h.mic.push(0, 800);
    expect(busy()).toEqual([true, false, true, false]);
  });

  test("認識の途中の発声は、捨てる", async () => {
    const h = open();
    h.mic.utter();
    await flush();
    h.mic.utter();
    await flush();
    expect(h.engine.calls).toHaveLength(1);
  });

  test("閉じたあとに届いた認識の結果は、返さない", async () => {
    const h = open();
    h.mic.utter();
    await flush();
    h.close();
    h.engine.calls[0]?.("c0");
    await flush();
    expect(h.events.filter((e) => e.type !== "busy")).toEqual([{ type: "heard" }]);
  });

  test("知らない id を返す認識は、失敗として知らせる（どれかを選んだことにしない）", async () => {
    const h = open();
    h.mic.utter();
    await flush();
    h.engine.calls[0]?.("c9");
    await flush();
    expect(h.events.filter((e) => e.type !== "busy").at(-1)).toMatchObject({ type: "error" });
  });
});
