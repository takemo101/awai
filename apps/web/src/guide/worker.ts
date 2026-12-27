// 案内の声の合成（chibi-tts）。長い文でも画面を止めないように、ワーカーで動かす。モデルは、自前のサーバーから配る。
import { limitPeak, load, type Speaker } from "chibi-runtime/tts";

const VOICE = "mio";
/** 合成の声は −14.5 dBFS ほどで出るので、物語の声（−19 dBFS 付近）に揃える */
const TRIM = 10 ** (-4.5 / 20);
const ctx = self as unknown as {
  postMessage(message: GuideReply, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<GuideRequest>) => void) | null;
};

export interface GuideRequest {
  id: number;
  /** 空なら、読み込みだけ */
  text: string;
}
export type GuideReply = { id: number; audio: Float32Array; sampleRate: number } | { id: number; error: string };

let speaker: Promise<Speaker> | null = null;

ctx.onmessage = async ({ data: { id, text } }) => {
  try {
    speaker ??= load("chibi-tts", { base: "/models", cache: true });
    const s = await speaker;
    if (!text) return;
    const { audio, sampleRate } = s.speak(text, { voice: VOICE });
    limitPeak(audio);
    for (let i = 0; i < audio.length; i++) audio[i] = (audio[i] as number) * TRIM;
    ctx.postMessage({ id, audio, sampleRate }, [audio.buffer]);
  } catch (e) {
    ctx.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
