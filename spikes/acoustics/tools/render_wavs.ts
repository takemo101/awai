/** 各部屋で叩いた音を WAV に書き出す（聴感確認用）: bun tools/render_wavs.ts → out/*.wav と out/tour.wav */
import { mkdirSync, writeFileSync } from "node:fs";
import { rooms, hallWithCorridor } from "../src/core/rooms";
import { trace, tapQuality } from "../src/core/trace";
import { renderIR, SAMPLE_RATE } from "../src/core/render";
import { tapThroughIR } from "../src/core/tap";

function wav(L: Float32Array, R: Float32Array, sr: number): Uint8Array {
  const n = L.length, buf = new DataView(new ArrayBuffer(44 + n * 4));
  const w = (o: number, s: string) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); buf.setUint32(4, 36 + n * 4, true); w(8, "WAVE"); w(12, "fmt ");
  buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 2, true);
  buf.setUint32(24, sr, true); buf.setUint32(28, sr * 4, true); buf.setUint16(32, 4, true); buf.setUint16(34, 16, true);
  w(36, "data"); buf.setUint32(40, n * 4, true);
  const q = (x: number) => Math.max(-32768, Math.min(32767, Math.round(Math.tanh(x) * 32767)));
  for (let i = 0; i < n; i++) { buf.setInt16(44 + i * 4, q(L[i]!), true); buf.setInt16(46 + i * 4, q(R[i]!), true); }
  return new Uint8Array(buf.buffer);
}

mkdirSync("out", { recursive: true });
const tourL: Float32Array[] = [], tourR: Float32Array[] = [];
for (const r of [...rooms, hallWithCorridor()]) {
  const arr = trace(r.world, r.start.x, r.start.y, r.start.facing, tapQuality);
  const ir = renderIR(arr, tapQuality.maxTime);
  const { L, R } = tapThroughIR(ir, 5);
  writeFileSync(`out/${r.id}.wav`, wav(L, R, SAMPLE_RATE));
  tourL.push(L, new Float32Array(SAMPLE_RATE / 2)); tourR.push(R, new Float32Array(SAMPLE_RATE / 2));
  console.log(`out/${r.id}.wav  ${r.title}`);
}
const cat = (xs: Float32Array[]) => { const o = new Float32Array(xs.reduce((a, b) => a + b.length, 0)); let p = 0; for (const x of xs) { o.set(x, p); p += x.length; } return o; };
writeFileSync("out/tour.wav", wav(cat(tourL), cat(tourR), SAMPLE_RATE));
console.log("out/tour.wav  (closet → chamber → hall → cavern → corridor → hallCorridor, 各5.5秒)");
