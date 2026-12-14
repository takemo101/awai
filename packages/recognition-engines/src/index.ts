import { type CommandRecognizer, fromTranscriber } from "@sound-adv/recognition";
import { SherpaSenseVoice } from "./sherpa";
import { VoskRecognizer } from "./vosk";

export { resampleTo16k } from "./resample";
export { rms, type UtteranceConfig, UtteranceDetector, type UtteranceEvent } from "./utterance";

export type RecognizerKind = "vosk" | "sherpa";

/** モデル・wasm の置き場所（URL）。配布物は、git に入れない：取得手順は README。 */
export interface RecognizerAssets {
  /** Vosk のモデル（tar.gz）の URL */
  voskModelUrl: string;
  /** sherpa-onnx の配布物のディレクトリの URL（末尾は `/`） */
  sherpaBaseUrl: string;
}

/** 設定値（kind）から実装を選ぶ唯一の場所。ゲームは、この戻り値の `CommandRecognizer` だけを見る。 */
export function createRecognizer(kind: RecognizerKind, assets: RecognizerAssets): CommandRecognizer {
  switch (kind) {
    case "vosk":
      return new VoskRecognizer(assets.voskModelUrl);
    case "sherpa":
      return fromTranscriber(new SherpaSenseVoice(assets.sherpaBaseUrl));
  }
}
