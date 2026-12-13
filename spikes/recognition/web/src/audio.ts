/** マイク入力、エネルギーVAD、16kHz リサンプリング。スパイク用の最小実装（本番は Silero VAD 等に置換する前提）。 */

const WORKLET_SRC = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; }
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
  deviceId?: string;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

export type FrameHandler = (frame: Float32Array) => void;

export class Mic {
  ctx!: AudioContext;
  private stream!: MediaStream;
  private node!: AudioWorkletNode;
  private handlers = new Set<FrameHandler>();
  settings: MediaTrackSettings = {};

  get sampleRate(): number {
    return this.ctx.sampleRate;
  }

  async start(opts: MicOptions): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: opts.deviceId ? { exact: opts.deviceId } : undefined,
        channelCount: 1,
        echoCancellation: opts.echoCancellation,
        noiseSuppression: opts.noiseSuppression,
        autoGainControl: opts.autoGainControl,
      },
    });
    this.settings = this.stream.getAudioTracks()[0]?.getSettings() ?? {};
    this.ctx = new AudioContext({ latencyHint: "interactive" });
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "text/javascript" }));
    await this.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const src = this.ctx.createMediaStreamSource(this.stream);
    // 出力ゼロのノードは Chrome が処理を止めることがあるため、無音のまま destination に繋いで駆動する
    this.node = new AudioWorkletNode(this.ctx, "tap", { numberOfOutputs: 1, outputChannelCount: [1] });
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => this.handlers.forEach((h) => h(e.data));
    src.connect(this.node);
    this.node.connect(this.ctx.destination);
    await this.ctx.resume();
  }

  subscribe(h: FrameHandler): () => void {
    this.handlers.add(h);
    return () => this.handlers.delete(h);
  }

  /** 窓が開いた合図（チャイム）。ヘッドホン前提。 */
  chime(freq = 880, ms = 120): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, this.ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + ms / 1000);
    o.connect(g).connect(this.ctx.destination);
    o.start();
    o.stop(this.ctx.currentTime + ms / 1000 + 0.02);
  }

  async stop(): Promise<void> {
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.ctx?.close();
  }
}

export const rms = (f: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < f.length; i++) s += f[i]! * f[i]!;
  return Math.sqrt(s / f.length);
};

/** 無音区間のフレームRMS中央値（ノイズフロア）を測る */
export function calibrate(mic: Mic, ms: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const levels: number[] = [];
    const off = mic.subscribe((f) => levels.push(rms(f)));
    setTimeout(() => {
      off();
      if (!levels.length) return reject(new Error("マイクからフレームが届かない（AudioWorklet が動いていない）"));
      levels.sort((a, b) => a - b);
      resolve(levels[Math.floor(levels.length / 2)] ?? 0);
    }, ms);
  });
}

export interface Utterance {
  pcm: Float32Array;
  sampleRate: number;
  /** 発声終了（VAD確定）の performance.now() */
  endedAt: number;
}

export interface ListenOptions {
  floor: number;
  maxWaitMs: number;
  maxUtteranceMs?: number;
  hangMs?: number;
  onLevel?: (level: number, threshold: number) => void;
  onSpeechStart?: () => void;
  signal?: AbortSignal;
}

/** 発声1つを検出して返す。maxWaitMs 内に発声が無ければ null。 */
export function listenForUtterance(mic: Mic, o: ListenOptions): Promise<Utterance | null> {
  const sr = mic.sampleRate;
  const frameMs = (1024 / sr) * 1000;
  const thr = Math.max(0.012, o.floor * 4);
  const hangFrames = Math.ceil((o.hangMs ?? 500) / frameMs);
  const maxFrames = Math.ceil((o.maxUtteranceMs ?? 4000) / frameMs);
  const preroll = Math.ceil(300 / frameMs);
  const minVoiced = Math.ceil(120 / frameMs);

  return new Promise((resolve) => {
    const ring: Float32Array[] = [];
    let utter: Float32Array[] = [];
    let state: "wait" | "speech" = "wait";
    let loud = 0, quiet = 0, voiced = 0;
    const done = (u: Utterance | null) => {
      off(); clearTimeout(timer); o.signal?.removeEventListener("abort", onAbort);
      resolve(u);
    };
    const onAbort = () => done(null);
    o.signal?.addEventListener("abort", onAbort);
    const timer = setTimeout(() => state === "wait" && done(null), o.maxWaitMs);
    const off = mic.subscribe((f) => {
      const level = rms(f);
      o.onLevel?.(level, thr);
      if (state === "wait") {
        ring.push(f); if (ring.length > preroll) ring.shift();
        loud = level > thr ? loud + 1 : 0;
        if (loud >= 2) {
          state = "speech"; utter = [...ring]; voiced = loud; quiet = 0; o.onSpeechStart?.();
        }
        return;
      }
      utter.push(f);
      if (level > thr * 0.7) { quiet = 0; voiced++; } else quiet++;
      if (quiet >= hangFrames || utter.length >= maxFrames) {
        if (voiced < minVoiced) { state = "wait"; utter = []; loud = 0; return; }
        const pcm = new Float32Array(utter.length * 1024);
        utter.forEach((u, i) => pcm.set(u, i * 1024));
        done({ pcm, sampleRate: sr, endedAt: performance.now() });
      }
    });
  });
}

/** OfflineAudioContext による高品質リサンプリング（エイリアシング対策込み） */
export async function resampleTo16k(pcm: Float32Array, sampleRate: number): Promise<Float32Array> {
  if (sampleRate === 16000) return pcm;
  const buf = new AudioBuffer({ length: pcm.length, sampleRate, numberOfChannels: 1 });
  buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
  const off = new OfflineAudioContext(1, Math.ceil((pcm.length * 16000) / sampleRate), 16000);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  return (await off.startRendering()).getChannelData(0).slice();
}

export async function decodeWavTo16k(data: ArrayBuffer): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, 16000);
  return (await ctx.decodeAudioData(data)).getChannelData(0).slice();
}

export function padSilence(pcm: Float32Array, sec: number): Float32Array {
  const n = Math.round(16000 * sec);
  const out = new Float32Array(pcm.length + 2 * n);
  out.set(pcm, n);
  return out;
}

export function toBase64Pcm16(pcm: Float32Array): string {
  const i16 = new Int16Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) i16[i] = Math.max(-32768, Math.min(32767, Math.round(pcm[i]! * 32768)));
  let s = "";
  const u8 = new Uint8Array(i16.buffer);
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
