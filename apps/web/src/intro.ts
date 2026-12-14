/**
 * 導入（F18〜F20）の状態遷移。画面（Svelte）から切り離した、純粋な関数。
 * 不変条件：**行き止まりを作らない**。どの状態からも、イベントの列で、`ready` に着ける（F20：マイクが使えなくても遊べる）。
 */
export type IntroStep = "start" | "headphones" | "microphone" | "ready";

/** 声で遊ぶか、キー・タップだけで遊ぶか。`ready` のときだけ決まる。 */
export type InputMode = "voice" | "keys";

export interface IntroState {
  readonly step: IntroStep;
  readonly mode: InputMode | null;
  /** マイクの許可を求めて失敗したときの、利用者に見せる説明 */
  readonly micError: string | null;
}

export type IntroEvent =
  | { type: "start" }
  | { type: "headphonesConfirmed" }
  | { type: "micGranted" }
  | { type: "micFailed"; reason: MicFailure }
  | { type: "useKeysOnly" }
  | { type: "back" };

export type MicFailure = "denied" | "not-found" | "unavailable";

export const initialIntro: IntroState = { step: "start", mode: null, micError: null };

export const micFailureMessage: Record<MicFailure, string> = {
  denied: "マイクの使用が許可されませんでした。キーだけで遊ぶこともできます。",
  "not-found": "マイクが見つかりませんでした。キーだけで遊ぶこともできます。",
  unavailable: "マイクを使えませんでした。キーだけで遊ぶこともできます。",
};

/** 導入の手順の並び（画面の進行表示に使う）。 */
export const introSteps: readonly Exclude<IntroStep, "ready">[] = ["start", "headphones", "microphone"];

/** 無効なイベント（その状態で起きない操作）は、状態を変えずに返す。 */
export function introReducer(state: IntroState, event: IntroEvent): IntroState {
  switch (state.step) {
    case "start":
      return event.type === "start" ? { ...state, step: "headphones" } : state;
    case "headphones":
      if (event.type === "headphonesConfirmed") return { ...state, step: "microphone" };
      if (event.type === "back") return { ...state, step: "start" };
      return state;
    case "microphone":
      if (event.type === "micGranted") return { step: "ready", mode: "voice", micError: null };
      if (event.type === "micFailed") return { ...state, micError: micFailureMessage[event.reason] };
      if (event.type === "useKeysOnly") return { step: "ready", mode: "keys", micError: null };
      if (event.type === "back") return { step: "headphones", mode: null, micError: null };
      return state;
    case "ready":
      return state;
  }
}
