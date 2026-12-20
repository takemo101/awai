import { workerClient, type Client } from "../../../tts/src/web/client";
import type { Mixer } from "../mixer";

/** システム音声の声（chibi-tts）。選択肢の語は mio のほうが、書き起こしの誤りが少なかった（スパイク E）。 */
const VOICE = "mio";

/**
 * システム音声：案内を、実行時に、ブラウザ内（ワーカー）で合成して鳴らす（chibi-tts。モデルは自前のサーバーから配る）。
 * 読み込めなければ、`say` は、文字だけを返す（呼び出し側が字幕に出す）。失敗を、別の音で隠さない。
 */
export class SystemVoice {
  private readonly cache = new Map<string, AudioBuffer>();

  private constructor(
    private readonly ctx: AudioContext,
    private readonly mixer: Mixer,
    private readonly client: Client | null,
    readonly loadMs: number,
    readonly error: string | null,
  ) {}

  /** `enabled: false`（`?sys=0`）：システム音声を使わない（文字だけ）。 */
  static async start(ctx: AudioContext, mixer: Mixer, enabled = true, base = "/models"): Promise<SystemVoice> {
    if (!enabled) return new SystemVoice(ctx, mixer, null, 0, "使わない設定（?sys=0）");
    const t0 = performance.now();
    try {
      const client = workerClient();
      await client.load(base, true);
      return new SystemVoice(ctx, mixer, client, performance.now() - t0, null);
    } catch (e) {
      return new SystemVoice(ctx, mixer, null, performance.now() - t0, e instanceof Error ? e.message : String(e));
    }
  }

  get available(): boolean {
    return this.client !== null;
  }

  /** 合成して、いまから鳴らす。鳴り終わるまで待つ。合成の時間（ms）と、鳴った長さ（秒）を返す。使えないときは null。 */
  async say(text: string): Promise<{ synthMs: number; sec: number } | null> {
    if (!this.client) return null;
    let buf = this.cache.get(text);
    let synthMs = 0;
    if (!buf) {
      const r = await this.client.speak(text, VOICE);
      if (r.audio.length === 0) throw new Error(`システム音声：音声が空：「${text}」`);
      buf = this.ctx.createBuffer(1, r.audio.length, r.sampleRate);
      buf.copyToChannel(r.audio as Float32Array<ArrayBuffer>, 0);
      this.cache.set(text, buf);
      synthMs = r.ms;
    }
    const end = this.mixer.system(buf, this.ctx.currentTime + 0.1);
    await new Promise((r) => setTimeout(r, Math.max(0, (end - this.ctx.currentTime) * 1000) + 150));
    return { synthMs, sec: buf.duration };
  }
}
