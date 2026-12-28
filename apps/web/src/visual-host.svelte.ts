/** 画面効果（canvas）の持ち主：球に渡す音の信号と、開発用の表示・操作。 */
import type { Mixer } from "@sound-adv/audio";
import type { Role } from "@sound-adv/story";
import { mount, type Tone as SceneTone, type Signals, type Visual } from "@sound-adv/visuals";
import type { Params } from "./params";
import { synthSpectrum } from "./synth";
import type { VoiceAccess } from "./voice-access";

interface VisualHostDeps {
  params: Pick<Params, "synth" | "debug" | "scenePreview">;
  reducedMotion: boolean;
  /** 自分の声に反応させるのは、聞いている間だけ */
  hearing(): boolean;
}

interface VisualSources {
  mixer: Pick<Mixer<Role>, "sampleRate" | "fftSize" | "spectrum">;
  voice: Pick<VoiceAccess, "level">;
}

export function createVisualHost({ params, reducedMotion, hearing }: VisualHostDeps) {
  let hud = $state("");
  let visual: Visual | null = null;

  const signals = ({ mixer, voice }: VisualSources): Signals => ({
    sampleRate: mixer.sampleRate,
    fftSize: mixer.fftSize,
    read(spectrum) {
      if (params.synth) synthSpectrum(spectrum, performance.now(), mixer.sampleRate, mixer.fftSize);
      else mixer.spectrum(spectrum);
      return hearing() ? voice.level() : 0;
    },
  });

  return {
    /** 描画の時間の表示（開発用） */
    get hud() {
      return hud;
    },
    setScene(scene: number, tone: SceneTone | null): void {
      visual?.setScene(scene, tone);
    },
    skip(): void {
      visual?.skip();
    },
    blocked(): void {
      visual?.blocked();
    },
    /** canvas につなぐ。返すのは、外すときの後始末 */
    mount(canvas: HTMLCanvasElement, sources: VisualSources): () => void {
      const mounted = mount(canvas, signals(sources), { reducedMotion });
      visual = mounted;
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
  };
}
