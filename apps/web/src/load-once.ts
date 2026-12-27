/** 重い読み込みを、1 回だけにする。失敗したら覚えず、次の呼び出しでやり直す。 */
export function loadOnce<A, T>(load: (arg: A) => Promise<T>): (arg: A) => Promise<T> {
  let pending: Promise<T> | null = null;
  return (arg) => {
    pending ??= load(arg).catch((e: unknown) => {
      pending = null;
      throw e;
    });
    return pending;
  };
}
