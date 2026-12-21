/** 自分の声の収録：前後の無音を切り、音量をそろえ、16bit の WAV にする。収録は、端末の中だけ（保存先は、開発サーバーの public/rec/）。 */

export interface TrimOptions {
  /** この大きさ（ピーク比ではなく絶対値。-1..1）を超えたところから「声」とみなす */
  threshold: number;
  /** 声の前後に残す余白（ms） */
  padMs: number;
}

export const defaultTrim: TrimOptions = { threshold: 0.02, padMs: 120 };

/** 前後の無音を切る。全体が無音なら、空（呼び出し側が、収録のやり直しを促す）。 */
export function trimSilence(samples: Float32Array, sampleRate: number, o: TrimOptions = defaultTrim): Float32Array {
  let first = -1;
  let last = -1;
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i] ?? 0) > o.threshold) {
      if (first < 0) first = i;
      last = i;
    }
  }
  if (first < 0) return new Float32Array(0);
  const pad = Math.round((o.padMs / 1000) * sampleRate);
  return samples.slice(Math.max(0, first - pad), Math.min(samples.length, last + 1 + pad));
}

/** ピークを targetPeak にそろえる（小さな声も、大きな声も、同じ土俵で聞こえるように）。無音は、そのまま。 */
export function normalizePeak(samples: Float32Array, targetPeak = 0.7): Float32Array {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  if (peak === 0) return samples;
  const g = targetPeak / peak;
  return samples.map((s) => s * g);
}

export function encodeWav16(samples: Float32Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const put = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  put(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  put(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  put(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return out;
}

/** 収録の保存名（clipId の形）。開発サーバーの保存先が、任意のパスを受けないための検査にも使う。 */
export const isClipId = (s: string): boolean => /^v-[0-9a-f]{8}$/.test(s);
