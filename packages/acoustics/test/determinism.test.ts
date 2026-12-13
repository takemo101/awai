// seeded_determinism（.ael/system.k）の検証ファイル。ael が、このファイルの内容を ael.lock に固定する。
// 決定性の契約を変えるときだけ編集する（ほかのテストは acoustics.test.ts・units.test.ts へ）。
import { expect, test } from "vitest";
import { renderIR, trace } from "../src/index";
import { rooms } from "./fixtures/rooms";

const NORTH = Math.PI / 2;

test("同じシードで、到来列も IR も、すべて同一（N8）。別シードでは変わる", () => {
  const room = rooms[2];
  if (!room) throw new Error("fixture: rooms[2] がない");
  const w = room.world;
  const a = trace(w, 5, 7, NORTH, { seed: 3 }),
    b = trace(w, 5, 7, NORTH, { seed: 3 });
  expect(b.n).toBe(a.n);
  for (const k of ["t", "e0", "e1", "e2", "az", "specular"] as const) {
    expect(Array.from(b[k].subarray(0, b.n))).toEqual(Array.from(a[k].subarray(0, a.n)));
  }
  const irA = renderIR(a, 2, 7),
    irB = renderIR(b, 2, 7);
  expect(irB.L).toEqual(irA.L);
  expect(irB.R).toEqual(irA.R);
  // 拡散到来の符号はシードで決まる：別のシードの IR は、一致しない
  const irC = renderIR(a, 2, 8);
  expect(irC.L).not.toEqual(irA.L);
});
