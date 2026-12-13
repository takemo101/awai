import { pipeline, env } from "@huggingface/transformers";
import type { Option } from "../commands";
import { matchOption } from "../match";
import type { CommandRecognizer, Recognition } from "./types";

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;

/** Whisper を自由文で動かし、出力テキストを選択肢に照合する（グラマー拘束は不可）。 */
export class WhisperRecognizer implements CommandRecognizer {
  id = "whisper";
  label: string;
  private asr!: Asr;
  constructor(private modelId: string, private device: "wasm" | "webgpu") {
    this.label = `Whisper ${modelId.split("/")[1]} (${device})`;
  }

  async load(onStatus: (s: string) => void): Promise<void> {
    env.allowLocalModels = false;
    onStatus(`${this.label} 読み込み中…`);
    const t0 = performance.now();
    this.asr = (await pipeline("automatic-speech-recognition", this.modelId, {
      device: this.device,
      dtype: this.device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
      progress_callback: (p: { status: string; file?: string; progress?: number }) => {
        if (p.status === "progress" && p.file) onStatus(`${this.label}: ${p.file} ${Math.round(p.progress ?? 0)}%`);
      },
    })) as unknown as Asr;
    // ウォームアップ（初回コンパイル・シェーダ生成を計測から外す）
    await this.asr(new Float32Array(16000), { language: "japanese", task: "transcribe" });
    onStatus(`${this.label} 準備完了 (${Math.round(performance.now() - t0)}ms)`);
  }

  async recognize(pcm: Float32Array, options: readonly Option[]): Promise<Recognition> {
    const t0 = performance.now();
    const out = await this.asr(pcm, { language: "japanese", task: "transcribe" });
    const ms = performance.now() - t0;
    const text = (Array.isArray(out) ? out[0]?.text : out.text) ?? "";
    return { text, choice: matchOption(text, options).choice, ms };
  }
}
