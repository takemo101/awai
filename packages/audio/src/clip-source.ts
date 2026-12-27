import { createFanout, FRAME, type FrameSource } from "./frames";

/**
 * 試験用：決まった音を、実時間で、フレームにして流す（マイクの代わり。`?fakemic=` で使う）。
 * `play(i)` で、i 番目の音を、1 回だけ流す。何も流さない間は、無音のフレームを流す。
 */
export function clipSource(
  sampleRate: number,
  clips: readonly Float32Array[],
): FrameSource & { play(i: number): void } {
  const fanout = createFanout();
  const queue: Float32Array[] = [];
  const frameMs = (FRAME / sampleRate) * 1000;
  let next = performance.now();
  const timer = setInterval(() => {
    // 時計に追いつくまで、フレームを流す（タイマーの遅れで、実時間より遅くならない）
    while (next <= performance.now()) {
      next += frameMs;
      fanout.emit(queue.shift() ?? new Float32Array(FRAME));
    }
  }, 10);

  return {
    sampleRate,
    subscribe: fanout.subscribe,
    play(i) {
      const clip = clips[i];
      if (!clip) throw new Error(`試験用の音がない：${i}`);
      for (let at = 0; at < clip.length; at += FRAME) {
        const f = new Float32Array(FRAME);
        f.set(clip.subarray(at, at + FRAME));
        queue.push(f);
      }
    },
    async stop() {
      clearInterval(timer);
    },
  };
}
