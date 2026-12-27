// 画面の時間の状態：いまの場面、切り替えの進み具合、飛ばした・飛ばせない合図。DOM・GL を使わない純粋な計算。
import { lookOf } from "./look";
import { shakeOffset, skipStartAt, skipStrength } from "./skip";
import { type Tone, TRANSITIONS, type TransitionSpec, transitionFor } from "./transition";

/** 場面の頭から、ゆっくり現れる時間（ms） */
const FADE_MS = 6000;

/** ある時刻に、何を描くか。 */
export interface Moment {
  scene: number;
  /** 切り替えの間だけ、前の場面。ほかは null（spec も同じ） */
  from: number | null;
  spec: TransitionSpec | null;
  /**
   * 切り替えの途中で次へ移ったときの通し番号（それ以外は 0）。0 でなければ、前の場面を描き直さず、
   * そのとき出ていた絵から切り替える（絵が跳ばないように。N4）
   */
  held: number;
  /** 切り替えの進み具合（0〜1。切り替えていなければ 1） */
  k: number;
  /** 場面の頭からの、現れ具合（uFade） */
  fade: number;
  /** 早送りの印の強さ（0〜1） */
  skip: number;
  /** 飛ばせない印の強さ（0〜1） */
  block: number;
  /** 飛ばせないときの揺れ幅（画面の幅を 1） */
  shake: number;
}

export interface Timeline {
  /** 場面も tone も同じなら、何もしない */
  setScene(scene: number, tone: Tone | null, now: number): void;
  skip(now: number): void;
  blocked(now: number): void;
  /** 返る値は 1 個を使い回す。次の呼び出しまで有効 */
  at(now: number): Readonly<Moment>;
}

export function createTimeline(reducedMotion: boolean, now: number): Timeline {
  let scene = 0;
  let tone: Tone | null = null;
  let transition: { from: number; spec: TransitionSpec; start: number } | null = null;
  let sceneStart = now;
  let skipStart = -Infinity;
  let blockedStart = -Infinity;
  let held = 0;
  let interrupts = 0;
  const moment: Moment = { scene: 0, from: null, spec: null, held: 0, k: 1, fade: 0, skip: 0, block: 0, shake: 0 };

  return {
    setScene(next, nextTone, now) {
      if (next === scene && nextTone === tone) return;
      const before = { tone, ring: lookOf(scene).ring > 0 };
      const after = { tone: nextTone, ring: lookOf(next).ring > 0 };
      held = transition && now - transition.start < transition.spec.ms ? ++interrupts : 0;
      transition = { from: scene, spec: TRANSITIONS[transitionFor(before, after, reducedMotion)], start: now };
      scene = next;
      tone = nextTone;
      sceneStart = now;
    },
    skip(now) {
      skipStart = skipStartAt(skipStart, now);
    },
    blocked(now) {
      blockedStart = skipStartAt(blockedStart, now);
    },
    at(now) {
      // 描画の時刻（rAF）は、切り替えを始めた時刻より、わずかに前のことがある
      const k = transition ? Math.min(1, Math.max(0, (now - transition.start) / transition.spec.ms)) : 1;
      if (k >= 1) transition = null;
      moment.scene = scene;
      moment.from = transition ? transition.from : null;
      moment.spec = transition ? transition.spec : null;
      moment.held = transition ? held : 0;
      moment.k = k;
      moment.fade = reducedMotion ? 1 : Math.min(1, (now - sceneStart) / FADE_MS);
      moment.skip = skipStrength(now - skipStart);
      moment.block = skipStrength(now - blockedStart);
      moment.shake = shakeOffset(now - blockedStart);
      return moment;
    },
  };
}
