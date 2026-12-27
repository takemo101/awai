// 4 つの段（場面 → 切り替え → 光の尾 → 仕上げ）を、GL で描く。時間の状態は持たない（timeline.ts）。
import { compile, createTarget, freeTarget, link, type Target, uniforms } from "./gl";
import { type Look, lookOf, mix, UNKNOWN } from "./look";
import type { ReactiveFrame } from "./reactive";
import { BLEND } from "./shaders/blend";
import { VERT } from "./shaders/common";
import { FEED } from "./shaders/feed";
import { POST } from "./shaders/post";
import { FRAG } from "./shaders/scene";
import type { Moment } from "./timeline";
import type { TransitionSpec } from "./transition";

interface Targets {
  scene: Target;
  /** 切り替えの間だけ使う：前の場面と次の場面を別々に描いて、重ねて scene にする */
  from: Target;
  to: Target;
  /** 光の尾は、2 枚を交互に読み書きする */
  feedRead: Target;
  feedWrite: Target;
}

export interface Renderer {
  /** 場面と光の尾を描く解像度。変わったときだけ、描画先を作り直す */
  resize(width: number, height: number): void;
  draw(moment: Readonly<Moment>, frame: ReactiveFrame, time: number): void;
  dispose(): void;
}

export function createRenderer(
  gl: WebGL2RenderingContext,
  reducedMotion: boolean,
  width: number,
  height: number,
): Renderer {
  const motion = reducedMotion ? 0 : 1;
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

  const sceneU = uniforms(gl, progScene, [
    "uRes",
    "uTime",
    "uLevel",
    "uScene",
    "uFade",
    "uSpec",
    "uBass",
    "uMid",
    "uTreb",
    "uPulse",
    "uMotion",
    "uRing",
  ]);
  const blendU = uniforms(gl, progBlend, ["uFrom", "uTo", "uRes", "uK", "uKind"]);
  const feedU = uniforms(gl, progFeed, ["uScene", "uPrev", "uRes", "uDecay", "uZoom", "uRot"]);
  const postU = uniforms(gl, progPost, [
    "uTex",
    "uRes",
    "uTime",
    "uBloom",
    "uStreak",
    "uAb",
    "uSkip",
    "uMark",
    "uBlock",
    "uShake",
  ]);

  // 変わらない値は、ここで一度だけ送る（ユニフォームは、プログラムに残る）
  gl.useProgram(progScene);
  gl.uniform1f(sceneU.uMotion, motion);
  gl.useProgram(progBlend);
  gl.uniform1i(blendU.uFrom, 0);
  gl.uniform1i(blendU.uTo, 1);
  gl.useProgram(progFeed);
  gl.uniform1i(feedU.uScene, 0);
  gl.uniform1i(feedU.uPrev, 1);
  gl.useProgram(progPost);
  gl.uniform1i(postU.uTex, 0);

  let rtW = width;
  let rtH = height;
  const createTargets = (): Targets => {
    const target = (mips: boolean) => createTarget(gl, rtW, rtH, { half, mips });
    return {
      scene: target(false),
      from: target(true),
      to: target(true),
      feedRead: target(true),
      feedWrite: target(true),
    };
  };
  let targets = createTargets();
  const freeTargets = () => {
    for (const t of Object.values(targets)) freeTarget(gl, t);
  };

  /** 直前のコマの仕上げの強さ。割り込んだ切り替えは、ここから移る */
  let shown = { decay: 0, bloom: 0, streak: 0, ab: 0 };
  let heldLook = shown;
  /** `targets.from` に固定してある絵の番号（0 なら、固定していない） */
  let captured = 0;
  let requested = 0;
  /** 描画先を作ったあとに、場面を描いたか（描く前の黒い絵は、固定しない） */
  let drawn = false;

  /** いま出ている場面の絵（直前のコマ）を、切り替えの元として固定する */
  const hold = () => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.scene.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.from.fbo);
    gl.blitFramebuffer(0, 0, rtW, rtH, 0, 0, rtW, rtH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    heldLook = shown;
  };

  const drawScene = (target: Target, id: number, ring: number, fade: number, f: ReactiveFrame, time: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.useProgram(progScene);
    gl.uniform2f(sceneU.uRes, rtW, rtH);
    gl.uniform1f(sceneU.uTime, time);
    gl.uniform1f(sceneU.uLevel, f.level);
    gl.uniform1i(sceneU.uScene, id);
    gl.uniform1f(sceneU.uFade, fade);
    gl.uniform1f(sceneU.uRing, ring);
    gl.uniform1fv(sceneU.uSpec, f.bins);
    gl.uniform1f(sceneU.uBass, f.bass);
    gl.uniform1f(sceneU.uMid, f.mid);
    gl.uniform1f(sceneU.uTreb, f.treble);
    gl.uniform1f(sceneU.uPulse, f.pulse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const bindSource = (unit: number, target: Target, spec: TransitionSpec) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    if (spec.blur) gl.generateMipmap(gl.TEXTURE_2D);
  };

  /** 前と次の場面を別々に描いて、重ねる */
  const drawTransition = (
    { scene, fade, k, held }: Readonly<Moment>,
    fromScene: number,
    spec: TransitionSpec,
    from: Look,
    to: Look,
    f: ReactiveFrame,
    time: number,
  ) => {
    const frozen = held !== 0 && captured === held;
    // 輪をつなぐ見せ方では、前後の場面を、同じ半径の輪で描く（固定した絵の輪は、動かせない）
    const join = !frozen && spec.joinRing && from.ring > 0 && to.ring > 0;
    const ring = mix(from.ring, to.ring, k * k * (3 - 2 * k));
    if (!frozen) drawScene(targets.from, fromScene, join ? ring : from.ring, 1, f, time);
    drawScene(targets.to, scene, join ? ring : to.ring, fade, f, time);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.fbo);
    gl.useProgram(progBlend);
    bindSource(0, targets.from, spec);
    bindSource(1, targets.to, spec);
    gl.uniform2f(blendU.uRes, rtW, rtH);
    gl.uniform1f(blendU.uK, k);
    gl.uniform1i(blendU.uKind, spec.id);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const draw: Renderer["draw"] = (moment, f, time) => {
    const { scene, fade, k, spec } = moment;
    const to = lookOf(scene);
    const from = moment.from === null ? to : lookOf(moment.from);
    if (moment.held !== requested) {
      requested = moment.held;
      if (requested !== 0 && drawn) {
        hold();
        captured = requested;
      }
    }
    const start = moment.held !== 0 && captured === moment.held ? heldLook : from;

    // 1) 場面（切り替えの間は、前と次を描いて、重ねる）
    gl.viewport(0, 0, rtW, rtH);
    if (moment.from === null || !spec) drawScene(targets.scene, scene, to.ring, fade, f, time);
    else drawTransition(moment, moment.from, spec, from, to, f, time);
    drawn = true;

    // 仕上げの強さも、前から次へなめらかに移す（動きを減らす設定：尾・放射光・ずれなし）
    const decay = reducedMotion ? 0 : mix(start.decay, to.decay, k);
    const bloom = reducedMotion ? UNKNOWN.bloom : mix(start.bloom, to.bloom, k);
    const streak = reducedMotion ? 0 : mix(start.streak, to.streak, k);
    const ab = reducedMotion ? 0 : mix(start.ab, to.ab, k);
    shown = { decay, bloom, streak, ab };

    // 2) 光の尾：前のフレームを、少し広げて回して薄めて、いまの場面と重ねる
    const { feedRead: read, feedWrite: write } = targets;
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
    gl.useProgram(progFeed);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets.scene.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, read.tex);
    gl.uniform2f(feedU.uRes, rtW, rtH);
    gl.uniform1f(feedU.uDecay, decay > 0 ? decay + 0.03 * f.level : 0);
    gl.uniform1f(feedU.uZoom, decay > 0 ? 0.994 - 0.006 * f.pulse : 1);
    gl.uniform1f(feedU.uRot, decay > 0 ? 0.0012 + 0.002 * f.mid : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, write.tex);
    gl.generateMipmap(gl.TEXTURE_2D);

    // 3) 仕上げ
    const { width, height } = gl.canvas;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(progPost);
    gl.uniform2f(postU.uRes, width, height);
    gl.uniform1f(postU.uTime, time);
    gl.uniform1f(postU.uBloom, bloom * (1 + 0.5 * f.pulse * motion));
    gl.uniform1f(postU.uStreak, streak * (0.6 + 0.8 * f.level) * motion);
    gl.uniform1f(postU.uAb, ab * (1 + 2 * f.pulse) * motion);
    gl.uniform1f(postU.uSkip, moment.skip * motion);
    gl.uniform1f(postU.uMark, moment.skip);
    gl.uniform1f(postU.uBlock, moment.block);
    gl.uniform1f(postU.uShake, moment.shake * motion);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    targets.feedRead = write;
    targets.feedWrite = read;
  };

  return {
    resize(w, h) {
      if (w === rtW && h === rtH) return;
      rtW = w;
      rtH = h;
      freeTargets();
      targets = createTargets();
      // 固定した絵は消えるので、前の場面を描き直す
      captured = 0;
      drawn = false;
    },
    draw,
    dispose() {
      freeTargets();
      for (const p of [progScene, progFeed, progPost, progBlend]) gl.deleteProgram(p);
      gl.deleteShader(vs);
      gl.deleteBuffer(buf);
    },
  };
}
