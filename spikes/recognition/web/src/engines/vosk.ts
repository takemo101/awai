import { createModel, type Model } from "vosk-browser";
import type { Option } from "../commands";
import { normalize } from "../match";
import type { CommandRecognizer, Recognition } from "./types";

const MODEL_URL = "/models/vosk-model-small-ja-0.22.tar.gz";

/** 場面ごとの閉じたグラマー + [unk]。話者が選択肢以外を言えば [unk] に落ちて棄却される。 */
export class VoskRecognizer implements CommandRecognizer {
  id = "vosk";
  label = "Vosk grammar (small-ja-0.22)";
  private model!: Model;

  async load(onStatus: (s: string) => void): Promise<void> {
    onStatus("Vosk モデル読み込み中（約50MB）…");
    const t0 = performance.now();
    this.model = await createModel(MODEL_URL);
    onStatus(`Vosk 準備完了 (${Math.round(performance.now() - t0)}ms)`);
  }

  async recognize(pcm: Float32Array, options: readonly Option[]): Promise<Recognition> {
    const phrases = options.flatMap((o) => o.vosk);
    const table = new Map(options.flatMap((o) => o.vosk.map((p) => [normalize(p), o.id] as const)));
    const t0 = performance.now();
    const rec = new this.model.KaldiRecognizer(16000, JSON.stringify([...phrases, "[unk]"]));
    const text = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("vosk timeout")), 15000);
      rec.on("result", (m) => {
        if (m.event === "result") { clearTimeout(timer); resolve(m.result.text); }
      });
      rec.on("error", (m) => { if (m.event === "error") { clearTimeout(timer); reject(new Error(m.error)); } });
      rec.acceptWaveformFloat(pcm, 16000);
      rec.retrieveFinalResult();
    });
    const ms = performance.now() - t0;
    rec.remove();
    const t = normalize(text.replaceAll("[unk]", ""));
    return { text, choice: t ? (table.get(t) ?? null) : null, ms };
  }
}
