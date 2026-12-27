/** 案内の声：文をワーカーで合成して鳴らす。新しい文が来たら、前の文は止める。使えないときは、画面の文字だけになる。 */
import type { Mixer } from "@sound-adv/audio";
import type { Role } from "@sound-adv/story";
import type { GuideReply, GuideRequest } from "./worker";

export interface Guide {
  say(text: string, delayMs?: number): void;
  hush(): void;
}

export function createGuide(mixer: Mixer<Role>, onError: (reason: string) => void): Guide {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const send = (request: GuideRequest) => worker.postMessage(request);
  /** いちばん新しい依頼。これより前の合成は、届いても鳴らさない */
  let latest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  worker.onmessage = ({ data }: MessageEvent<GuideReply>) => {
    if ("error" in data) onError(data.error);
    else if (data.id === latest) mixer.announce(data.audio as Float32Array<ArrayBuffer>, data.sampleRate);
  };
  worker.onerror = (e) => onError(e.message);
  send({ id: latest, text: "" }); // 先に読み込んでおく

  const hush = () => {
    clearTimeout(timer);
    latest++;
    mixer.hush();
  };
  return {
    say(text, delayMs = 0) {
      hush();
      if (!text) return;
      const id = latest;
      timer = setTimeout(() => send({ id, text }), delayMs);
    },
    hush,
  };
}
