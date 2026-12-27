// 音から、画面の動き（球のふくらみ・流れ・明るさ）を作る。周波数のデータを受けて、平滑化した値を返す純粋な計算（DOM・音声の API なし）。
//
// 光過敏への配慮（SPEC N4）：光の急な変化を、画面に出さない。
//  - 値は、立ち上がり・立ち下がりを、時定数つきで平滑化する（フレームごとのジャンプなし）。
//  - 明るさを動かす level と、球のふくらみを動かす帯域は、下がりをゆっくりにして、音節ごとの明滅にしない（1 秒に 3 回を超える光の点滅を出さない）。

export const BINS = 32;
export const FLOOR = 0.22; // 声のない間の、球の呼吸の大きさ

export interface ReactiveFrame {
  /** 周波数（低〜高）ごとの強さ（0〜1）を、ゆっくり追った値。周りの光の針に使う（細い線が、音節ごとに明滅しないように） */
  bins: Float32Array;
  /** 声の大きさ（FLOOR〜1） */
  level: number;
  /** 低い帯域・高い帯域の強さ（0〜1） */
  bass: number;
  treble: number;
}

export interface ReactiveOptions {
  sampleRate: number;
  /** AnalyserNode の fftSize（周波数のデータの数は、その半分） */
  fftSize: number;
}

const ease = (dtMs: number, tauMs: number) => 1 - Math.exp(-dtMs / tauMs);
const at = (a: ArrayLike<number>, i: number): number => a[i] ?? 0;

export class Reactive {
  private readonly edges = new Int32Array(BINS + 1);
  private readonly bins = new Float32Array(BINS);
  private readonly needles = new Float32Array(BINS);
  private level = FLOOR;
  private last = -1;
  /** update の作業用と返り値。毎フレーム作り直さない */
  private readonly raw = new Float32Array(BINS);
  private readonly frame: ReactiveFrame = { bins: this.needles, level: FLOOR, bass: 0, treble: 0 };

  constructor(opts: ReactiveOptions) {
    // 声の帯域（90 Hz〜7 kHz）を、対数で BINS 個に割る。edges[i]〜edges[i+1] が、i 番目の周波数の番号
    const hz = opts.sampleRate / opts.fftSize;
    const lo = 90;
    const hi = Math.min(7000, opts.sampleRate / 2 - hz);
    for (let i = 0; i <= BINS; i++) {
      const f = lo * (hi / lo) ** (i / BINS);
      this.edges[i] = Math.max(1, Math.round(f / hz));
    }
    for (let i = 1; i <= BINS; i++)
      if (at(this.edges, i) <= at(this.edges, i - 1)) this.edges[i] = at(this.edges, i - 1) + 1;
  }

  /**
   * @param spectrum AnalyserNode.getByteFrequencyData の値（0〜255）
   * @param player  自分のマイクの声の大きさ（RMS。聞いている間だけ。なければ 0）
   * @param nowMs   時刻（ms）
   * @returns 1 個を使い回す。次の update まで有効
   */
  update(spectrum: ArrayLike<number>, player: number, nowMs: number): ReactiveFrame {
    const dt = this.last < 0 ? 16 : Math.min(100, Math.max(1, nowMs - this.last));
    this.last = nowMs;
    const raw = this.raw;
    let sum = 0;
    for (let i = 0; i < BINS; i++) {
      let m = 0;
      const a = at(this.edges, i);
      const b = Math.min(at(this.edges, i + 1), spectrum.length);
      for (let k = a; k < b; k++) m = Math.max(m, at(spectrum, k));
      // 無音の底（約 90 dB 下）を 0 にして、声の強さへ広げる
      const v = Math.min(1, Math.max(0, (m / 255 - 0.22) / 0.62));
      raw[i] = v;
      sum += v;
    }
    const playerBoost = Math.min(1, player * 6);
    const tAtk = ease(dt, 55);
    const tRel = ease(dt, 400);
    for (let i = 0; i < BINS; i++) {
      const c = at(raw, i);
      const l = i > 0 ? at(raw, i - 1) : c;
      const r = i < BINS - 1 ? at(raw, i + 1) : c;
      const target = Math.min(1, (l + 2 * c + r) / 4 + playerBoost * 0.35);
      const cur = at(this.bins, i);
      this.bins[i] = cur + (target - cur) * (target > cur ? tAtk : tRel);
      const slow = at(this.needles, i);
      const value = at(this.bins, i);
      this.needles[i] = slow + (value - slow) * ease(dt, value > slow ? 150 : 900);
    }
    const energy = Math.min(1, (sum / BINS) * 2.2 + playerBoost * 0.6);
    this.level += (energy - this.level) * (energy > this.level ? tAtk : ease(dt, 600));

    const third = Math.floor(BINS / 3);
    const frame = this.frame;
    frame.level = Math.max(FLOOR, this.level);
    frame.bass = this.band(0, third);
    frame.treble = this.band(2 * third, BINS);
    return frame;
  }

  /** bins の a〜b−1 の平均 */
  private band(a: number, b: number): number {
    let s = 0;
    for (let i = a; i < b; i++) s += at(this.bins, i);
    return s / (b - a);
  }
}
