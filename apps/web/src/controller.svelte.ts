/** 画面の状態と操作をまとめる。音・認識・進行の実体はここが持ち、画面の部品は、状態を描いて操作を呼ぶだけ。 */
import { createMixer, DEFAULT_VOLUME, type Mixer } from "@sound-adv/audio";
import { createSession, type Session, type SessionView, type VoicePort } from "@sound-adv/runtime";
import type { Role, Story } from "@sound-adv/story";
import { type CardLoader, createCardLoader } from "./assets";
import { keyAction } from "./game/keys";
import { createStage } from "./game/stage-state.svelte";
import { listeningHintFor, nextMode, type TextMode } from "./game/text";
import { createGuide, type Guide } from "./guide/guide";
import { type GuideId, guideLine } from "./guide/messages";
import type { Params } from "./params";
import { listRecordings } from "./recordings";
import { ROUTES } from "./routes";
import { createSave, type Progress } from "./save";
import { screenOf } from "./screen";
import { testingMic } from "./setup/flow";
import { createSetup } from "./setup/setup-state.svelte";
import { loadStreamerStory } from "./story";
import { createVisualHost } from "./visual-host.svelte";
import { createVoiceRig, fakeClipUrls, recognizerLoader, type VoiceReport } from "./voice";
import { createVoiceAccess, type VoiceAccess, type VoiceOutcome } from "./voice-access";

interface ControllerDeps {
  params: Params;
  /** 確認用の記録（ブラウザの自動確認が読む） */
  note(entry: string): void;
  reducedMotion: boolean;
}

/** 音の用意ができたら、そろって決まるもの */
interface Engine {
  story: Story;
  mixer: Mixer<Role>;
  voice: VoiceAccess;
}

async function keepAwake(): Promise<void> {
  try {
    await navigator.wakeLock?.request("screen");
  } catch {
    // 省電力の設定などで断られたら、端末の画面の設定のまま遊ぶ
  }
}

/** 読み込みの失敗の伝え方。音はすべて Ogg Opus なので、読めないブラウザには、直し方の分かる言葉で伝える */
const loadFailure = (e: unknown): string =>
  new Audio().canPlayType('audio/ogg; codecs="opus"') === ""
    ? "このブラウザでは、音を再生できません。iPhone は iOS 18.4 以降、ほかは新しい版の Chrome などで開いてください。"
    : String(e);

/** 場面の音を待つ間の表示は、これより長くかかるときだけ出す（一瞬の表示で、画面をちらつかせない） */
const LOADING_SHOW_MS = 400;

