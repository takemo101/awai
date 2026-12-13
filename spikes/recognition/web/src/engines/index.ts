import type { CommandRecognizer } from "./types";
import { VoskRecognizer } from "./vosk";
import { SherpaSenseVoiceRecognizer } from "./sherpa";
import { WhisperRecognizer } from "./whisper";

export type { CommandRecognizer, Recognition } from "./types";

export type RecognizerKind = "vosk" | "sherpa" | "whisper";

export interface RecognizerParams {
  whisperModel?: string;
  whisperDevice?: "wasm" | "webgpu";
}

/** 設定値（kind）から実装を選ぶ唯一の場所。ゲーム側はこのファクトリ経由で `CommandRecognizer` だけを見る。 */
export function createRecognizer(kind: RecognizerKind, p: RecognizerParams = {}): CommandRecognizer {
  switch (kind) {
    case "vosk": return new VoskRecognizer();
    case "sherpa": return new SherpaSenseVoiceRecognizer();
    case "whisper": return new WhisperRecognizer(p.whisperModel ?? "onnx-community/whisper-base", p.whisperDevice ?? "wasm");
  }
}
