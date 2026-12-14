/** マイクの取り込み（フレームの供給）。スパイク用の最小実装。本番は `packages/audio` が持つ（architecture.md）。 */

export type FrameHandler = (frame: Float32Array) => void;

/** 1024 標本ごとのフレームの供給元。マイクか、試験用の WAV。 */
export interface FrameSource {
  readonly sampleRate: number;
  subscribe(handler: FrameHandler): () => void;
  stop(): Promise<void>;
}

const FRAME = 1024;

const WORKLET_SRC = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${FRAME}); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("tap", Tap);
`;

export interface MicOptions {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

export class Mic implements FrameSource {
  private readonly handlers = new Set<FrameHandler>();
  private constructor(
    private readonly ctx: AudioContext,
    private readonly stream: MediaStream,
    private readonly node: AudioWorkletNode,
  ) {}

  get sampleRate(): number {
    return this.ctx.sampleRate;
  }

  /** マイクの許可を求め、取り込みを始める。拒否・無し・失敗は、例外（呼び出し側が、キー選択へ切り替える）。 */
  static async open(ctx: AudioContext, o: MicOptions): Promise<Mic> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, ...o } });
    try {
      const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "text/javascript" }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const src = ctx.createMediaStreamSource(stream);
      // 出力のないノードは、止められることがある。音を出さずに、出力へつないで、動かし続ける
      const node = new AudioWorkletNode(ctx, "tap", { numberOfOutputs: 1, outputChannelCount: [1] });
      const mic = new Mic(ctx, stream, node);
      node.port.onmessage = (e: MessageEvent<Float32Array>) => {
        for (const h of mic.handlers) h(e.data);
      };
      src.connect(node);
      node.connect(ctx.destination);
      return mic;
    } catch (e) {
      for (const t of stream.getTracks()) t.stop();
      throw e;
    }
  }

  subscribe(handler: FrameHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  async stop(): Promise<void> {
    this.node.disconnect();
    for (const t of this.stream.getTracks()) t.stop();
  }
}

/**
 * 試験用：決まった WAV を、実時間で、フレームにして流す（マイクの代わり。`?fakemic=` で使う）。
 * `play(i)` で、i 番目の音を、1 回だけ流す（前後に無音）。何も流さない間は、無音のフレームを流す。
 */
export class WavFrameSource implements FrameSource {
  private readonly handlers = new Set<FrameHandler>();
  private queue: Float32Array[] = [];
  private timer: ReturnType<typeof setInterval>;

  constructor(
    readonly sampleRate: number,
    private readonly clips: readonly Float32Array[],
  ) {
    const frameMs = (FRAME / sampleRate) * 1000;
    let next = performance.now();
    this.timer = setInterval(() => {
      // 時計に追いつくまで、フレームを流す（タイマーの遅れで、実時間より遅くならない）
      while (next <= performance.now()) {
        next += frameMs;
        const f = this.queue.shift() ?? new Float32Array(FRAME);
        for (const h of this.handlers) h(f);
      }
    }, 10);
  }

  play(i: number): void {
    const clip = this.clips[i];
    if (!clip) throw new Error(`試験用の音がない：${i}`);
    for (let at = 0; at < clip.length; at += FRAME) {
      const f = new Float32Array(FRAME);
      f.set(clip.subarray(at, Math.min(at + FRAME, clip.length)));
      this.queue.push(f);
    }
  }

  subscribe(handler: FrameHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
  }
}
