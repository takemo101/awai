import type { FrameSource } from "@sound-adv/audio";
import type { CommandRecognizer, Option } from "@sound-adv/recognition";
import { resampleTo16k, rms, UtteranceDetector } from "@sound-adv/recognition-engines/signal";
import type { Choice } from "@sound-adv/story";
import type { VoiceEvent, VoicePort } from "./ports";

/** 「もう一度」：選択肢を、読み直す（声でも言える。F28）。 */
const AGAIN: Option = {
  id: "again",
  label: "もう一度",
  spoken: "もう一度",
  vosk: ["もう一度"],
  aliases: ["もういちど", "もう一回", "もういっかい"],
};

const choiceId = (i: number): string => `c${i}`;

const optionsOf = (choices: readonly Choice[]): Option[] => [
  ...choices.map(
    (c, i): Option => ({
      id: choiceId(i),
      label: c.label,
      spoken: c.label,
      vosk: c.forms.vosk,
      aliases: c.forms.aliases,
    }),
  ),
  AGAIN,
];

/** 認識の結果（選択肢の id か null）を、窓の出来事にする。知らない id は契約違反なので、例外。 */
function outcome(choice: string | null, text: string, count: number): VoiceEvent {
  if (choice === null) return { type: "reject", text };
  if (choice === AGAIN.id) return { type: "again", text };
  for (let index = 0; index < count; index++) if (choice === choiceId(index)) return { type: "pick", index, text };
  throw new Error(`知らない選択肢の id：${choice}`);
}

/**
 * 声の窓の実装：取り込んだフレームを発声に区切り、認識して返す。
 * 認識の途中に来た発声は捨てる（結果は 1 つずつ）。閉じたあとに届いた結果は、返さない（前の窓の声で選ばない）。
 */
export function createVoice(
  source: FrameSource,
  recognizer: CommandRecognizer,
  noiseFloor: number,
  resample: (pcm: Float32Array, sampleRate: number) => Promise<Float32Array> = resampleTo16k,
): VoicePort {
  return {
    listen(choices, on) {
      const options = optionsOf(choices);
      const detector = new UtteranceDetector({ sampleRate: source.sampleRate, noiseFloor });
      let open = true;
      let speaking = false;
      let recognizing = false;
      let reported = false;
      /** 話している・認識しているの、どちらかの間を知らせる（変わったときだけ） */
      const report = () => {
        const busy = speaking || recognizing;
        if (!open || busy === reported) return;
        reported = busy;
        on({ type: "busy", busy });
      };
      const recognize = async (pcm: Float32Array, sampleRate: number) => {
        recognizing = true;
        try {
          const r = await recognizer.recognize(await resample(pcm, sampleRate), options);
          if (open) on(outcome(r.choice, r.text, choices.length));
        } catch (e) {
          if (open) on({ type: "error", message: e instanceof Error ? e.message : String(e) });
        } finally {
          recognizing = false;
          report();
        }
      };
      const off = source.subscribe((frame) => {
        if (!open) return;
        const ev = detector.push(frame);
        if (!ev) return;
        speaking = ev.type === "start";
        if (ev.type === "utterance" && !recognizing) {
          on({ type: "heard" });
          void recognize(ev.pcm, ev.sampleRate);
        }
        report();
      });
      return () => {
        open = false;
        off();
      };
    },
  };
}

/** 無音のあいだの RMS の中央値（ノイズフロア）。フレームが届かなければ失敗（マイクが動いていない）。 */
export function calibrate(source: FrameSource, ms = 1200): Promise<number> {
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
