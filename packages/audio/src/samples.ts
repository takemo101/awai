/** 読み込んだ素材。 */
export interface Samples {
  /** 読み込み済みなら何もしない。HTTP の失敗は例外。 */
  load(id: string, url: string): Promise<void>;
  /** 読み込んでいない id は例外。 */
  get(id: string): AudioBuffer;
}

export function createSamples(ctx: AudioContext): Samples {
  const buffers = new Map<string, AudioBuffer>();
  return {
    async load(id, url) {
      if (buffers.has(id)) return;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`音声を読めない：${id}（${res.status}：${url}）`);
      buffers.set(id, await ctx.decodeAudioData(await res.arrayBuffer()));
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
