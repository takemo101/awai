/** 声で選ぶための一式：取り込み（マイクか、試験用の音）・認識エンジンの読み込み・雑音の測定。 */
import { openMic } from "@sound-adv/audio";
import type { createRecognizer } from "@sound-adv/recognition-engines";
import { rms } from "@sound-adv/recognition-engines/signal";
import { calibrate, createVoice, type VoicePort } from "@sound-adv/runtime";
import type { Story } from "@sound-adv/story";
import { cueOnListen, openFake } from "./fake-mic";
import { loadOnce } from "./load-once";
import { fetchModel } from "./model-cache";

const BASE = import.meta.env.BASE_URL;
const ASSETS = {
  voskModelUrl: `${BASE}models/vosk-model-small-ja-0.22-grammar.tar.gz`,
  sherpaBaseUrl: `${BASE}sherpa/`,
};

/** 声の準備の様子。`progress`（0〜1）は、認識データを読み込んでいる間だけ */
export type VoiceReport = (status: string, progress?: number) => void;

export interface VoiceRig {
  port: VoicePort;
  /** 認識エンジンの名前 */
  engine: string;
  /** いまのマイクの大きさ（ならした RMS） */
  level(): number;
  /** 取り込みを止める（ブラウザのマイク使用中の表示が消える） */
  stop(): Promise<void>;
}

export interface VoiceRigOptions {
  context: AudioContext;
  /** 空でなければ、マイクの代わりに、この音声を、声の窓が開くたびに順に流す */
  fakeClipUrls: readonly string[];
  report: VoiceReport;
  /** `recognizerLoader` の戻り値。開き直しても、同じものを使う */
  recognizer(report: VoiceReport): Promise<ReturnType<typeof createRecognizer>>;
}

/** 認識エンジンの読み込み（モデルは約 33MB）。 */
export const recognizerLoader = (note: (entry: string) => void) =>
  loadOnce(async (report: VoiceReport) => {
    // エンジン（約 6MB）は、声を使うと決めてから読む
    const engines = await import("@sound-adv/recognition-engines");
    await fetchModel(
      ASSETS.voskModelUrl,
      // 読み上げが細かく鳴り続けないように、文は 1 割ごとに変える（棒は、そのつど進む）
      (ratio) => report(`認識データを読み込んでいます…（${Math.floor(ratio * 10) * 10}%）`, ratio),
      { fetch: (url, init) => fetch(url, init), caches: globalThis.caches, note },
    );
    report("認識の準備をしています…");
    const recognizer = engines.createRecognizer("vosk", ASSETS);
    // エンジンの様子の文（開発者向け）は出さず、上の「準備をしています」のままにする
    await recognizer.load(() => {});
    return recognizer;
  });

/** 試験用の声（`fakemic`）の言葉を、生成済みの選択肢の声の URL にする。 */
export function fakeClipUrls(story: Story, labels: readonly string[]): string[] {
  const clips = story.clips();
  return labels.map((label) => {
    const clip = clips.find((c) => c.role === "選択" && c.text === label);
    if (!clip) throw new Error(`試験用の声がない：${label}`);
    return `${BASE}voices/${clip.id}.ogg`;
  });
}

export async function createVoiceRig({
  context,
  fakeClipUrls,
  report,
  recognizer: load,
}: VoiceRigOptions): Promise<VoiceRig> {
  report("声の準備をしています…（初回は、約 33MB の読み込みがあります）");
  const fake = fakeClipUrls.length > 0 ? await openFake(context, fakeClipUrls) : null;
  const source = fake ?? (await openMic(context));
  try {
    let level = 0;
    source.subscribe((frame) => {
      level += (rms(frame) - level) * 0.5;
    });
    const recognizer = await load(report);
    report("静かにしてください（雑音の大きさを測ります）…");
    const voice = createVoice(source, recognizer, await calibrate(source, 1200));
    const port = fake ? cueOnListen(voice, (i) => fake.play(i), fakeClipUrls.length) : voice;
    return { port, engine: recognizer.label, level: () => level, stop: () => source.stop() };
  } catch (e) {
    await source.stop();
    throw e;
  }
}
