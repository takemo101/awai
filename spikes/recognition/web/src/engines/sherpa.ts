import type { Option } from "../commands";
import { matchOption } from "../match";
import type { CommandRecognizer, Recognition } from "./types";

const BASE = "/sherpa/";

interface WasmStream { acceptWaveform(sampleRate: number, samples: Float32Array): void; free(): void }
interface EmscriptenModule {
  locateFile: (path: string, dir?: string) => string;
  setStatus: (s: string) => void;
  onRuntimeInitialized: () => void;
}
type WasmRecognizerCtor = new (config: unknown, module: unknown) => WasmRecognizer;
/** スクリプトタグで読み込む公式 JS が参照・登録するグローバル */
interface SherpaGlobals {
  Module?: EmscriptenModule;
  __sherpaRec?: WasmRecognizer;
  [key: symbol]: unknown;
}
interface WasmRecognizer { createStream(): WasmStream; decode(s: WasmStream): void; getResult(s: WasmStream): { text: string } }

const loadScript = (src: string) =>
  new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`スクリプトを読み込めない: ${src}`));
    document.head.append(el);
  });

/**
 * sherpa-onnx（WASM）+ SenseVoice small。自由文を書き起こし、選択肢に照合する。
 * 配布物（wasm・.data）は公式リリースの `sherpa-onnx-wasm-*-vad-asr-sense-voice-int8-*` を `public/sherpa/` に置く。
 * モデルは .data に焼き込み済み（約240MB）。Emscripten の `Module` はページ全体で 1 つなので、同一ページで 1 回だけロードする。
 */
export class SherpaSenseVoiceRecognizer implements CommandRecognizer {
  readonly id = "sherpa";
  readonly label = "sherpa-onnx SenseVoice small (int8, wasm)";
  private rec!: WasmRecognizer;

  async load(onStatus: (s: string) => void): Promise<void> {
    const w = globalThis as unknown as SherpaGlobals;
    if (w.__sherpaRec) { this.rec = w.__sherpaRec; return; }
    const t0 = performance.now();
    onStatus("sherpa-onnx wasm 読み込み中（約240MB）…");
    const { promise: ready, resolve } = Promise.withResolvers<void>();
    w.Module = {
      locateFile: (path, dir = "") => (dir || BASE) + path,
      setStatus: (s) => { if (s) onStatus(`sherpa-onnx: ${s}`); },
      onRuntimeInitialized: () => resolve(),
    };
    await loadScript(`${BASE}sherpa-onnx-online-stream.js`);
    await loadScript(`${BASE}sherpa-onnx-asr.js`);
    await loadScript(`${BASE}sherpa-onnx-wasm-main-vad-asr.js`);
    await ready;
    const Ctor = w[Symbol.for("sherpaOnnx.OfflineRecognizer")] as WasmRecognizerCtor;
    this.rec = w.__sherpaRec = new Ctor(
      { modelConfig: { debug: 0, tokens: "./tokens.txt", senseVoice: { model: "./sense-voice.onnx", language: "ja", useInverseTextNormalization: 0 } } },
      w.Module,
    );
    onStatus(`sherpa-onnx 準備完了 (${Math.round(performance.now() - t0)}ms)`);
  }

  async recognize(pcm: Float32Array, options: readonly Option[]): Promise<Recognition> {
    const t0 = performance.now();
    const stream = this.rec.createStream();
    stream.acceptWaveform(16000, pcm);
    this.rec.decode(stream);
    const text = this.rec.getResult(stream).text;
    stream.free();
    const ms = performance.now() - t0;
    return { text, choice: matchOption(text, options).choice, ms };
  }
}
