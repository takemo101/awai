import { BINS, Reactive, type ReactiveFrame } from "./reactive";
import { BLEND, FEED, FRAG, POST, VERT } from "./shader";
import { shakeOffset, skipStartAt, skipStrength } from "./skip";
import { type Tone, TRANSITIONS, type TransitionKind, transitionFor } from "./transition";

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
  /** フレームの描画の平均（ms）を、直近 1 秒ごとに知らせる */
  onFrameStats(cb: (avgMs: number) => void): void;
  dispose(): void;
}

/** 場面ごとの、中心の輪の半径（輪のない場面は 0）と、仕上げ：光の尾（decay 0 で尾なし）・にじみ・放射光・色収差。 */
interface Look {
  ring: number;
  decay: number;
  bloom: number;
  streak: number;
  ab: number;
}
const LOOK: Record<number, Look> = {
  0: { ring: 0.2, decay: 0.9, bloom: 0.36, streak: 0.5, ab: 0.002 },
  1: { ring: 0.16, decay: 0.925, bloom: 0.34, streak: 0.4, ab: 0.003 },
  2: { ring: 0.105, decay: 0.88, bloom: 0.36, streak: 0.3, ab: 0.002 },
  3: { ring: 0.19, decay: 0.55, bloom: 0.3, streak: 0.1, ab: 0.002 },
  4: { ring: 0.12, decay: 0.45, bloom: 0.25, streak: 0.05, ab: 0.001 },
  5: { ring: 0.09, decay: 0.9, bloom: 0.38, streak: 0.4, ab: 0.002 },
  6: { ring: 0.2, decay: 0.93, bloom: 0.6, streak: 0.6, ab: 0.002 },
  7: { ring: 0.2, decay: 0.9, bloom: 0.45, streak: 0.45, ab: 0.003 },
  8: { ring: 0, decay: 0.85, bloom: 0.6, streak: 0, ab: 0.001 },
  9: { ring: 0, decay: 0, bloom: 0.15, streak: 0, ab: 0 },
};
const UNKNOWN: Look = { ring: 0, decay: 0, bloom: 0.35, streak: 0, ab: 0 };
const lookOf = (scene: number): Look => LOOK[scene] ?? UNKNOWN;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error("シェーダーを作れない");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(s) ?? "シェーダーのコンパイルに失敗");
  return s;
}

function link(gl: WebGL2RenderingContext, vs: WebGLShader, fragSrc: string): WebGLProgram {
  const prog = gl.createProgram();
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragSrc);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  // 削除の予約：プログラムを消すときに、一緒に解放される
  gl.deleteShader(fs);
  gl.bindAttribLocation(prog, 0, "a");
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "リンクに失敗");
  return prog;
}

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
}

