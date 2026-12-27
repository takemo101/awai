// 音から、画面の動き（輪の形・大きさ・光）を作る。周波数のデータを受けて、平滑化した値を返す純粋な計算（DOM・音声の API なし）。
//
// 光過敏への配慮（SPEC N4）：光の急な変化を、画面に出さない。
//  - 値は、立ち上がり・立ち下がりを、時定数つきで平滑化する（フレームごとのジャンプなし）。
//  - 強い発声の「きっかけ」（pulse）は、最短 350 ms の間隔でしか起こさない（1 秒に 3 回以下）。

export const BINS = 32;
const MIN_ONSET_GAP_MS = 350;
const FLOOR = 0.22; // 声のない間の、輪の呼吸の大きさ

export interface ReactiveFrame {
  /** 輪の角度ごとのゆらぎ（0〜1）。周波数（低〜高）に対応 */
  bins: Float32Array;
  /** 声の大きさ（FLOOR〜1） */
  level: number;
  bass: number;
  mid: number;
  treble: number;
  /** 強い発声のきっかけの強さ（0〜1。立ち上がりも平滑化済み） */
  pulse: number;
  /** このフレームで、きっかけが起きたか（確認用） */
  triggered: boolean;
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
  private level = FLOOR;
  private bass = 0;
  private mid = 0;
  private treble = 0;
  private pulseTarget = 0;
  private pulse = 0;
  private slow = 0;
  private lastOnset = -1e9;
  private last = -1;
  /** update の作業用と返り値。毎フレーム作り直さない */
  private readonly raw = new Float32Array(BINS);
  private readonly frame: ReactiveFrame = {
    bins: this.bins,
    level: FLOOR,
    bass: 0,
    mid: 0,
    treble: 0,
    pulse: 0,
    triggered: false,
  };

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
    const tRel = ease(dt, 240);
    for (let i = 0; i < BINS; i++) {
      const c = at(raw, i);
      const l = i > 0 ? at(raw, i - 1) : c;
      const r = i < BINS - 1 ? at(raw, i + 1) : c;
      const target = Math.min(1, (l + 2 * c + r) / 4 + playerBoost * 0.35);
      const cur = at(this.bins, i);
      this.bins[i] = cur + (target - cur) * (target > cur ? tAtk : tRel);
    }
    const third = Math.floor(BINS / 3);
    this.bass = this.band(0, third);
    this.mid = this.band(third, 2 * third);
    this.treble = this.band(2 * third, BINS);
    const energy = Math.min(1, (sum / BINS) * 2.2 + playerBoost * 0.6);
    this.level += (energy - this.level) * (energy > this.level ? tAtk : ease(dt, 600));

    // きっかけ：ゆっくり追う平均より、一気に上がったとき（ただし、前のきっかけから 350 ms 以上あとだけ）
    this.slow += (energy - this.slow) * ease(dt, 900);
    const flux = energy - this.slow;
    let triggered = false;
    if (flux > 0.22 && nowMs - this.lastOnset >= MIN_ONSET_GAP_MS) {
      this.lastOnset = nowMs;
      this.pulseTarget = Math.min(1, flux * 2.2);
      triggered = true;
    }
    this.pulseTarget *= Math.exp(-dt / 420);
    // 立ち上がりも、なだらか：変化の速さに上限（0→1 に、160 ms 以上かける）
    const step = (this.pulseTarget - this.pulse) * ease(dt, 70);
    const cap = dt / 160;
    this.pulse += Math.max(-cap, Math.min(cap, step));

    const frame = this.frame;
    frame.level = Math.max(FLOOR, this.level);
    frame.bass = this.bass;
    frame.mid = this.mid;
    frame.treble = this.treble;
    frame.pulse = this.pulse;
    frame.triggered = triggered;
    return frame;
  }

  /** bins の a〜b−1 の平均 */
  private band(a: number, b: number): number {
    let s = 0;
    for (let i = a; i < b; i++) s += at(this.bins, i);
    return s / (b - a);
  }
}
