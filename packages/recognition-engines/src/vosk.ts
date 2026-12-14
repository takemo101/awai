import { type CommandRecognizer, normalize, type Option, type Recognition } from "@sound-adv/recognition";
import { createModel, type Model } from "vosk-browser";

const TIMEOUT_MS = 15_000;

/**
 * Vosk（グラマー方式）。場面の選択肢の語彙だけを閉じたグラマー（+ `[unk]`）としてデコーダに渡し、
 * 選択肢以外を言えば `[unk]` に落ちて棄却される。モデルは vosk-model-small-ja-0.22（tar.gz）。
 */
export class VoskRecognizer implements CommandRecognizer {
  readonly id = "vosk";
  readonly label = "Vosk grammar (small-ja-0.22)";
  private model: Model | undefined;

  constructor(private readonly modelUrl: string) {}

  async load(onStatus: (status: string) => void): Promise<void> {
    onStatus("Vosk モデル読み込み中（約 50MB）…");
    const t0 = performance.now();
    this.model = await createModel(this.modelUrl);
    onStatus(`Vosk 準備完了（${Math.round(performance.now() - t0)}ms）`);
  }

  async recognize(pcm: Float32Array, options: readonly Option[]): Promise<Recognition> {
    const model = this.model;
    if (!model) throw new Error("Vosk: load の前に recognize が呼ばれた");
    const phrases = options.flatMap((o) => o.vosk);
    const table = new Map(options.flatMap((o) => o.vosk.map((p) => [normalize(p), o.id] as const)));
    const t0 = performance.now();
    const rec = new model.KaldiRecognizer(16000, JSON.stringify([...phrases, "[unk]"]));
    try {
      const { promise, resolve, reject } = Promise.withResolvers<string>();
      const timer = setTimeout(() => reject(new Error("Vosk: 結果が返らない（タイムアウト）")), TIMEOUT_MS);
      rec.on("result", (m) => {
        if (m.event === "result") {
          clearTimeout(timer);
          resolve(m.result.text);
        }
      });
      rec.on("error", (m) => {
        if (m.event === "error") {
          clearTimeout(timer);
          reject(new Error(m.error));
        }
      });
      rec.acceptWaveformFloat(pcm, 16000);
      rec.retrieveFinalResult();
      const text = await promise;
      const ms = performance.now() - t0;
      const heard = normalize(text.replaceAll("[unk]", ""));
      return { text, choice: heard ? (table.get(heard) ?? null) : null, ms };
    } finally {
      rec.remove();
    }
  }
}
