import { describe, expect, test } from "vitest";
import { fromTranscriber, sceneOptions, type Transcriber } from "../src/index";
import { commands } from "./fixtures/commands";

const scene = commands.scenes.find((s) => s.id === "branch");
if (!scene) throw new Error("fixture: branch がない");
const options = sceneOptions(commands, scene);

function transcriberSaying(text: string, ms = 12): Transcriber & { loaded: string[] } {
  const loaded: string[] = [];
  return {
    id: "fake",
    label: "Fake",
    loaded,
    async load(onStatus) {
      onStatus("loading");
      loaded.push("load");
    },
    async transcribe() {
      return { text, ms };
    },
  };
}

describe("fromTranscriber", () => {
  test("書き起こしを選択肢に照合し、生テキストと所要時間を、そのまま返す", async () => {
    const r = fromTranscriber(transcriberSaying("スイロへ", 42));
    expect(await r.recognize(new Float32Array(16000), options)).toEqual({ text: "スイロへ", choice: "water", ms: 42 });
  });

  test("選択肢にない発話は、棄却する（choice は null。テキストは残る）", async () => {
    const r = fromTranscriber(transcriberSaying("お腹がすいた"));
    expect(await r.recognize(new Float32Array(16000), options)).toMatchObject({ text: "お腹がすいた", choice: null });
  });

  test("id・ラベルを引き継ぎ、load を委譲する", async () => {
    const t = transcriberSaying("");
    const r = fromTranscriber(t);
    const statuses: string[] = [];
    await r.load((s) => statuses.push(s));
    expect([r.id, r.label, t.loaded, statuses]).toEqual(["fake", "Fake", ["load"], ["loading"]]);
  });
});
