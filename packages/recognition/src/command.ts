/** 場面で受け付ける選択肢。 */
export interface Option {
  id: string;
  label: string;
  /** 画面・案内で使う標準の言い方 */
  spoken: string;
  /** グラマー方式（Vosk）の語彙。モデルの語彙の分かち書きに合わせる */
  vosk: readonly string[];
  /** グラマー方式でないエンジンの出力を照合するための、表記ゆれ・言い換え */
  aliases: readonly string[];
}

export interface Scene {
  id: string;
  title: string;
  options: readonly Option[];
}

export interface CommandSet {
  /** 全場面共通（取り消しなど） */
  global: readonly Option[];
  scenes: readonly Scene[];
  /** 選択肢でない独り言（棄却されるべき発話）の例 */
  distractors: readonly string[];
}

/** 場面で受け付ける選択肢（場面固有 + 全場面共通）。 */
export const sceneOptions = (set: CommandSet, scene: Scene): Option[] => [...scene.options, ...set.global];
