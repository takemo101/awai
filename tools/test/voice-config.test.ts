import { describe, expect, it } from "vitest";
import { parseVoiceConfig } from "../voice-config";

const config = (speaker: unknown) => ({
  model: "m",
  guide: { model: "g", voice: "v", style: "s" },
  voices: { 主人公: { id: "x", description: "使わない項目はあってよい" } },
  roles: { I: { voice: "主人公", tag: "" } },
  directions: {},
  voicevox: {
    version: "1",
    roles: { N: { speakers: { 女声: 1 }, speed: 1 } },
    samePerson: { byCard: { card: speaker }, byDirection: {} },
  },
});

describe("声の指定（voices.json）の検査", () => {
  it("形の違う値は、場所を示して止める（収録の印に混ざると、有料の声を録り直すことになる）", () => {
    expect(parseVoiceConfig(config(1)).voicevox.samePerson.byCard).toEqual({ card: 1 });
    expect(() => parseVoiceConfig(config("1"))).toThrow("voicevox.samePerson.byCard.card");
  });
});
