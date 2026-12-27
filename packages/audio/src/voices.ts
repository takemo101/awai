import type { Samples } from "./samples";
import { dbToGain } from "./volume";

/** 経路（バス）ごとの聞こえ方。 */
export interface Route {
  gainDb: number;
  /** こもらせる（心の声） */
  muffled?: boolean;
  /** 少しだけ響かせる（左右の定位は、響きにも残る） */
  reverb?: boolean;
  /** 鳴らすたびに、左右の位置をずらす */
  scatter?: boolean;
  /** 端末の通知の読み上げらしくする：小さなスピーカーのような帯域にして、頭に短い通知音を付ける（コメント） */
  notice?: boolean;
}

/** 通知の読み上げの帯域（Hz）と、通知音の高さ（Hz）・大きさ・声を始めるまでの間（秒） */
const NOTICE_BAND = { low: 450, high: 3400 } as const;
const BLIP = { freq: 1760, peak: 0.06, seconds: 0.05, lead: 0.09 } as const;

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

/**
 * 役ごとの経路と、声の再生。
 * `to` は出力段、`tap` は解析（出力にはつながない）。`onSpeaking` は、声の開始と終了のたびに呼ぶ。
 */
export function createVoices<Bus extends string>(
  ctx: AudioContext,
  routes: Record<Bus, Route>,
  samples: Samples,
  to: AudioNode,
  tap: AudioNode,
  onSpeaking: (speaking: boolean) => void,
): { play(bus: Bus, id: string, pan?: number): Promise<void>; skip(): void } {
  const buses = new Map<Bus, { input: GainNode; scatter: boolean; notice: boolean }>();
  // Object.entries はキーの型を string に広げるので、戻す
  for (const [name, r] of Object.entries(routes) as [Bus, Route][]) {
    const input = ctx.createGain();
    input.gain.value = dbToGain(r.gainDb);
    let out: AudioNode = input;
    if (r.muffled) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2400;
      out = input.connect(lp);
    }
    if (r.notice) {
      for (const [type, frequency] of [
        ["highpass", NOTICE_BAND.low],
        ["lowpass", NOTICE_BAND.high],
      ] as const) {
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = frequency;
        out = out.connect(filter);
      }
    }
    out.connect(to);
    if (r.reverb) {
      const reverb = ctx.createConvolver();
      reverb.buffer = reverbImpulse(ctx, REVERB_SECONDS);
      const wet = ctx.createGain();
      wet.gain.value = REVERB_WET;
      out.connect(reverb).connect(wet).connect(to);
    }
    input.connect(tap); // こもらせる前の音を、解析へ（出力にはつながない）
    buses.set(name, { input, scatter: r.scatter ?? false, notice: r.notice ?? false });
  }

  let current: AudioBufferSourceNode | null = null;
  let speaking = 0;

  return {
    play(bus, id, pan) {
      const buf = samples.get(id);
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
        speaking--;
        onSpeaking(speaking > 0);
        resolve();
      };
      current = src;
      speaking++;
      onSpeaking(true);
      let at = ctx.currentTime;
      if (route.notice) {
        const osc = ctx.createOscillator();
        osc.frequency.value = BLIP.freq;
        const envelope = ctx.createGain();
        envelope.gain.setValueAtTime(0, at);
        envelope.gain.linearRampToValueAtTime(BLIP.peak, at + 0.008);
        envelope.gain.exponentialRampToValueAtTime(0.0005, at + BLIP.seconds);
        osc.connect(envelope).connect(panner);
        osc.start(at);
        osc.stop(at + BLIP.seconds);
        at += BLIP.lead;
      }
      src.start(at);
      return promise;
    },

    skip() {
      current?.stop();
    },
  };
}
