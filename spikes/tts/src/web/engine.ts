import { runtime as yomiRuntime } from "chibi-runtime/yomi";
import { load as loadTts, runtime as ttsRuntime, limitPeak, type Speaker as TtsSpeaker } from "chibi-runtime/tts";
import { memoryMB } from "chibi-runtime";

/** 読み込みの結果（時間・声・メモリ）。 */
export interface LoadInfo {
  loadMs: number;
  voices: string[];
  sampleRate: number;
  wasmMB: { tts: number; yomi: number };
}

export interface SpeakResult {
  audio: Float32Array;
  sampleRate: number;
  ms: number;
  sentences: { sentence: string; text: string }[];
}

export interface ReadResult {
  reading: string;
  tokens: string;
  error?: string;
}

type Speaker = TtsSpeaker;

/** 取得先（`base`）を指定して読み込む。実行時にモデルを外部（Hugging Face）から取らない。 */
export class Engine {
  private speaker: Speaker | null = null;

  async load(base: string, cache: boolean): Promise<LoadInfo> {
    const t0 = performance.now();
    this.speaker = await loadTts("chibi-tts", { base, cache });
    const loadMs = performance.now() - t0;
    const [t, y] = await Promise.all([ttsRuntime(), yomiRuntime()]);
    return {
      loadMs,
      voices: this.speaker.voices,
      sampleRate: this.speaker.sampleRate,
      wasmMB: { tts: memoryMB(t), yomi: memoryMB(y) },
    };
  }

  private get s(): Speaker {
    if (!this.speaker) throw new Error("読み込み前");
    return this.speaker;
  }

  speak(text: string, voice: string): SpeakResult {
    const t0 = performance.now();
    const r = this.s.speak(text, { voice });
    limitPeak(r.audio);
    return { audio: r.audio, sampleRate: r.sampleRate, ms: performance.now() - t0, sentences: r.phonemes };
  }

  /** 辞書に語を足す（4 文字以上の英字の語・フレーズ。読みはカタカナ） */
  addWord(word: string, reading: string): void {
    (this.s.reader as unknown as { add_word(w: string, r: string): void }).add_word(word, reading);
  }

  read(text: string): ReadResult {
    const raw = this.s.reader.read(text.normalize("NFKC").trim());
    const j = JSON.parse(raw) as { tokens?: string; reading?: string; error?: string };
    return { reading: j.reading ?? "", tokens: j.tokens ?? "", ...(j.error ? { error: j.error } : {}) };
  }
}
