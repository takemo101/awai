import { gainedSource, type Samples } from "./samples";
import { dbToGain } from "./volume";

/** 鳴らし続ける音の 1 層。`db` は、素材の音量からの増減。 */
export interface Layer {
  id: string;
  db: number;
}

/** 鳴らし続ける音を入れ替えるときの、溶かす時間の定数（秒）。止めるまで、その数倍を待つ。 */
const AMBIENCE_FADE = 0.5;

/** 鳴らし続ける音（環境音・心拍など）を、`to` へ流す。返る関数は、この組に入れ替える。 */
export function createAmbience(ctx: AudioContext, samples: Samples, to: AudioNode): (next: readonly Layer[]) => void {
  const layers = new Map<string, { source: AudioBufferSourceNode; gain: GainNode }>();
  return (next) => {
    // 先にすべての音を確かめてから、入れ替える（途中で失敗して、半端な組にしない）
    const wanted = new Map(next.map((l) => [l.id, { buffer: samples.get(l.id), volume: dbToGain(l.db) }]));
    const now = ctx.currentTime;
    for (const [id, layer] of layers) {
      if (wanted.has(id)) continue;
      layer.gain.gain.setTargetAtTime(0, now, AMBIENCE_FADE);
      layer.source.stop(now + AMBIENCE_FADE * 6);
      layers.delete(id);
    }
    for (const [id, { buffer, volume }] of wanted) {
      let layer = layers.get(id);
      if (!layer) {
        layer = gainedSource(ctx, buffer, 0, to);
        layer.source.loop = true;
        layer.source.start();
        layers.set(id, layer);
      }
      layer.gain.gain.setTargetAtTime(volume, now, AMBIENCE_FADE);
    }
  };
}
