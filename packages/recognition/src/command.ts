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
