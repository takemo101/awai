/** 端末の中（localStorage）に、続きと設定を残す。外へは送らない。読んだ値は、ここで一度だけ検査する。 */
import { MAX_VOLUME } from "@sound-adv/audio";
import { choiceKey, type Story } from "@sound-adv/story";
import { messageOf } from "./error-message";
import { MODE_LABELS, type TextMode } from "./game/text";

/** 続きから始めるのに要るもの：いまの場面と、そこまでの選択の鍵 */
export interface Progress {
  card: string;
  history: readonly string[];
}

export interface Preferences {
  mode: TextMode;
  /** 全体の音量（％） */
  volume: number;
}

/** 音量のつまみの下限（％） */
export const MIN_VOLUME_PERCENT = 10;

const PROGRESS_KEY = "awai:progress:v1";
const PREFERENCES_KEY = "awai:preferences:v1";

export function createSave(
  storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
  note: (entry: string) => void,
) {
  // 保存が使えない環境（閲覧の設定など）でも、遊べるようにする。理由は記録に残す
  const read = (key: string): unknown => {
    try {
      const text = storage().getItem(key);
      return text === null ? null : JSON.parse(text);
    } catch (e) {
      note(`save:error:${messageOf(e)}`);
      return null;
    }
  };
  const write = (key: string, value: object | null): void => {
    try {
      if (value === null) storage().removeItem(key);
      else storage().setItem(key, JSON.stringify(value));
    } catch (e) {
      note(`save:error:${messageOf(e)}`);
    }
  };

  return {
    /** 続き。ないか、いまの物語に合わなければ null */
    progress(story: Story): Progress | null {
      const saved = read(PROGRESS_KEY);
      if (typeof saved !== "object" || saved === null || !("card" in saved) || !("history" in saved)) return null;
      const { card, history } = saved;
      if (typeof card !== "string" || !story.cards.includes(card) || !Array.isArray(history)) return null;
      const keys = new Set(story.cards.flatMap((id) => story.card(id).choices.map((c) => choiceKey(id, c.label))));
      if (!history.every((key): key is string => typeof key === "string" && keys.has(key))) return null;
      return { card, history };
    },
    /** 場面に入るたびに残す。最初の場面に何も選ばずにいる間は、続きはない */
    saveProgress(story: Story, { card, history }: Progress): void {
      write(PROGRESS_KEY, card === story.start && history.length === 0 ? null : { card, history });
    },
    clearProgress(): void {
      write(PROGRESS_KEY, null);
    },
    preferences(): Partial<Preferences> {
      const saved = read(PREFERENCES_KEY);
      if (typeof saved !== "object" || saved === null) return {};
      const found: Partial<Preferences> = {};
      if ("mode" in saved && typeof saved.mode === "string" && Object.hasOwn(MODE_LABELS, saved.mode))
        found.mode = saved.mode as TextMode;
      // 大きすぎる値は、使わない（N5）
      if ("volume" in saved && typeof saved.volume === "number" && saved.volume >= MIN_VOLUME_PERCENT)
        found.volume = Math.min(saved.volume, Math.round(MAX_VOLUME * 100));
      return found;
    },
    savePreferences(preferences: Preferences): void {
      write(PREFERENCES_KEY, preferences);
    },
  };
}
