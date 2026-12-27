// 段（scene・blend・feed・post）で共有する GLSL の部品。
export const VERT = `#version 300 es
  in vec2 a; out vec2 vUv;
  void main(){ vUv = a*0.5+0.5; gl_Position = vec4(a,0.,1.); }`;

export const HASH =
  "float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }";