/** シェーダーの背景。WebGL2 が作れなければ null（そのときは、背景を、単色にする）。 */
export function mount(canvas: HTMLCanvasElement, signals: Signals, options: { reducedMotion: boolean }): Visual | null {
  const reduceMotion = options.reducedMotion;
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const progScene = link(gl, vs, FRAG);
  const progFeed = link(gl, vs, FEED);
  const progPost = link(gl, vs, POST);
  const progBlend = link(gl, vs, BLEND);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // 光の尾を、暗い値まで滑らかに残すため、半精度の浮動小数点のレンダーターゲットを使う（なければ 8 ビット）
  const half =
    gl.getExtension("EXT_color_buffer_float") !== null || gl.getExtension("EXT_color_buffer_half_float") !== null;

  const uni = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n);
  const S = {
    res: uni(progScene, "uRes"),
    time: uni(progScene, "uTime"),
    level: uni(progScene, "uLevel"),
    scene: uni(progScene, "uScene"),
    fade: uni(progScene, "uFade"),
    spec: uni(progScene, "uSpec"),
    bass: uni(progScene, "uBass"),
    mid: uni(progScene, "uMid"),
    treb: uni(progScene, "uTreb"),
    pulse: uni(progScene, "uPulse"),
    motion: uni(progScene, "uMotion"),
    ring: uni(progScene, "uRing"),
  };
  const B = {
    from: uni(progBlend, "uFrom"),
    to: uni(progBlend, "uTo"),
    res: uni(progBlend, "uRes"),
    k: uni(progBlend, "uK"),
    kind: uni(progBlend, "uKind"),
  };
  const F = {
    scene: uni(progFeed, "uScene"),
    prev: uni(progFeed, "uPrev"),
    res: uni(progFeed, "uRes"),
    decay: uni(progFeed, "uDecay"),
    zoom: uni(progFeed, "uZoom"),
    rot: uni(progFeed, "uRot"),
  };
  const P = {
    tex: uni(progPost, "uTex"),
    res: uni(progPost, "uRes"),
    time: uni(progPost, "uTime"),
    bloom: uni(progPost, "uBloom"),
    streak: uni(progPost, "uStreak"),
    ab: uni(progPost, "uAb"),
    grain: uni(progPost, "uGrain"),
    vig: uni(progPost, "uVig"),
    skip: uni(progPost, "uSkip"),
    mark: uni(progPost, "uMark"),
    block: uni(progPost, "uBlock"),
    shake: uni(progPost, "uShake"),
  };

  let rtW = 2;
  let rtH = 2;
  let sceneRT: Target | null = null;
  // 切り替えの間だけ使う：前の場面と次の場面を別々に描いて、重ねて sceneRT にする
  let blendRT: { from: Target; to: Target } | null = null;
  // 光の尾は、2 枚を交互に読み書きする
  let feed: { read: Target; write: Target } | null = null;

  const makeTarget = (mips: boolean): Target => {
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, rtW, rtH, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rtW, rtH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error("レンダーターゲットを作れない");
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    return { tex, fbo };
  };
  const freeTarget = (t: Target | null) => {
    if (!t) return;
    gl.deleteTexture(t.tex);
    gl.deleteFramebuffer(t.fbo);
  };
  const freeTargets = () => {
    freeTarget(sceneRT);
    freeTarget(blendRT?.from ?? null);
    freeTarget(blendRT?.to ?? null);
    freeTarget(feed?.read ?? null);
    freeTarget(feed?.write ?? null);
  };
  let scene = 0;
  let tone: Tone | null = null;
  let transition: { from: number; kind: TransitionKind; start: number } | null = null;
  let sceneStart = performance.now();
  let skipStart = -Infinity;
  let blockedStart = -Infinity;
  const calm: ReactiveFrame = {
    bins: new Float32Array(BINS),
    level: 0.25,
    bass: 0,
    mid: 0,
    treble: 0,
    pulse: 0,
    triggered: false,
  };
  const reactive = new Reactive(signals);
  const spectrum = new Uint8Array(signals.fftSize / 2);
  const react = () => {
    const player = signals.read(spectrum);
    return reactive.update(spectrum, player, performance.now());
  };
  let statsCb: (ms: number) => void = () => {};

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    const w = Math.max(2, Math.round(r.width * dpr));
    const h = Math.max(2, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    // 場面と光の尾は、少し小さい解像度で描く（ぼけが、夢のような柔らかさになり、軽くもなる）
    const k = Math.min(dpr, 1.5);
    const nw = Math.max(2, Math.round(r.width * k));
    const nh = Math.max(2, Math.round(r.height * k));
    if (nw !== rtW || nh !== rtH || !sceneRT) {
      rtW = nw;
      rtH = nh;
      freeTargets();
      sceneRT = makeTarget(false);
      blendRT = { from: makeTarget(true), to: makeTarget(true) };
      feed = { read: makeTarget(true), write: makeTarget(true) };
    }
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const drawScene = (target: Target, id: number, ring: number, fade: number, f: ReactiveFrame, time: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.useProgram(progScene);
    gl.uniform2f(S.res, rtW, rtH);
    gl.uniform1f(S.time, time);
    gl.uniform1f(S.level, f.level);
    gl.uniform1i(S.scene, id);
    gl.uniform1f(S.fade, fade);
    gl.uniform1f(S.ring, ring);
    gl.uniform1fv(S.spec, f.bins);
    gl.uniform1f(S.bass, f.bass);
    gl.uniform1f(S.mid, f.mid);
    gl.uniform1f(S.treb, f.treble);
    gl.uniform1f(S.pulse, f.pulse);
    gl.uniform1f(S.motion, reduceMotion ? 0 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const t0 = performance.now();
  let last = t0;
  let frames = 0;
  let acc = 0;
  let raf = 0;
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
    if (!sceneRT || !blendRT || !feed) {
      raf = requestAnimationFrame(frame);
      return;
    }
    const f = reduceMotion ? calm : react(); // 視差効果を減らす設定：声に反応させない
    const time = reduceMotion ? 3 : (now - t0) / 1000;
    const motion = reduceMotion ? 0 : 1;
    const fade = reduceMotion ? 1 : Math.min(1, (now - sceneStart) / 6000);

    const spec = transition && TRANSITIONS[transition.kind];
    const k = transition && spec ? Math.min(1, (now - transition.start) / spec.ms) : 1;
    if (k >= 1) transition = null;
    const to = lookOf(scene);
    const from = transition ? lookOf(transition.from) : to;

    // 1) 場面（切り替えの間は、前と次を描いて、重ねる）
    gl.viewport(0, 0, rtW, rtH);
    if (!transition || !spec) {
      drawScene(sceneRT, scene, to.ring, fade, f, time);
    } else {
      // 輪をつなぐ見せ方では、前後の場面を、同じ半径の輪で描く
      const join = spec.joinRing && from.ring > 0 && to.ring > 0;
      const ring = mix(from.ring, to.ring, k * k * (3 - 2 * k));
      drawScene(blendRT.from, transition.from, join ? ring : from.ring, 1, f, time);
      drawScene(blendRT.to, scene, join ? ring : to.ring, fade, f, time);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneRT.fbo);
      gl.useProgram(progBlend);
      [blendRT.from, blendRT.to].forEach((t, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        if (spec.blur) gl.generateMipmap(gl.TEXTURE_2D);
      });
      gl.uniform1i(B.from, 0);
      gl.uniform1i(B.to, 1);
      gl.uniform2f(B.res, rtW, rtH);
      gl.uniform1f(B.k, k);
      gl.uniform1i(B.kind, spec.id);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 仕上げの強さも、前から次へなめらかに移す（動きを減らす設定：尾・放射光・ずれなし）
    const decay = reduceMotion ? 0 : mix(from.decay, to.decay, k);
    const bloom = reduceMotion ? UNKNOWN.bloom : mix(from.bloom, to.bloom, k);
    const streak = reduceMotion ? 0 : mix(from.streak, to.streak, k);
    const ab = reduceMotion ? 0 : mix(from.ab, to.ab, k);

    // 2) 光の尾：前のフレームを、少し広げて回して薄めて、いまの場面と重ねる
    const { read, write } = feed;
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
    gl.useProgram(progFeed);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneRT.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, read.tex);
    gl.uniform1i(F.scene, 0);
    gl.uniform1i(F.prev, 1);
    gl.uniform2f(F.res, rtW, rtH);
    gl.uniform1f(F.decay, decay > 0 ? decay + 0.03 * f.level : 0);
    gl.uniform1f(F.zoom, decay > 0 ? 0.994 - 0.006 * f.pulse : 1);
    gl.uniform1f(F.rot, decay > 0 ? 0.0012 + 0.002 * f.mid : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, write.tex);
    gl.generateMipmap(gl.TEXTURE_2D);

    // 3) 仕上げ
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progPost);
    gl.uniform1i(P.tex, 0);
    gl.uniform2f(P.res, canvas.width, canvas.height);
    gl.uniform1f(P.time, time);
    gl.uniform1f(P.bloom, bloom * (1 + 0.5 * f.pulse * motion));
    gl.uniform1f(P.streak, streak * (0.6 + 0.8 * f.level) * motion);
    gl.uniform1f(P.ab, ab * (1 + 2 * f.pulse) * motion);
    gl.uniform1f(P.grain, 0.008);
    gl.uniform1f(P.vig, 0.45);
    const skipped = skipStrength(now - skipStart);
    gl.uniform1f(P.skip, skipped * motion);
    gl.uniform1f(P.mark, skipped);
    gl.uniform1f(P.block, skipStrength(now - blockedStart));
    gl.uniform1f(P.shake, shakeOffset(now - blockedStart) * motion);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    feed = { read: write, write: read };
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    setScene(s, nextTone) {
      if (s === scene && nextTone === tone) return;
      const now = performance.now();
      const before = { tone, ring: lookOf(scene).ring > 0 };
      const after = { tone: nextTone, ring: lookOf(s).ring > 0 };
      transition = { from: scene, kind: transitionFor(before, after, reduceMotion), start: now };
      scene = s;
      tone = nextTone;
      sceneStart = now;
    },
    skip() {
      skipStart = skipStartAt(skipStart, performance.now());
    },
    blocked() {
      blockedStart = skipStartAt(blockedStart, performance.now());
    },
    onFrameStats(cb) {
      statsCb = cb;
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      freeTargets();
      sceneRT = null;
      blendRT = null;
      feed = null;
      for (const p of [progScene, progFeed, progPost, progBlend]) gl.deleteProgram(p);
      gl.deleteShader(vs);
      gl.deleteBuffer(buf);
    },
  };
}
