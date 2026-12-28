import { type CommandRecognizer, fromTranscriber } from "@sound-adv/recognition";
import { SherpaSenseVoice } from "./sherpa";
import { VoskRecognizer } from "./vosk";

export * from "./signal";

/**
 * 使う実装と、そのモデル・wasm の置き場所（URL）。配布物は、git に入れない：取得手順は README。
 * `modelUrl` は Vosk のモデル（tar.gz）、`baseUrl` は sherpa-onnx の配布物のディレクトリ（末尾は `/`）
 */
export type RecognizerConfig = { kind: "vosk"; modelUrl: string } | { kind: "sherpa"; baseUrl: string };

export type RecognizerKind = RecognizerConfig["kind"];

/** 設定値から実装を選ぶ唯一の場所。ゲームは、この戻り値の `CommandRecognizer` だけを見る。 */
export function createRecognizer(config: RecognizerConfig): CommandRecognizer {
  switch (config.kind) {
    case "vosk":
      return new VoskRecognizer(config.modelUrl);
    case "sherpa":
      return fromTranscriber(new SherpaSenseVoice(config.baseUrl));
  }
}
