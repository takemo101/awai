// 組み立て：canvas の大きさ、描画の繰り返し、音への反応、フレームの統計。
import { lookOf, mix } from "./look";
import { BINS, FLOOR, Reactive, type ReactiveFrame } from "./reactive";
import { createRenderer } from "./renderer";
import { createTimeline } from "./timeline";
import type { Tone } from "./transition";

/** 画面効果が受け取る音の信号。ゲームの状態は渡さない（N3） */
export interface Signals {
  sampleRate: number;
  fftSize: number;
  /** spectrum（長さ fftSize/2）を埋めて、自分のマイクの声の大きさ（RMS。聞いていなければ 0）を返す */
  read(spectrum: Uint8Array<ArrayBuffer>): number;
}

export interface Visual {
  /** 場面を替える。見せ方は、前後の tone の違いで決まる（transition.ts） */
  setScene(scene: number, tone: Tone | null): void;
  /** 場面を飛ばした合図。早送りの印を出し、動きを許す設定では、絵も横に流す */
  skip(): void;
  /** 選ぶところで飛ばそうとした合図。斜線の入った印を出し、動きを許す設定では、絵を左右に小さく揺らす */
  blocked(): void;
  /** フレームの間隔の平均（ms）を、直近 1 秒ごとに知らせる */
  onFrameStats(cb: (avgMs: number) => void): void;
  dispose(): void;
}

/** シェーダーの背景。WebGL2 が作れなければ null（そのときは、背景を、単色にする）。 */
export function mount(canvas: HTMLCanvasElement, signals: Signals, options: { reducedMotion: boolean }): Visual | null {
  const reduceMotion = options.reducedMotion;
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
  if (!gl) return null;
  const timeline = createTimeline(reduceMotion);

  /** canvas の解像度を表示の大きさに合わせて、場面を描く解像度を返す */
  const fit = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    const w = Math.max(2, Math.round(r.width * dpr));
    const h = Math.max(2, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    // 場面は、少し小さい解像度で描く（ぼけが、夢のような柔らかさになり、軽くもなる）
    const k = Math.min(dpr, 1.5);
    return { width: Math.max(2, Math.round(r.width * k)), height: Math.max(2, Math.round(r.height * k)) };
  };
  const initial = fit();
  const renderer = createRenderer(gl, reduceMotion, initial.width, initial.height);
  const observer = new ResizeObserver(() => {
    const { width, height } = fit();
    renderer.resize(width, height);
  });
  observer.observe(canvas);

  const calm: ReactiveFrame = { bins: new Float32Array(BINS), level: FLOOR, bass: 0, treble: 0 };
  const reactive = new Reactive(signals);
  const spectrum = new Uint8Array(signals.fftSize / 2);
  const react = () => {
    const player = signals.read(spectrum);
    return reactive.update(spectrum, player, performance.now());
  };
  let statsCb: (ms: number) => void = () => {};

  const t0 = performance.now();
  let last = t0;
  let frames = 0;
  let acc = 0;
  let raf = 0;
  // 球の中の流れの時刻。声が大きいほど速く進む（視差効果を減らす設定では、止めた絵）
  let flow = 3;
  const frame = (now: number) => {
    const dt = now - last;
    last = now;
    frames++;
    acc += dt;
    if (acc > 1000) {
      statsCb(acc / frames);
      acc = 0;
      frames = 0;
    }
    const f = reduceMotion ? calm : react(); // 視差効果を減らす設定：声に反応させない
    const time = reduceMotion ? 3 : (now - t0) / 1000;
    const moment = timeline.at(now);
    if (!reduceMotion) {
      const to = lookOf(moment.scene).speed;
      const speed = moment.transition ? mix(lookOf(moment.transition.from).speed, to, moment.k) : to;
      flow += (Math.min(dt, 100) / 1000) * speed * (0.5 + 2.2 * f.level);
    }
    renderer.draw(moment, f, time, flow);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    setScene(scene, tone) {
      timeline.setScene(scene, tone, performance.now());
    },
    skip() {
      timeline.skip(performance.now());
    },
    blocked() {
      timeline.blocked(performance.now());
    },
    onFrameStats(cb) {
      statsCb = cb;
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      renderer.dispose();
    },
  };
}
