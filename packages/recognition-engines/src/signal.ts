// 認識エンジンを含まない、音の信号の部品（起動のプログラムに、エンジンを入れないために分ける）
export { resampleTo16k } from "./resample";
export { rms, type UtteranceConfig, UtteranceDetector, type UtteranceEvent } from "./utterance";
