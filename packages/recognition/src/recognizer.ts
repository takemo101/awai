import type { Option } from "./command";
import { matchOption } from "./match";

/** 認識器に渡す PCM の標本化周波数 [Hz]（`CommandRecognizer` の契約） */
export const RECOGNIZER_SAMPLE_RATE = 16000;

export interface Recognition {
  /** エンジンの生テキスト（グラマー方式なら選択された語、自由文方式なら書き起こし） */
  text: string;
  /** 受理した選択肢の id。棄却（聞き返し）は null */
  choice: string | null;
  /** 認識呼び出しの所要時間（ms） */
  ms: number;
}

/**
 * 声のコマンド認識の抽象。実装を差し替えても、呼び出し側（ゲームの進行・適合確認）は変わらない（F7、ADR-0001）。
 *
 * 契約：
 * - 入力は 16kHz mono の Float32 PCM（-1..1）で、VAD 済みの 1 発話。**入力を書き換えない**。
 * - `options` は、いま受け付ける選択肢（全場面共通の取り消し等を含む）。**それ以外を選んではならない**。
 * - 選べない・自信がないときは `choice: null`（聞き返し）。**別の選択肢への誤確定より、棄却を優先する**。
 * - `load` の前の `recognize` は未定義動作。
 */
export interface CommandRecognizer {
  readonly id: string;
  readonly label: string;
  load(onStatus: (status: string) => void): Promise<void>;
  recognize(pcm: Float32Array, options: readonly Option[]): Promise<Recognition>;
}

/** 自由文を書き起こすエンジン（Whisper・SenseVoice など）の最小の形。選択肢への照合は、`fromTranscriber` が行う。 */
export interface Transcriber {
  readonly id: string;
  readonly label: string;
  load(onStatus: (status: string) => void): Promise<void>;
  transcribe(pcm: Float32Array): Promise<{ text: string; ms: number }>;
}

/** 書き起こしエンジンを、`matchOption` による照合つきの `CommandRecognizer` にする。 */
export function fromTranscriber(t: Transcriber): CommandRecognizer {
  return {
    id: t.id,
    label: t.label,
    load: (onStatus) => t.load(onStatus),
    async recognize(pcm, options) {
      const { text, ms } = await t.transcribe(pcm);
      return { text, choice: matchOption(text, options).choice, ms };
    },
  };
}
