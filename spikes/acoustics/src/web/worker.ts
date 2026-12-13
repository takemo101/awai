import { hallWithCorridor, pillarHall, rooms, type Room } from "../core/rooms";
import { trace, tapQuality, stepQuality } from "../core/trace";
import { renderIR } from "../core/render";

export const allRooms: Room[] = [...rooms, hallWithCorridor(), pillarHall()];
export interface Req { id: number; roomId: string; x: number; y: number; facing: number; quality: "tap" | "step" }
export interface Res { id: number; L: Float32Array; R: Float32Array; ms: number; arrivals: number }

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, roomId, x, y, facing, quality } = e.data;
  const room = allRooms.find((r) => r.id === roomId)!;
  const q = quality === "tap" ? tapQuality : stepQuality;
  const t0 = performance.now();
  const arr = trace(room.world, x, y, facing, q);
  const ir = renderIR(arr, q.maxTime);
  const res: Res = { id, L: ir.L, R: ir.R, ms: performance.now() - t0, arrivals: arr.n };
  (self as unknown as Worker).postMessage(res, [ir.L.buffer, ir.R.buffer]);
};
