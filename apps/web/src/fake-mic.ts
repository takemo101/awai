/** 試験用の声（`fakemic`）：マイクの代わりに、用意した音声を、声の窓が開くたびに順に流す。 */
import { clipSource } from "@sound-adv/audio";
import type { VoicePort } from "@sound-adv/runtime";

/** 試験用の声は、聞き始めてから、この時間のあとに流す */
const FAKE_CUE_MS = 1500;

export async function openFake(context: AudioContext, urls: readonly string[]) {
  const clips = await Promise.all(
    urls.map(async (url) => {
      const decoded = await context.decodeAudioData(await (await fetch(url)).arrayBuffer());
      return decoded.getChannelData(0).slice();
    }),
  );
  return clipSource(context.sampleRate, clips);
}

/** 選択ごとに 1 語を流す。同じ選択の窓を開き直しても（読み直し・再開）、番号は進めない。 */
export function cueOnListen(voice: VoicePort, play: (index: number) => void, count: number): VoicePort {
  let asked: readonly unknown[] | null = null;
  let n = -1;
  let cued = -1;
  return {
    listen(choices, on) {
      if (choices !== asked) {
        asked = choices;
        n++;
      }
      const close = voice.listen(choices, on);
      const mine = n;
      const timer =
        mine < count && cued < mine
          ? setTimeout(() => {
              cued = mine;
              play(mine);
            }, FAKE_CUE_MS)
          : undefined;
      return () => {
        clearTimeout(timer);
        close();
      };
    },
  };
}
