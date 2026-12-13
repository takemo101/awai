import { SAMPLE_RATE, type StereoIR } from "./render";
import { mulberry32 } from "./rng";

/** 杖で床を叩く音（40ms）。短い明るいノイズ + 低い打撃音。決定的。 */
export function tapSound(sr = SAMPLE_RATE): Float32Array {
  const n = Math.floor(0.04 * sr),
    out = new Float32Array(n),
    rnd = mulberry32(99);
  let lp = 0,
    peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr,
      noise = rnd() * 2 - 1;
    lp += 0.35 * (noise - lp);
    out[i] =
      Math.exp(-t / 0.004) * (0.4 * noise + 0.9 * lp) + 0.6 * Math.exp(-t / 0.012) * Math.sin(2 * Math.PI * 220 * t);
    peak = Math.max(peak, Math.abs(out[i]!));
  }
  for (let i = 0; i < n; i++) out[i] = (out[i]! / peak) * 0.9;
  return out;
}

/** 直接畳み込み（短い入力 × 長い IR 用）。 */
export function convolve(x: Float32Array, h: Float32Array): Float32Array {
  const y = new Float32Array(x.length + h.length - 1);
  for (let i = 0; i < x.length; i++) {
    const xi = x[i]!;
    if (xi === 0) continue;
    for (let j = 0; j < h.length; j++) y[i + j] = y[i + j]! + xi * h[j]!;
  }
  return y;
}

/** 乾いた叩き音（中央）+ IR を通した反響 を 2ch にして返す。 */
export function tapThroughIR(ir: StereoIR, seconds: number): { L: Float32Array; R: Float32Array } {
  const tap = tapSound(ir.sampleRate);
  const wl = convolve(tap, ir.L),
    wr = convolve(tap, ir.R);
  const n = Math.floor(seconds * ir.sampleRate);
  const L = new Float32Array(n),
    R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = i < tap.length ? tap[i]! : 0;
    L[i] = d + (wl[i] ?? 0);
    R[i] = d + (wr[i] ?? 0);
  }
  return { L, R };
}
