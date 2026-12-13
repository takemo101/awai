import type { Option } from "../commands";

export interface Recognition {
  /** エンジンの生テキスト（グラマー方式なら選択された語、自由文方式なら書き起こし） */
  text: string;
  /** 受理した選択肢 id。棄却（聞き返し）は null */
  choice: string | null;
  /** 認識呼び出しの所要時間（ms）。発声終了後にバッチ投入した場合の、終了→結果の遅延の上限に相当 */
  ms: number;
}

/**
 * 音声コマンド認識の抽象。実装を差し替えても呼び出し側（ゲーム進行・計測ハーネス）は変わらない。
 *
 * 契約:
 * - 入力は 16kHz mono の Float32 PCM（-1..1）で、VAD 済みの 1 発話。
 * - `options` は今その場面で受け付ける選択肢（全場面共通の取り消し等を含む）。それ以外の語は選択してはならない。
 * - 選べない・自信がない場合は `choice: null`（聞き返し）。別の選択肢へ誤って確定するより棄却を優先する。
 * - `load` 前の `recognize` は未定義動作。
 */
export interface CommandRecognizer {
  readonly id: string;
  readonly label: string;
  load(onStatus: (s: string) => void): Promise<void>;
  recognize(pcm: Float32Array, options: readonly Option[]): Promise<Recognition>;
}
