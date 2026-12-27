import type { Layer } from "./ambience";
import type { Samples } from "./samples";
import { dbToGain } from "./volume";

/** 曲。`muffle` は低域通過の周波数（Hz）、`rate` は再生の速さ、`wobble` は音の高さを揺らす幅（セント）。 */
export interface Track extends Layer {
  loop: boolean;
  muffle: number | null;
  rate: number;
  wobble: number;
}

/** 曲を替える・止める。`cut` はぴたりと、`tape` はテープが止まるように下がって消える。 */
export type TrackChange = { play: Track } | { stop: "fade" | "cut" | "tape" };

/** 曲を入れ替えるとき・ぴたりと止めるときの、溶かす時間の定数（秒）と、テープが止まるまでの秒。 */
const MUSIC_FADE = 0.5;
const MUSIC_CUT = 0.02;
const TAPE_STOP = 1.4;
/** 調子外れの揺れの速さ（Hz） */
const WOBBLE_HZ = 0.7;

/** 曲の経路。いま流れている 1 本を持つ。 */
export function createMusic(
  ctx: AudioContext,
  samples: Samples,
  to: AudioNode,
): { change(change: TrackChange): void; finish(): void } {
  let track: {
    key: string;
    loop: boolean;
    source: AudioBufferSourceNode;
    gain: GainNode;
    lfo: OscillatorNode | null;
  } | null = null;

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
    const volume = dbToGain(level);
    if (track?.key === key) {
      track.gain.gain.setTargetAtTime(volume, ctx.currentTime, MUSIC_FADE);
      return;
    }
    const buffer = samples.get(id);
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
    head.connect(gain).connect(to);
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
    change(change) {
      if ("play" in change) startMusic(change.play);
      else stopMusic(change.stop);
    },
    finish() {
      if (track?.loop) stopMusic("fade");
    },
  };
}
