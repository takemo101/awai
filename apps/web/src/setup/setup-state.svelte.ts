/** 準備の画面の状態と、耳の確かめ・声の準備の操作。状態の移り方は `flow.ts`。 */
import type { Mixer } from "@sound-adv/audio";
import type { Role } from "@sound-adv/story";
import type { Guide } from "../guide/guide";
import { guideLine } from "../guide/messages";
import type { VoiceReport } from "../voice";
import type { VoiceAccess, VoiceOutcome } from "../voice-access";
import { initialSetup, type SetupEvent, type SetupStep, type Side, setupReducer } from "./flow";

interface SetupDeps {
  initialStep: SetupStep;
  /** 最初の場面を読み終えるまでは null（操作は何もしない） */
  engine(): { mixer: Pick<Mixer<Role>, "resume" | "sideTone">; voice: VoiceAccess } | null;
  guide(): Guide | null;
  /** 声の準備の様子の文が変わった */
  voiceReported(text: string): void;
}

export function createSetup(deps: SetupDeps) {
  let state = $state.raw(initialSetup(deps.initialStep));
  let micReport = $state("");
  /** 認識データの読み込みの進み具合（0〜1）。読み込んでいないときは null */
  let micProgress = $state<number | null>(null);

  const send = (event: SetupEvent) => {
    state = setupReducer(state, event);
  };

  const report: VoiceReport = (text, progress) => {
    micReport = text;
    micProgress = progress ?? null;
    deps.voiceReported(text);
  };

  const prepareVoice = async (voice: VoiceAccess): Promise<VoiceOutcome> => {
    const outcome = await voice.prepare(report);
    micProgress = null;
    return outcome;
  };

  return {
    get state() {
      return state;
    },
    get micReport() {
      return micReport;
    },
    get micProgress() {
      return micProgress;
    },
    send,
    prepareVoice,

    async playEarTones(): Promise<void> {
      const engine = deps.engine();
      if (!engine) return;
      const { mixer } = engine;
      // 左右を確かめる音に、案内の声を重ねない
      deps.guide()?.hush();
      await mixer.resume();
      // どちらが先かは、毎回変える（聞かずに当てられないように）
      const first: Side = Math.random() < 0.5 ? -1 : 1;
      mixer.sideTone(first);
      mixer.sideTone(first === -1 ? 1 : -1, 0.75);
      send({ type: "tonesPlayed", first });
      // 鳴らし直しでは、文が変わらないので、画面の側は読み直さない。ここで読む
      const { id, delayMs } = guideLine("setup", state, "");
      deps.guide()?.say(id, delayMs);
    },

    answerEar(side: Side): void {
      send({ type: "earAnswered", side });
    },

    async requestMic(): Promise<void> {
      const engine = deps.engine();
      if (!engine) return;
      send({ type: "micRequested" });
      await engine.mixer.resume();
      const outcome = await prepareVoice(engine.voice);
      // 準備の途中で「使わない」と決めていたら、この結果は遷移で捨てられる
      send({ type: outcome.ok ? "micReady" : "micFailed" });
    },

    skipVoice(): void {
      const engine = deps.engine();
      if (!engine) return;
      send({ type: "micSkipped" });
      // 使わないと決めたら、マイクを閉じる（戻って「使う」を押せば、開き直す）
      engine.voice.close();
    },

    micLevel: (): number => deps.engine()?.voice.level() ?? 0,
  };
}
