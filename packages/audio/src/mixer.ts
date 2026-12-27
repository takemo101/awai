import { createAmbience, type Layer } from "./ambience";
import { type OneShot, playCue } from "./cue";
import { createEarcons } from "./earcons";
import { connectThroughLimiter } from "./limiter";
import { createMusic, type TrackChange } from "./music";
import { createSamples } from "./samples";
import { createVoices, type Route } from "./voices";
import { clampVolume, DEFAULT_VOLUME } from "./volume";

export interface Mixer<Bus extends string> {
  readonly context: AudioContext;
  resume(): Promise<void>;
  /** 読み込み済みなら何もしない。HTTP の失敗は例外。 */
  load(id: string, url: string): Promise<void>;
  loaded(id: string): boolean;
  /** これ以外の素材を手放す。鳴っている音は、鳴り続ける */
  keep(ids: ReadonlySet<string>): void;
  /** 声を鳴らして、終わる（または飛ばされる）まで待つ。pan は左右の位置（−1〜1）。省くと経路の設定に従う。読み込んでいない id は例外。 */
  play(bus: Bus, id: string, pan?: number): Promise<void>;
  /** 流れている声を、飛ばす。 */
  skip(): void;
  /** 案内の声（物語の外の声。合成した波形）を正面で鳴らす。前の案内は止める。鳴っている間は、曲と環境音を下げる */
  announce(data: Float32Array<ArrayBuffer>, sampleRate: number): void;
  /** 案内の声を止める */
  hush(): void;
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

/** 開始の操作（クリック・キー）のあとに呼ぶ（AudioContext を作るため）。 */
export function createMixer<Bus extends string>(routes: Record<Bus, Route>): Mixer<Bus> {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = DEFAULT_VOLUME;
  connectThroughLimiter(ctx, master);

  /** 全ての声（環境音・合図を除く）のスペクトル。球の動きに使う */
  const viz = ctx.createAnalyser();
  viz.fftSize = 2048;
  viz.smoothingTimeConstant = 0.4;
  viz.minDecibels = -85;
  viz.maxDecibels = -25;

  const samples = createSamples(ctx);
  let speaking = false;
  let listening = false;

  let guide: AudioBufferSourceNode | null = null;

  // 声が鳴る間は、環境音と曲を下げる（ダッキング）。声の窓の間は、曲をさらに下げる
  const duck = () => {
    const voiced = speaking || guide !== null;
    bed.gain.setTargetAtTime(voiced ? 0.45 : 1, ctx.currentTime, 0.4);
    score.gain.setTargetAtTime(voiced ? 0.5 : listening ? 0.35 : 1, ctx.currentTime, 0.4);
  };

  const hush = () => {
    if (!guide) return;
    guide.stop();
    guide = null;
    duck();
  };

  const voices = createVoices(ctx, routes, samples, master, viz, (next) => {
    speaking = next;
    duck();
  });
  // 鳴らし続ける音（環境音・心拍など）は、まとめて 1 つの経路へ
  const bed = ctx.createGain();
  bed.connect(master);
  const setAmbience = createAmbience(ctx, samples, bed);
  const score = ctx.createGain();
  score.connect(master);
  const music = createMusic(ctx, samples, score);
  const earcons = createEarcons(ctx, master);

  return {
    context: ctx,
    sampleRate: ctx.sampleRate,
    fftSize: viz.fftSize,

    async resume() {
      if (ctx.state !== "running") await ctx.resume();
    },

    load: samples.load,
    loaded: samples.loaded,
    keep: samples.keep,
    play: voices.play,
    skip: voices.skip,
    hush,

    announce(data, sampleRate) {
      hush();
      const buffer = ctx.createBuffer(1, data.length, sampleRate);
      buffer.copyToChannel(data, 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(master);
      source.connect(viz);
      source.onended = () => {
        if (guide !== source) return;
        guide = null;
        duck();
      };
      guide = source;
      duck();
      source.start();
    },
    setAmbience,
    setMusic: music.change,
    finishMusic: music.finish,

    setListening(on) {
      listening = on;
      duck();
    },

    cue: (sounds, signal) => playCue(ctx, samples, master, sounds, signal),
    chime: earcons.chime,
    tick: earcons.tick,

    setVolume(gain) {
      master.gain.setTargetAtTime(clampVolume(gain), ctx.currentTime, 0.05);
    },

    sideTone: earcons.sideTone,

    spectrum(out) {
      viz.getByteFrequencyData(out);
    },
  };
}
