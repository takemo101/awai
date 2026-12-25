/**
 * 遊び始める前の準備（タイトル → 耳 → 声 → 文字）。F18（ヘッドホンと音量の確認）・F19（マイク）の、デモでの形。
 * 最後の「物語を始める」（#go）は main.ts が受ける。
 */
import type { StageAudio } from "./audio";

export interface SetupHooks {
  audio: StageAudio;
  /** マイクと認識の準備。成功なら true。経過は report へ。 */
  prepareVoice(report: (text: string) => void): Promise<boolean>;
  /** 声を使わず、押して選ぶ。 */
  skipVoice(): void;
  /** マイクを試している間だけ、輪を自分の声に反応させる。 */
  setListening(on: boolean): void;
  /** いまのマイクの大きさ（RMS） */
  micLevel(): number;
}

type Step = "title" | "ear" | "voice" | "text";

const el = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`要素がない：#${id}`);
  return found as T;
};

/** 声と判断する大きさ。これを超える状態が続いたら「聞こえています」。 */
const HEARD_RMS = 0.02;
const HEARD_FRAMES = 12;

export function initSetup(hooks: SetupHooks, startAt: Step = "title"): void {
  const { audio } = hooks;
  const root = el("start");
  const sections = [...root.querySelectorAll<HTMLElement>("[data-step]")];
  let current: Step = startAt;
  let meterFrame = 0;

  const show = (step: Step, focus = true) => {
    current = step;
    for (const s of sections) s.hidden = s.dataset.step !== step;
    for (const li of root.querySelectorAll<HTMLElement>(".steps li")) {
      if (li.dataset.s === step) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    }
    el("steps").hidden = step === "title";
    root.scrollTop = 0;
    if (step !== "voice") stopMeter();
    else startMeter();
    if (focus) root.querySelector<HTMLElement>(`[data-step="${step}"] h1, [data-step="${step}"] h2`)?.focus({ preventScroll: true });
  };

  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-to]")) {
    b.addEventListener("click", async () => {
      await audio.resume();
      show(b.dataset.to as Step);
    });
  }

  // 耳：左右を聞き分けて答える。どちらが先かは、毎回変える（聞かずに当てられないように）
  const earResult = el("ear-result");
  const earNext = el<HTMLButtonElement>("ear-next");
  const sides = [...root.querySelectorAll<HTMLButtonElement>("button[data-side]")];
  let first: -1 | 1 | null = null;
  const playEars = async () => {
    await audio.resume();
    first = Math.random() < 0.5 ? -1 : 1;
    audio.sideTone(first);
    audio.sideTone(first === -1 ? 1 : -1, 0.75);
    for (const b of sides) b.disabled = false;
    earResult.textContent = "最初の音は、どちらから聞こえましたか。";
  };
  const answer = (side: -1 | 1) => {
    if (first === null) return;
    if (side === first) {
      earResult.textContent = "左右、ちゃんと聞こえています。";
      earNext.disabled = false;
      earNext.textContent = "次へ";
    } else {
      earResult.textContent = "逆かもしれません。イヤホンの左右を確かめて、もう一度鳴らしてください。";
      // 聞き分けられない端末でも、行き止まりにしない（検出はできないので、案内して先へ）
      earNext.disabled = false;
      earNext.textContent = "このまま進む";
    }
    first = null;
    for (const b of sides) b.disabled = true;
  };
  el("ear-play").addEventListener("click", () => void playEars());
  for (const b of sides) b.addEventListener("click", () => answer(b.dataset.side === "left" ? -1 : 1));
  window.addEventListener("keydown", (e) => {
    if (root.hidden || current !== "ear") return;
    if (e.target instanceof HTMLInputElement) return; // 音量のつまみの矢印キーは、そのまま
    if (e.key === "ArrowLeft") answer(-1);
    if (e.key === "ArrowRight") answer(1);
  });

  const volume = el<HTMLInputElement>("volume");
  volume.addEventListener("input", () => audio.setVolume(Number(volume.value) / 100));
  volume.addEventListener("change", () => audio.chime());

  // 声：許可と読み込みのあと、声に反応することを確かめる
  const micStart = el<HTMLButtonElement>("mic-start");
  const micStatus = el("mic-status");
  const meter = el("meter");
  let micReady = false;
  let loudFrames = 0;
  const tickMeter = () => {
    const level = hooks.micLevel();
    meter.style.setProperty("--level", String(Math.min(1, level * 8)));
    if (level > HEARD_RMS) loudFrames++;
    if (loudFrames === HEARD_FRAMES) {
      micStatus.textContent = "聞こえています。あなたの声で、選べます。";
      meter.classList.add("heard");
    }
    meterFrame = requestAnimationFrame(tickMeter);
  };
  const startMeter = () => {
    if (!micReady || meterFrame !== 0) return;
    hooks.setListening(true);
    meterFrame = requestAnimationFrame(tickMeter);
  };
  const stopMeter = () => {
    if (meterFrame === 0) return;
    cancelAnimationFrame(meterFrame);
    meterFrame = 0;
    hooks.setListening(false);
  };
  micStart.addEventListener("click", async () => {
    micStart.disabled = true;
    micStart.classList.add("busy");
    await audio.resume();
    const ok = await hooks.prepareVoice((t) => {
      micStatus.textContent = t;
    });
    micStart.classList.remove("busy");
    if (!ok) {
      micStart.textContent = "マイクは使えませんでした";
      micStatus.textContent = "大丈夫です。選択肢の言葉を押して、遊べます。許可し直すときは、ブラウザの設定から。";
      el("mic-skip").hidden = true;
      const next = el<HTMLButtonElement>("mic-next");
      next.textContent = "押して選ぶ形で、次へ";
      next.disabled = false;
      return;
    }
    micReady = true;
    micStart.hidden = true;
    el("mic-skip").hidden = true;
    meter.hidden = false;
    el<HTMLButtonElement>("mic-next").disabled = false;
    micStatus.textContent = "何か、話してみてください。";
    if (current === "voice") startMeter();
  });
  el("mic-skip").addEventListener("click", () => {
    hooks.skipVoice();
    show("text");
  });
  el("mic-next").addEventListener("click", () => show("text"));

  show(startAt, false);
}
