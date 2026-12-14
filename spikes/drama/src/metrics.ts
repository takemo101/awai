/** 測定の道具（純粋な関数）。区間は秒。 */
export interface Span {
  start: number;
  end: number;
}

const slice = (x: Float32Array, sr: number, s: Span): Float32Array =>
  x.subarray(Math.max(0, Math.floor(s.start * sr)), Math.min(x.length, Math.floor(s.end * sr)));

export function peak(chs: readonly Float32Array[]): number {
  let p = 0;
  for (const c of chs) for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i] ?? 0));
  return p;
}

/** 16bit に書き出したとき、±1 に張り付いた標本の数。 */
export function clippedSamples(chs: readonly Float32Array[]): number {
  let n = 0;
  for (const c of chs) for (let i = 0; i < c.length; i++) if (Math.abs(c[i] ?? 0) >= 32767 / 32768) n++;
  return n;
}

export function energy(x: Float32Array): number {
  let e = 0;
  for (let i = 0; i < x.length; i++) e += (x[i] ?? 0) ** 2;
  return e;
}

export const rms = (x: Float32Array): number => (x.length ? Math.sqrt(energy(x) / x.length) : 0);
export const db = (ratio: number): number => 10 * Math.log10(Math.max(ratio, 1e-12));

/** 区間をつないだ信号。 */
export function gather(x: Float32Array, sr: number, spans: readonly Span[]): Float32Array {
  const parts = spans.map((s) => slice(x, sr, s));
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** 左右の相関係数（-1..1）。1 に近いほど、同じ信号（頭の中・正面）。 */
export function correlation(l: Float32Array, r: Float32Array): number {
  let sl = 0;
  let sr = 0;
  let slr = 0;
  const n = Math.min(l.length, r.length);
  for (let i = 0; i < n; i++) {
    const a = l[i] ?? 0;
    const b = r[i] ?? 0;
    sl += a * a;
    sr += b * b;
    slr += a * b;
  }
  return sl > 0 && sr > 0 ? slr / Math.sqrt(sl * sr) : 0;
}

/** 左右のレベル差 [dB]（左 − 右）。正なら左が大きい。 */
export const levelDiffDb = (l: Float32Array, r: Float32Array): number => db(energy(l) / Math.max(energy(r), 1e-20));

const twiddles = new Map<number, { cos: Float64Array; sin: Float64Array }>();
function twiddle(n: number): { cos: Float64Array; sin: Float64Array } {
  let t = twiddles.get(n);
  if (!t) {
    t = {
      cos: Float64Array.from({ length: n / 2 }, (_, k) => Math.cos((-2 * Math.PI * k) / n)),
      sin: Float64Array.from({ length: n / 2 }, (_, k) => Math.sin((-2 * Math.PI * k) / n)),
    };
    twiddles.set(n, t);
  }
  return t;
}

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] ?? 0, re[i] ?? 0];
      [im[i], im[j]] = [im[j] ?? 0, im[i] ?? 0];
    }
  }
  const { cos, sin } = twiddle(n);
  for (let len = 2; len <= n; len <<= 1) {
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = cos[k * step] ?? 0;
        const wi = sin[k * step] ?? 0;
        const a = i + k;
        const b = i + k + len / 2;
        const xr = (re[b] ?? 0) * wr - (im[b] ?? 0) * wi;
        const xi = (re[b] ?? 0) * wi + (im[b] ?? 0) * wr;
        re[b] = (re[a] ?? 0) - xr;
        im[b] = (im[a] ?? 0) - xi;
        re[a] = (re[a] ?? 0) + xr;
        im[a] = (im[a] ?? 0) + xi;
      }
    }
  }
}

/** 帯域のエネルギーの、全体に対する割合。ハン窓の 4096 点を、半分ずつずらして平均（Welch）。 */
export function bandFraction(x: Float32Array, sr: number, lo: number, hi: number): number {
  const N = 4096;
  let inBand = 0;
  let total = 0;
  const win = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  for (let s = 0; s + N <= x.length; s += N / 2) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (x[s + i] ?? 0) * (win[i] ?? 0);
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const p = (re[k] ?? 0) ** 2 + (im[k] ?? 0) ** 2;
      const f = (k * sr) / N;
      total += p;
      if (f >= lo && f < hi) inBand += p;
    }
  }
  return total > 0 ? inBand / total : 0;
}

/**
 * 台詞の直後の、残響の尾のエネルギー（尾 / 台詞の中）[dB]。残響が深いほど、大きい。
 * 次の台詞が近くて、尾の窓に重なる台詞は、数えない（次の声を、尾と取り違えない）。
 */
export function tailRatioDb(x: Float32Array, sr: number, cues: readonly Span[], offset = 0.1, tail = 0.3): number {
  let inside = 0;
  let after = 0;
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  sorted.forEach((c, i) => {
    const win = { start: c.end + offset, end: c.end + offset + tail };
    const next = sorted[i + 1];
    if (next && next.start < win.end + 0.05) return;
    inside += energy(slice(x, sr, c));
    after += energy(slice(x, sr, win));
  });
  return db(after / Math.max(inside, 1e-20));
}

/** 両耳の時間差 [ms]。左が先に届くなら正（左の音源）。±1ms の範囲で、相互相関が最大の遅れ。 */
export function itdMs(l: Float32Array, r: Float32Array, sr: number): number {
  const max = Math.floor(sr * 0.001);
  let best = 0;
  let bestLag = 0;
  const n = Math.min(l.length, r.length);
  for (let lag = -max; lag <= max; lag++) {
    // lag > 0：右が lag 標本遅れている（左が先）
    let sum = 0;
    for (let i = Math.max(0, -lag); i < n - Math.max(0, lag); i++) sum += (l[i] ?? 0) * (r[i + lag] ?? 0);
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return (bestLag / sr) * 1000;
}

/** 区間の補集合（全体 [0, total] から、spans を除く）。短すぎるものは捨てる。 */
export function complement(spans: readonly Span[], total: number, minLen = 0.3): Span[] {
  const out: Span[] = [];
  let t = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.start - t >= minLen) out.push({ start: t, end: s.start });
    t = Math.max(t, s.end);
  }
  if (total - t >= minLen) out.push({ start: t, end: total });
  return out;
}

export const median = (xs: readonly number[]): number => {
  if (xs.length === 0) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? Number.NaN;
};
