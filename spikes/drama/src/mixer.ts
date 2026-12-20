import type { Role } from "./roles";
import type { Ambience } from "./story";
import { type Cue, type DuckWindow, duckWindows } from "./timeline";

/** 決定的な乱数（mulberry32）。同じ種で、同じ並び。 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MixerAssets {
  clips: ReadonlyMap<string, AudioBuffer>;
  /** 部屋の反響（2ch）。`packages/acoustics` の叩き音の IR */
  ir: AudioBuffer;
}

export interface MixerOptions {
  ambience: boolean;
  /** 鳴らす役。null なら全部（ダッキングは、鳴らさない役の台詞でも、同じに掛かる） */
  roles: ReadonlySet<Role> | null;
  /** すべての台詞を、この役の経路に通す（同じ音声で、経路だけを比べるため） */
  forceRole: Role | null;
  sfx: boolean;
  /** 声の間、環境音を下げる（測定で、下げない場合と比べる） */
  duck: boolean;
  /** 無線のノイズの強さ（電波 1.0 でも、この 0.4 倍が乗る） */
  radioNoise: number;
  seed: number;
}

export const defaultMixerOptions: MixerOptions = {
  ambience: true,
  roles: null,
  forceRole: null,
  sfx: true,
  duck: true,
  radioNoise: 0.22,
  seed: 1,
};

interface AmbPreset {
  drone: number;
  flow: number;
  wind: number;
  /** 1 秒あたりの水滴 */
  drips: number;
}

const AMB: Record<Ambience, AmbPreset> = {
  cave: { drone: 0.45, flow: 0, wind: 0.1, drips: 0.35 },
  water: { drone: 0.3, flow: 0.22, wind: 0, drips: 0.12 },
  wind: { drone: 0.25, flow: 0, wind: 0.5, drips: 0.15 },
  hall: { drone: 0.55, flow: 0, wind: 0.15, drips: 0.25 },
};

const AMB_FILTER_OPEN = 18000;
const AMB_FILTER_MUFFLED = 700;

/** システム音声の、合図の音が鳴りおわるまで（秒）。声は、その後に始まる */
const SYSTEM_EARCON_S = 0.3;

const dbToGain = (db: number): number => 10 ** (db / 20);

export class Mixer {
  private readonly ctx: BaseAudioContext;
  private readonly assets: MixerAssets;
  private readonly opts: MixerOptions;
  private readonly rand: () => number;
  private readonly voiceBus: GainNode;
  private readonly sfxBus: GainNode;
  private readonly ambBus: GainNode;
  private readonly ambFilter: BiquadFilterNode;
  private readonly ambGain: GainNode;
  private readonly convVoice: ConvolverNode;
  private readonly convAmb: ConvolverNode;
  private readonly noise: AudioBuffer;
  private readonly layers: { drone: GainNode; flow: GainNode; wind: GainNode } | null = null;
  private readonly ambEvents: { t: number; amb: Ambience }[] = [{ t: -1, amb: "cave" }];

  constructor(ctx: BaseAudioContext, assets: MixerAssets, opts: MixerOptions) {
    this.ctx = ctx;
    this.assets = assets;
    this.opts = opts;
    this.rand = rng(opts.seed);

    // 出力：コンプレッサ（リミッター代わり）→ マスターゲイン
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 8;
    comp.ratio.value = 10;
    comp.attack.value = 0.003;
    comp.release.value = 0.15;
    const master = ctx.createGain();
    master.gain.value = 0.95;
    comp.connect(master).connect(ctx.destination);

    this.voiceBus = ctx.createGain();
    this.voiceBus.connect(comp);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(comp);

    this.ambBus = ctx.createGain();
    this.ambFilter = ctx.createBiquadFilter();
    this.ambFilter.type = "lowpass";
    this.ambFilter.frequency.value = AMB_FILTER_OPEN;
    this.ambGain = ctx.createGain();
    this.ambBus.connect(this.ambFilter).connect(this.ambGain).connect(comp);

    this.convVoice = ctx.createConvolver();
    this.convVoice.buffer = assets.ir;
    const voiceReturn = ctx.createGain();
    voiceReturn.gain.value = 0.7;
    this.convVoice.connect(voiceReturn).connect(this.voiceBus);

    this.convAmb = ctx.createConvolver();
    this.convAmb.buffer = assets.ir;
    const ambReturn = ctx.createGain();
    ambReturn.gain.value = 0.8;
    this.convAmb.connect(ambReturn).connect(this.ambBus);

    // 共有のノイズ（決定的）
    const n = ctx.sampleRate * 4;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    const nr = rng(opts.seed * 7919 + 13);
    for (let i = 0; i < n; i++) nd[i] = nr() * 2 - 1;

    if (opts.ambience) this.layers = this.buildLayers();
  }

