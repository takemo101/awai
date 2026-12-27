/** 画面の状態と操作をまとめる。音・認識・進行の実体はここが持ち、画面の部品は、状態を描いて操作を呼ぶだけ。 */
import { createMixer, type Mixer } from "@sound-adv/audio";
import { createSession, type Session, type SessionView } from "@sound-adv/runtime";
import type { Role, Story } from "@sound-adv/story";
import { mount, type Tone as SceneTone, type Signals, type Visual } from "@sound-adv/visuals";
import { fetchRecorded, loadClips, loadSounds, webgpuUnavailable } from "./assets";
import { createStage } from "./game/stage-state.svelte";
import { nextMode, type TextMode } from "./game/text";
import type { Params } from "./params";
import { ROUTES } from "./routes";
import { initialSetup, type SetupEvent, type Side, setupReducer } from "./setup/flow";
import { loadStreamerStory } from "./story";
import { synthSpectrum } from "./synth";
import { createVoiceRig, type VoiceRig } from "./voice";

export type Screen = "setup" | "unsupported" | "game" | "end" | "failed";

export interface ControllerDeps {
  params: Params;
  /** 確認用の記録（ブラウザの自動確認が読む） */
  note(entry: string): void;
  reducedMotion: boolean;
}

interface VoiceOutcome {
  rig: VoiceRig | null;
  /** 答えを待つあいだの案内 */
  hint: string;
}

const KEYS_HINT = "言葉を押すか、キー（1・2・3）で選んでください";
const VOICE_HINT = "選択肢の言葉を言ってください（「もう一度」で読み直し）";

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

async function keepAwake(): Promise<void> {
  try {
    await navigator.wakeLock?.request("screen");
  } catch {
    // 省電力の設定などで断られたら、端末の画面の設定のまま遊ぶ
  }
}

