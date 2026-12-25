/** 声で選ぶための一式：取り込み（マイクか、試験用の音）・認識エンジンの読み込み・雑音の測定。 */
import { clipSource, openMic } from "@sound-adv/audio";
import { createRecognizer, rms } from "@sound-adv/recognition-engines";
import { calibrate, createVoice, type VoicePort } from "@sound-adv/runtime";

const ASSETS = { voskModelUrl: "/models/vosk-model-small-ja-0.22.tar.gz", sherpaBaseUrl: "/sherpa/" };
/** 試験用の声は、聞き始めてから、この時間のあとに流す */
const FAKE_CUE_MS = 1500;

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
  report(status: string): void;
}

async function openFake(context: AudioContext, urls: readonly string[]) {
  const clips = await Promise.all(
    urls.map(async (url) => {
      const decoded = await context.decodeAudioData(await (await fetch(url)).arrayBuffer());
      return decoded.getChannelData(0).slice();
    }),
  );
  return clipSource(context.sampleRate, clips);
}

export async function createVoiceRig({ context, fakeClipUrls, report }: VoiceRigOptions): Promise<VoiceRig> {
  report("声の準備をしています…（初回は、約 50MB の読み込みがあります）");
  const fake = fakeClipUrls.length > 0 ? await openFake(context, fakeClipUrls) : null;
  const source = fake ?? (await openMic(context));
  try {
    let level = 0;
    source.subscribe((frame) => {
      level += (rms(frame) - level) * 0.5;
    });
    const recognizer = createRecognizer("vosk", ASSETS);
    await recognizer.load(report);
    report("静かにしてください（雑音の大きさを測ります）…");
    const voice = createVoice(source, recognizer, await calibrate(source, 1200));
    // 試験用：選択ごとに 1 語。同じ選択の窓を開き直しても（読み直し・再開）、番号は進めない
    let asked: readonly unknown[] | null = null;
    let n = -1;
    let cued = -1;
    const port: VoicePort = fake
      ? {
          listen(choices, on) {
            if (choices !== asked) {
              asked = choices;
              n++;
            }
            const close = voice.listen(choices, on);
            const mine = n;
            const timer =
              mine < fakeClipUrls.length && cued < mine
                ? setTimeout(() => {
                    cued = mine;
                    fake.play(mine);
                  }, FAKE_CUE_MS)
                : undefined;
            return () => {
              clearTimeout(timer);
              close();
            };
          },
        }
      : voice;
    return { port, engine: recognizer.label, level: () => level, stop: () => source.stop() };
  } catch (e) {
    await source.stop();
    throw e;
  }
}
