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

/** 鳴らし続ける音の 1 層。`db` は、素材の音量からの増減。 */
export interface Layer {
  id: string;
  db: number;
}

/** 一度だけ鳴らす音。`at` 秒後に始め、`seconds` があれば、その長さで消え入る。 */
export interface OneShot extends Layer {
  at: number;
  seconds: number | null;
}

/** 曲。`muffle` は低域通過の周波数（Hz）、`rate` は再生の速さ、`wobble` は音の高さを揺らす幅（セント）。 */
export interface Track extends Layer {
  loop: boolean;
  muffle: number | null;
  rate: number;
  wobble: number;
}

/** 曲を替える・止める。`cut` はぴたりと、`tape` はテープが止まるように下がって消える。 */
export type TrackChange = { play: Track } | { stop: "fade" | "cut" | "tape" };

export interface Mixer<Bus extends string> {
  readonly context: AudioContext;
  resume(): Promise<void>;
  /** 読み込み済みなら何もしない。HTTP の失敗は例外。 */
  load(id: string, url: string): Promise<void>;
  /** 声を鳴らして、終わる（または飛ばされる）まで待つ。pan は左右の位置（−1〜1）。省くと経路の設定に従う。読み込んでいない id は例外。 */
  play(bus: Bus, id: string, pan?: number): Promise<void>;
  /** 流れている声を、飛ばす。 */
  skip(): void;
  /** 鳴らし続ける音を、この組に入れ替える。続く層は音量だけを変え、ほかは溶かして入れ替える。空なら、消える。 */
  setAmbience(layers: readonly Layer[]): void;
  /** 曲は 1 本ずつ。替えるときは、前の曲を溶かして消す。同じ曲（音量のほか）は、続けて流す。読み込んでいない id は例外。 */
  setMusic(change: TrackChange): void;
  /** 物語の終わり。繰り返す曲は消し、一度だけの曲は最後まで流す。 */
  finishMusic(): void;
  /** 声の窓が開いている間は、曲を下げる。 */
  setListening(on: boolean): void;
  /** 効果音を鳴らし、すべて鳴り終わるか、`signal` で止まるまで待つ。読み込んでいない id は例外。 */
  cue(sounds: readonly OneShot[], signal?: AbortSignal): Promise<void>;
  /** 選択を受け付ける合図の短い音（小さく）。 */
  chime(): void;
  /** 声が聞こえた合図（発声が終わった瞬間。結果を待たずに鳴らす。F4）／聞き取れなかった合図（低く短く）／場面を飛ばした合図（早送りの音）／飛ばせない合図（低い 2 度のブザー）。 */
  tick(kind: "heard" | "rejected" | "skip" | "blocked"): void;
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

/** 鳴らし続ける音を入れ替えるときの、溶かす時間の定数（秒）。止めるまで、その数倍を待つ。 */
const AMBIENCE_FADE = 0.5;
/** 効果音を途中で切るとき・止めるときの、消え入る秒。 */
const CUE_FADE = 0.3;
const CUE_STOP = 0.04;
/** 曲を入れ替えるとき・ぴたりと止めるときの、溶かす時間の定数（秒）と、テープが止まるまでの秒。 */
const MUSIC_FADE = 0.5;
const MUSIC_CUT = 0.02;
const TAPE_STOP = 1.4;
/** 場面を飛ばした合図（早送りの音）の長さと大きさ */
const SKIP_SECONDS = 0.4;
const SKIP_PEAK = 0.35;
/** 調子外れの揺れの速さ（Hz） */
const WOBBLE_HZ = 0.7;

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

  // 鳴らし続ける音（環境音・心拍など）は、まとめて 1 つの経路へ
  const bed = ctx.createGain();
  bed.connect(master);
  const layers = new Map<string, { source: AudioBufferSourceNode; gain: GainNode }>();

  const buffers = new Map<string, AudioBuffer>();
  let current: AudioBufferSourceNode | null = null;
  let speaking = 0;

  // 曲の経路。いま流れている 1 本を持つ
  const score = ctx.createGain();
  score.connect(master);
  let track: {
    key: string;
    loop: boolean;
    source: AudioBufferSourceNode;
    gain: GainNode;
    lfo: OscillatorNode | null;
  } | null = null;
  let listening = false;

  // 声が鳴る間は、環境音と曲を下げる（ダッキング）。声の窓の間は、曲をさらに下げる
  const duck = () => {
    bed.gain.setTargetAtTime(speaking > 0 ? 0.45 : 1, ctx.currentTime, 0.4);
    score.gain.setTargetAtTime(speaking > 0 ? 0.5 : listening ? 0.35 : 1, ctx.currentTime, 0.4);
  };

  const loaded = (id: string): AudioBuffer => {
    const buf = buffers.get(id);
    if (!buf) throw new Error(`読み込んでいない音声：${id}`);
    return buf;
  };

