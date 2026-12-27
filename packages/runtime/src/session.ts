import type { CardView, Story } from "@sound-adv/story";
import { createActor, type SnapshotFrom } from "xstate";
import { createSessionMachine, type MachineContext, type SessionEvent } from "./machine";
import type { AudioPort, VoicePort } from "./ports";

/** 画面が描く状態。画面は購読して表示し、書き換えない。 */
export interface SessionView {
  phase: "idle" | "playing" | "ended" | "failed";
  paused: boolean;
  /** 表示する場面（視覚の番号） */
  scene: number | null;
  /** 場面の意味（切り替えの見せ方に使う） */
  tone: CardView["tone"];
  /** 選択肢が出ている間の言葉（選んだあとの確認の間も含む） */
  choices: readonly string[] | null;
  /** 読み上げ中の選択肢 */
  reading: number | null;
  picked: number | null;
  /** もう一度選べば決まる選択肢（確認待ち） */
  confirming: number | null;
  /** 声の窓が開いている */
  listening: boolean;
  /** いまの窓で最後に聞き取った文 */
  heard: string | null;
  voiceError: string | null;
  /** 声が鳴っていた（「この声を飛ばす」を出す） */
  canSkip: boolean;
  /** 答えを待っている（「選択肢をもう一度」を出す） */
  canRepeat: boolean;
  /** いまの場面のカード。終わったあとは、結末のカード */
  card: CardView | null;
  error: string | null;
}

export interface Session {
  /** 始める。from はカード、history はそれまでの選択の鍵（`choiceKey`。確認用）。 */
  start(from?: string, history?: Iterable<string>): void;
  choose(index: number): void;
  repeat(): void;
  skip(): void;
  /** いまの場面の残りを飛ばす。選択肢の読み上げ中は、読み上げだけを飛ばす（選ばない） */
  skipScene(): void;
  pause(): void;
  resume(): void;
  view(): SessionView;
  subscribe(fn: (view: SessionView) => void): () => void;
  on(fn: (event: SessionEvent) => void): () => void;
  stop(): void;
}

export interface SessionDeps {
  story: Story;
  audio: AudioPort;
  voice: VoicePort | null;
  /** テストは仮想の時計を渡す */
  clock?: NonNullable<Parameters<typeof createActor>[1]>["clock"];
}

type Snapshot = SnapshotFrom<ReturnType<typeof createSessionMachine>>;

function viewOf(s: Snapshot): SessionView {
  const c: MachineContext = s.context;
  const paused = s.matches("paused");
  const phase = s.matches("idle") ? "idle" : s.matches("ended") ? "ended" : s.matches("failed") ? "failed" : "playing";
  const playing = phase === "playing";
  return {
    phase,
    paused,
    scene: c.scene,
    tone: c.tone,
    choices: playing ? c.choices : null,
    reading: playing ? c.reading : null,
    picked: playing ? c.picked : null,
    confirming: playing ? c.confirming : null,
    listening: playing && !paused && c.activity === "listening",
    heard: c.heard,
    voiceError: c.voiceError,
    canSkip: playing && c.activity === "speaking",
    canRepeat: playing && c.activity === "listening",
    card: c.card,
    error: c.error,
  };
}

export function createSession({ story, audio, voice, clock }: SessionDeps): Session {
  const actor = createActor(createSessionMachine(story, audio, voice), clock ? { clock } : {});
  actor.start();
  return {
    start(from = story.start, history = []) {
      actor.send({ type: "START", from, history: [...history] });
    },
    choose: (index) => actor.send({ type: "CHOOSE", index, by: "key" }),
    repeat: () => actor.send({ type: "REPEAT" }),
    skip: () => actor.send({ type: "SKIP" }),
    skipScene: () => actor.send({ type: "SKIP_SCENE" }),
    pause: () => actor.send({ type: "PAUSE" }),
    resume: () => actor.send({ type: "RESUME" }),
    view: () => viewOf(actor.getSnapshot()),
    subscribe(fn) {
      const sub = actor.subscribe((s) => fn(viewOf(s)));
      return () => sub.unsubscribe();
    },
    on(fn) {
      const subs = (["line", "lineEnd", "sceneSkipped", "skipBlocked", "log"] as const).map((type) =>
        actor.on(type, fn),
      );
      return () => {
        for (const sub of subs) sub.unsubscribe();
      };
    },
    stop: () => actor.stop(),
  };
}
