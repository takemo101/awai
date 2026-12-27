import { RECOGNIZER_SAMPLE_RATE, type Transcriber } from "@sound-adv/recognition";
import { loadTimeoutMessage, withTimeout } from "./timeout";

interface WasmStream {
  acceptWaveform(sampleRate: number, samples: Float32Array): void;
  free(): void;
}
interface WasmRecognizer {
  createStream(): WasmStream;
  decode(s: WasmStream): void;
  getResult(s: WasmStream): { text: string };
}
type WasmRecognizerCtor = new (config: unknown, module: unknown) => WasmRecognizer;
interface EmscriptenModule {
  /** 初期化・取得の失敗（Emscripten が呼ぶ） */
  onAbort: (what: unknown) => void;
  locateFile: (path: string, dir?: string) => string;
  setStatus: (s: string) => void;
  onRuntimeInitialized: () => void;
}
/** 公式の JS（スクリプトタグで読む）が参照・登録するグローバル。Emscripten の `Module` はページに 1 つ */
interface SherpaGlobals {
  Module?: EmscriptenModule;
  __sherpaRec?: WasmRecognizer;
  [key: symbol]: unknown;
}

const LOAD_TIMEOUT_MS = 300_000;

function loadScript(src: string): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const el = document.createElement("script");
  el.src = src;
  el.onload = () => resolve();
  el.onerror = () => reject(new Error(`スクリプトを読み込めない：${src}`));
  document.head.append(el);
  return promise;
}

/**
 * sherpa-onnx（WASM）+ SenseVoice small（int8）。自由文を書き起こす（選択肢への照合は `fromTranscriber`）。
 * 配布物（wasm・.data）は、公式リリースの `sherpa-onnx-wasm-*-vad-asr-sense-voice-int8-*` を `baseUrl` から配る。
 * モデルは .data に焼き込み済み（約 240MB）。同じページでは、1 回だけ読み込む。
 */
export class SherpaSenseVoice implements Transcriber {
  readonly id = "sherpa";
  readonly label = "sherpa-onnx SenseVoice small (int8, wasm)";
  private rec: WasmRecognizer | undefined;

  /** @param baseUrl 配布物のディレクトリの URL（末尾は `/`） */
  constructor(private readonly baseUrl: string) {}

  async load(onStatus: (status: string) => void): Promise<void> {
    // 公式の JS が登録するグローバルには型がないので、この形だと宣言する
    const w = globalThis as unknown as SherpaGlobals;
    if (w.__sherpaRec) {
      this.rec = w.__sherpaRec;
      return;
    }
    const t0 = performance.now();
    onStatus("sherpa-onnx wasm 読み込み中（約 240MB）…");
    const { promise: ready, resolve, reject } = Promise.withResolvers<void>();
    let lastPct = -1;
    w.Module = {
      locateFile: (path, dir = "") => (dir || this.baseUrl) + path,
      setStatus: (s) => {
        if (!s) return;
        // ダウンロードの進捗は、何千回も呼ばれる。10% ごとにだけ伝える
        const m = /\((\d+)\/(\d+)\)/.exec(s);
        if (!m) return onStatus(`sherpa-onnx: ${s}`);
        const pct = Math.floor((100 * Number(m[1])) / Number(m[2]) / 10) * 10;
        if (pct === lastPct) return;
        lastPct = pct;
        onStatus(`sherpa-onnx: ダウンロード ${pct}%`);
      },
      onRuntimeInitialized: () => resolve(),
      onAbort: (what) => reject(new Error(`sherpa-onnx: 初期化に失敗した（${String(what)}）`)),
    };
    // 配布物がない（404 の HTML が返る）・取得が途中で止まると、初期化の完了の合図が来ない。時間で打ち切る
    await withTimeout(
      (async () => {
        await loadScript(`${this.baseUrl}sherpa-onnx-online-stream.js`);
        await loadScript(`${this.baseUrl}sherpa-onnx-asr.js`);
        await loadScript(`${this.baseUrl}sherpa-onnx-wasm-main-vad-asr.js`);
        await ready;
      })(),
      LOAD_TIMEOUT_MS,
      loadTimeoutMessage("sherpa-onnx の読み込み", LOAD_TIMEOUT_MS),
    );
    // グローバルの値は unknown。公式の JS が、このキーに認識器のコンストラクタを登録する
    const Ctor = w[Symbol.for("sherpaOnnx.OfflineRecognizer")] as WasmRecognizerCtor | undefined;
    if (!Ctor) throw new Error("sherpa-onnx: OfflineRecognizer が登録されていない（配布物の版が違う可能性）");
    this.rec = w.__sherpaRec = new Ctor(
      {
        modelConfig: {
          debug: 0,
          tokens: "./tokens.txt",
          senseVoice: { model: "./sense-voice.onnx", language: "ja", useInverseTextNormalization: 0 },
        },
      },
      w.Module,
    );
    onStatus(`sherpa-onnx 準備完了（${Math.round(performance.now() - t0)}ms）`);
  }

  async transcribe(pcm: Float32Array): Promise<{ text: string; ms: number }> {
    const rec = this.rec;
    if (!rec) throw new Error("sherpa-onnx: load の前に transcribe が呼ばれた");
    const t0 = performance.now();
    const stream = rec.createStream();
    try {
      stream.acceptWaveform(RECOGNIZER_SAMPLE_RATE, pcm);
      rec.decode(stream);
      return { text: rec.getResult(stream).text, ms: performance.now() - t0 };
    } finally {
      stream.free();
    }
  }
}