  private loopNoise(): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.start(0, this.rand() * 3);
    return s;
  }

  private buildLayers(): { drone: GainNode; flow: GainNode; wind: GainNode } {
    const c = this.ctx;
    const mk = (type: BiquadFilterType, freq: number, q: number) => {
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      this.loopNoise().connect(f).connect(g).connect(this.ambBus);
      return { f, g };
    };
    const drone = mk("lowpass", 160, 0.7);
    const flow = mk("bandpass", 900, 0.5);
    const wind = mk("bandpass", 450, 1.2);
    // 風の帯域を、ゆっくり揺らす
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.12;
    const lfoGain = c.createGain();
    lfoGain.gain.value = 150;
    lfo.connect(lfoGain).connect(wind.f.frequency);
    lfo.start(0);
    const start = AMB.cave;
    drone.g.gain.value = start.drone;
    flow.g.gain.value = start.flow;
    wind.g.gain.value = start.wind;
    return { drone: drone.g, flow: flow.g, wind: wind.g };
  }

  private setAmb(amb: Ambience, t: number): void {
    this.ambEvents.push({ t, amb });
    if (!this.layers) return;
    const p = AMB[amb];
    this.layers.drone.gain.setTargetAtTime(p.drone, t, 1.0);
    this.layers.flow.gain.setTargetAtTime(p.flow, t, 1.0);
    this.layers.wind.gain.setTargetAtTime(p.wind, t, 1.0);
  }

  private ambAt(t: number): Ambience {
    let cur: Ambience = "cave";
    for (const e of this.ambEvents) if (e.t <= t) cur = e.amb;
    return cur;
  }

  /** 台詞を、時間軸に置く（音声・環境音の切り替え・ダッキング・効果音）。時刻は、コンテキストの時間。 */
  schedule(cues: readonly Cue[]): void {
    const { opts } = this;
    for (const c of cues) {
      if (c.amb) this.setAmb(c.amb, c.start);
    }
    if (opts.ambience && opts.duck) for (const w of duckWindows(cues)) this.applyDuck(w);
    for (const c of cues) {
      if (opts.roles === null || opts.roles.has(c.role)) this.voice(c);
      if (opts.sfx && c.sfx) this.sfx(c.sfx, c.start);
    }
  }

  private applyDuck(w: DuckWindow): void {
    this.ambGain.gain.setTargetAtTime(dbToGain(w.db), w.start, 0.05);
    this.ambGain.gain.setTargetAtTime(1, w.end, 0.4);
    if (w.muffle) {
      this.ambFilter.frequency.setTargetAtTime(AMB_FILTER_MUFFLED, w.start, 0.08);
      this.ambFilter.frequency.setTargetAtTime(AMB_FILTER_OPEN, w.end, 0.3);
    }
  }

  /**
   * システム音声（案内）を鳴らす：物語の役とは別の経路。正面・乾いている（反響なし）・合図の音（2 音）で始まる。
   * 音声は、実行時に作った `AudioBuffer`（サンプルレートは問わない）。環境音を下げる。返す値は、終わる時刻（コンテキストの時間）。
   */
  system(buf: AudioBuffer, start: number): number {
    const ctx = this.ctx;
    const voiceStart = start + SYSTEM_EARCON_S;
    const end = voiceStart + buf.duration;
    if (this.opts.ambience && this.opts.duck) this.applyDuck({ start: start - 0.05, end: end + 0.35, db: -12, muffle: false });
    for (const [f, dt] of [[523, 0], [392, 0.1]] as const) this.blip(start + dt, f);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.95;
    src.connect(g).connect(this.voiceBus);
    src.start(voiceStart);
    return end;
  }

  private voice(c: Cue): void {
    const buf = this.assets.clips.get(c.clip);
    if (!buf) throw new Error(`音声がない：${c.clip}「${c.text}」`);
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const role = this.opts.forceRole ?? c.role;
    switch (role) {
      case "narrator": {
        const presence = ctx.createBiquadFilter();
        presence.type = "peaking";
        presence.frequency.value = 3000;
        presence.gain.value = 2;
        src.connect(presence).connect(this.voiceBus);
        break;
      }
      case "inner": {
        // 頭の中：正面・近い・反響なし。わずかな重なり（ダブリング）で、内側から鳴る厚みを出す
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 150;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 6500;
        const g = ctx.createGain();
        g.gain.value = 0.8;
        src.connect(hp).connect(lp).connect(g).connect(this.voiceBus);
        const d = ctx.createDelay(0.05);
        d.delayTime.value = 0.017;
        const dg = ctx.createGain();
        dg.gain.value = 0.3;
        lp.connect(d).connect(dg).connect(this.voiceBus);
        break;
      }
      case "radio":
        this.radio(src, c);
        break;
      case "choice": {
        // 選択肢の声：心の声と同じ声を、左右に置く（近い・乾いている）。左が 1 つ目、右が最後
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 150;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 6500;
        const p = ctx.createPanner();
        p.panningModel = "HRTF";
        p.distanceModel = "inverse";
        p.refDistance = 1.2;
        const az = (c.pos * Math.PI) / 180;
        p.positionX.value = Math.sin(az) * 1.2;
        p.positionY.value = 0;
        p.positionZ.value = -Math.cos(az) * 1.2;
        const g = ctx.createGain();
        g.gain.value = 0.9;
        src.connect(hp).connect(lp).connect(p).connect(g).connect(this.voiceBus);
        break;
      }
      case "stranger": {
        // 部屋の中の誰か：方向があり（HRTF）、部屋の反響が乗る
        const p = ctx.createPanner();
        p.panningModel = "HRTF";
        p.distanceModel = "inverse";
        p.refDistance = 3;
        const az = (c.pos * Math.PI) / 180;
        p.positionX.value = Math.sin(az) * 3;
        p.positionY.value = 0;
        p.positionZ.value = -Math.cos(az) * 3;
        const g = ctx.createGain();
        g.gain.value = 0.9;
        const send = ctx.createGain();
        send.gain.value = 0.6;
        src.connect(p);
        p.connect(g).connect(this.voiceBus);
        p.connect(send).connect(this.convVoice);
        break;
      }
    }
    src.start(c.start);
  }

  /** 無線：帯域制限（350〜3000Hz・4 次）・歪み・ノイズ・開閉の「ザッ」・電波が弱いと途切れる */
  private radio(src: AudioBufferSourceNode, c: Cue): void {
    const ctx = this.ctx;
    // 4 次（2 次を 2 段）で、帯域を絞る：350Hz〜3000Hz。電話・無線らしい、細い声にする
    const bandLimit = (type: BiquadFilterType, freq: number): BiquadFilterNode => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = 0.7;
      return f;
    };
    const hp1 = bandLimit("highpass", 350);
    const hp2 = bandLimit("highpass", 350);
    const lp1 = bandLimit("lowpass", 3000);
    const lp2 = bandLimit("lowpass", 3000);
    const shaper = ctx.createWaveShaper();
    const k = 2.5;
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    shaper.curve = curve;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(hp1).connect(hp2).connect(lp1).connect(lp2).connect(shaper).connect(g).connect(this.voiceBus);

    const end = c.start + c.dur;
    // 電波が弱いと、声が途切れる（決定的な乱数）
    if (c.sig < 0.5) {
      const p = (0.5 - c.sig) * 1.6;
      const r = rng(this.opts.seed * 104729 + c.index);
      for (let t = c.start + 0.3; t < end - 0.1; t += 0.14) {
        if (r() < p) {
          g.gain.setValueAtTime(0, t);
          g.gain.setValueAtTime(0.9, t + 0.06 + r() * 0.1);
        }
      }
    }

    const level = this.opts.radioNoise * (1.4 - c.sig);
    const nbp = ctx.createBiquadFilter();
    nbp.type = "bandpass";
    nbp.frequency.value = 1800;
    nbp.Q.value = 0.4;
    const ng = ctx.createGain();
    ng.gain.value = 0;
    const ns = ctx.createBufferSource();
    ns.buffer = this.noise;
    ns.loop = true;
    ns.connect(nbp).connect(ng).connect(this.voiceBus);
    ns.start(Math.max(0, c.start - 0.15), this.rand() * 3);
    ns.stop(end + 0.5);
    ng.gain.setValueAtTime(level * 3, Math.max(0, c.start - 0.12)); // 開く「ザッ」
    ng.gain.setTargetAtTime(level, Math.max(0, c.start - 0.08), 0.03);
    ng.gain.setValueAtTime(level * 3, end); // 閉じる「ザッ」
    ng.gain.setTargetAtTime(0, end + 0.02, 0.05);
  }

  private burst(t: number, dur: number, filter: BiquadFilterNode, peak: number, bus: AudioNode): GainNode {
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.start(t, this.rand() * 3, dur + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(filter).connect(g).connect(bus);
    return g;
  }

  private sfx(kind: "rumble" | "splash" | "steps", t: number): void {
    const ctx = this.ctx;
    const send = ctx.createGain();
    send.gain.value = 0.5;
    send.connect(this.convAmb);
    if (kind === "rumble") {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 90;
      const g = this.burst(t, 2.6, f, 6, this.sfxBus);
      g.connect(send);
    } else if (kind === "splash") {
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 1;
      f.frequency.setValueAtTime(500, t);
      f.frequency.exponentialRampToValueAtTime(3000, t + 0.5);
      const g = this.burst(t, 0.9, f, 1.4, this.sfxBus);
      g.connect(send);
    } else {
      for (let i = 0; i < 4; i++) {
        const tt = t + i * 0.5 + (this.rand() - 0.5) * 0.04;
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(120, tt);
        o.frequency.exponentialRampToValueAtTime(50, tt + 0.09);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, tt);
        g.gain.linearRampToValueAtTime(0.5, tt + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, tt + 0.16);
        o.connect(g);
        g.connect(this.sfxBus);
        g.connect(send);
        o.start(tt);
        o.stop(tt + 0.2);
      }
    }
  }

  /** 環境音の水滴（ポアソン過程。決定的）。区間 [from, to] を埋める。 */
  scheduleDrips(from: number, to: number): void {
    if (!this.opts.ambience) return;
    const ctx = this.ctx;
    let t = from;
    for (;;) {
      const rate = AMB[this.ambAt(t)].drips;
      t += -Math.log(1 - this.rand()) / Math.max(rate, 0.01);
      if (t >= to) break;
      const o = ctx.createOscillator();
      const f0 = 700 + this.rand() * 1500;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.7, t + 0.09);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.1, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      const dry = ctx.createGain();
      dry.gain.value = 0.4;
      o.connect(g);
      g.connect(dry).connect(this.ambBus);
      g.connect(this.convAmb);
      o.start(t);
      o.stop(t + 0.12);
    }
  }

  /** 短い 1 音（声を聞き取った確認音・聞き取れなかった合図）。 */
  blip(t: number, freq: number): void {
    const o = this.ctx.createOscillator();
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.2);
  }

  /** 声の窓が開く合図（デモ用）。 */
  chime(t: number): void {
    const ctx = this.ctx;
    for (const [f, dt] of [
      [880, 0],
      [1320, 0.12],
    ] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + dt);
      g.gain.linearRampToValueAtTime(0.12, t + dt + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dt + 0.45);
      o.connect(g).connect(this.sfxBus);
      o.start(t + dt);
      o.stop(t + dt + 0.5);
    }
  }
}
