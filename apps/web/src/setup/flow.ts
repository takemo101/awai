/**
 * 遊び始める前の準備（タイトル → 耳 → 声 → 文字。F18・F19）の状態遷移。画面（Svelte）から切り離した、純粋な関数。
 * 不変条件：**行き止まりを作らない**。左右を聞き違えても、マイクが使えなくても、声を使わなくても、文字の画面に着ける（F20）。
 */
import type { Screen } from "../screen";

export type SetupStep = "title" | "ear" | "voice" | "text";

/** 左右（-1 が左、1 が右） */
export type Side = -1 | 1;

export type MicState = "untried" | "preparing" | "ready" | "failed" | "skipped";

export interface SetupState {
  readonly step: SetupStep;
  /** 鳴らして、答えを待っている「最初の音」の側 */
  readonly earAsking: Side | null;
  /** 直近の答え。一度でも答えれば、聞き違いでも、先へ進める */
  readonly earResult: "ok" | "wrong" | null;
  readonly mic: MicState;
}

export type SetupEvent =
  | { type: "next" }
  | { type: "back" }
  | { type: "tonesPlayed"; first: Side }
  | { type: "earAnswered"; side: Side }
  | { type: "micRequested" }
  | { type: "micReady" }
  | { type: "micFailed" }
  | { type: "micSkipped" };

export const initialSetup = (step: SetupStep = "title"): SetupState => ({
  step,
  earAsking: null,
  earResult: null,
  mic: "untried",
});

/** いまの画面の「次へ」を押せるか。文字の画面の先は、「物語を始める」（この遷移の外）。 */
export function canProceed(state: SetupState): boolean {
  switch (state.step) {
    case "title":
      return true;
    case "ear":
      return state.earResult !== null;
    case "voice":
      // 準備中でも先へ進める（認識の読み込みは、裏で続く）
      return state.mic === "preparing" || state.mic === "ready" || state.mic === "failed";
    case "text":
      return false;
  }
}

/** 「声」の画面で、マイクを試している最中か（大きさの棒と、球の反応は、この間だけ） */
export const testingMic = (screen: Screen, { step, mic }: SetupState): boolean =>
  screen === "setup" && step === "voice" && mic === "ready";

const NEXT: Record<SetupStep, SetupStep> = { title: "ear", ear: "voice", voice: "text", text: "text" };
const BACK: Record<SetupStep, SetupStep> = { title: "title", ear: "title", voice: "ear", text: "voice" };

/** 無効なイベント（その状態で起きない操作）は、状態を変えずに返す。 */
export function setupReducer(state: SetupState, event: SetupEvent): SetupState {
  switch (event.type) {
    case "next":
      return canProceed(state) ? { ...state, step: NEXT[state.step] } : state;
    case "back":
      return state.step === "title" ? state : { ...state, step: BACK[state.step] };
    case "tonesPlayed":
      return state.step === "ear" ? { ...state, earAsking: event.first } : state;
    case "earAnswered":
      if (state.step !== "ear" || state.earAsking === null) return state;
      return { ...state, earAsking: null, earResult: event.side === state.earAsking ? "ok" : "wrong" };
    case "micRequested":
      return state.mic === "untried" || state.mic === "skipped" ? { ...state, mic: "preparing" } : state;
    // 準備中でないときの結果（声を使わないと決めたあとに届いたもの）は、捨てる
    case "micReady":
      return state.mic === "preparing" ? { ...state, mic: "ready" } : state;
    case "micFailed":
      return state.mic === "preparing" ? { ...state, mic: "failed" } : state;
    case "micSkipped":
      if (state.step !== "voice" || state.mic === "ready" || state.mic === "failed") return state;
      return { ...state, step: "text", mic: "skipped" };
  }
}
