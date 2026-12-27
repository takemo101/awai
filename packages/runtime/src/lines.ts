/** 台詞と音の行を、順に鳴らす状態。 */
import { emit } from "xstate";
import { cueAt, lineAt, log, type MachineContext, soundsAt } from "./model";
import { type SessionSetup, SKIP_CUE } from "./setup";
import { roleGapMs, SFX_MS } from "./timing";

/** いまの行は曲を当て済みなので、次の行から捨てる */
const dropAfterCurrent = {
  type: "dropRest",
  params: ({ context }: { context: MachineContext }) => ({ from: context.cursor + 1 }),
} as const;

export const linesStates = (s: SessionSetup) =>
  s.createStateConfig({
    initial: "next",
    on: { SKIP_SCENE: { target: ".next", actions: [...SKIP_CUE, dropAfterCurrent, "toEnd"] } },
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
        entry: { type: "activity", params: "idle" },
        after: { [SFX_MS]: { target: "next", actions: "nextCue" } },
      },
      /** 音の指定のある行は、鳴り終わるまで待つ（飛ばせる） */
      sound: {
        entry: { type: "activity", params: "speaking" },
        always: { guard: "skipPending", target: "soundEnd", actions: "clearSkip" },
        invoke: { src: "sound", input: ({ context }) => ({ sounds: soundsAt(context) }) },
        on: { PLAYED: "soundEnd", SKIP: "soundEnd" },
      },
      soundEnd: {
        entry: { type: "activity", params: "idle" },
        after: { [roleGapMs.N]: { target: "next", actions: "nextCue" } },
      },
      speaking: {
        entry: { type: "activity", params: "speaking" },
        always: { guard: "skipPending", target: "gap", actions: "clearSkip" },
        invoke: {
          src: "play",
          input: ({ context }) => ({ role: lineAt(context).role, clip: lineAt(context).clip }),
        },
        on: {
          PLAYED: "gap",
          SKIP: "gap",
          // 途中で抜けるので、ここで台詞の終わりを知らせる（字幕が残らないように）
          SKIP_SCENE: { target: "next", actions: ["lineEnd", ...SKIP_CUE, dropAfterCurrent, "toEnd"] },
        },
      },
      gap: {
        entry: [{ type: "activity", params: "idle" }, "lineEnd"],
        after: { gapDelay: { target: "next", actions: "nextCue" } },
      },
      done: { type: "final" },
    },
  });