  /** バッファを、自分の音量を持つ音源にする */
  const sourceOf = (buffer: AudioBuffer, volume: number, to: AudioNode) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(to);
    return { source, gain };
  };

  /** 立ち上がって指数で消える、短い合図の音 */
  const tone = (
    freq: number,
    at: number,
    {
      peak,
      attack,
      decay,
      stop,
      wave = "sine",
    }: { peak: number; attack: number; decay: number; stop: number; wave?: OscillatorType },
    to: AudioNode = master,
  ) => {
    const osc = ctx.createOscillator();
    osc.type = wave;
    const g = ctx.createGain();
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0005, at + decay);
    osc.connect(g).connect(to);
    osc.start(at);
    osc.stop(at + stop);
  };

  // 早送りの音：雑音を、低い方から高い方へ、こすり上げる
  const whirr = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * SKIP_SECONDS), ctx.sampleRate);
  for (let i = 0, d = whirr.getChannelData(0); i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const whoosh = () => {
    const at = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = whirr;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 2;
    band.frequency.setValueAtTime(500, at);
    band.frequency.exponentialRampToValueAtTime(5000, at + SKIP_SECONDS);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(SKIP_PEAK, at + SKIP_SECONDS * 0.4);
    gain.gain.linearRampToValueAtTime(0, at + SKIP_SECONDS);
    source.connect(band).connect(gain).connect(master);
    source.start(at);
  };

  const stopMusic = (how: "fade" | "cut" | "tape") => {
    if (!track) return;
    const { source, gain, lfo } = track;
    track = null;
    const now = ctx.currentTime;
    let end: number;
    if (how === "tape") {
      const volume = gain.gain.value;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.linearRampToValueAtTime(0, now + TAPE_STOP);
      source.playbackRate.setValueAtTime(source.playbackRate.value, now);
      source.playbackRate.linearRampToValueAtTime(0.05, now + TAPE_STOP);
      end = now + TAPE_STOP;
    } else {
      const fade = how === "cut" ? MUSIC_CUT : MUSIC_FADE;
      gain.gain.setTargetAtTime(0, now, fade);
      end = now + fade * 6;
    }
    source.stop(end);
    lfo?.stop(end);
  };

  const startMusic = ({ id, db: level, loop, muffle, rate, wobble }: Track) => {
    const key = [id, loop, muffle, rate, wobble].join();
    const volume = db(level);
    if (track?.key === key) {
      track.gain.gain.setTargetAtTime(volume, ctx.currentTime, MUSIC_FADE);
      return;
    }
    const buffer = loaded(id);
    stopMusic("fade");
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    let head: AudioNode = source;
    if (muffle !== null) {
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = muffle;
      head = source.connect(lowpass);
    }
    head.connect(gain).connect(score);
    let lfo: OscillatorNode | null = null;
    if (wobble > 0) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = WOBBLE_HZ;
      const depth = ctx.createGain();
      depth.gain.value = wobble;
      lfo.connect(depth).connect(source.detune);
      lfo.start();
    }
    source.onended = () => {
      if (track?.source !== source) return;
      track = null;
      lfo?.stop();
    };
    source.start();
    // 繰り返す曲は溶かして入れる。一度だけの曲は、頭を欠かさない
    gain.gain.setTargetAtTime(volume, ctx.currentTime, loop ? MUSIC_FADE : 0.05);
    track = { key, loop, source, gain, lfo };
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
      const buf = loaded(id);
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
        duck();
        resolve();
      };
      current = src;
      speaking++;
      duck();
      src.start();
      return promise;
    },

    skip() {
      current?.stop();
    },

    setAmbience(next) {
      // 先にすべての音を確かめてから、入れ替える（途中で失敗して、半端な組にしない）
      const wanted = new Map(next.map((l) => [l.id, { buffer: loaded(l.id), volume: db(l.db) }]));
      const now = ctx.currentTime;
      for (const [id, layer] of layers) {
        if (wanted.has(id)) continue;
        layer.gain.gain.setTargetAtTime(0, now, AMBIENCE_FADE);
        layer.source.stop(now + AMBIENCE_FADE * 6);
        layers.delete(id);
      }
      for (const [id, { buffer, volume }] of wanted) {
        let layer = layers.get(id);
        if (!layer) {
          layer = sourceOf(buffer, 0, bed);
          layer.source.loop = true;
          layer.source.start();
          layers.set(id, layer);
        }
        layer.gain.gain.setTargetAtTime(volume, now, AMBIENCE_FADE);
      }
    },

    setMusic(change) {
      if ("play" in change) startMusic(change.play);
      else stopMusic(change.stop);
    },

    finishMusic() {
      if (track?.loop) stopMusic("fade");
    },

    setListening(on) {
      listening = on;
      duck();
    },

    async cue(sounds, signal) {
      if (signal?.aborted) return;
      const now = ctx.currentTime;
      const voices = sounds.map((s) => {
        const buffer = loaded(s.id);
        const volume = db(s.db);
        const { source, gain } = sourceOf(buffer, volume, master);
        const { promise, resolve } = Promise.withResolvers<void>();
        source.onended = () => resolve();
        const start = now + s.at;
        source.start(start);
        if (s.seconds !== null && s.seconds < buffer.duration) {
          const end = start + s.seconds;
          gain.gain.setValueAtTime(volume, Math.max(start, end - CUE_FADE));
          gain.gain.linearRampToValueAtTime(0, end);
          source.stop(end);
        }
        return { source, gain, ended: promise };
      });
      const halt = () => {
        const at = ctx.currentTime;
        for (const { source, gain } of voices) {
          gain.gain.cancelScheduledValues(at);
          gain.gain.setTargetAtTime(0, at, CUE_STOP / 4);
          source.stop(at + CUE_STOP);
        }
      };
      signal?.addEventListener("abort", halt, { once: true });
      await Promise.all(voices.map((v) => v.ended));
      signal?.removeEventListener("abort", halt);
    },

    chime() {
      tone(880, ctx.currentTime, { peak: 0.12, attack: 0.02, decay: 0.5, stop: 0.55 });
    },

    tick(kind) {
      if (kind === "skip") {
        whoosh();
        return;
      }
      if (kind === "blocked") {
        const buzz = { peak: 0.2, attack: 0.01, decay: 0.1, stop: 0.12, wave: "triangle" } as const;
        tone(196, ctx.currentTime, buzz);
        tone(196, ctx.currentTime + 0.14, buzz);
        return;
      }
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