export function createController({ params, note, reducedMotion }: ControllerDeps) {
  let screen = $state<Screen>("setup");
  let unsupportedReason = $state("");
  let failure = $state("");
  let status = $state.raw({ text: "確認しています…", error: false });
  let ready = $state(false);
  let starting = $state(false);
  let setup = $state.raw(initialSetup(params.from === null ? "title" : "text"));
  let mode = $state<TextMode>("abstract");
  let volume = $state(60);
  let micReport = $state("");
  let voiceOn = $state(false);
  let hud = $state("");
  let settingsOpen = $state(false);
  let audioReady = $state(false);
  let debugCards = $state.raw<readonly string[]>([]);

  let story: Story | null = null;
  let mixer: Mixer<Role> | null = null;
  let visual: Visual | null = null;
  let session: Session | null = null;
  let voice: Promise<VoiceOutcome> | null = null;
  let rig: VoiceRig | null = null;
  let metering = false;
  let playing = false;

  const stage = createStage({
    note,
    mode: () => mode,
    reducedMotion,
    showScene: (scene, tone) => visual?.setScene(scene, tone),
    showSkip: () => visual?.skip(),
    showBlocked: () => visual?.blocked(),
    finished(view: SessionView) {
      screen = view.phase === "failed" ? "failed" : "end";
      if (view.phase === "failed") {
        failure = view.error ?? "";
        note(`error:${failure}`);
      }
      // マイクの使用中の表示を消す
      void rig?.stop();
      rig = null;
    },
  });

  const send = (event: SetupEvent) => {
    setup = setupReducer(setup, event);
  };

  const setMode = (m: TextMode) => {
    mode = m;
    note(`mode:${m}`);
  };

  const report = (text: string) => {
    status = { text, error: false };
  };

  async function load(): Promise<void> {
    const why = await webgpuUnavailable();
    // 音を鳴らす用意をする前に、遊べない環境を知らせる
    if (why !== null) {
      unsupportedReason = why;
      screen = "unsupported";
      note("unsupported");
      return;
    }
    const loadedStory = loadStreamerStory();
    const audio = createMixer<Role>(ROUTES);
    story = loadedStory;
    mixer = audio;
    audioReady = true;

    const recorded = params.useRecordings ? await fetchRecorded() : new Set<string>();
    await loadSounds(audio, loadedStory);
    const { count, summary } = await loadClips(audio, loadedStory, recorded, report);
    report(summary);
    debugCards = loadedStory.cards;
    ready = true;
    note(`ready:${count}`);
  }

  async function setupVoice(onReport: (text: string) => void): Promise<VoiceOutcome> {
    if (!params.voice || !mixer || !story) return { rig: null, hint: KEYS_HINT };
    try {
      const clips = story.clips();
      const fakeClipUrls = params.fakemic.map((label) => {
        const clip = clips.find((c) => c.role === "選択" && c.text === label);
        if (!clip) throw new Error(`試験用の声がない：${label}`);
        return `/voices/${clip.id}.wav`;
      });
      const opened = await createVoiceRig({ context: mixer.context, fakeClipUrls, report: onReport });
      note(`voice:on:${opened.engine}`);
      return { rig: opened, hint: VOICE_HINT };
    } catch (e) {
      const why = messageOf(e);
      note(`voice:off:${why}`);
      return { rig: null, hint: `声は使えません（${why}）。${KEYS_HINT}` };
    }
  }

  /** 準備は 1 回だけ（マイクを 2 つ開かない）。 */
  const prepareVoice = (onReport: (text: string) => void): Promise<VoiceOutcome> => {
    voice ??= setupVoice(onReport);
    return voice;
  };

  const signals = (audio: Mixer<Role>): Signals => ({
    sampleRate: audio.sampleRate,
    fftSize: audio.fftSize,
    read(spectrum) {
      if (params.synth) synthSpectrum(spectrum, performance.now(), audio.sampleRate, audio.fftSize);
      else audio.spectrum(spectrum);
      // 自分の声に反応させるのは、聞いている間だけ
      return metering || stage.view?.listening ? (rig?.level() ?? 0) : 0;
    },
  });

  return {
    params,
    stage,
    get screen() {
      return screen;
    },
    get unsupportedReason() {
      return unsupportedReason;
    },
    get failure() {
      return failure;
    },
    get status() {
      return status;
    },
    get ready() {
      return ready;
    },
    get starting() {
      return starting;
    },
    get setup() {
      return setup;
    },
    get mode() {
      return mode;
    },
    get volume() {
      return volume;
    },
    get micReport() {
      return micReport;
    },
    get voiceOn() {
      return voiceOn;
    },
    get hud() {
      return hud;
    },
    get debugCards() {
      return debugCards;
    },

    async boot(): Promise<void> {
      try {
        await load();
      } catch (e) {
        status = { text: String(e), error: true };
        note(`error:${String(e)}`);
      }
    },

    /** 画面効果を canvas につなぐ。音の用意ができてから（それまでは何もしない）。 */
    mountVisual(canvas: HTMLCanvasElement): (() => void) | undefined {
      if (!audioReady || !mixer) return;
      const mounted = mount(canvas, signals(mixer), { reducedMotion });
      visual = mounted;
      mounted?.onFrameStats((ms) => {
        hud = `フレーム ${ms.toFixed(1)} ms`;
      });
      if (params.scenePreview)
        Object.assign(window, {
          __stageScene: (n: number, tone: SceneTone | null = null) => visual?.setScene(n, tone),
        });
      return () => {
        mounted?.dispose();
        visual = null;
      };
    },

    async navigate(type: "next" | "back"): Promise<void> {
      if (!ready) return;
      await mixer?.resume();
      send({ type });
    },

    async playEarTones(): Promise<void> {
      if (!ready || !mixer) return;
      await mixer.resume();
      // どちらが先かは、毎回変える（聞かずに当てられないように）
      const first: Side = Math.random() < 0.5 ? -1 : 1;
      mixer.sideTone(first);
      mixer.sideTone(first === -1 ? 1 : -1, 0.75);
      send({ type: "tonesPlayed", first });
    },

    answerEar(side: Side): void {
      send({ type: "earAnswered", side });
    },

    setVolume(percent: number): void {
      volume = percent;
      mixer?.setVolume(percent / 100);
    },

    chime(): void {
      mixer?.chime();
    },

    async requestMic(): Promise<void> {
      if (!ready || !mixer) return;
      send({ type: "micRequested" });
      await mixer.resume();
      const outcome = await prepareVoice((text) => {
        micReport = text;
      });
      send({ type: outcome.rig ? "micReady" : "micFailed" });
      // 準備の途中で「使わない」と決めていたら、使わない
      if (setup.mic === "ready") rig = outcome.rig;
    },

    skipVoice(): void {
      if (ready) send({ type: "micSkipped" });
    },

    /** マイクを試している間だけ、輪を自分の声に反応させる。 */
    setMetering(on: boolean): void {
      metering = on;
    },

    micLevel: (): number => rig?.level() ?? 0,

    setMode,

    async go(): Promise<void> {
      if (!ready || starting || !mixer || !story) return;
      starting = true;
      await mixer.resume();
      playing = true;
      void keepAwake();
      let hint = KEYS_HINT;
      if (setup.mic === "skipped") {
        // 準備の途中で「使わない」と決めた分は、届きしだい閉じる
        void voice?.then((o) => o.rig?.stop());
        rig = null;
      } else {
        // 「声」の画面を通っていなければ、ここで準備する（マイクの許可は、このクリックのあとに求める）
        const outcome = await prepareVoice(report);
        rig = outcome.rig;
        hint = outcome.hint;
      }
      voiceOn = rig !== null;
      session = createSession({ story, audio: mixer, voice: rig?.port ?? null });
      stage.connect(session, hint);
      screen = "game";
      note("start");
      session.start(params.from ?? story.start, params.from === null ? [] : params.chosen.split(","));
    },

    choose(index: number): void {
      session?.choose(index);
    },

    /** いまの場面を飛ばす。遊んでいる画面でなければ、何もせず false（キーの元の動きを残す）。 */
    skipScene(repeat: boolean): boolean {
      if (settingsOpen || screen !== "game" || !session) return false;
      if (!repeat) session.skipScene();
      return true;
    },

    key(key: string): void {
      if (settingsOpen) return;
      if (key === "t" || key === "T") {
        if (ready) setMode(nextMode(mode));
        return;
      }
      if (screen !== "game" || !session) return;
      if (key === "s" || key === "S") {
        session.skip();
        return;
      }
      const choices = stage.view?.choices;
      if (!choices) return;
      if (/^[1-9]$/.test(key)) session.choose(Number(key) - 1);
      else if (key === "ArrowLeft") session.choose(0);
      else if (key === "ArrowRight") session.choose(choices.length - 1);
      else if (key === "r" || key === "R") session.repeat();
    },

    /** 設定を開いている間は、物語を止める。途中だった声は、閉じたあと最初から鳴り直す。 */
    openSettings(): void {
      settingsOpen = true;
      session?.pause();
      note("settings:open");
    },

    closedSettings(): void {
      settingsOpen = false;
      session?.resume();
      note("settings:close");
    },

    repeatChoices(): void {
      session?.repeat();
    },

    skipLine(): void {
      session?.skip();
    },

    /** 画面に戻ってきたら、画面を消さない指定を取り直して、音を再開する。 */
    visible(): void {
      if (!playing || document.visibilityState !== "visible") return;
      void keepAwake();
      void mixer?.resume();
    },
  };
}

export type Controller = ReturnType<typeof createController>;
