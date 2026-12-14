/** `promise` が `ms` 以内に終わらなければ、理由つきで失敗させる（読み込みが、黙って止まるのを防ぐ）。 */
export async function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  const { promise: timeout, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(
    () => reject(new Error(`${what}：${Math.round(ms / 1000)} 秒以内に終わらなかった（配布物の取得に失敗した可能性）`)),
    ms,
  );
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
