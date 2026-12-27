// 残響：前のフレームを、少しずつ外へ広げ・回し・ぼかして、薄く消しながら、いまの場面と重ねる（光の尾）
export const FEED = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform sampler2D uScene; uniform sampler2D uPrev;
  uniform vec2 uRes; uniform float uDecay; uniform float uZoom; uniform float uRot;
  void main(){
    float asp = uRes.x/uRes.y;
    vec2 d = vUv - .5; d.x *= asp;
    float cs = cos(uRot), sn = sin(uRot);
    d = mat2(cs,-sn,sn,cs) * d;
    d *= uZoom;                       // 1 より小さい：光の尾が、外へ広がる
    d.x /= asp;
    vec2 q = .5 + d;
    vec2 px = 1./uRes;
    vec3 prev = textureLod(uPrev, q, 0.).rgb*.4
      + (textureLod(uPrev, q+vec2(px.x,0.), 0.).rgb + textureLod(uPrev, q-vec2(px.x,0.), 0.).rgb
       + textureLod(uPrev, q+vec2(0.,px.y), 0.).rgb + textureLod(uPrev, q-vec2(0.,px.y), 0.).rgb)*.15;
    prev = max(prev*uDecay*vec3(.985,.99,1.) - 1.5/255., 0.);   // 尾は、すこし青紫へ褪せる
    outc = vec4(max(texture(uScene, vUv).rgb, prev), 1.);
  }`;
