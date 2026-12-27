/** `promise` が `ms` 以内に終わらなければ、`message` で失敗させる（黙って止まるのを防ぐ）。 */
export async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  const { promise: timeout, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => reject(new Error(message)), ms);
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** 配布物の読み込みが時間切れになったときの文言。 */
export const loadTimeoutMessage = (what: string, ms: number): string =>
  `${what}：${Math.round(ms / 1000)} 秒以内に終わらなかった（配布物の取得に失敗した可能性）`;
