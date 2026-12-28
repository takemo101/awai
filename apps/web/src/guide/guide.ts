/** 案内の声：事前に作った声を鳴らす。新しい案内が来たら、前の案内は止める。読めないときは、画面の文字だけになる。 */
import { HttpError, type Mixer } from "@sound-adv/audio";
import type { Role } from "@sound-adv/story";
import { messageOf } from "../error-message";
import type { GuideId } from "./messages";

export interface Guide {
  say(id: GuideId | "", delayMs?: number): void;
  hush(): void;
}

/** `onStatus` は、いまの案内が鳴らせなかった理由（鳴らせたら空） */
export function createGuide(mixer: Mixer<Role>, onStatus: (reason: string) => void): Guide {
  const fetched = new Map<GuideId, Promise<AudioBuffer>>();
  const load = (id: GuideId) => {
    let buffer = fetched.get(id);
    if (!buffer) {
      buffer = mixer.decode(`${import.meta.env.BASE_URL}guide/${id}.ogg`).catch((e: unknown) => {
        // 画面に出す理由は、短く（どの案内か・HTTP の状態）
        throw e instanceof HttpError ? new Error(`${id}（${e.status}）`) : e;
      });
      // 失敗は覚えない（次の機会に、取り直す）
      buffer.catch(() => fetched.delete(id));
      fetched.set(id, buffer);
    }
    return buffer;
  };
  /** いちばん新しい依頼。これより前の声は、読み込めても鳴らさない */
  let latest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hush = () => {
    clearTimeout(timer);
    latest++;
    mixer.hush();
  };
  return {
    say(id, delayMs = 0) {
      hush();
      if (!id) return;
      const mine = latest;
      timer = setTimeout(() => {
        load(id).then(
          (buffer) => {
            if (mine !== latest) return;
            onStatus("");
            mixer.announce(buffer);
          },
          (e: unknown) => {
            if (mine === latest) onStatus(messageOf(e));
          },
        );
      }, delayMs);
    },
    hush,
  };
}
