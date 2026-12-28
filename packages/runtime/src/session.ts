import type { CardView } from "@sound-adv/story";
import { createActor, type SnapshotFrom } from "xstate";
import { createSessionMachine } from "./machine";
import { type MachineContext, messageOf, type SessionEvent } from "./model";
import type { AudioPort, StoryPort, VoicePort } from "./ports";
import { type Prepare, silence } from "./setup";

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
  /** 始める。from はカード、history はそれまでの選択の鍵（`choiceKey`。続きから始めるのに使う）。 */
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
}

interface SessionDeps {
  story: StoryPort;
  audio: AudioPort;
  voice: VoicePort | null;
  /** カードに入る前に、その音をそろえる。先に読み込まないなら省く */
  prepare?: Prepare;
  /** テストは仮想の時計を渡す */
  clock?: NonNullable<Parameters<typeof createActor>[1]>["clock"];
}

type Snapshot = SnapshotFrom<ReturnType<typeof createSessionMachine>>;

function viewOf(s: Snapshot): SessionView {
  const c: MachineContext = s.context;
  // 機械の中で例外が出たときも、失敗の画面にする（黙って止まらない）
  const crashed = s.status === "error";
  const paused = !crashed && s.matches("paused");
  const phase = crashed
    ? "failed"
    : s.matches("idle")
      ? "idle"
      : s.matches("ended")
        ? "ended"
        : s.matches("failed")
          ? "failed"
          : "playing";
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
    error: crashed ? messageOf(s.error) : c.error,
  };
}

export function createSession({ story, audio, voice, prepare, clock }: SessionDeps): Session {
  /** 機械が例外で止まると、呼び出しは片付けられない。鳴っている効果音は、これで止める */
  const crash = new AbortController();
  const guarded: AudioPort = {
    ...audio,
    cue: (sounds, signal) => audio.cue(sounds, signal ? AbortSignal.any([signal, crash.signal]) : crash.signal),
  };
  const actor = createActor(createSessionMachine(story, guarded, voice, prepare), clock ? { clock } : {});
  // 購読の error がないと、XState は例外を外へ投げ直す。ここで受けて、音を止める
  actor.subscribe({
    error: () => {
      crash.abort();
      silence(audio);
    },
  });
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
      const sub = actor.subscribe({
        next: (s) => fn(viewOf(s)),
        error: () => fn(viewOf(actor.getSnapshot())),
      });
      return () => sub.unsubscribe();
    },
    on(fn) {
      const sub = actor.on("*", fn);
      return () => sub.unsubscribe();
    },
  };
}
