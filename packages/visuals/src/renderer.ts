// 3 つの段（場面 → 切り替え → 仕上げ）を、GL で描く。時間の状態は持たない（timeline.ts）。
import { compile, createTarget, freeTarget, link, type Target, uniforms } from "./gl";
import { type Look, lookOf, mix, type Shape } from "./look";
import type { ReactiveFrame } from "./reactive";
import { BLEND } from "./shaders/blend";
import { VERT } from "./shaders/common";
import { POST } from "./shaders/post";
import { FRAG } from "./shaders/scene";
import type { Moment, Transition } from "./timeline";
import type { TransitionSpec } from "./transition";

interface Targets {
  scene: Target;
  /** 切り替えの間だけ使う：前の場面と次の場面を別々に描いて、重ねて scene にする */
  from: Target;
  to: Target;
}

export interface Renderer {
  /** 場面を描く解像度。変わったときだけ、描画先を作り直す */
  resize(width: number, height: number): void;
  draw(moment: Readonly<Moment>, frame: ReactiveFrame, time: number, flow: number): void;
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
  const progPost = link(gl, vs, POST);
  const progBlend = link(gl, vs, BLEND);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const sceneU = uniforms(gl, progScene, [
    "uRes",
    "uTime",
    "uFlow",
    "uLevel",
    "uBass",
    "uTreb",
    "uMotion",
    "uColors",
    "uSize",
    "uSplit",
    "uSquare",
    "uCrack",
    "uScan",
    "uGlitch",
    "uSpec",
    "uFx",
  ]);
  const blendU = uniforms(gl, progBlend, ["uFrom", "uTo", "uRes", "uK", "uKind"]);
  const postU = uniforms(gl, progPost, ["uTex", "uRes", "uSkip", "uMark", "uBlock", "uShake"]);

  // 変わらない値は、ここで一度だけ送る（ユニフォームは、プログラムに残る）
  gl.useProgram(progScene);
  gl.uniform1f(sceneU.uMotion, motion);
  gl.useProgram(progBlend);
  gl.uniform1i(blendU.uFrom, 0);
  gl.uniform1i(blendU.uTo, 1);
  gl.useProgram(progPost);
  gl.uniform1i(postU.uTex, 0);

  let rtW = width;
  let rtH = height;
  const createTargets = (): Targets => {
    const target = () => createTarget(gl, rtW, rtH);
    return { scene: target(), from: target(), to: target() };
  };
  let targets = createTargets();
  const freeTargets = () => {
    for (const t of Object.values(targets)) freeTarget(gl, t);
  };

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
  };

  const drawScene = (target: Target, look: Look, shape: Shape, f: ReactiveFrame, time: number, flow: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.useProgram(progScene);
    gl.uniform2f(sceneU.uRes, rtW, rtH);
    gl.uniform1f(sceneU.uTime, time);
    gl.uniform1f(sceneU.uFlow, flow);
    gl.uniform1f(sceneU.uLevel, f.level);
    gl.uniform1f(sceneU.uBass, f.bass);
    gl.uniform1f(sceneU.uTreb, f.treble);
    gl.uniform3fv(sceneU.uColors, look.colors);
    gl.uniform1f(sceneU.uSize, shape.size);
    gl.uniform1f(sceneU.uSplit, shape.split);
    gl.uniform1f(sceneU.uSquare, shape.square);
    gl.uniform1f(sceneU.uCrack, look.crack);
    gl.uniform1f(sceneU.uScan, look.scan);
    gl.uniform1f(sceneU.uGlitch, look.glitch);
    gl.uniform1fv(sceneU.uSpec, f.bins);
    gl.uniform4fv(sceneU.uFx, look.fx);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const bindSource = (unit: number, target: Target, spec: TransitionSpec) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    if (spec.blur) gl.generateMipmap(gl.TEXTURE_2D);
  };

  /** 前の形から次の形への途中（毎フレーム作り直さない） */
  const between: Shape = { size: 1, split: 0, square: 0 };

  /** 前と次の場面を別々に描いて、重ねる */
  const drawTransition = (
    { spec, held }: Readonly<Transition>,
    k: number,
    from: Look,
    to: Look,
    f: ReactiveFrame,
    time: number,
    flow: number,
  ) => {
    const frozen = held !== 0 && captured === held;
    // 球をつなぐ見せ方では、前後の場面を、同じ形で描く（固定した絵の球は、動かせない）
    const join = !frozen && spec.join;
    if (join) {
      const e = k * k * (3 - 2 * k);
      between.size = mix(from.size, to.size, e);
      between.split = mix(from.split, to.split, e);
      between.square = mix(from.square, to.square, e);
    }
    if (!frozen) drawScene(targets.from, from, join ? between : from, f, time, flow);
    drawScene(targets.to, to, join ? between : to, f, time, flow);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.fbo);
    gl.useProgram(progBlend);
    bindSource(0, targets.from, spec);
    bindSource(1, targets.to, spec);
    gl.uniform2f(blendU.uRes, rtW, rtH);
    gl.uniform1f(blendU.uK, k);
    gl.uniform1i(blendU.uKind, spec.id);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const draw: Renderer["draw"] = (moment, f, time, flow) => {
    const { scene, transition } = moment;
    const held = transition?.held ?? 0;
    if (held !== requested) {
      requested = held;
      if (requested !== 0 && drawn) {
        hold();
        captured = requested;
      }
    }

    // 1) 場面（切り替えの間は、前と次を描いて、重ねる）
    const to = lookOf(scene);
    gl.viewport(0, 0, rtW, rtH);
    if (!transition) drawScene(targets.scene, to, to, f, time, flow);
    else drawTransition(transition, moment.k, lookOf(transition.from), to, f, time, flow);
    drawn = true;

    // 2) 仕上げ
    const { width, height } = gl.canvas;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets.scene.tex);
    // 早送りの印は、横に尾を引くので、そのときだけ縮小版を作る
    if (moment.skip * motion > 0) gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(progPost);
    gl.uniform2f(postU.uRes, width, height);
    gl.uniform1f(postU.uSkip, moment.skip * motion);
    gl.uniform1f(postU.uMark, moment.skip);
    gl.uniform1f(postU.uBlock, moment.block);
    gl.uniform1f(postU.uShake, moment.shake * motion);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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
      for (const p of [progScene, progPost, progBlend]) gl.deleteProgram(p);
      gl.deleteShader(vs);
      gl.deleteBuffer(buf);
    },
  };
}
