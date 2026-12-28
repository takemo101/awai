// 16bit の WAV の加工：本番の声の音量を揃える（mono・24 kHz。台詞ごとの音量差が大きい）・効果音に倍音を足す

/** 声の WAV のサンプリング周波数 */
export const VOICE_RATE = 24000;
/** 声のある部分の実効値を、この幅に入れる（dBFS）。幅の中の差は残す（小声と大声の差） */
export const LOUDNESS = { min: -19, max: -16, peak: -1.5 } as const;
/** 揃え方を変えたら上げる（取り込み済みの音声を作り直す） */
export const LEVELING = `2|${LOUDNESS.min}|${LOUDNESS.max}|${LOUDNESS.peak}`;

/** WAV の data の場所（afconvert は data の前に詰め物を入れるので、塊をたどる） */
function dataChunk(wav: Buffer): { start: number; size: number } {
  for (let at = 12; at + 8 <= wav.length; ) {
    const size = wav.readUInt32LE(at + 4);
    if (wav.toString("ascii", at, at + 4) === "data") return { start: at + 8, size };
    at += 8 + size + (size & 1);
  }
  throw new Error("WAV に data がない");
}

export function readSamples(wav: Buffer): Int16Array {
  const { start, size } = dataChunk(wav);
  const out = new Int16Array(size >> 1);
  for (let i = 0; i < out.length; i++) out[i] = wav.readInt16LE(start + i * 2);
  return out;
}

/**
 * やわらかく歪ませて倍音を足し、いちばん大きい点を `peakDb` にする（`wav` を書き換える。形式と左右はそのまま）。
 * 低すぎて聞こえにくい音を、聞こえる帯域にも出して、大きく聞こえるようにする
 */
export function thicken(wav: Buffer, drive: number, peakDb: number): void {
  const { start } = dataChunk(wav);
  const samples = readSamples(wav);
  const peak = peakOf(samples);
  if (peak === 0) throw new Error("音が入っていない");
  const scale = (10 ** (peakDb / 20) * 32767) / Math.tanh(drive);
  samples.forEach((s, i) => {
    wav.writeInt16LE(Math.round(Math.tanh((drive * s) / peak) * scale), start + i * 2);
  });
}

/** いちばん大きい点（絶対値） */
export function peakOf(samples: Int16Array): number {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  return peak;
}

/**
 * 声のある部分の実効値（dBFS）。20 ms ごとに見て、いちばん大きいところから 30 dB より小さいところは、間とみなして除く。
 * 除く境は音量を変えても動かないので、揃えた後に測っても、同じ部分を数える
 */
export function activeDb(samples: Int16Array): number {
  const size = VOICE_RATE / 50;
  const powers: number[] = [];
  let loudest = 0;
  for (let at = 0; at + size <= samples.length; at += size) {
    let power = 0;
    for (const s of samples.subarray(at, at + size)) power += s ** 2;
    powers.push(power / size);
    loudest = Math.max(loudest, power / size);
  }
  const voiced = powers.filter((p) => p > loudest / 1000);
  if (voiced.length === 0) return -Infinity;
  return 10 * Math.log10(voiced.reduce((a, b) => a + b) / voiced.length / 32768 ** 2);
}

/** 実効値を `range` の幅に入れる。ただし、いちばん大きい点が上限（`range.peak`）を超える分は上げない */
export function level(
  samples: Int16Array,
  range: Readonly<{ min: number; max: number; peak: number }> = LOUDNESS,
): Int16Array {
  const db = activeDb(samples);
  if (db === -Infinity) throw new Error("声が入っていない");
  const wanted = Math.min(Math.max(db, range.min), range.max) - db;
  const gain = 10 ** (Math.min(wanted, range.peak - 20 * Math.log10(peakOf(samples) / 32768)) / 20);
  return samples.map((s) => Math.round(s * gain));
}

/** 16bit・mono の WAV */
export function toWav(samples: Int16Array, rate: number = VOICE_RATE): Buffer {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write("RIFF", 0);
  out.writeUInt32LE(out.length - 8, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => {
    out.writeInt16LE(s, 44 + i * 2);
  });
  return out;
}
