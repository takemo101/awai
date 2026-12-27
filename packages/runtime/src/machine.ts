/**
 * セッションの進行（XState）。時間の調停はここだけ（docs/architecture.md）。
 *
 * 一時停止は `paused` への遷移で表し、再開は深い履歴で元の状態へ戻る。状態を出ると呼び出し（再生・声の窓）が止まり、
 * 戻ると起こし直されるので、途中の台詞は最初から鳴り直し、待ち時間は数え直す。
 * そのため、値の初期化は entry ではなく遷移に置く（entry は、戻ったときにも実行される）。
 */
import { type CardView, type Cue, choiceKey, type SoundCue, type Story } from "@sound-adv/story";
import { assign, emit, fromCallback, not, raise, setup } from "xstate";
import type { AudioPort, VoiceEvent, VoicePort } from "./ports";
import {
  CONFIRM_MS,
  choicePan,
  MAX_REREADS,
  REREAD_MS,
  REVEAL_MS,
  roleGapMs,
  SCENE_LEAD_MS,
  SCENE_TAIL_MS,
  SETTLE_MS,
  SFX_MS,
} from "./timing";

export type ChoiceBy = "key" | "voice";

export type MachineEvent =
  | { type: "START"; from: string; history: readonly string[] }
  | { type: "CHOOSE"; index: number; by: ChoiceBy }
  | { type: "REPEAT" }
  | { type: "SKIP" }
  | { type: "SKIP_SCENE" }
  | { type: "PAUSE" }
  | { type: "RESUME" }
  | { type: "PLAYED" }
  | { type: "FAILED"; message: string }
  | { type: "VOICE"; event: VoiceEvent };

export type SessionEvent =
  | { type: "line"; role: Extract<Cue, { kind: "line" }>["role"]; text: string }
  | { type: "lineEnd"; role: Extract<Cue, { kind: "line" }>["role"] }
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
  part: "before" | "after";
  choice: string | null;
  scene: number | null;
  tone: CardView["tone"];
  choices: readonly string[] | null;
  reading: number | null;
  picked: number | null;
  /** もう一度選べば決まる選択肢（結末へ直行する選択の確認待ち） */
  confirming: number | null;
  rereads: number;
  heard: string | null;
  voiceError: string | null;
  /** 直近の活動。一時停止中の「飛ばす」「もう一度」を出すかに使う */
  activity: "speaking" | "listening" | "idle";
  skipPending: boolean;
  repeatPending: boolean;
  error: string | null;
}

interface PlayInput {
  role: Extract<Cue, { kind: "line" }>["role"];
  clip: string;
  pan?: number;
}

const cueAt = (c: MachineContext): Cue | undefined => c.cues[c.cursor];
const soundsAt = (c: MachineContext): readonly SoundCue[] => {
  const cue = cueAt(c);
  return cue?.kind === "sfx" ? cue.sounds : [];
};
const lineAt = (c: MachineContext) => {
  const cue = cueAt(c);
  if (cue?.kind !== "line") throw new Error("鳴らす台詞がない");
  return cue;
};
const cardOf = (c: MachineContext): CardView => {
  if (!c.card) throw new Error("カードがない");
  return c.card;
};
const log = (text: string): SessionEvent => ({ type: "log", text });

