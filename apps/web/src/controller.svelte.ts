/** 画面の状態と操作をまとめる。音・認識・進行の実体はここが持ち、画面の部品は、状態を描いて操作を呼ぶだけ。 */
import { createMixer, DEFAULT_VOLUME, type Mixer } from "@sound-adv/audio";
import { createSession, type Session, type SessionView, type VoicePort } from "@sound-adv/runtime";
import type { Role, Story } from "@sound-adv/story";
import { mount, type Tone as SceneTone, type Signals, type Visual } from "@sound-adv/visuals";
import { type CardLoader, createCardLoader } from "./assets";
import { keyCommand } from "./game/keys";
import { createStage } from "./game/stage-state.svelte";
import { nextMode, type TextMode } from "./game/text";
import { createGuide, type Guide } from "./guide/guide";
import { type GuideId, guideLine } from "./guide/messages";
import type { Params } from "./params";
import { listRecordings } from "./recordings";
import { ROUTES } from "./routes";
import { createSave, type Progress } from "./save";
import { initialSetup, type SetupEvent, type Side, setupReducer } from "./setup/flow";
import { loadStreamerStory } from "./story";
import { synthSpectrum } from "./synth";
import { createVoiceRig, fakeClipUrls, recognizerLoader, type VoiceReport } from "./voice";
import { createVoiceAccess, type VoiceAccess } from "./voice-access";

export type Screen = "setup" | "game" | "end" | "failed";

export interface ControllerDeps {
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

const KEYS_HINT = "言葉を押すか、キー（1・2・3）で選んでください";
const VOICE_HINT = "選択肢の言葉を言ってください（「もう一度」で読み直し）";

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
  let screen = $state<Screen>("setup");
  let failure = $state("");
  let status = $state.raw({ text: "確認しています…", error: false });
  /** 案内の読み上げが使えない理由。読み込みの状態や失敗の表示を、上書きしない */
  let guideError = $state("");
  let ready = $state(false);
  /** 最初の場面の読み込みの進み具合（0〜1） */
  let progress = $state(0);
  /** 遊んでいる途中で、次の場面の音を待っている */
  let loadingScene = $state(false);
  let starting = $state(false);
  let setup = $state.raw(initialSetup(params.from === null ? "title" : "text"));
  const save = createSave(() => localStorage, note);
  const preferences = save.preferences();
  let mode = $state<TextMode>(preferences.mode ?? "abstract");
  let volume = $state(preferences.volume ?? Math.round(DEFAULT_VOLUME * 100));
  /** 前回の続き。なければ null */
  let saved = $state.raw<Progress | null>(null);
  /** 題の画面で「続きから」を選んだ */
  let resuming = false;
  let micReport = $state("");
  /** 認識データの読み込みの進み具合（0〜1）。読み込んでいないときは null */
  let micProgress = $state<number | null>(null);
  let voiceOn = $state(false);
  let hud = $state("");
  let debugCards = $state.raw<readonly string[]>([]);

  let engine = $state.raw<Engine | null>(null);
  /** 声・音の読み込み。準備ができる（ready）までは null */
  let loader: CardLoader | null = null;

