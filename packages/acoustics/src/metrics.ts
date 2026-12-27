import type { Band3 } from "./materials";
import type { StereoIR } from "./render";
import type { Arrivals } from "./trace";

export interface IRMetrics {
  /** 残響時間 RT60（T20 から外挿）[s]。ダイナミックレンジ不足なら NaN */
  rt60: number;
  /** 初期減衰時間 EDT（0〜-10dB ×6）[s] */
  edt: number;
  /** 明瞭度 C50 [dB] */
  c50: number;
  /** 最初の鏡面エコーの到来時刻 [ms]（無ければ NaN） */
  firstEchoMs: number;
  /** 帯域別（低/中/高）の RT60 [s]。到来エネルギーのヒストグラムから求める。高/低の比が「音の暗さ（素材）」の手がかり */
  rtBands: Band3;
}

/** Schroeder 後方積分による減衰曲線 [dB]（先頭=0dB） */
export function schroeder(ir: Float32Array): Float64Array {
  const n = ir.length,
    out = new Float64Array(n);
  let acc = 0;
  for (let i = n - 1; i >= 0; i--) {
    acc += ir[i]! * ir[i]!;
    out[i] = acc;
  }
  const e0 = out[0]! || 1e-30;
  for (let i = 0; i < n; i++) out[i] = 10 * Math.log10(Math.max(out[i]! / e0, 1e-30));
  return out;
}

function slopeTime(curve: Float64Array, sr: number, hi: number, lo: number): number {
  let i0 = -1,
    i1 = -1;
  for (let i = 0; i < curve.length; i++) {
    if (i0 < 0 && curve[i]! <= hi) i0 = i;
    if (curve[i]! <= lo) {
      i1 = i;
      break;
    }
  }
  if (i0 < 0 || i1 < 0) return NaN;
  // 最小二乗で傾き（dB/s）
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0,
    m = 0;
  for (let i = i0; i <= i1; i++) {
    const x = i / sr,
      y = curve[i]!;
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
    m++;
  }
  const slope = (m * sxy - sx * sy) / (m * sxx - sx * sx);
  return -60 / slope;
}

/** 左右の RMS をとった、モノラルの振幅 */
function monoAmplitude(ir: StereoIR): Float32Array {
  const m = new Float32Array(ir.L.length);
  for (let i = 0; i < m.length; i++) m[i] = Math.sqrt((ir.L[i]! ** 2 + ir.R[i]! ** 2) / 2);
  return m;
}

export function metrics(ir: StereoIR, arr: Arrivals): IRMetrics {
  const m = monoAmplitude(ir);
  const sr = ir.sampleRate;
  const curve = schroeder(m);
  const rt60 = slopeTime(curve, sr, -5, -25);
  const edt = slopeTime(curve, sr, 0, -10);
  const n50 = Math.floor(0.05 * sr);
  let early = 0,
    late = 0;
  for (let i = 0; i < m.length; i++) {
    if (i < n50) early += m[i]! ** 2;
    else late += m[i]! ** 2;
  }
  const c50 = 10 * Math.log10((early || 1e-30) / (late || 1e-30));
  let first = Infinity;
  for (let i = 0; i < arr.n; i++) if (arr.specular[i] && arr.t[i]! < first) first = arr.t[i]!;
  return { rt60, edt, c50, firstEchoMs: Number.isFinite(first) ? first * 1000 : NaN, rtBands: rtBands(arr) };
}

/** 到来の帯域エネルギーを 2ms ビンに積み、帯域ごとに Schroeder 積分で RT60 を求める */
export function rtBands(arr: Arrivals): Band3 {
  const binSr = 500; // 2ms
  let tmax = 0;
  for (let i = 0; i < arr.n; i++) tmax = Math.max(tmax, arr.t[i]!);
  const len = Math.ceil(tmax * binSr) + 1;
  const band = (e: Float32Array): number => {
    const h = new Float32Array(len);
    for (let i = 0; i < arr.n; i++) h[Math.floor(arr.t[i]! * binSr)]! += e[i]!;
    // schroeder() は振幅を受けるので √ を渡す
    return slopeTime(schroeder(h.map(Math.sqrt)), binSr, -5, -25);
  };
  return [band(arr.e0), band(arr.e1), band(arr.e2)];
}
