/**
 * 認識モデル（約 33MB）を、進み具合を知らせながら端末に置く。vosk のワーカーは同じ URL を取りに来るので、
 * Service Worker がここから（なければ、ブラウザの通信の控えから）返す。
 */

/** public/sw.js と同じ名前 */
export const MODEL_CACHE = "awai-model";

/** これだけの間、何も届かなければ、打ち切る（止まったまま、始められなくならないように） */
const STALL_MS = 30_000;

export interface ModelDeps {
  fetch(url: string, init: { signal: AbortSignal }): Promise<Response>;
  /** 打ち切るまでの時間。テストで短くする */
  stallMs?: number;
  /** 使えない環境（安全でない接続・閲覧の設定）では undefined */
  caches: Pick<CacheStorage, "open"> | undefined;
  note(entry: string): void;
}

export async function fetchModel(
  url: string,
  /** 0〜1。大きさが分からないときは呼ばない */
  onProgress: (ratio: number) => void,
  { fetch, caches, note, stallMs = STALL_MS }: ModelDeps,
): Promise<void> {
  // 置き場が使えなくても、読み込みは続ける
  const failed = (e: unknown) => {
    note(`model-cache:error:${String(e)}`);
    return undefined;
  };
  const cache = await caches?.open(MODEL_CACHE).catch(failed);
  if (await cache?.match(url).catch(failed)) return;
  const stalled = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stalled.abort(new Error("認識データの受信が止まりました")), stallMs);
  };
  try {
    wait();
    const response = await fetch(url, { signal: stalled.signal });
    if (!response.ok || !response.body) throw new Error(`認識データを取得できませんでした（${response.status}）`);
    const total = Number(response.headers.get("content-length"));
    const stored = cache?.put(url, response.clone()).catch(failed);
    const reader = response.body.getReader();
    let done = 0;
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      wait();
      done += chunk.value.byteLength;
      if (total > 0) onProgress(Math.min(1, done / total));
    }
    await stored;
  } finally {
    clearTimeout(timer);
  }
}
