import { createFanout, FRAME, type FrameSource } from "./frames";

// postMessage は呼び出しの時点で複製するので、同じバッファへ書き続けてよい（process の中で、自分では確保しない）
const WORKLET_SRC = `
class Tap extends AudioWorkletProcessor {
  constructor() {
    super(); this.buf = new Float32Array(${FRAME}); this.n = 0; this.live = true;
    this.port.onmessage = () => { this.live = false; };
  }
  process(inputs) {
    if (!this.live) return false;
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.n = 0; }
    }
    return true;
  }
}
// 同じ AudioContext で開き直すと、もう一度読み込まれる。登録は 1 回だけ
if (!globalThis.tapRegistered) { registerProcessor("tap", Tap); globalThis.tapRegistered = true; }
`;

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
        node.port.onmessage = null;
        node.port.postMessage("stop");
        input.disconnect();
        node.disconnect();
        stopTracks();
      },
    };
  } catch (e) {
    stopTracks();
    throw e;
  }
}
