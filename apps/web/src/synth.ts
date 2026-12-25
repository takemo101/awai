/** 確認用（`?synth`）：声の代わりに、話し声らしいスペクトルを作る（音のない場面の見え方を、確かめる）。 */
export function synthSpectrum(out: Uint8Array, ms: number, sampleRate: number, fftSize: number): void {
  const t = ms / 1000;
  const syllable = Math.max(0, Math.sin(t * Math.PI * 2 * 3.4)) ** 1.5 * (0.55 + 0.45 * Math.sin(t * 0.9));
  const f0 = 230 + 40 * Math.sin(t * 1.7);
  const bin = (hz: number) => (hz * fftSize) / sampleRate;
  // 中心の周波数・幅（bin）・強さ
  const formants = [
    [f0, 4, 1],
    [f0 * 2, 4, 0.8],
    [f0 * 3, 4, 0.7],
    [700, 14, 0.9],
    [1500, 20, 0.7],
    [3000, 30, 0.45],
  ] as const;
  out.fill(0);
  for (const [hz, width, gain] of formants) {
    const center = bin(hz);
    const end = Math.min(out.length, Math.ceil(center + width * 2));
    for (let k = Math.max(0, Math.floor(center - width * 2)); k < end; k++) {
      const value = syllable * gain * Math.exp(-(((k - center) / width) ** 2));
      out[k] = Math.max(out[k] ?? 0, Math.round(255 * Math.min(1, value)));
    }
  }
}
