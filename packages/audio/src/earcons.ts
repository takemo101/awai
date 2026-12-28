/** 素材を使わず、その場で合成する合図の音。 */

/** 場面を飛ばした合図（早送りの音）の長さと大きさ */
const SKIP_SECONDS = 0.4;
const SKIP_PEAK = 0.35;

/** 声が聞こえた／聞き取れなかった／場面を飛ばした／飛ばせない、の合図 */
export type TickKind = "heard" | "rejected" | "skip" | "blocked";

/** 立ち上がって指数で消える、短い合図の音を、`at` に鳴らして `to` へ流す。`wave` を省くと正弦波。 */
export function playTone(
  ctx: AudioContext,
  to: AudioNode,
  at: number,
  {
    freq,
    peak,
    attack,
    decay,
    stop,
    wave,
  }: { freq: number; peak: number; attack: number; decay: number; stop: number; wave?: OscillatorType },
): void {
  const osc = ctx.createOscillator();
  if (wave) osc.type = wave;
  const g = ctx.createGain();
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0005, at + decay);
  osc.connect(g).connect(to);
  osc.start(at);
  osc.stop(at + stop);
}

export function createEarcons(
  ctx: AudioContext,
  to: AudioNode,
): {
  chime(): void;
  tick(kind: TickKind): void;
  sideTone(side: -1 | 1, delaySec?: number): void;
} {
  const tone = (
    freq: number,
    at: number,
    envelope: { peak: number; attack: number; decay: number; stop: number; wave?: OscillatorType },
    out: AudioNode = to,
  ) => playTone(ctx, out, at, { freq, wave: "sine", ...envelope });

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
    source.connect(band).connect(gain).connect(to);
    source.start(at);
  };

  return {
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

    sideTone(side, delaySec = 0) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = side;
      panner.connect(to);
      tone(660, ctx.currentTime + delaySec, { peak: 0.14, attack: 0.03, decay: 0.55, stop: 0.6 }, panner);
    },
  };
}
