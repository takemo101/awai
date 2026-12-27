import type { Layer } from "./ambience";
import { gainedSource, type Samples } from "./samples";
import { dbToGain } from "./volume";

/** 一度だけ鳴らす音。`at` 秒後に始め、`seconds` があれば、その長さで消え入る。 */
export interface OneShot extends Layer {
  at: number;
  seconds: number | null;
}

/** 効果音を途中で切るとき・止めるときの、消え入る秒。 */
const CUE_FADE = 0.3;
const CUE_STOP = 0.04;

/** 効果音を鳴らし、すべて鳴り終わるか、`signal` で止まるまで待つ。読み込んでいない id は例外。 */
export async function playCue(
  ctx: AudioContext,
  samples: Samples,
  to: AudioNode,
  sounds: readonly OneShot[],
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) return;
  const now = ctx.currentTime;
  // 先にすべての音を確かめる（途中で失敗して、止められない音が残らないように）
  const wanted = sounds.map((s) => ({ s, buffer: samples.get(s.id) }));
  const voices = wanted.map(({ s, buffer }) => {
    const volume = dbToGain(s.db);
    const { source, gain } = gainedSource(ctx, buffer, volume, to);
    const { promise, resolve } = Promise.withResolvers<void>();
    source.onended = () => resolve();
    const start = now + s.at;
    source.start(start);
    if (s.seconds !== null && s.seconds < buffer.duration) {
      const end = start + s.seconds;
      gain.gain.setValueAtTime(volume, Math.max(start, end - CUE_FADE));
      gain.gain.linearRampToValueAtTime(0, end);
      source.stop(end);
    }
    return { source, gain, ended: promise };
  });
  const halt = () => {
    const at = ctx.currentTime;
    for (const { source, gain } of voices) {
      // 予約を取り消すと元の音量に戻るので、いまの音量から下げる
      const volume = gain.gain.value;
      gain.gain.cancelScheduledValues(at);
      gain.gain.setValueAtTime(volume, at);
      gain.gain.setTargetAtTime(0, at, CUE_STOP / 4);
      source.stop(at + CUE_STOP);
    }
  };
  signal?.addEventListener("abort", halt, { once: true });
  await Promise.all(voices.map((v) => v.ended));
  signal?.removeEventListener("abort", halt);
}
