import type { Route } from "@sound-adv/audio";
import type { Role } from "@sound-adv/story";

/** 役ごとの聞こえ方：音量（dB）、こもらせるか（心の声）。コメントは左右を毎回ずらして通知の読み上げらしくし、選択肢の読み上げは少し響かせる。 */
export const ROUTES: Record<Role, Route> = {
  N: { gainDb: 0 },
  I: { gainDb: -2, muffled: true },
  ほし: { gainDb: 0 },
  C: { gainDb: -2, scatter: true, notice: true },
  DM: { gainDb: -1 },
  同僚: { gainDb: -1 },
  事務所: { gainDb: -2 },
  上司: { gainDb: 0 },
  選択: { gainDb: -1, muffled: true, reverb: true },
};