export function createController({ params, note, reducedMotion }: ControllerDeps) {
  let status = $state.raw({ text: "確認しています…", error: false });
  /** 案内の読み上げが使えない理由。読み込みの状態や失敗の表示を、上書きしない */
  let guideError = $state("");
  /** 最初の場面の読み込みの進み具合（0〜1） */
  let progress = $state(0);
  /** 遊んでいる途中で、次の場面の音を待っている */
  let loadingScene = $state(false);
  let starting = $state(false);
  const save = createSave(() => localStorage, note);
  const preferences = save.preferences();
  let mode = $state<TextMode>(preferences.mode ?? "abstract");
  let volume = $state(preferences.volume ?? Math.round(DEFAULT_VOLUME * 100));
  /** 前回の続き。なければ null */
  let saved = $state.raw<Progress | null>(null);
  /** 題の画面で「続きから」を選んだ */
  let resuming = false;
  let voiceOn = $state(false);

  let engine = $state.raw<Engine | null>(null);
  /** 声・音の読み込み。最初の場面の音がそろうまでは null */
  let loader = $state.raw<CardLoader | null>(null);
  const ready = $derived(loader !== null);

  let guide: Guide | null = null;
  let session: Session | null = null;
  let settingsOpen = false;

  const visuals = createVisualHost({
    params,
    reducedMotion,
    hearing: () => testingMic(screen, setup.state) || (stage.view?.listening ?? false),
  });

  const stage = createStage({
    note,
    mode: () => mode,
    reducedMotion,
    showScene: visuals.setScene,
    showSkip: visuals.skip,
    showBlocked: visuals.blocked,
    finished(view: SessionView) {
      // 結末まで聞いたら、次は最初から。失敗では残して、続きから入り直せるようにする
      if (view.phase === "ended" && params.from === null) save.clearProgress();
      if (view.phase === "failed") note(`error:${view.error ?? ""}`);
      // 結末の場面で閉じているが、失敗で終わったときは、ここで閉じる
      engine?.voice.close();
    },
  });
  const screen = $derived(screenOf(stage.view));

  const setup = createSetup({
    initialStep: params.from === null ? "title" : "text",
    engine: () => (ready ? engine : null),
    guide: () => guide,
    voiceReported(text) {
      // 準備の途中で「物語を始める」を押していたら、進み具合を、その画面にも出す
      if (starting) report(text);
    },
  });

  const setMode = (m: TextMode) => {
    mode = m;
    save.savePreferences({ mode, volume });
    note(`mode:${m}`);
  };

  const report = (text: string) => {
    status = { text, error: false };
  };

  async function load(): Promise<void> {
    const story = loadStreamerStory();
    const mixer = createMixer<Role>(ROUTES);
    mixer.setVolume(volume / 100);
    // ?from=（開発用の場面の移動）では、続きを読みも書きもしない
    saved = params.from === null ? save.progress(story) : null;
    if (params.guide)
      guide = createGuide(mixer, (reason) => {
        if (reason) note(`guide:error:${reason}`);
        guideError = reason;
      });
    const recognizer = recognizerLoader(note);
    // async：試験用の声が見つからない例外も、声の準備の失敗として扱う
    const open = async (onReport: VoiceReport) =>
      createVoiceRig({
        context: mixer.context,
        fakeClipUrls: fakeClipUrls(story, params.fakemic),
        report: onReport,
        recognizer,
      });
    // 画面効果は、声の読み込みを待たずに出すので、ここで決める
    engine = { story, mixer, voice: createVoiceAccess(params.voice ? open : null, note) };

    // 収録は開発サーバーだけにある。読めなければ、合成音声だけで進む
    const recorded =
      import.meta.env.DEV && params.useRecordings
        ? await listRecordings().catch(() => new Set<string>())
        : new Set<string>();
    const cards = createCardLoader(mixer, story, recorded, note);
    const readFirst = (card: string) =>
      cards.first(card, (done, total) => {
        progress = done / total;
        report(`読み込んでいます… ${done}/${total}`);
      });
    let lost = "";
    try {
      await readFirst(params.from ?? saved?.card ?? story.start);
    } catch (e) {
      // 続きの場面の音が取れなくても、最初からは遊べるようにする
      if (saved === null) throw e;
      note(`resume:error:${String(e)}`);
      saved = null;
      lost = "・前回の続きは読み込めませんでした";
      await readFirst(story.start);
    }
    const own = story.clips().filter((c) => recorded.has(c.id)).length;
    report(`準備ができました${own > 0 ? `（自分の声 ${own} 本）` : ""}${lost}`);
    loader = cards;
    note(`ready:${story.clips().length}`);
  }

  /** 場面の音を読み込む。待つ間は、画面に出す */
  const prepareScene = (cards: CardLoader, card: string): Promise<void> | null => {
    const wait = cards.open(card);
    if (wait === null) return null;
    const timer = setTimeout(() => {
      loadingScene = true;
    }, LOADING_SHOW_MS);
    const done = () => {
      clearTimeout(timer);
      loadingScene = false;
    };
    wait.then(done, done);
    return wait;
  };

  return {
    params,
    stage,
    setup,
    get screen() {
      return screen;
    },
    get failure() {
      return stage.view?.error ?? "";
    },
    get status() {
      if (!guideError || status.error) return status;
      return { text: `${status.text}・案内の読み上げは使えません（${guideError}）`, error: true };
    },
    get ready() {
      return ready;
    },
    /** 前回の続きがある */
    get resumable() {
      return saved !== null;
    },
    get progress() {
      return progress;
    },
    get loadingScene() {
      return loadingScene;
    },
    get starting() {
      return starting;
    },
    get mode() {
      return mode;
    },
    get volume() {
      return volume;
    },
    get voiceOn() {
      return voiceOn;
    },
    get hud() {
      return visuals.hud;
    },
    get debugCards(): readonly string[] {
      return ready ? (engine?.story.cards ?? []) : [];
    },
    /** いまの画面で読む案内 */
    get guideLine() {
      return guideLine(screen, setup.state, stage.view?.card?.id ?? "");
    },
    announce(id: GuideId | "", delayMs: number): void {
      guide?.say(id, delayMs);
    },

    async boot(): Promise<void> {
      try {
        await load();
      } catch (e) {
        status = { text: loadFailure(e), error: true };
        note(`error:${String(e)}`);
      }
    },

    /** 画面効果を canvas につなぐ。音の用意ができてから（それまでは何もしない）。 */
    mountVisual(canvas: HTMLCanvasElement): (() => void) | undefined {
      // engine は、ここ（canvas の attachment の中）で読む。用意ができたら、つなぎ直される
      return engine ? visuals.mount(canvas, engine) : undefined;
    },

    /** 題の画面から、準備へ進む */
    async begin(resume: boolean): Promise<void> {
      resuming = resume;
      await this.navigate("next");
    },

    async navigate(type: "next" | "back"): Promise<void> {
      // 始めている途中で戻ると、「声を使わない」に変えられて、止めたマイクのまま始まってしまう
      if (!ready || starting) return;
      await engine?.mixer.resume();
      setup.send({ type });
    },

    setVolume(percent: number): void {
      volume = percent;
      engine?.mixer.setVolume(percent / 100);
      save.savePreferences({ mode, volume });
    },

    chime(): void {
      engine?.mixer.chime();
    },

    setMode,

    async go(): Promise<void> {
      if (starting || !engine || !loader) return;
      const { story, mixer, voice } = engine;
      starting = true;
      guide?.hush();
      await mixer.resume();
      // 声の準備を待つ間は、その進み具合を出す
      if (setup.state.mic === "preparing") report(setup.micReport);
      void keepAwake();
      let outcome: VoiceOutcome | null = null;
      // 準備の途中で「使わない」と決めた分は、届きしだい閉じる
      if (setup.state.mic === "skipped") voice.close();
      // 「声」の画面を通っていなければ、ここで準備する（マイクの許可は、このクリックのあとに求める）
      else outcome = await setup.prepareVoice(voice);
      const port: VoicePort | null = outcome?.ok ? outcome.port : null;
      voiceOn = port !== null;
      const cards = loader;
      session = createSession({ story, audio: mixer, voice: port, prepare: (card) => prepareScene(cards, card) });
      stage.connect(session, listeningHintFor(outcome));
      session.on((e) => {
        if (e.type !== "card") return;
        if (params.from === null) save.saveProgress(story, e);
        // 結末の場面では、もう聞き取らないので、ここでマイクを閉じる。閉じると、端末によっては出力が
        // 一瞬切り替わるので、エンディングの曲の途中（結末の画面に移るとき）には、閉じない
        if (story.isEnding(e.card)) voice.close();
      });
      note("start");
      if (params.from !== null) session.start(params.from, params.chosen);
      else if (resuming && saved) session.start(saved.card, saved.history);
      else session.start(story.start);
      // 声の準備を待つ間に設定を開いていたら、物語は、閉じるまで止めておく
      if (settingsOpen) session.pause();
    },

    choose(index: number): void {
      session?.choose(index);
    },

    /** キーを受ける。ブラウザの元の動きを止めるなら true。 */
    onKey(e: KeyboardEvent): boolean {
      const { command, preventDefault } = keyAction(e, {
        playing: screen === "game",
        settingsOpen,
        choiceCount: stage.view?.choices?.length ?? null,
      });
      switch (command?.type) {
        case "mode":
          if (ready) setMode(nextMode(mode));
          break;
        case "skipScene":
          session?.skipScene();
          break;
        case "skipLine":
          session?.skip();
          break;
        case "repeat":
          session?.repeat();
          break;
        case "choose":
          session?.choose(command.index);
      }
      return preventDefault;
    },

    /** 設定はどの画面でも開ける。遊んでいる間は物語を止め、途中だった声は、閉じたあと最初から鳴り直す。 */
    openSettings(): void {
      settingsOpen = true;
      // 題の画面で開いても、つまみの確かめの音が鳴るようにする
      void engine?.mixer.resume();
      if (screen === "game") {
        session?.pause();
        guide?.say("settings");
      }
      note("settings:open");
    },

    closedSettings(): void {
      settingsOpen = false;
      if (screen === "game") {
        guide?.hush();
        session?.resume();
      }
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
      if (!starting || document.visibilityState !== "visible") return;
      void keepAwake();
      void engine?.mixer.resume();
    },
  };
}

export type Controller = ReturnType<typeof createController>;
