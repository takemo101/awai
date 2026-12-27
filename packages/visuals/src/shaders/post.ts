import { HASH } from "./common";

// 仕上げ：ブルーム（にじむ光）・放射光・色収差・ビネット・フィルムの粒・トーンマップ
export const POST = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform sampler2D uTex; uniform vec2 uRes; uniform float uTime;
  uniform float uBloom; uniform float uStreak; uniform float uAb;
  const float GRAIN = 0.008; const float VIG = 0.45;
  // 場面を飛ばした合図：uSkip は絵を横へ流す強さ（動きを減らす設定では 0）、uMark は早送りの印の濃さ
  uniform float uSkip; uniform float uMark;
  // 飛ばせない合図：uBlock は斜線の入った印の濃さ、uShake は絵の左右の揺れ（動きを減らす設定では 0）
  uniform float uBlock; uniform float uShake;
  ${HASH}
  // 右向きの三角（左の辺の位置 x0）。座標は、短い辺を 1 とする
  float arrow(vec2 p, float x0){
    float k = (p.x - x0)/.055;
    float aa = 1.5/min(uRes.x, uRes.y);
    return smoothstep(-aa, aa, .036*(1.-k) - abs(p.y)) * step(0., k) * step(k, 1.);
  }
  void main(){
    vec2 uv = vUv + vec2(uShake, 0.);
    vec2 d = vUv - .5;
    if(uSkip > 0.){
      // 早送り：少し寄りながら、横の帯ごとにずれる
      uv = .5 + d*(1. - .07*uSkip) + vec2(uShake, 0.);
      uv.x += (hash(vec2(floor(uv.y*36.), 7.)) - .5) * .06 * uSkip;
    }
    vec3 col = vec3(textureLod(uTex, uv + d*uAb, 0.).r, textureLod(uTex, uv, 0.).g, textureLod(uTex, uv - d*uAb, 0.).b);
    if(uSkip > 0.){
      // 横に尾を引く（平均するだけで、明るさは増やさない）
      vec3 smear = vec3(0.);
      for(int i=1;i<=8;i++) smear += textureLod(uTex, uv + vec2(float(i)/8.*.16*uSkip, 0.), 1.).rgb;
      col = mix(col, smear/8., .75*uSkip);
    }
    vec3 b = textureLod(uTex, uv, 3.).rgb*.30 + textureLod(uTex, uv, 4.).rgb*.30
           + textureLod(uTex, uv, 5.).rgb*.25 + textureLod(uTex, uv, 6.).rgb*.20;
    col += b * uBloom;
    vec3 s = vec3(0.);
    for(int i=1;i<=10;i++){ float f = float(i)/10.; s += textureLod(uTex, uv - d*f*.45, 1.).rgb * (1.-f); }
    col += s * uStreak * .075;
    float vig = smoothstep(1.15, .25, length(d*vec2(1.1,1.)));
    col *= mix(1.-VIG, 1., vig);
    col += (hash(uv*uRes + floor(uTime*24.)) - .5) * GRAIN;
    col = col / (1. + col*.35);
    col = pow(max(col,0.), vec3(1./1.05));
    if(uMark > 0. || uBlock > 0.){
      vec2 p = (vUv - .5) * vec2(uRes.x/uRes.y, 1.) / min(uRes.x/uRes.y, 1.);
      float arrows = arrow(p, -.057) + arrow(p, .002);
      col = mix(col, vec3(.95), arrows * .7 * uMark);
      if(uBlock > 0.){
        // 早送りの印を薄くして、斜線を重ねる（飛ばせない）
        vec2 q = p - vec2(uShake, 0.);
        col = mix(col, vec3(.6), (arrow(q, -.057) + arrow(q, .002)) * .75 * uBlock);
        vec2 slope = normalize(vec2(1., -.85));
        float aa = 1.5/min(uRes.x, uRes.y);
        float line = smoothstep(.009 + aa, .009 - aa, abs(dot(q, vec2(-slope.y, slope.x))))
          * step(abs(dot(q, slope)), .085);
        col = mix(col, vec3(1., .42, .36), line * uBlock);
      }
    }
    outc = vec4(col, 1.);
  }`;