  let visual: Visual | null = null;
  let guide: Guide | null = null;
  let session: Session | null = null;
  let settingsOpen = false;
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
      // 結末まで聞いたら、次は最初から。失敗では残して、続きから入り直せるようにする
      if (view.phase === "ended" && params.from === null) save.clearProgress();
      if (view.phase === "failed") {
        failure = view.error ?? "";
        note(`error:${failure}`);
      }
      // 結末の場面で閉じているが、失敗で終わったときは、ここで閉じる
      engine?.voice.close();
    },
  });

  const send = (event: SetupEvent) => {
    setup = setupReducer(setup, event);
  };

  const setMode = (m: TextMode) => {
    mode = m;
    save.savePreferences({ mode, volume });
    note(`mode:${m}`);
  };

  const report = (text: string) => {
    status = { text, error: false };
  };

  const voiceReport: VoiceReport = (text, progress) => {
    micReport = text;
    micProgress = progress ?? null;
    // 準備の途中で「物語を始める」を押していたら、進み具合を、その画面にも出す
    if (starting) report(text);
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
    loader = createCardLoader(mixer, story, recorded, note);
    const cards = loader;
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
    debugCards = story.cards;
    ready = true;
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

  const signals = ({ mixer: audio, voice }: Engine): Signals => ({
    sampleRate: audio.sampleRate,
    fftSize: audio.fftSize,
    read(spectrum) {
      if (params.synth) synthSpectrum(spectrum, performance.now(), audio.sampleRate, audio.fftSize);
      else audio.spectrum(spectrum);
      // 自分の声に反応させるのは、聞いている間だけ
      const testingMic = screen === "setup" && setup.step === "voice" && setup.mic === "ready";
      return testingMic || stage.view?.listening ? voice.level() : 0;
    },
  });

  return {
    params,
    stage,
    get screen() {
      return screen;
    },
    get failure() {
      return failure;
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
    get setup() {
      return setup;
    },
    get mode() {
      return mode;
    },
    get volume() {
      return volume;
    },
    get micProgress() {
      return micProgress;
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
    /** いまの画面で読む案内 */
    get guideLine() {
      return guideLine(screen, setup, stage.view?.card?.id ?? "");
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
      if (!engine) return;
      const mounted = mount(canvas, signals(engine), { reducedMotion });
      visual = mounted;
      // 描画の時間の表示は、開発用
      if (params.debug)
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

    /** 題の画面から、準備へ進む */
    async begin(resume: boolean): Promise<void> {
      resuming = resume;
      await this.navigate("next");
    },

    async navigate(type: "next" | "back"): Promise<void> {
      // 始めている途中で戻ると、「声を使わない」に変えられて、止めたマイクのまま始まってしまう
      if (!ready || starting) return;
      await engine?.mixer.resume();
      send({ type });
    },

    async playEarTones(): Promise<void> {
      if (!ready || !engine) return;
      const { mixer } = engine;
      // 左右を確かめる音に、案内の声を重ねない
      guide?.hush();
      await mixer.resume();
      // どちらが先かは、毎回変える（聞かずに当てられないように）
      const first: Side = Math.random() < 0.5 ? -1 : 1;
      mixer.sideTone(first);
      mixer.sideTone(first === -1 ? 1 : -1, 0.75);
      send({ type: "tonesPlayed", first });
      // 鳴らし直しでは、文が変わらないので、画面の側は読み直さない。ここで読む
      const { id, delayMs } = guideLine(screen, setup, "");
      guide?.say(id, delayMs);
    },

    answerEar(side: Side): void {
      send({ type: "earAnswered", side });
    },

    setVolume(percent: number): void {
      volume = percent;
      engine?.mixer.setVolume(percent / 100);
      save.savePreferences({ mode, volume });
    },

    chime(): void {
      engine?.mixer.chime();
    },

    async requestMic(): Promise<void> {
      if (!ready || !engine) return;
      const { mixer, voice } = engine;
      send({ type: "micRequested" });
      await mixer.resume();
      const outcome = await voice.prepare(voiceReport);
      micProgress = null;
      // 準備の途中で「使わない」と決めていたら、この結果は遷移で捨てられる
      send({ type: outcome.ok ? "micReady" : "micFailed" });
    },

    skipVoice(): void {
      if (!ready) return;
      send({ type: "micSkipped" });
      // 使わないと決めたら、マイクを閉じる（戻って「使う」を押せば、開き直す）
      engine?.voice.close();
    },

    micLevel: (): number => engine?.voice.level() ?? 0,

    setMode,

    async go(): Promise<void> {
      if (!ready || starting || !engine || !loader) return;
      const { story, mixer, voice } = engine;
      starting = true;
      guide?.hush();
      await mixer.resume();
      // 声の準備を待つ間は、その進み具合を出す
      if (setup.mic === "preparing") report(micReport);
      playing = true;
      void keepAwake();
      let hint = KEYS_HINT;
      let port: VoicePort | null = null;
      if (setup.mic === "skipped") {
        // 準備の途中で「使わない」と決めた分は、届きしだい閉じる
        voice.close();
      } else {
        // 「声」の画面を通っていなければ、ここで準備する（マイクの許可は、このクリックのあとに求める）
        const outcome = await voice.prepare(voiceReport);
        micProgress = null;
        if (outcome.ok) {
          port = outcome.port;
          hint = VOICE_HINT;
        } else if (outcome.reason !== null) {
          hint = `声は使えません（${outcome.reason}）。${KEYS_HINT}`;
        }
      }
      voiceOn = port !== null;
      const cards = loader;
      session = createSession({ story, audio: mixer, voice: port, prepare: (card) => prepareScene(cards, card) });
      stage.connect(session, hint);
      session.on((e) => {
        if (e.type !== "card") return;
        if (params.from === null) save.saveProgress(story, e);
        // 結末の場面では、もう聞き取らないので、ここでマイクを閉じる。閉じると、端末によっては出力が
        // 一瞬切り替わるので、エンディングの曲の途中（結末の画面に移るとき）には、閉じない
        if (story.card(e.card).choices.length === 0 && story.next(e.card, null) === null) voice.close();
      });
      screen = "game";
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
      if (settingsOpen) return false;
      const command = keyCommand(e, stage.view?.choices?.length ?? null);
      if (!command) return false;
      if (command.type === "mode") {
        if (!e.repeat && ready) setMode(nextMode(mode));
        return false;
      }
      if (screen !== "game" || !session) return false;
      // Tab の長押しは、飛ばさないが、ボタンへの移動もさせない
      if (command.type === "skipScene") {
        if (!e.repeat) session.skipScene();
        return true;
      }
      // 押しっぱなしの自動の繰り返しで、確かめの要る選択が決まらないようにする
      if (e.repeat) return false;
      if (command.type === "skipLine") session.skip();
      else if (command.type === "repeat") session.repeat();
      else session.choose(command.index);
      return false;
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
      if (!playing || document.visibilityState !== "visible") return;
      void keepAwake();
      void engine?.mixer.resume();
    },
  };
}

export type Controller = ReturnType<typeof createController>;
