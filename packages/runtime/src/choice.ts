/** 選択肢の読み上げ、確かめ、声の窓の状態。 */
import { assign, emit, not, raise } from "xstate";
import { cardOf, log } from "./model";
import { BLOCKED, OPEN_WINDOW, type SessionSetup, SKIP_CUE } from "./setup";
import { choicePan, MAX_REREADS, REREAD_LIMIT_MS, REREAD_MS, roleGapMs, SETTLE_MS } from "./timing";

export const choiceState = (s: SessionSetup) =>
  s.createStateConfig({
    initial: "reading",
    on: {
      CHOOSE: [
        { guard: not("valid") },
        { guard: "stillAsking" },
        {
          guard: "unconfirmed",
          target: ".asking",
          reenter: true,
          actions: [
            assign(({ event }) => ({ confirming: event.index, reading: null, voiceError: null })),
            emit(({ context }) => log(`confirm:${context.card?.choices[context.confirming ?? -1]?.label}`)),
          ],
        },
        {
          target: "confirm",
          actions: [
            { type: "pick", params: ({ event }) => ({ index: event.index }) },
            { type: "logPick", params: ({ event }) => ({ by: event.by }) },
            "logPicked",
          ],
        },
      ],
    },
    states: {
      reading: {
        // 場面を飛ばしても、選ぶのは利用者。読み上げだけを飛ばして、声の窓を開く
        on: { SKIP_SCENE: { target: "#listening", actions: [...SKIP_CUE, ...OPEN_WINDOW] } },
        id: "reading",
        initial: "option",
        states: {
          option: {
            entry: { type: "activity", params: "speaking" },
            always: { guard: "skipPending", target: "gap", actions: "clearSkip" },
            invoke: {
              src: "play",
              input: ({ context }) => {
                const choices = cardOf(context).choices;
                const i = context.reading ?? 0;
                const choice = choices[i];
                if (!choice) throw new Error(`読み上げる選択肢がない：${i}`);
                return { role: "選択", clip: choice.clip, pan: choicePan(i, choices.length) };
              },
            },
            on: { PLAYED: "gap", SKIP: "gap" },
          },
          gap: {
            entry: { type: "activity", params: "idle" },
            after: {
              [roleGapMs.選択]: [
                {
                  guard: ({ context }) => (context.reading ?? 0) + 1 < cardOf(context).choices.length,
                  target: "option",
                  actions: assign(({ context }) => ({ reading: (context.reading ?? 0) + 1 })),
                },
                { target: "#listening", actions: OPEN_WINDOW },
              ],
            },
          },
        },
      },
      /** 確かめの文を読み上げてから、もう一度聞く（飛ばせる） */
      asking: {
        initial: "prompt",
        on: { SKIP_SCENE: { target: "#listening", actions: [...SKIP_CUE, ...OPEN_WINDOW] } },
        states: {
          prompt: {
            entry: { type: "activity", params: "speaking" },
            always: { guard: "skipPending", target: "gap", actions: "clearSkip" },
            invoke: {
              src: "play",
              input: ({ context }) => {
                const clip = cardOf(context).choices[context.confirming ?? -1]?.confirm;
                if (!clip) throw new Error("確かめる声がない");
                return { role: "選択", clip };
              },
            },
            on: { PLAYED: "gap", SKIP: "gap" },
          },
          gap: {
            entry: { type: "activity", params: "idle" },
            after: { [roleGapMs.選択]: { target: "#listening", actions: OPEN_WINDOW } },
          },
        },
      },
      listening: {
        id: "listening",
        initial: "settling",
        entry: [
          // 窓は入り直すたびに開き直すので、前の窓の声の状態は持ち越さない（再開でも同じ）
          assign({ voiceBusy: false, rereadDue: false }),
          { type: "activity", params: "listening" },
          { type: "setListening", params: true },
        ],
        exit: { type: "setListening", params: false },
        always: {
          guard: "repeatPending",
          target: "reading",
          actions: [assign({ repeatPending: false }), "rereadFrom"],
        },
        on: {
          REPEAT: { target: "reading", actions: "rereadFrom" },
          SKIP_SCENE: { actions: BLOCKED },
        },
        after: {
          [REREAD_MS]: [
            // 話している途中や認識中は、窓を閉じない（答えを捨てない）。受け終わってから読み直す
            { guard: ({ context }) => context.voiceBusy, actions: assign({ rereadDue: true }) },
            {
              guard: ({ context }) => context.rereads < MAX_REREADS,
              target: "reading",
              actions: [assign(({ context }) => ({ rereads: context.rereads + 1 })), "rereadFrom"],
            },
          ],
          [REREAD_LIMIT_MS]: {
            guard: ({ context }) => context.rereads < MAX_REREADS,
            target: "reading",
            actions: [assign(({ context }) => ({ rereads: context.rereads + 1 })), "rereadFrom"],
          },
        },
        states: {
          settling: { after: { [SETTLE_MS]: "open" } },
          open: {
            // `choices` は写さず渡す（声の側が、配列の同一性で窓を見分ける）
            invoke: { src: "listen", input: ({ context }) => ({ choices: cardOf(context).choices }) },
            on: {
              pick: {
                actions: [
                  assign(({ event }) => ({ heard: event.text })),
                  "logHeard",
                  raise(({ event }) => ({ type: "CHOOSE", index: event.index, by: "voice" })),
                ],
              },
              again: {
                target: "#reading",
                actions: ["rereadFrom", assign(({ event }) => ({ heard: event.text })), "logHeard"],
              },
              reject: {
                actions: [
                  assign(({ event }) => ({ heard: event.text, voiceError: null })),
                  "logHeard",
                  { type: "tick", params: "rejected" },
                  emit(log("rejected")),
                ],
              },
              heard: { actions: { type: "tick", params: "heard" } },
              busy: [
                {
                  // 受け終わって、まだ決まっていなければ、待たせていた読み直しをする
                  guard: ({ context, event }) => !event.busy && context.rereadDue && context.rereads < MAX_REREADS,
                  target: "#reading",
                  actions: [assign(({ context }) => ({ rereads: context.rereads + 1 })), "rereadFrom"],
                },
                {
                  actions: assign(({ context, event }) => ({
                    voiceBusy: event.busy,
                    rereadDue: event.busy && context.rereadDue,
                  })),
                },
              ],
              error: {
                actions: [
                  assign(({ event }) => ({ voiceError: event.message })),
                  emit(({ context }) => log(`voice-error:${context.voiceError}`)),
                ],
              },
            },
          },
        },
      },
    },
  });
