import { mulberry32 } from "./rng";
import { type Arrivals, SPEED_OF_SOUND } from "./trace";

export const SAMPLE_RATE = 48000;
/** 帯域の分割周波数 [Hz] */
const SPLIT = [500, 2000] as const;
/** 帯域ごとの左右レベル差の強さ（頭部陰影の近似。高域ほど大きい） */
const ILD_K = [0.15, 0.45, 0.8] as const;
const HEAD_RADIUS = 0.0875;
/** 基準ゲイン: 5m の完全反射壁からの鏡面エコーが振幅 ~0.5 になる */
export const REF_GAIN = 4;

export interface StereoIR {
  sampleRate: number;
  L: Float32Array;
  R: Float32Array;
}

function lowpass(x: Float32Array, fc: number, sr: number): Float32Array {
  // RBJ biquad LPF（Butterworth Q）を2段（4次）
  const w0 = (2 * Math.PI * fc) / sr,
    cos = Math.cos(w0),
    alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const b0 = (1 - cos) / 2,
    b1 = 1 - cos,
    b2 = b0,
    a0 = 1 + alpha,
    a1 = -2 * cos,
    a2 = 1 - alpha;
  // 2 段目は、1 段目の出力に上書きする（各標本は、読んでから書く）
  const out = new Float32Array(x.length);
  for (let pass = 0; pass < 2; pass++) {
    const y = pass === 0 ? x : out;
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const xi = y[i]!;
      const yi = (b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
      x2 = x1;
      x1 = xi;
      y2 = y1;
      y1 = yi;
      out[i] = yi;
    }
  }
  return out;
}

/** 低・中・高の帯域信号を、それぞれの帯域に帯域制限して合成する */
function shapeBands(lo: Float32Array, mid: Float32Array, hi: Float32Array, sr: number): Float32Array {
  const n = lo.length,
    out = new Float32Array(n);
  const loF = lowpass(lo, SPLIT[0], sr);
  const midF = lowpass(mid, SPLIT[1], sr);
  const midLow = lowpass(mid, SPLIT[0], sr);
  const hiLow = lowpass(hi, SPLIT[1], sr);
  for (let i = 0; i < n; i++) out[i] = loF[i]! + (midF[i]! - midLow[i]!) + (hi[i]! - hiLow[i]!);
  return out;
}

/**
 * 到来列を2ch インパルス応答へ。各到来はエネルギー→振幅(√E, ランダム符号)で置く。
 * 両耳差は ITD（Woodworth）+ 帯域別 ILD の簡易モデル。HRTF ではない（前後は区別できない）。
 */
export function renderIR(
  arr: Arrivals,
  maxTime: number,
  seed = 7,
  sampleRate = SAMPLE_RATE,
  gain = REF_GAIN,
): StereoIR {
  const len = Math.ceil(maxTime * sampleRate) + 64;
  const bands = [0, 1, 2].map(() => [new Float32Array(len), new Float32Array(len)] as const);
  const rnd = mulberry32(seed);
  const es = [arr.e0, arr.e1, arr.e2];
  for (let i = 0; i < arr.n; i++) {
    const s = Math.sin(arr.az[i]!);
    const itd = (HEAD_RADIUS / SPEED_OF_SOUND) * (Math.asin(s) + s);
    // 右が正: 右耳が先
    const tR = arr.t[i]! - itd / 2,
      tL = arr.t[i]! + itd / 2;
    const sign = arr.specular[i] ? 1 : rnd() < 0.5 ? -1 : 1;
    for (let b = 0; b < 3; b++) {
      const a = Math.sqrt(es[b]![i]!) * sign * gain;
      if (a === 0) continue;
      const k = ILD_K[b]!;
      place(bands[b]![1]!, tR * sampleRate, a * Math.sqrt(1 + k * s));
      place(bands[b]![0]!, tL * sampleRate, a * Math.sqrt(1 - k * s));
    }
  }
  return {
    sampleRate,
    L: shapeBands(bands[0]![0]!, bands[1]![0]!, bands[2]![0]!, sampleRate),
    R: shapeBands(bands[0]![1]!, bands[1]![1]!, bands[2]![1]!, sampleRate),
  };
}

function place(buf: Float32Array, pos: number, a: number): void {
  const i = Math.floor(pos);
  if (i < 0 || i + 1 >= buf.length) return;
  const f = pos - i;
  buf[i]! += a * (1 - f);
  buf[i + 1]! += a * f;
}
