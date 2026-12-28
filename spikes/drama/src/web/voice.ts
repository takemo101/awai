import type { CommandRecognizer, Option } from "../../../../packages/recognition/src/index";
import {
  createRecognizer,
  type RecognizerKind,
  resampleTo16k,
  rms,
  UtteranceDetector,
} from "../../../../packages/recognition-engines/src/index";
import type { FrameSource } from "./mic";

export type VoiceEvent =
  /** 発声が始まった */
  | { type: "speech" }
  /** 発声が終わった（認識の結果を待たずに、確認音を鳴らすための合図。F4） */
  | { type: "heard" }
  /** 認識の結果。`choice` は、いまの選択肢の id か、棄却（null）。`ms` は、発声の終わりから、結果までの時間 */
  | { type: "result"; choice: string | null; text: string; ms: number }
  | { type: "error"; message: string };

export interface VoiceWindow {
  /** 自分の声（読み直し・促し）を、聞かないように、止める。発声の途中は、捨てる */
  pause(): void;
  resume(): void;
  close(): void;
}

/** 無音のあいだの RMS の中央値（ノイズフロア）。フレームが届かなければ、例外（マイクが動いていない）。 */
export function calibrate(source: FrameSource, ms: number): Promise<number> {
  const { promise, resolve, reject } = Promise.withResolvers<number>();
  const levels: number[] = [];
  const off = source.subscribe((f) => levels.push(rms(f)));
  setTimeout(() => {
    off();
    if (levels.length === 0) return reject(new Error("マイクからフレームが届かない"));
    levels.sort((a, b) => a - b);
    resolve(levels[Math.floor(levels.length / 2)] ?? 0);
  }, ms);
  return promise;
}

export interface VoiceAssets {
  voskModelUrl: string;
  sherpaBaseUrl: string;
}

export class Voice {
  private constructor(
    readonly source: FrameSource,
    private readonly recognizer: CommandRecognizer,
    readonly noiseFloor: number,
  ) {}

  /** 認識エンジンを読み込み、無音でノイズフロアを測る（利用者は、静かにしておく）。 */
  static async start(
    source: FrameSource,
    kind: RecognizerKind,
    assets: VoiceAssets,
    onStatus: (s: string) => void,
  ): Promise<Voice> {
    const recognizer = createRecognizer(
      kind === "vosk" ? { kind, modelUrl: assets.voskModelUrl } : { kind, baseUrl: assets.sherpaBaseUrl },
    );
    await recognizer.load(onStatus);
    onStatus("静かにしてください（雑音の大きさを測ります）…");
    const noiseFloor = await calibrate(source, 1200);
    return new Voice(source, recognizer, noiseFloor);
  }

  /** マイクの取り込みを止める（ブラウザのマイク使用中の表示が消える）。 */
  stop(): Promise<void> {
    return this.source.stop();
  }

  get engine(): string {
    return this.recognizer.label;
  }

  /** 声の窓を開く：発声を 1 つずつ区切り、選択肢に照合して、出来事を返す。 */
  openWindow(options: readonly Option[], onEvent: (e: VoiceEvent) => void): VoiceWindow {
    const detector = new UtteranceDetector({ sampleRate: this.source.sampleRate, noiseFloor: this.noiseFloor });
    let paused = false;
    let recognizing = false;
    let closed = false;
    const emit = (e: VoiceEvent) => {
      if (!closed) onEvent(e);
    };
    const off = this.source.subscribe((frame) => {
      if (paused || closed) return;
      for (const ev of detector.push(frame)) {
        if (ev.type === "start") emit({ type: "speech" });
        if (ev.type !== "utterance") continue;
        if (recognizing) continue; // 認識の途中に来た発声は、捨てる（結果を、1 つずつ返す）
        recognizing = true;
        const endedAt = performance.now();
        emit({ type: "heard" });
        void this.recognize(ev.pcm, ev.sampleRate, options)
          .then((r) => {
            if (!paused) emit({ type: "result", choice: r.choice, text: r.text, ms: performance.now() - endedAt });
          })
          .catch((e: unknown) => emit({ type: "error", message: e instanceof Error ? e.message : String(e) }))
          .finally(() => {
            recognizing = false;
          });
      }
    });
    return {
      pause: () => {
        paused = true;
        detector.reset();
      },
      resume: () => {
        detector.reset();
        paused = false;
      },
      close: () => {
        closed = true;
        off();
      },
    };
  }

  private async recognize(pcm: Float32Array, sampleRate: number, options: readonly Option[]) {
    return this.recognizer.recognize(await resampleTo16k(pcm, sampleRate), options);
  }
}
