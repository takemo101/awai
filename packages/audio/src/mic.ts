/** 1024 標本ごとのフレームの供給元。マイクか、試験用の音。 */
export interface FrameSource {
  readonly sampleRate: number;
  subscribe(handler: (frame: Float32Array) => void): () => void;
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

/** フレームの購読者をまとめる。 */
function createFanout() {
  const handlers = new Set<(frame: Float32Array) => void>();
  return {
    emit(frame: Float32Array): void {
      for (const h of handlers) h(frame);
    },
    subscribe(handler: (frame: Float32Array) => void): () => void {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
  };
}

/** マイクの許可を求め、取り込みを始める。拒否・無し・失敗は、例外（呼び出し側が、キー選択へ切り替える）。 */
export async function openMic(ctx: AudioContext): Promise<FrameSource> {
  // 自動の音量調整は、無音の雑音まで持ち上げて、発声の検出を乱すので切る
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  });
  const stopTracks = () => {
    for (const t of stream.getTracks()) t.stop();
  };
  try {
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const input = ctx.createMediaStreamSource(stream);
    // 出力のないノードは、止められることがある。音を出さずに、出力へつないで、動かし続ける
    const node = new AudioWorkletNode(ctx, "tap", { numberOfOutputs: 1, outputChannelCount: [1] });
    const fanout = createFanout();
    node.port.onmessage = (e: MessageEvent<Float32Array>) => fanout.emit(e.data);
    input.connect(node);
    node.connect(ctx.destination);
    return {
      sampleRate: ctx.sampleRate,
      subscribe: fanout.subscribe,
      async stop() {
        node.disconnect();
        stopTracks();
      },
    };
  } catch (e) {
    stopTracks();
    throw e;
  }
}

/**
 * 試験用：決まった音を、実時間で、フレームにして流す（マイクの代わり。`?fakemic=` で使う）。
 * `play(i)` で、i 番目の音を、1 回だけ流す。何も流さない間は、無音のフレームを流す。
 */
export function clipSource(
  sampleRate: number,
  clips: readonly Float32Array[],
): FrameSource & { play(i: number): void } {
  const fanout = createFanout();
  const queue: Float32Array[] = [];
  const frameMs = (FRAME / sampleRate) * 1000;
  let next = performance.now();
  const timer = setInterval(() => {
    // 時計に追いつくまで、フレームを流す（タイマーの遅れで、実時間より遅くならない）
    while (next <= performance.now()) {
      next += frameMs;
      fanout.emit(queue.shift() ?? new Float32Array(FRAME));
    }
  }, 10);

  return {
    sampleRate,
    subscribe: fanout.subscribe,
    play(i) {
      const clip = clips[i];
      if (!clip) throw new Error(`試験用の音がない：${i}`);
      for (let at = 0; at < clip.length; at += FRAME) {
        const f = new Float32Array(FRAME);
        f.set(clip.subarray(at, at + FRAME));
        queue.push(f);
      }
    },
    async stop() {
      clearInterval(timer);
    },
  };
}
