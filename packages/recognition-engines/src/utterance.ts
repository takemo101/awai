/** 1 フレームの RMS（実効値）。 */
export function rms(frame: Float32Array): number {
  let sum = 0;
  for (const v of frame) sum += v * v;
  return frame.length === 0 ? 0 : Math.sqrt(sum / frame.length);
}

export interface UtteranceConfig {
  sampleRate: number;
  /** 無音のときの RMS（ノイズフロア）。しきい値は、この 4 倍（下限つき） */
  noiseFloor: number;
  /** しきい値の下限 */
  minThreshold?: number;
  /** 発声の終わりと見なす無音の長さ（ms） */
  hangMs?: number;
  /** 1 発話の最大の長さ（ms）。超えたら、そこで区切る */
  maxUtteranceMs?: number;
  /** 発声の開始の前から含める長さ（ms。語頭の欠け対策） */
  prerollMs?: number;
  /** 発声と見なすために必要な、声のある長さ（ms）。これより短い音（咳・クリック）は捨てる */
  minVoicedMs?: number;
  /** 開始と見なすために、しきい値を超え続ける長さ（ms） */
  onsetMs?: number;
}

export type UtteranceEvent =
  | { type: "start" }
  /** 1 発話の確定。`pcm` は、新しい配列（入力のフレームとは共有しない） */
  | { type: "utterance"; pcm: Float32Array; sampleRate: number }
  /** 短すぎて捨てた（咳・クリックなど） */
  | { type: "discard" };

const ms = (frame: Float32Array, sampleRate: number): number => (frame.length / sampleRate) * 1000;

/**
 * フレームを順に受け取り、発声 1 つの区切りを返す、エネルギー判定の検出器（時間は、フレームの長さから数える）。
 * 単純な実装で、咳・息・環境音への誤反応と語頭の欠けは、完全には防げない（Silero VAD などへの置き換えは、計画）。
 * DOM 非依存：マイクの取り込みは、呼び出し側（`audio`）が持つ。
 */
export class UtteranceDetector {
  readonly threshold: number;
  private readonly cfg: Required<Omit<UtteranceConfig, "noiseFloor" | "minThreshold">>;
  private ring: Float32Array[] = [];
  private ringMs = 0;
  private utter: Float32Array[] = [];
  private utterMs = 0;
  private speaking = false;
  private loudMs = 0;
  private quietMs = 0;
  private voicedMs = 0;

  constructor(config: UtteranceConfig) {
    this.threshold = Math.max(config.minThreshold ?? 0.012, config.noiseFloor * 4);
    this.cfg = {
      sampleRate: config.sampleRate,
      hangMs: config.hangMs ?? 500,
      maxUtteranceMs: config.maxUtteranceMs ?? 4000,
      prerollMs: config.prerollMs ?? 300,
      minVoicedMs: config.minVoicedMs ?? 120,
      onsetMs: config.onsetMs ?? 40,
    };
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  /** 発声の途中を捨てて、待ちに戻す。 */
  reset(): void {
    this.ring = [];
    this.ringMs = 0;
    this.utter = [];
    this.utterMs = 0;
    this.speaking = false;
    this.loudMs = 0;
    this.quietMs = 0;
    this.voicedMs = 0;
  }

  /** フレームを 1 つ受け取り、起きた出来事を返す（ほとんどは空）。 */
  push(frame: Float32Array): UtteranceEvent[] {
    const dur = ms(frame, this.cfg.sampleRate);
    const level = rms(frame);
    if (!this.speaking) return this.waiting(frame, dur, level);
    return this.inSpeech(frame, dur, level);
  }

  private waiting(frame: Float32Array, dur: number, level: number): UtteranceEvent[] {
    this.ring.push(frame);
    this.ringMs += dur;
    // 語頭の余白（preroll）は、開始と見なした区間（onset）の前から数える
    const keepMs = this.cfg.prerollMs + this.cfg.onsetMs;
    while (this.ring.length > 1 && this.ringMs - ms(this.ring[0] ?? frame, this.cfg.sampleRate) >= keepMs) {
      const first = this.ring.shift();
      if (first) this.ringMs -= ms(first, this.cfg.sampleRate);
    }
    this.loudMs = level > this.threshold ? this.loudMs + dur : 0;
    if (this.loudMs < this.cfg.onsetMs) return [];
    this.speaking = true;
    this.utter = [...this.ring];
    this.utterMs = this.ringMs;
    this.voicedMs = this.loudMs;
    this.quietMs = 0;
    this.ring = [];
    this.ringMs = 0;
    return [{ type: "start" }];
  }

  private inSpeech(frame: Float32Array, dur: number, level: number): UtteranceEvent[] {
    this.utter.push(frame);
    this.utterMs += dur;
    if (level > this.threshold * 0.7) {
      this.quietMs = 0;
      this.voicedMs += dur;
    } else {
      this.quietMs += dur;
    }
    if (this.quietMs < this.cfg.hangMs && this.utterMs < this.cfg.maxUtteranceMs) return [];
    const enough = this.voicedMs >= this.cfg.minVoicedMs;
    const total = this.utter.reduce((n, f) => n + f.length, 0);
    const pcm = new Float32Array(total);
    let at = 0;
    for (const f of this.utter) {
      pcm.set(f, at);
      at += f.length;
    }
    this.reset();
    return enough ? [{ type: "utterance", pcm, sampleRate: this.cfg.sampleRate }] : [{ type: "discard" }];
  }
}
