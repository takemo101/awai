// 出力のリミッター（N5）。
//
// DynamicsCompressorNode は、仕様で、自動の補償利得（満振幅の入力を潰す量の 0.6 乗）をかける。そのままだと、
// 小さい音まで持ち上がり、音量の上限もリミッターの天井も、指定より大きくなるので、直後の段で打ち消す。
import { dbToGain } from "./volume";

const THRESHOLD_DB = -10;
const RATIO = 20;
/** コンプレッサーが自分でかける利得（dB）。knee が 0 のときの式 */
const MAKEUP_DB = -0.6 * (THRESHOLD_DB - THRESHOLD_DB / RATIO);

/** `input` を、リミッターを通して出力へつなぐ。しきい値より下の音は、そのままの大きさ。 */
export function connectThroughLimiter(ctx: AudioContext, input: AudioNode): void {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = THRESHOLD_DB;
  limiter.knee.value = 0;
  limiter.ratio.value = RATIO;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  const trim = ctx.createGain();
  trim.gain.value = dbToGain(-MAKEUP_DB);
  input.connect(limiter).connect(trim).connect(ctx.destination);
}
