/**
 * セッションの進行（XState）。時間の調停はここだけ（docs/architecture.md）。
 *
 * 一時停止は `paused` への遷移で表し、再開は深い履歴で元の状態へ戻る。状態を出ると呼び出し（再生・声の窓）が止まり、
 * 戻ると起こし直されるので、途中の台詞は最初から鳴り直し、待ち時間は数え直す。
 * そのため、値の初期化は entry ではなく遷移に置く（entry は、戻ったときにも実行される）。
 */
import { assign, emit } from "xstate";
import { choiceState } from "./choice";
import { linesStates } from "./lines";
import { cardOf, initialContext, log, type MachineContext, type SessionEvent } from "./model";
import type { AudioPort, StoryPort, VoicePort } from "./ports";
import { BLOCKED, createSessionSetup, type Prepare, SKIP_CUE } from "./setup";
import { CONFIRM_MS, REVEAL_MS, SCENE_LEAD_MS, SCENE_TAIL_MS } from "./timing";

export function createSessionMachine(story: StoryPort, audio: AudioPort, voice: VoicePort | null, prepare?: Prepare) {
  const s = createSessionSetup(audio, voice, prepare);
  /** 台詞が始まる前に場面を飛ばす */
  const skipAll = {
    target: "lines",
    actions: [...SKIP_CUE, { type: "dropRest", params: { from: 0 } }, "toEnd"],
  } as const;
  /** 次のカード。行き先がないときに呼ぶのは誤りなので、例外 */
  const nextCardOf = ({ cardId, choice }: MachineContext): string => {
    const to = story.next(cardId, choice);
    if (to === null) throw new Error(`次のカードがない：${cardId}`);
    return to;
  };
  return s.createMachine({
    id: "session",
    context: initialContext(story),
    initial: "idle",
    on: { FAILED: { target: ".failed", actions: "fail" } },
    states: {
      idle: {
        on: {
          START: {
            target: "playing",
            actions: assign(({ event }) => ({ cardId: event.from, history: new Set(event.history) })),
          },
        },
      },
      playing: {
        initial: "card",
        on: { PAUSE: "paused" },
        states: {
          hist: { type: "history", history: "deep" },
          card: {
            initial: "load",
            states: {
              // カードの音がそろうまで待つ（そろっていれば、そのまま入る）
              load: {
                invoke: { src: "prepare", input: ({ context }) => ({ card: context.cardId }) },
                on: { DONE: "enter" },
              },
              enter: {
                entry: [
                  assign(({ context }) => ({
                    card: story.card(context.cardId),
                    cues: story.before(context.cardId, context.history),
                    cursor: 0,
                    choice: null,
                    rereads: 0,
                  })),
                  emit(({ context }) => log(`card:${context.cardId}`)),
                  emit(
                    ({ context }): SessionEvent => ({
                      type: "card",
                      card: context.cardId,
                      history: [...context.history],
                    }),
                  ),
                  "cardSound",
                ],
                always: [
                  {
                    guard: ({ context }) =>
                      context.scene === cardOf(context).scene && context.tone === cardOf(context).tone,
                    target: "lead",
                  },
                  { target: "reveal" },
                ],
              },
              reveal: {
                entry: assign(({ context }) => ({ scene: cardOf(context).scene, tone: cardOf(context).tone })),
                after: { [REVEAL_MS]: "lead" },
                on: { SKIP_SCENE: skipAll },
              },
              lead: {
                entry: "enterSounds",
                after: { [SCENE_LEAD_MS]: "lines" },
                on: { SKIP_SCENE: skipAll },
              },
              lines: {
                ...linesStates(s),
                // 行き先が兄弟の状態なので、ここに置く
                onDone: [
                  {
                    // 選んだあとの台詞を終えたときは、もう選ばない
                    guard: ({ context }) => context.choice === null && cardOf(context).choices.length > 0,
                    target: "choice",
                    actions: [
                      assign(({ context }) => ({ choices: cardOf(context).choices.map((c) => c.label) })),
                      "rereadFrom",
                      emit(({ context }) => log(`choices:${context.choices?.join("|")}`)),
                    ],
                  },
                  { target: "tail" },
                ],
              },
              choice: choiceState(s),
              confirm: {
                on: { SKIP_SCENE: { actions: BLOCKED } },
                after: {
                  [CONFIRM_MS]: {
                    target: "lines",
                    actions: assign(({ context }) => ({
                      choices: null,
                      picked: null,
                      heard: null,
                      cues: story.after(context.cardId, context.history),
                      cursor: 0,
                    })),
                  },
                },
              },
              tail: {
                entry: { type: "activity", params: "idle" },
                after: {
                  [SCENE_TAIL_MS]: [
                    {
                      guard: ({ context }) => story.next(context.cardId, context.choice) !== null,
                      target: "load",
                      actions: assign(({ context }) => ({ cardId: nextCardOf(context) })),
                    },
                    { target: "#ended", actions: ["finishSound", emit(log("end"))] },
                  ],
                },
              },
            },
          },
        },
      },
      paused: {
        on: {
          RESUME: "playing.hist",
          SKIP: { guard: "speaking", actions: assign({ skipPending: true }) },
          REPEAT: { guard: "listening", actions: assign({ repeatPending: true }) },
        },
      },
      ended: { id: "ended", type: "final" },
      failed: { type: "final", entry: "silenceSound" },
    },
  });
}
