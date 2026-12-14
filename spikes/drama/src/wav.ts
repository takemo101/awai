/** 最小の WAV の読み書き（16bit PCM・float32）。測定と、書き出しのために使う。 */
export interface Wav {
  sampleRate: number;
  /** チャンネルごとの標本（-1..1） */
  channels: Float32Array[];
}

export function readWav(bytes: Uint8Array): Wav {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("WAV ではない");
  let o = 12;
  let fmt: { format: number; ch: number; sr: number; bits: number } | null = null;
  while (o + 8 <= v.byteLength) {
    const id = tag(o);
    const size = v.getUint32(o + 4, true);
    if (id === "fmt ") {
      fmt = { format: v.getUint16(o + 8, true), ch: v.getUint16(o + 10, true), sr: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    } else if (id === "data") {
      if (!fmt) throw new Error("fmt が data より後ろにある");
      const bytesPer = fmt.bits / 8;
      const frames = Math.floor(Math.min(size, v.byteLength - o - 8) / (bytesPer * fmt.ch));
      const channels = Array.from({ length: fmt.ch }, () => new Float32Array(frames));
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < fmt.ch; c++) {
          const p = o + 8 + (i * fmt.ch + c) * bytesPer;
          const ch = channels[c];
          if (!ch) continue;
          if (fmt.format === 1 && fmt.bits === 16) ch[i] = v.getInt16(p, true) / 32768;
          else if (fmt.format === 3 && fmt.bits === 32) ch[i] = v.getFloat32(p, true);
          else throw new Error(`未対応の WAV 形式 format=${fmt.format} bits=${fmt.bits}`);
        }
      }
      return { sampleRate: fmt.sr, channels };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error("data チャンクがない");
}

export const durationOf = (w: Wav): number => (w.channels[0]?.length ?? 0) / w.sampleRate;

/** 16bit PCM にする。クリップ（±1 超）は、そのまま ±32767 に張り付く（測定で検出できる）。 */
export function writeWav16(w: Wav): Uint8Array {
  const ch = w.channels.length;
  const frames = w.channels[0]?.length ?? 0;
  const out = new Uint8Array(44 + frames * ch * 2);
  const v = new DataView(out.buffer);
  const put = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  put(0, "RIFF");
  v.setUint32(4, 36 + frames * ch * 2, true);
  put(8, "WAVE");
  put(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, w.sampleRate, true);
  v.setUint32(28, w.sampleRate * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  put(36, "data");
  v.setUint32(40, frames * ch * 2, true);
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, w.channels[c]?.[i] ?? 0));
      v.setInt16(44 + (i * ch + c) * 2, Math.round(s * 32767), true);
    }
  }
  return out;
}
