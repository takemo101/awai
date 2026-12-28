/** 進行の機械の部品：ポートを actor にする部分と、状態の間で共通の guard・action。 */
import { type Choice, choiceKey, type Role, type SoundCue } from "@sound-adv/story";
import { assign, emit, fromCallback, setup } from "xstate";
import {
  type ChoiceBy,
  cardOf,
  cueAt,
  lineAt,
  log,
  type MachineContext,
  type MachineEvent,
  messageOf,
  type SessionEvent,
} from "./model";
import type { AudioPort, TickKind, VoicePort } from "./ports";
import { MAX_REREADS, roleGapMs } from "./timing";

/**
 * `run` の終わりを DONE、失敗を FAILED にして返す。状態を出たあとは何も送らず、音を止める。
 * `run` は async の中で呼ぶ（`play` は、読み込んでいない id を同期で throw する）。
 */
const untilDone = (sendBack: (e: MachineEvent) => void, run: () => Promise<void>, stop: () => void) => {
  let live = true;
  void (async () => {
    try {
      await run();
      if (live) sendBack({ type: "DONE" });
    } catch (e) {
      if (live) sendBack({ type: "FAILED", message: messageOf(e) });
    }
  })();
  return () => {
    live = false;
    stop();
  };
};

/** 鳴らしている音をすべて止める（失敗したとき。読み込みの要らない操作だけなので、ここでは失敗しない） */
export const silence = (audio: AudioPort): void => {
  audio.skip();
  audio.setAmbience([]);
  audio.setMusic({ stop: "fade" });
  audio.setListening(false);
};

/** カードの音をそろえる。すぐ鳴らせるなら null（待たない） */
export type Prepare = (card: string) => Promise<void> | null;

export function createSessionSetup(audio: AudioPort, voice: VoicePort | null, prepare?: Prepare) {
  /**
   * 鳴らしている「場面の始まりの音」。場面を飛ばすときに止める。
   * invoke にしない（一時停止で状態を出ると止まる。始まりの音は、鳴り切らせる）。
   */
  let entered: AbortController | null = null;
  return setup({
    types: {
      context: {} as MachineContext, // XState の型の指定（値は使わない）
      events: {} as MachineEvent, // 同上
      emitted: {} as SessionEvent, // 同上
    },
    actors: {
      prepare: fromCallback<MachineEvent, { card: string }>(({ sendBack, input }) => {
        const wait = prepare?.(input.card) ?? null;
        if (wait === null) {
          sendBack({ type: "DONE" });
          return;
        }
        return untilDone(
          sendBack,
          () => wait,
          () => {}, // 読み込みは止めない（結果を受け取らないだけ）
        );
      }),
      play: fromCallback<MachineEvent, { role: Role; clip: string; pan?: number }>(({ sendBack, input }) =>
        untilDone(
          sendBack,
          () => audio.play(input.role, input.clip, input.pan),
          () => audio.skip(),
        ),
      ),
      sound: fromCallback<MachineEvent, { sounds: readonly SoundCue[] }>(({ sendBack, input }) => {
        const stop = new AbortController();
        return untilDone(
          sendBack,
          () => audio.cue(input.sounds, stop.signal),
          () => stop.abort(),
        );
      }),
      listen: fromCallback<MachineEvent, { choices: readonly Choice[] }>(({ sendBack, input }) =>
        voice?.listen(input.choices, sendBack),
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
      skipPending: ({ context }) => context.skipPending,
      repeatPending: ({ context }) => context.repeatPending,
      speaking: ({ context }) => context.activity === "speaking",
      listening: ({ context }) => context.activity === "listening",
      /** 自分からの読み直しは、回数に上限がある */
      canReread: ({ context }) => context.rereads < MAX_REREADS,
    },
    actions: {
      activity: assign((_, activity: MachineContext["activity"]) => ({ activity })),
      nextCue: assign(({ context }) => ({ cursor: context.cursor + 1 })),
      clearSkip: assign({ skipPending: false }),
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
          activity: "idle" as const, // 文字列の型を広げない
        };
      }),
      logPick: emit((_, params: { by: ChoiceBy }) => log(`by:${params.by}`)),
      logPicked: emit(({ context }) => log(`picked:${context.choice}`)),
      logHeard: emit(({ context }) => log(`heard:${context.heard}`)),
      rereadFrom: assign({ reading: 0, confirming: null, heard: null, voiceError: null }),
      /** 自分からの読み直しだけを数える（利用者の「もう一度」は数えない） */
      countReread: assign(({ context }) => ({ rereads: context.rereads + 1 })),
      chime: () => audio.chime(),
      clearHeard: assign({ reading: null, heard: null }),
      tick: (_, kind: TickKind) => audio.tick(kind),
      skipped: emit({ type: "sceneSkipped" }),
      blocked: emit({ type: "skipBlocked" }),
      logListening: emit(log("listening")),
      lineEnd: emit(({ context }) => ({ type: "lineEnd", role: lineAt(context).role })),
      setListening: (_, on: boolean) => audio.setListening(on),
      /**
       * 場面の残りの音を捨てる。場面の始まりの音を止め、飛ばした行の曲の変化は、最後のものだけ当てる
       *（テープ停止やエンディングの開始を、取りこぼさない）。`from` は、まだ曲を当てていない最初の行。
       * cursor を進める `toEnd` より先に実行する。
       */
      dropRest: ({ context }, params: { from: number }) => {
        entered?.abort();
        const change = context.cues.slice(params.from).findLast((c) => c.music)?.music;
        if (change) audio.setMusic(change);
      },
      toEnd: assign(({ context }) => ({ cursor: context.cues.length, skipPending: false })),
      /** 場面の番号が同じでも、鳴らし続ける音はカードごとに違う */
      cardSound: ({ context }) => {
        const { ambience, music } = cardOf(context);
        audio.setAmbience(ambience);
        audio.setMusic(music ? { play: music } : { stop: "fade" });
      },
      silenceSound: () => {
        entered?.abort();
        silence(audio);
      },
      finishSound: () => {
        audio.setAmbience([]);
        audio.finishMusic();
      },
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
          self.send({ type: "FAILED", message: messageOf(e) });
        });
      },
      fail: assign(({ event }) => ({ error: event.type === "FAILED" ? event.message : "失敗しました" })),
    },
    delays: {
      gapDelay: ({ context }) => roleGapMs[lineAt(context).role],
    },
  });
}

export type SessionSetup = ReturnType<typeof createSessionSetup>;

/** 声の窓を開くときの合図 */
export const OPEN_WINDOW = ["chime", "clearHeard", "logListening"] as const;
/** 答えがないので、自分から選択肢を読み直す */
export const AUTO_REREAD = ["countReread", "rereadFrom"] as const;
/** 飛ばしたことを、音と画面で分かるようにする */
export const SKIP_CUE = [{ type: "tick", params: "skip" }, "skipped"] as const;
export const BLOCKED = [{ type: "tick", params: "blocked" }, "blocked"] as const;