export function createSessionMachine(story: Story, audio: AudioPort, voice: VoicePort | null) {
  /** 鳴らしている「場面の始まりの音」。場面を飛ばすときに止める */
  let entered: AbortController | null = null;
  return setup({
    types: {
      context: {} as MachineContext,
      events: {} as MachineEvent,
      emitted: {} as SessionEvent,
    },
    actors: {
      play: fromCallback<MachineEvent, PlayInput>(({ sendBack, input }) => {
        let live = true;
        const run = async () => {
          try {
            await audio.play(input.role, input.clip, input.pan);
            if (live) sendBack({ type: "PLAYED" });
          } catch (e) {
            if (live) sendBack({ type: "FAILED", message: e instanceof Error ? e.message : String(e) });
          }
        };
        void run();
        return () => {
          live = false;
          audio.skip();
        };
      }),
      sound: fromCallback<MachineEvent, { sounds: readonly SoundCue[] }>(({ sendBack, input }) => {
        const stop = new AbortController();
        const run = async () => {
          try {
            await audio.cue(input.sounds, stop.signal);
            if (!stop.signal.aborted) sendBack({ type: "PLAYED" });
          } catch (e) {
            if (!stop.signal.aborted) sendBack({ type: "FAILED", message: e instanceof Error ? e.message : String(e) });
          }
        };
        void run();
        return () => stop.abort();
      }),
      listen: fromCallback<MachineEvent, { card: CardView }>(({ sendBack, input }) =>
        voice?.listen(input.card.choices, (event) => sendBack({ type: "VOICE", event })),
      ),
    },
    guards: {
      valid: ({ context, event }) =>
        event.type === "CHOOSE" && context.card !== null && context.card.choices[event.index] !== undefined,
      /** 確かめが要る選択肢で、まだ確かめていない（別の言葉を選び直した場合を含む） */
      unconfirmed: ({ context, event }) =>
        event.type === "CHOOSE" &&
        context.card?.choices[event.index]?.confirm != null &&
        context.confirming !== event.index,
      /** 確かめの文を読み上げている間の、同じ選択（二度押し）は、確定にしない */
      stillAsking: ({ context, event }) =>
        event.type === "CHOOSE" && context.confirming === event.index && context.activity === "speaking",
      voicePick: ({ event }) => event.type === "VOICE" && event.event.type === "pick",
      voiceAgain: ({ event }) => event.type === "VOICE" && event.event.type === "again",
      voiceReject: ({ event }) => event.type === "VOICE" && event.event.type === "reject",
      voiceHeard: ({ event }) => event.type === "VOICE" && event.event.type === "heard",
      voiceError: ({ event }) => event.type === "VOICE" && event.event.type === "error",
      skipPending: ({ context }) => context.skipPending,
      repeatPending: ({ context }) => context.repeatPending,
      speaking: ({ context }) => context.activity === "speaking",
      listening: ({ context }) => context.activity === "listening",
    },
    actions: {
      /** 選んだ言葉を確定する（声でも、キーでも同じ）。 */
      pick: assign(({ context }, params: { index: number }) => {
        const label = cardOf(context).choices[params.index]?.label;
        if (label === undefined) throw new Error(`知らない選択肢：${params.index}`);
        return {
          picked: params.index,
          choice: label,
          history: new Set([...context.history, choiceKey(context.cardId, label)]),
          confirming: null,
          reading: null,
          voiceError: null,
          activity: "idle" as const,
        };
      }),
      logPick: emit((_, params: { by: ChoiceBy }) => log(`by:${params.by}`)),
      logPicked: emit(({ context }) => log(`picked:${context.choice}`)),
      rereadFrom: assign({ reading: 0, confirming: null, heard: null, voiceError: null }),
      chime: () => audio.chime(),
      clearHeard: assign({ reading: null, heard: null }),
      /** 飛ばしたことを、音と画面で分かるようにする */
      skipCue: () => audio.tick("skip"),
      skipped: emit({ type: "sceneSkipped" }),
      blockedCue: () => audio.tick("blocked"),
      blocked: emit({ type: "skipBlocked" }),
      logListening: emit(log("listening")),
      /**
       * 場面の残りの台詞と音を飛ばす。場面の始まりの音を止め、飛ばした行の曲の変化は、最後のものだけ当てる
       *（テープ停止やエンディングの開始を、取りこぼさない）。`from` は、まだ曲を当てていない最初の行。
       */
      skipRest: assign(({ context }, params: { from: number }) => {
        entered?.abort();
        const change = context.cues.slice(params.from).findLast((c) => c.music)?.music;
        if (change) audio.setMusic(change);
        return { cursor: context.cues.length, skipPending: false };
      }),
      /** 行に曲の変化があれば、その行に来たところで替える。 */
      lineMusic: ({ context }) => {
        const change = cueAt(context)?.music;
        if (change) audio.setMusic(change);
      },
      /** 場面の始まりの音は、鳴り終わりを待たない。鳴らせなければ、失敗にする。 */
      enterSounds: ({ context, self }) => {
        // 一時停止からの再開で鳴らし直すときに、二重にならず、飛ばすときに全部止まるように
        entered?.abort();
        entered = new AbortController();
        audio.cue(cardOf(context).enter, entered.signal).catch((e: unknown) => {
          self.send({ type: "FAILED", message: e instanceof Error ? e.message : String(e) });
        });
      },
      fail: assign(({ event }) => ({ error: event.type === "FAILED" ? event.message : "失敗しました" })),
    },
    delays: {
      gapDelay: ({ context }) => roleGapMs[lineAt(context).role],
    },
  }).createMachine({
    id: "session",
    context: {
      cardId: story.start,
      card: null,
      history: new Set(),
      cues: [],
      cursor: 0,
      part: "before",
      choice: null,
      scene: null,
      tone: null,
      choices: null,
      reading: null,
      picked: null,
      confirming: null,
      rereads: 0,
      heard: null,
      voiceError: null,
      activity: "idle",
      skipPending: false,
      repeatPending: false,
      error: null,
    },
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
            initial: "enter",
            states: {
              enter: {
                entry: [
                  assign(({ context }) => {
                    const card = story.card(context.cardId);
                    return {
                      card,
                      cues: story.before(context.cardId, context.history),
                      cursor: 0,
                      part: "before" as const,
                      choice: null,
                      rereads: 0,
                    };
                  }),
                  emit(({ context }) => log(`card:${context.cardId}`)),
                  // 場面の番号が同じでも、鳴らし続ける音はカードごとに違う
                  ({ context }) => audio.setAmbience(cardOf(context).ambience),
                  ({ context }) => {
                    const { music } = cardOf(context);
                    audio.setMusic(music ? { play: music } : { stop: "fade" });
                  },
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
                on: {
                  SKIP_SCENE: {
                    target: "lines",
                    actions: ["skipCue", "skipped", { type: "skipRest", params: { from: 0 } }],
                  },
                },
              },
              lead: {
                entry: "enterSounds",
                after: { [SCENE_LEAD_MS]: "lines" },
                on: {
                  SKIP_SCENE: {
                    target: "lines",
                    actions: ["skipCue", "skipped", { type: "skipRest", params: { from: 0 } }],
                  },
                },
              },
              lines: {
                initial: "next",
                on: {
                  SKIP_SCENE: {
                    target: ".next",
                    actions: [
                      "skipCue",
                      "skipped",
                      { type: "skipRest", params: ({ context }) => ({ from: context.cursor + 1 }) },
                    ],
                  },
                },
                states: {
                  next: {
                    entry: "lineMusic",
                    always: [
                      { guard: ({ context }) => cueAt(context) === undefined, target: "done" },
                      {
                        guard: ({ context }) => soundsAt(context).length > 0,
                        target: "sound",
                        actions: emit(({ context }) => log(`sound:${cueAt(context)?.text}`)),
                      },
                      {
                        guard: ({ context }) => cueAt(context)?.kind === "sfx",
                        target: "sfx",
                        actions: emit(({ context }) => log(`sfx:${cueAt(context)?.text}`)),
                      },
                      {
                        target: "speaking",
                        actions: [
                          emit(({ context }) => {
                            const { role, text } = lineAt(context);
                            return { type: "line", role, text };
                          }),
                          emit(({ context }) => log(`line:${lineAt(context).role}:${lineAt(context).text}`)),
                        ],
                      },
                    ],
                  },
                  sfx: {
                    entry: assign({ activity: "idle" }),
                    after: {
                      [SFX_MS]: { target: "next", actions: assign(({ context }) => ({ cursor: context.cursor + 1 })) },
                    },
                  },
                  /** 音の指定のある行は、鳴り終わるまで待つ（飛ばせる） */
                  sound: {
                    entry: assign({ activity: "speaking" }),
                    always: { guard: "skipPending", target: "soundEnd", actions: assign({ skipPending: false }) },
                    invoke: { src: "sound", input: ({ context }) => ({ sounds: soundsAt(context) }) },
                    on: { PLAYED: "soundEnd", SKIP: "soundEnd" },
                  },
                  soundEnd: {
                    entry: assign({ activity: "idle" }),
                    after: {
                      [roleGapMs.N]: {
                        target: "next",
                        actions: assign(({ context }) => ({ cursor: context.cursor + 1 })),
                      },
                    },
                  },
                  speaking: {
                    entry: assign({ activity: "speaking" }),
                    always: { guard: "skipPending", target: "gap", actions: assign({ skipPending: false }) },
                    invoke: {
                      src: "play",
                      input: ({ context }) => ({ role: lineAt(context).role, clip: lineAt(context).clip }),
                    },
                    on: {
                      PLAYED: "gap",
                      SKIP: "gap",
                      // 途中で抜けるので、ここで台詞の終わりを知らせる（字幕が残らないように）
                      SKIP_SCENE: {
                        target: "next",
                        actions: [
                          emit(({ context }) => ({ type: "lineEnd", role: lineAt(context).role })),
                          "skipCue",
                          "skipped",
                          { type: "skipRest", params: ({ context }) => ({ from: context.cursor + 1 }) },
                        ],
                      },
                    },
                  },
                  gap: {
                    entry: [
                      assign({ activity: "idle" }),
                      emit(({ context }) => ({ type: "lineEnd", role: lineAt(context).role })),
                    ],
                    after: {
                      gapDelay: {
                        target: "next",
                        actions: assign(({ context }) => ({ cursor: context.cursor + 1 })),
                      },
                    },
                  },
                  done: { type: "final" },
                },
                onDone: [
                  {
                    guard: ({ context }) => context.part === "before" && cardOf(context).choices.length > 0,
                    target: "choice",
                    actions: [
                      assign(({ context }) => ({
                        choices: cardOf(context).choices.map((c) => c.label),
                        reading: 0,
                        picked: null,
                        confirming: null,
                        heard: null,
                        voiceError: null,
                        rereads: 0,
                      })),
                      emit(({ context }) => log(`choices:${context.choices?.join("|")}`)),
                    ],
                  },
                  { target: "tail" },
                ],
              },
              choice: {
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
                    on: {
                      SKIP_SCENE: {
                        target: "#listening",
                        actions: ["skipCue", "skipped", "chime", "clearHeard", "logListening"],
                      },
                    },
                    id: "reading",
                    initial: "option",
                    states: {
                      option: {
                        entry: assign({ activity: "speaking" }),
                        always: { guard: "skipPending", target: "gap", actions: assign({ skipPending: false }) },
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
                        entry: assign({ activity: "idle" }),
                        after: {
                          [roleGapMs.選択]: [
                            {
                              guard: ({ context }) => (context.reading ?? 0) + 1 < cardOf(context).choices.length,
                              target: "option",
                              actions: assign(({ context }) => ({ reading: (context.reading ?? 0) + 1 })),
                            },
                            { target: "#listening", actions: ["chime", "clearHeard", "logListening"] },
                          ],
                        },
                      },
                    },
                  },
                  /** 確かめの文を読み上げてから、もう一度聞く（飛ばせる） */
                  asking: {
                    initial: "prompt",
                    on: {
                      SKIP_SCENE: {
                        target: "#listening",
                        actions: ["skipCue", "skipped", "chime", "clearHeard", "logListening"],
                      },
                    },
                    states: {
                      prompt: {
                        entry: assign({ activity: "speaking" }),
                        always: { guard: "skipPending", target: "gap", actions: assign({ skipPending: false }) },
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
                        entry: assign({ activity: "idle" }),
                        after: {
                          [roleGapMs.選択]: {
                            target: "#listening",
                            actions: ["chime", "clearHeard", "logListening"],
                          },
                        },
                      },
                    },
                  },
                  listening: {
                    id: "listening",
                    initial: "settling",
                    entry: [assign({ activity: "listening" }), () => audio.setListening(true)],
                    exit: () => audio.setListening(false),
                    always: {
                      guard: "repeatPending",
                      target: "reading",
                      actions: [assign({ repeatPending: false }), "rereadFrom"],
                    },
                    on: {
                      REPEAT: { target: "reading", actions: "rereadFrom" },
                      SKIP_SCENE: { actions: ["blockedCue", "blocked"] },
                    },
                    after: {
                      [REREAD_MS]: {
                        guard: ({ context }) => context.rereads < MAX_REREADS,
                        target: "reading",
                        actions: [assign(({ context }) => ({ rereads: context.rereads + 1 })), "rereadFrom"],
                      },
                    },
                    states: {
                      settling: { after: { [SETTLE_MS]: "open" } },
                      open: {
                        invoke: { src: "listen", input: ({ context }) => ({ card: cardOf(context) }) },
                        on: {
                          VOICE: [
                            {
                              guard: "voicePick",
                              actions: [
                                assign(({ event }) => ({
                                  heard: event.event.type === "pick" ? event.event.text : null,
                                })),
                                emit(({ context }) => log(`heard:${context.heard}`)),
                                raise(
                                  ({ event }): MachineEvent => ({
                                    type: "CHOOSE",
                                    index:
                                      event.type === "VOICE" && event.event.type === "pick" ? event.event.index : -1,
                                    by: "voice",
                                  }),
                                ),
                              ],
                            },
                            {
                              guard: "voiceAgain",
                              target: "#reading",
                              actions: [
                                "rereadFrom",
                                assign(({ event }) => ({
                                  heard: event.event.type === "again" ? event.event.text : null,
                                })),
                                emit(({ context }) => log(`heard:${context.heard}`)),
                              ],
                            },
                            {
                              guard: "voiceReject",
                              actions: [
                                assign(({ event }) => ({
                                  heard: event.event.type === "reject" ? event.event.text : null,
                                  voiceError: null,
                                })),
                                emit(({ context }) => log(`heard:${context.heard}`)),
                                () => audio.tick("rejected"),
                                emit(log("rejected")),
                              ],
                            },
                            { guard: "voiceHeard", actions: () => audio.tick("heard") },
                            {
                              guard: "voiceError",
                              actions: [
                                assign(({ event }) => ({
                                  voiceError: event.event.type === "error" ? event.event.message : null,
                                })),
                                emit(({ context }) => log(`voice-error:${context.voiceError}`)),
                              ],
                            },
                          ],
                        },
                      },
                    },
                  },
                },
              },
              confirm: {
                id: "confirm",
                on: { SKIP_SCENE: { actions: ["blockedCue", "blocked"] } },
                after: {
                  [CONFIRM_MS]: {
                    target: "lines",
                    actions: assign(({ context }) => ({
                      choices: null,
                      picked: null,
                      heard: null,
                      cues: story.after(context.cardId, context.history),
                      cursor: 0,
                      part: "after" as const,
                    })),
                  },
                },
              },
              tail: {
                entry: assign({ activity: "idle" }),
                after: {
                  [SCENE_TAIL_MS]: [
                    {
                      guard: ({ context }) => story.next(context.cardId, context.choice) !== null,
                      target: "enter",
                      actions: assign(({ context }) => ({ cardId: story.next(context.cardId, context.choice) ?? "" })),
                    },
                    {
                      target: "#ended",
                      actions: [() => audio.setAmbience([]), () => audio.finishMusic(), emit(log("end"))],
                    },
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
      failed: { type: "final" },
    },
  });
}
