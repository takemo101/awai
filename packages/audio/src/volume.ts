/** 開始の音量は控えめにする（N5）。 */
export const DEFAULT_VOLUME = 0.6;

/** 大きな音を出さないための上限（N5）。 */
export const MAX_VOLUME = 0.8;

/** 全体の音量の利得を、安全な範囲へ丸める。画面から何が来ても、上限を超えさせない。 */
export function clampVolume(gain: number): number {
  return Math.min(MAX_VOLUME, Math.max(0, gain));
}

/** dB の増減を、利得の倍率にする。 */
export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}
