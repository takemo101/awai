import type { Option } from "../commands";
import { matchOption } from "../match";
import type { Recognition } from "./types";

/** `at` は結果確定時の performance.now()。呼び出し側が発声終了時刻との差で遅延を出す。 */
export type LiveResult = Omit<Recognition, "ms"> & { at: number };

/** Web Speech API は録音済み音声を受け取れないため、試行窓の間だけライブで起動する（ベースライン用）。 */
export class WebSpeechLive {
  readonly id = "webspeech";
  readonly label = "Web Speech API (ja-JP)";
  private rec: any = null;

  static available(): boolean {
    return "SpeechRecognition" in window || "webkitSpeechRecognition" in window;
  }

  /** 窓の開始時に呼ぶ。stop() 後または発話確定で結果を返す。tStart は計測基準（performance.now()）。 */
  start(options: Option[]): { result: Promise<LiveResult | null>; stop: () => void } {
    const Ctor = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    const rec = new Ctor();
    this.rec = rec;
    rec.lang = "ja-JP";
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.continuous = false;
    const result = new Promise<LiveResult | null>((resolve) => {
      let got = false;
      rec.onresult = (e: any) => {
        got = true;
        const alts: string[] = Array.from(e.results[0] as ArrayLike<{ transcript: string }>).map((a) => a.transcript);
        const hit = alts.map((t) => ({ t, m: matchOption(t, options) })).find((x) => x.m.choice);
        resolve({ text: alts.join(" | "), choice: hit?.m.choice ?? null, at: performance.now() });
      };
      rec.onerror = () => resolve(null);
      rec.onend = () => { if (!got) resolve(null); };
    });
    rec.start();
    return { result, stop: () => { try { rec.stop(); } catch { /* 既に停止 */ } } };
  }
}
