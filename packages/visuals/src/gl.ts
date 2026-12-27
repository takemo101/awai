// WebGL2 の道具：シェーダーの組み立て、描画先、ユニフォームの場所。
export function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error("シェーダーを作れない");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(s) ?? "シェーダーのコンパイルに失敗");
  return s;
}

export function link(gl: WebGL2RenderingContext, vs: WebGLShader, fragSrc: string): WebGLProgram {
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

export interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
}

export function createTarget(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  { half, mips }: { half: boolean; mips: boolean },
): Target {
  const tex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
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
}

export function freeTarget(gl: WebGL2RenderingContext, target: Target): void {
  gl.deleteTexture(target.tex);
  gl.deleteFramebuffer(target.fbo);
}

/** 名前ごとのユニフォームの場所（シェーダーで使っていない名前は null） */
export function uniforms<Name extends string>(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  names: readonly Name[],
): Record<Name, WebGLUniformLocation | null> {
  // fromEntries はキーの型を string に広げるので、戻す
  return Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<
    Name,
    WebGLUniformLocation | null
  >;
}
