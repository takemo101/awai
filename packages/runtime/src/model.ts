/** 進行の機械が持つ値と、受ける・出す出来事。 */
import type { CardView, Cue, Role, SoundCue } from "@sound-adv/story";
import type { StoryPort, VoiceEvent } from "./ports";

export type ChoiceBy = "key" | "voice";

export type MachineEvent =
  | { type: "START"; from: string; history: readonly string[] }
  | { type: "CHOOSE"; index: number; by: ChoiceBy }
  | { type: "REPEAT" }
  | { type: "SKIP" }
  | { type: "SKIP_SCENE" }
  | { type: "PAUSE" }
  | { type: "RESUME" }
  | { type: "DONE" }
  | { type: "FAILED"; message: string }
  /** 声の窓の出来事は、包まず、そのまま受ける */
  | VoiceEvent;

export type SessionEvent =
  /** 場面に入った。history は、そこまでの選択の鍵（続きから始めるのに、この 2 つで足りる） */
  | { type: "card"; card: string; history: readonly string[] }
  | { type: "line"; role: Role; text: string }
  | { type: "lineEnd"; role: Role }
  /** 場面を飛ばした（飛ばすものがないときは出ない） */
  | { type: "sceneSkipped" }
  /** 選ぶところで飛ばそうとした（選択は飛ばせない） */
  | { type: "skipBlocked" }
  | { type: "log"; text: string };

export interface MachineContext {
  cardId: string;
  card: CardView | null;
  history: ReadonlySet<string>;
  cues: readonly Cue[];
  cursor: number;
  choice: string | null;
  scene: number | null;
  tone: CardView["tone"];
  choices: readonly string[] | null;
  reading: number | null;
  picked: number | null;
  /** もう一度選べば決まる選択肢（結末へ直行する選択の確認待ち） */
  confirming: number | null;
  rereads: number;
  /** 声の窓が、声を受けている（話している・認識している） */
  voiceBusy: boolean;
  /** 声を受けている間に、読み直す時間が過ぎた（受け終わって決まらなければ、読み直す） */
  rereadDue: boolean;
  heard: string | null;
  voiceError: string | null;
  /** 直近の活動。一時停止中の「飛ばす」「もう一度」を出すかに使う */
  activity: "speaking" | "listening" | "idle";
  skipPending: boolean;
  repeatPending: boolean;
  error: string | null;
}

export const initialContext = (story: StoryPort): MachineContext => ({
  cardId: story.start,
  card: null,
  history: new Set(),
  cues: [],
  cursor: 0,
  choice: null,
  scene: null,
  tone: null,
  choices: null,
  reading: null,
  picked: null,
  confirming: null,
  rereads: 0,
  voiceBusy: false,
  rereadDue: false,
  heard: null,
  voiceError: null,
  activity: "idle",
  skipPending: false,
  repeatPending: false,
  error: null,
});

export const cueAt = (c: MachineContext): Cue | undefined => c.cues[c.cursor];
export const soundsAt = (c: MachineContext): readonly SoundCue[] => {
  const cue = cueAt(c);
  return cue?.kind === "sfx" ? cue.sounds : [];
};
export const lineAt = (c: MachineContext) => {
  const cue = cueAt(c);
  if (cue?.kind !== "line") throw new Error("鳴らす台詞がない");
  return cue;
};
export const cardOf = (c: MachineContext): CardView => {
  if (!c.card) throw new Error("カードがない");
  return c.card;
};
export const log = (text: string): SessionEvent => ({ type: "log", text });
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
