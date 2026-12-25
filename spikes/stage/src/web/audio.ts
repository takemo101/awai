import type { Role } from "../script";

/** 役ごとの聞こえ方：音量（dB）と、こもらせるか（心の声）。パンは、コメントだけ、毎回ずらす。 */
const route: Record<Role, { gainDb: number; muffled: boolean }> = {
  N: { gainDb: 0, muffled: false },
  I: { gainDb: -2, muffled: true },
  ほし: { gainDb: 0, muffled: false },
  C: { gainDb: -3, muffled: false },
  DM: { gainDb: -1, muffled: false },
  同僚: { gainDb: -1, muffled: false },
  事務所: { gainDb: -2, muffled: false },
  上司: { gainDb: 0, muffled: false },
  選択: { gainDb: -1, muffled: true },
};

const db = (x: number) => 10 ** (x / 20);

/** 選択肢の読み上げの残響：長さと、直接音に対する混ぜ具合。 */
const REVERB_SECONDS = 1.4;
const REVERB_WET = 0.28;

/** 場面ごとの環境音（ノイズの帯域と音量）。曲は、あとで足す。 */
export interface Ambience {
  freq: number;
  gain: number;
}

export class StageAudio {
  readonly ctx = new AudioContext();
  private readonly master = this.ctx.createGain();
  private readonly buses = new Map<Role, GainNode>();
  /** 全ての声（環境音・合図を除く）のスペクトル。輪の動きに使う */
  private readonly viz = this.ctx.createAnalyser();
  private readonly ambGain = this.ctx.createGain();
  private readonly ambFilter = this.ctx.createBiquadFilter();
  private readonly buffers = new Map<string, AudioBuffer>();
  private current: AudioBufferSourceNode | null = null;
  private ambLevel = 0.03;
  private speaking = 0;

  constructor() {
    // 開始の音量は控えめ。出力にリミッター（N5）
    this.master.gain.value = 0.6;
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    this.master.connect(limiter).connect(this.ctx.destination);
    for (const [role, r] of Object.entries(route) as [Role, (typeof route)[Role]][]) {
      const bus = this.ctx.createGain();
      bus.gain.value = db(r.gainDb);
      let out: AudioNode = bus;
      if (r.muffled) {
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 2400;
        out = bus.connect(lp);
      }
      out.connect(this.master);
      // 選択肢の読み上げは、少しだけ響かせる（左右の定位は、響きにも残る）
      if (role === "選択") {
        const reverb = this.ctx.createConvolver();
        reverb.buffer = this.reverbImpulse(REVERB_SECONDS);
        const wet = this.ctx.createGain();
        wet.gain.value = REVERB_WET;
        out.connect(reverb).connect(wet).connect(this.master);
      }
      bus.connect(this.viz); // こもらせる前の音を、解析へ（出力にはつながない）
      this.buses.set(role, bus);
    }
    this.viz.fftSize = 2048;
    this.viz.smoothingTimeConstant = 0.4;
    this.viz.minDecibels = -85;
    this.viz.maxDecibels = -25;

    // 環境音：白色ノイズを、帯域で削る
    const noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    this.ambFilter.type = "lowpass";
    this.ambFilter.frequency.value = 500;
    this.ambGain.gain.value = 0;
    src.connect(this.ambFilter).connect(this.ambGain).connect(this.master);
    src.start();
  }

  /** 残響のインパルス応答：左右で別の雑音を、指数で減衰させる（seconds で −60dB）。 */
  private reverbImpulse(seconds: number): AudioBuffer {
    const ir = this.ctx.createBuffer(2, Math.ceil(this.ctx.sampleRate * seconds), this.ctx.sampleRate);
    for (let ch = 0; ch < ir.numberOfChannels; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 10 ** ((-3 * i) / d.length);
    }
    return ir;
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  /** 自分の声で収録済みの id（あれば、合成音声より優先して鳴らす） */
  private recorded: ReadonlySet<string> = new Set();

  setRecorded(ids: ReadonlySet<string>): void {
    this.recorded = ids;
  }

  async load(id: string): Promise<void> {
    if (this.buffers.has(id)) return;
    const url = this.recorded.has(id) ? `/rec/${id}.wav` : `/voices/${id}.wav`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`音声を読めない：${id}（${res.status}）。${this.recorded.has(id) ? "収録を確かめる" : "bun run voices で作る"}`);
    this.buffers.set(id, await this.ctx.decodeAudioData(await res.arrayBuffer()));
  }

  /** 声を鳴らして、終わる（または飛ばされる）まで待つ。at は左右の位置（−1〜1）。省くと中央（コメントは毎回ずらす）。 */
  play(role: Role, id: string, at?: number): Promise<void> {
    const buf = this.buffers.get(id);
    if (!buf) throw new Error(`読み込んでいない音声：${id}`);
    const bus = this.buses.get(role);
    if (!bus) throw new Error(`知らない役：${role}`);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = at ?? (role === "C" ? (Math.random() - 0.5) * 0.9 : 0);
    src.connect(pan).connect(bus);
    const { promise, resolve } = Promise.withResolvers<void>();
    src.onended = () => {
      if (this.current === src) this.current = null;
      this.speaking = Math.max(0, this.speaking - 1);
      this.applyAmbience();
      resolve();
    };
    this.current = src;
    this.speaking++;
    this.applyAmbience();
    src.start();
    return promise;
  }

  /** 流れている声を、飛ばす。 */
  skip(): void {
    this.current?.stop();
  }

  setAmbience(a: Ambience): void {
    this.ambLevel = a.gain;
    this.ambFilter.frequency.setTargetAtTime(a.freq, this.ctx.currentTime, 0.8);
    this.applyAmbience();
  }

  private applyAmbience(): void {
    // 声が鳴る間は、環境音を下げる（ダッキング）
    const target = this.ambLevel * (this.speaking > 0 ? 0.45 : 1);
    this.ambGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
  }

  /** 選択を受け付ける合図の短い音（小さく）。 */
  chime(): void {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.value = 880;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.5);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.55);
  }

  /** 声が聞こえた合図（発声が終わった瞬間。結果を待たずに鳴らす。F4）／聞き取れなかった合図（低く短く）。 */
  tick(kind: "heard" | "rejected"): void {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.value = kind === "heard" ? 1320 : 330;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** 全体の音量（0〜1 の利得）。大きな音を出さないため、上限は 0.8（N5）。 */
  setVolume(gain: number): void {
    this.master.gain.setTargetAtTime(Math.min(0.8, Math.max(0, gain)), this.ctx.currentTime, 0.05);
  }

  /** ヘッドホンの左右を確かめる短い音。side：-1 が左、1 が右。 */
  sideTone(side: -1 | 1, delaySec = 0): void {
    const t = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const pan = this.ctx.createStereoPanner();
    osc.frequency.value = 660;
    pan.pan.value = side;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.55);
    osc.connect(g).connect(pan).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.6);
  }

  get sampleRate(): number {
    return this.ctx.sampleRate;
  }

  get fftSize(): number {
    return this.viz.fftSize;
  }

  /** いま鳴っている声のスペクトル（0〜255）を、out へ。長さは fftSize / 2。 */
  spectrum(out: Uint8Array<ArrayBuffer>): void {
    this.viz.getByteFrequencyData(out);
  }
}
