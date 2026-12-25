import { clampVolume, DEFAULT_VOLUME } from "./volume";

/** 経路（バス）ごとの聞こえ方。 */
export interface Route {
  gainDb: number;
  /** こもらせる（心の声） */
  muffled?: boolean;
  /** 少しだけ響かせる（左右の定位は、響きにも残る） */
  reverb?: boolean;
  /** 鳴らすたびに、左右の位置をずらす */
  scatter?: boolean;
}

/** 場面ごとの環境音（ノイズの帯域と音量）。 */
export interface Ambience {
  freq: number;
  gain: number;
}

export interface Mixer<Bus extends string> {
  readonly context: AudioContext;
  resume(): Promise<void>;
  /** 読み込み済みなら何もしない。HTTP の失敗は例外。 */
  load(id: string, url: string): Promise<void>;
  /** 声を鳴らして、終わる（または飛ばされる）まで待つ。pan は左右の位置（−1〜1）。省くと経路の設定に従う。読み込んでいない id は例外。 */
  play(bus: Bus, id: string, pan?: number): Promise<void>;
  /** 流れている声を、飛ばす。 */
  skip(): void;
  setAmbience(a: Ambience): void;
  /** 選択を受け付ける合図の短い音（小さく）。 */
  chime(): void;
  /** 声が聞こえた合図（発声が終わった瞬間。結果を待たずに鳴らす。F4）／聞き取れなかった合図（低く短く）。 */
  tick(kind: "heard" | "rejected"): void;
  /** 全体の音量（利得）。上限は 0.8（N5）。 */
  setVolume(gain: number): void;
  /** ヘッドホンの左右を確かめる短い音。side は -1 が左、1 が右。 */
  sideTone(side: -1 | 1, delaySec?: number): void;
  readonly sampleRate: number;
  readonly fftSize: number;
  /** いま鳴っている声のスペクトル（0〜255）を、out へ。長さは fftSize / 2。 */
  spectrum(out: Uint8Array<ArrayBuffer>): void;
}

const db = (x: number) => 10 ** (x / 20);

/** 残響の長さと、直接音に対する混ぜ具合。 */
const REVERB_SECONDS = 1.4;
const REVERB_WET = 0.28;

/** 残響のインパルス応答：左右で別の雑音を、指数で減衰させる（seconds で −60dB）。 */
function reverbImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const ir = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let ch = 0; ch < ir.numberOfChannels; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 10 ** ((-3 * i) / d.length);
  }
  return ir;
}

/** 開始の操作（クリック・キー）のあとに呼ぶ（AudioContext を作るため）。 */
export function createMixer<Bus extends string>(routes: Record<Bus, Route>): Mixer<Bus> {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = DEFAULT_VOLUME;
  // 出力にリミッター（N5）
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  master.connect(limiter).connect(ctx.destination);

  /** 全ての声（環境音・合図を除く）のスペクトル。輪の動きに使う */
  const viz = ctx.createAnalyser();
  viz.fftSize = 2048;
  viz.smoothingTimeConstant = 0.4;
  viz.minDecibels = -85;
  viz.maxDecibels = -25;

  const buses = new Map<Bus, { input: GainNode; scatter: boolean }>();
  for (const [name, r] of Object.entries(routes) as [Bus, Route][]) {
    const input = ctx.createGain();
    input.gain.value = db(r.gainDb);
    let out: AudioNode = input;
    if (r.muffled) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2400;
      out = input.connect(lp);
    }
    out.connect(master);
    if (r.reverb) {
      const reverb = ctx.createConvolver();
      reverb.buffer = reverbImpulse(ctx, REVERB_SECONDS);
      const wet = ctx.createGain();
      wet.gain.value = REVERB_WET;
      out.connect(reverb).connect(wet).connect(master);
    }
    input.connect(viz); // こもらせる前の音を、解析へ（出力にはつながない）
    buses.set(name, { input, scatter: r.scatter ?? false });
  }

  // 環境音：白色ノイズを、帯域で削る
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noiseSource = ctx.createBufferSource();
  noiseSource.buffer = noise;
  noiseSource.loop = true;
  const ambFilter = ctx.createBiquadFilter();
  ambFilter.type = "lowpass";
  ambFilter.frequency.value = 500;
  const ambGain = ctx.createGain();
  ambGain.gain.value = 0;
  noiseSource.connect(ambFilter).connect(ambGain).connect(master);
  noiseSource.start();

  const buffers = new Map<string, AudioBuffer>();
  let current: AudioBufferSourceNode | null = null;
  let ambLevel = 0.03;
  let speaking = 0;

  // 声が鳴る間は、環境音を下げる（ダッキング）
  const applyAmbience = () => {
    ambGain.gain.setTargetAtTime(ambLevel * (speaking > 0 ? 0.45 : 1), ctx.currentTime, 0.4);
  };

  /** 立ち上がって指数で消える、短い合図の音 */
  const tone = (
    freq: number,
    at: number,
    { peak, attack, decay, stop }: { peak: number; attack: number; decay: number; stop: number },
    to: AudioNode = master,
  ) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0005, at + decay);
    osc.connect(g).connect(to);
    osc.start(at);
    osc.stop(at + stop);
  };

  return {
    context: ctx,
    sampleRate: ctx.sampleRate,
    fftSize: viz.fftSize,

    async resume() {
      if (ctx.state !== "running") await ctx.resume();
    },

    async load(id, url) {
      if (buffers.has(id)) return;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`音声を読めない：${id}（${res.status}：${url}）`);
      buffers.set(id, await ctx.decodeAudioData(await res.arrayBuffer()));
    },

    play(bus, id, pan) {
      const buf = buffers.get(id);
      if (!buf) throw new Error(`読み込んでいない音声：${id}`);
      const route = buses.get(bus);
      if (!route) throw new Error(`知らない経路：${bus}`);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan ?? (route.scatter ? (Math.random() - 0.5) * 0.9 : 0);
      src.connect(panner).connect(route.input);
      const { promise, resolve } = Promise.withResolvers<void>();
      src.onended = () => {
        if (current === src) current = null;
        speaking = Math.max(0, speaking - 1);
        applyAmbience();
        resolve();
      };
      current = src;
      speaking++;
      applyAmbience();
      src.start();
      return promise;
    },

    skip() {
      current?.stop();
    },

    setAmbience(a) {
      ambLevel = a.gain;
      ambFilter.frequency.setTargetAtTime(a.freq, ctx.currentTime, 0.8);
      applyAmbience();
    },

    chime() {
      tone(880, ctx.currentTime, { peak: 0.12, attack: 0.02, decay: 0.5, stop: 0.55 });
    },

    tick(kind) {
      tone(kind === "heard" ? 1320 : 330, ctx.currentTime, { peak: 0.07, attack: 0.01, decay: 0.16, stop: 0.2 });
    },

    setVolume(gain) {
      master.gain.setTargetAtTime(clampVolume(gain), ctx.currentTime, 0.05);
    },

    sideTone(side, delaySec = 0) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = side;
      panner.connect(master);
      tone(660, ctx.currentTime + delaySec, { peak: 0.14, attack: 0.03, decay: 0.55, stop: 0.6 }, panner);
    },

    spectrum(out) {
      viz.getByteFrequencyData(out);
    },
  };
}
