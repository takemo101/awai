import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildGrammar } from "../../../packages/recognition-engines/src/vosk-grammar";
import { choicesOf, SLICE } from "../src/flow";
import { clipList } from "../src/clips";
import { encodeWav16, isClipId, normalizePeak, trimSilence } from "../src/rec";
import { clipId } from "../src/roles";
import { interpret, voiceOptions } from "../src/voice";

const scriptOf = (id: string) => readFileSync(new URL(`../../../scenarios/streamer/script/${id}.md`, import.meta.url), "utf8");

describe("収録の整え方", () => {
  const sr = 1000;
  test("前後の無音を切り、余白を残す", () => {
    const s = new Float32Array(1000);
    for (let i = 400; i < 500; i++) s[i] = 0.5;
    const t = trimSilence(s, sr, { threshold: 0.02, padMs: 50 });
    expect(t.length).toBe(100 + 50 + 50);
    expect(t[50]).toBe(0.5);
  });

  test("全体が無音なら、空（収録のやり直しを促す）", () => {
    expect(trimSilence(new Float32Array(500), sr).length).toBe(0);
  });

  test("ピークをそろえる。無音は、そのまま", () => {
    const n = normalizePeak(Float32Array.from([0.1, -0.2, 0.05]), 0.7);
    expect(Math.max(...n.map(Math.abs))).toBeCloseTo(0.7, 5);
    expect(normalizePeak(new Float32Array(4)).every((x) => x === 0)).toBe(true);
  });

  test("WAV のヘッダ・長さ・値（クリップしない）", () => {
    const w = encodeWav16(Float32Array.from([0, 1, -1, 2]), 24000);
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe("RIFF");
    expect(v.getUint32(24, true)).toBe(24000);
    expect(w.length).toBe(44 + 8);
    expect(v.getInt16(44 + 2, true)).toBe(32767);
    expect(v.getInt16(44 + 4, true)).toBe(-32768);
    expect(v.getInt16(44 + 6, true)).toBe(32767); // 範囲外は、張り付く
  });

  test("保存名は、clipId の形だけ（任意のパスを書き込ませない）", () => {
    expect(isClipId(clipId("N", "こんにちは", 170))).toBe(true);
    for (const bad of ["../x", "v-1234567", "v-1234567g", "v-12345678.wav", "", "v-12345678/../a"]) expect(isClipId(bad)).toBe(false);
  });
});

describe("収録の一覧", () => {
  const list = clipList(scriptOf);
  test("すべて別の id で、台詞も選択肢の言葉も含む", () => {
    expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
    expect(list.length).toBeGreaterThan(100);
    for (const label of ["流す", "人違い", "認める", "思い出す", "休む"]) expect(list.some((c) => c.role === "選択" && c.text === label)).toBe(true);
  });
  test("役ごとに、台本の順に並ぶ（最初は、ナレーション）", () => {
    expect(list[0]?.role).toBe("N");
    expect(list[0]?.card).toBe("begin");
  });
});

describe("声の選択肢（このデモの範囲）", () => {
  test("どの場面の選択肢も、語彙がある。語句が衝突しない（衝突すると、棄却になる）", () => {
    for (const card of SLICE) {
      const labels = choicesOf(card);
      if (labels.length === 0) continue;
      const opts = voiceOptions(labels);
      expect(opts.length).toBe(labels.length + 1);
      const g = buildGrammar(opts);
      for (const o of opts) for (const p of o.vosk) expect(g.table.get(p.replace(/\s/g, ""))).toBe(o.id);
    }
  });
  test("結果の解釈：選ぶ・もう一度・棄却", () => {
    expect(interpret("c2", 3)).toEqual({ kind: "pick", index: 2 });
    expect(interpret("again", 3)).toEqual({ kind: "again" });
    expect(interpret(null, 3)).toEqual({ kind: "reject" });
    expect(() => interpret("c3", 3)).toThrow();
  });
});
