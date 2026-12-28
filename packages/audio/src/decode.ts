/** 音声の HTTP の失敗。呼び出し側は、`status` から自分の文を作れる。 */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, url: string) {
    super(`音声を読めない（${status}：${url}）`);
    this.status = status;
  }
}

/** `url` の音声を取って、展開する。HTTP の失敗は HttpError。覚えない（必要なら、呼び出し側が持つ） */
export async function decodeUrl(ctx: AudioContext, url: string): Promise<AudioBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new HttpError(res.status, url);
  return ctx.decodeAudioData(await res.arrayBuffer());
}
