import { FRAG, VERT } from "../shader";

export interface Visual {
  setScene(scene: number): void;
  /** 輪の揺れ・光の強さ（0〜1）。毎フレーム、これを呼んで取り直す */
  setLevelSource(source: () => number): void;
  /** フレームの描画の平均（ms）を、直近 1 秒ごとに知らせる */
  onFrameStats(cb: (ms: number) => void): void;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error("シェーダーを作れない");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "シェーダーのコンパイルに失敗");
  return s;
}

/** シェーダーの背景。WebGL2 が作れなければ null（そのときは、背景を、単色にする）。 */
export function createVisual(canvas: HTMLCanvasElement, reduceMotion: boolean): Visual | null {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
  if (!gl) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "リンクに失敗");
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const uRes = u("uRes");
  const uTime = u("uTime");
  const uLevel = u("uLevel");
  const uScene = u("uScene");
  const uFade = u("uFade");

  let scene = 0;
  let sceneStart = performance.now();
  let levelSource: () => number = () => 0.25;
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
    gl.viewport(0, 0, w, h);
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  const t0 = performance.now();
  let last = t0;
  let frames = 0;
  let acc = 0;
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
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, reduceMotion ? 3 : (now - t0) / 1000);
    gl.uniform1f(uLevel, levelSource());
    gl.uniform1i(uScene, scene);
    gl.uniform1f(uFade, reduceMotion ? 1 : Math.min(1, (now - sceneStart) / 6000));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  return {
    setScene(s) {
      scene = s;
      sceneStart = performance.now();
    },
    setLevelSource(source) {
      levelSource = source;
    },
    onFrameStats(cb) {
      statsCb = cb;
    },
  };
}
