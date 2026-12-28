import { decodeUrl, HttpError } from "./decode";

/** 読み込んだ素材。 */
export interface Samples {
  /** 読み込み済み・読み込み中なら、重ねて取らない。HTTP の失敗は例外（次の呼び出しで取り直す）。 */
  load(id: string, url: string): Promise<void>;
  loaded(id: string): boolean;
  /** これ以外の素材を手放す（展開した音は大きい）。鳴っている音は、鳴り続ける */
  keep(ids: ReadonlySet<string>): void;
  /** 読み込んでいない id は例外。 */
  get(id: string): AudioBuffer;
}

export function createSamples(ctx: AudioContext): Samples {
  const buffers = new Map<string, AudioBuffer>();
  const pending = new Map<string, Promise<void>>();
  const fetchSample = async (id: string, url: string) => {
    try {
      buffers.set(id, await decodeUrl(ctx, url));
    } catch (e) {
      if (e instanceof HttpError) throw new Error(`音声を読めない：${id}（${e.status}：${url}）`);
      throw e;
    }
  };
  return {
    load(id, url) {
      if (buffers.has(id)) return Promise.resolve();
      let loading = pending.get(id);
      if (!loading) {
        loading = fetchSample(id, url).finally(() => pending.delete(id));
        pending.set(id, loading);
      }
      return loading;
    },
    loaded: (id) => buffers.has(id),
    keep(ids) {
      for (const id of buffers.keys()) if (!ids.has(id)) buffers.delete(id);
    },
    get(id) {
      const buf = buffers.get(id);
      if (!buf) throw new Error(`読み込んでいない音声：${id}`);
      return buf;
    },
  };
}

/** バッファを、自分の音量を持つ音源にする */
export function gainedSource(ctx: AudioContext, buffer: AudioBuffer, volume: number, to: AudioNode) {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.connect(gain).connect(to);
  return { source, gain };
}
