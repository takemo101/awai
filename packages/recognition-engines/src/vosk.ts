import { type CommandRecognizer, type Option, RECOGNIZER_SAMPLE_RATE, type Recognition } from "@sound-adv/recognition";
import { Model } from "vosk-browser";
import { loadTimeoutMessage, withTimeout } from "./timeout";
import { buildGrammar, choiceFromGrammarText } from "./vosk-grammar";

const RECOGNIZE_TIMEOUT_MS = 15_000;
const LOAD_TIMEOUT_MS = 120_000;

/**
 * Vosk（グラマー方式）。場面の選択肢の語彙だけを閉じたグラマー（+ `[unk]`）としてデコーダに渡し、
 * 選択肢以外を言えば `[unk]` に落ちて棄却される。モデルは vosk-model-small-ja-0.22（tar.gz。グラマー方式で使わない `graph/Gr.fst` は外して配れる：`tools/slim-vosk.sh`）。
 */
export class VoskRecognizer implements CommandRecognizer {
  readonly id = "vosk";
  readonly label = "Vosk grammar (small-ja-0.22)";
  private model: Model | undefined;

  constructor(private readonly modelUrl: string) {}

  async load(onStatus: (status: string) => void): Promise<void> {
    onStatus("Vosk モデル読み込み中…");
    const t0 = performance.now();
    // `createModel` は、読み込みの失敗（404・壊れた圧縮）で、解決も拒否もしない。自分で、成功・失敗の両方を待つ
    const model = new Model(this.modelUrl);
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    model.on("load", (m) => {
      if (m.event !== "load") return;
      if (m.result) resolve();
      else reject(new Error("Vosk: モデルを読み込めなかった"));
    });
    model.on("error", (m) => {
      if (m.event === "error")
        reject(new Error(`Vosk: ${m.error || "モデルを取得・展開できなかった（URL・形式を確認）"}`));
    });
    try {
      await withTimeout(promise, LOAD_TIMEOUT_MS, loadTimeoutMessage("Vosk のモデルの読み込み", LOAD_TIMEOUT_MS));
    } catch (e) {
      model.terminate();
      throw e;
    }
    this.model = model;
    onStatus(`Vosk 準備完了（${Math.round(performance.now() - t0)}ms）`);
  }

  async recognize(pcm: Float32Array, options: readonly Option[]): Promise<Recognition> {
    const model = this.model;
    if (!model) throw new Error("Vosk: load の前に recognize が呼ばれた");
    const grammar = buildGrammar(options);
    const t0 = performance.now();
    const rec = new model.KaldiRecognizer(RECOGNIZER_SAMPLE_RATE, JSON.stringify(grammar.phrases));
    try {
      const { promise, resolve, reject } = Promise.withResolvers<string>();
      rec.on("result", (m) => {
        if (m.event === "result") resolve(m.result.text);
      });
      rec.on("error", (m) => {
        if (m.event === "error") reject(new Error(m.error));
      });
      rec.acceptWaveformFloat(pcm, RECOGNIZER_SAMPLE_RATE);
      rec.retrieveFinalResult();
      const text = await withTimeout(promise, RECOGNIZE_TIMEOUT_MS, "Vosk: 結果が返らない（タイムアウト）");
      return { text, choice: choiceFromGrammarText(text, grammar), ms: performance.now() - t0 };
    } finally {
      rec.remove();
    }
  }
}
