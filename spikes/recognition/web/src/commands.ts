import raw from "../../commands.json";

export interface Option {
  id: string;
  label: string;
  spoken: string;
  /** Vosk グラマー用。モデル語彙の分かち書きに合わせる */
  vosk: string[];
  /** Vosk 以外のエンジン出力を照合するための表記ゆれ */
  aliases: string[];
}
export interface Scene {
  id: string;
  title: string;
  options: Option[];
}
export interface CommandSet {
  global: Option[];
  scenes: Scene[];
  distractors: string[];
}

export const commands = raw as CommandSet;

/** 場面で受け付ける選択肢（場面固有 + 全場面共通） */
export const sceneOptions = (scene: Scene): Option[] => [...scene.options, ...commands.global];
