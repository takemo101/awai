// 場面を描く段：素の声と作った声の、二つの塊でできた球。中を流体が蠢き、声の低い帯域と高い帯域が、それぞれの塊をふくらませる。
// 場面の違いは、色と形の値だけ（look.ts）。
import { HASH } from "./common";

export const FRAG = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform vec2 uRes; uniform float uTime;
  // 流れの時刻（声が大きいほど速く進む）
  uniform float uFlow;
  // 音への反応：声の大きさ・低い帯域・高い帯域・動きを許すか（視差効果を減らす設定なら 0）
  uniform float uLevel; uniform float uBass; uniform float uTreb; uniform float uMotion;
  uniform vec3 uColors[4];
  uniform float uSize; uniform float uSplit; uniform float uSquare;
  uniform float uCrack; uniform float uScan; uniform float uGlitch;

  ${HASH}
  float hash3(vec3 p){ p = fract(p*.3183099 + .1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x), f.y),
               mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x), f.y), f.z); }
  float fbm(vec3 p){ return noise(p)*.62 + noise(p*2.1)*.28 + noise(p*4.3)*.10; }

  // 球の中の流体：ノイズで座標をゆがめる。声が大きいほど、渦が強くなる
  vec3 fluid(vec3 n, vec3 main, float seed){
    float t = uFlow;
    vec3 p = n*.85 + seed;
    vec3 q = vec3(noise(p + vec3(0,t*.21,0)), noise(p + vec3(5.2,1.3,t*.17)), noise(p + vec3(1.7,9.2,-t*.13)));
    float warp = 1.1 + .9*uLevel*uMotion;
    float a = fbm(p + warp*q + vec3(t*.11,0,0));
    float b = fbm(p + warp*q.zxy - vec3(0,t*.09,0));
    vec3 col = mix(uColors[0], main, smoothstep(.20,.60,a));
    col = mix(col, main*1.28, smoothstep(.40,.74,b));
    col = mix(col, uColors[3], smoothstep(.50,.90,a*.6+q.x*.5) * (.6+.4*uLevel));
    return col;
  }
  // 球の陰影：縁を沈め、左上に光
  vec3 shade(vec3 col, vec3 n){
    float rim = pow(1.-n.z, 2.2);
    col *= 1. - .55*rim*smoothstep(.6,-.4,n.y);
    col += uColors[3] * (pow(max(dot(n, normalize(vec3(-.45,.6,.65))),0.), 8.)*.16 + rim*smoothstep(-.2,.9,n.y)*.14);
    return col;
  }
  // ひび：細い暗い筋を、ところどころに
  float cracks(vec2 p){
    vec2 g = p*2.2 + vec2(noise(vec3(p*5.,1.)), noise(vec3(p*5.,9.)))*.55; vec2 i = floor(g); float m1 = 9., m2 = 9.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
      vec2 c = i + vec2(x,y); float d = length(g - c - vec2(hash(c), hash(c+7.3)));
      if(d<m1){ m2=m1; m1=d; } else if(d<m2) m2=d; }
    return (1. - smoothstep(.0, .035, m2-m1)) * smoothstep(.34, .62, noise(vec3(p*1.7, 4.)));
  }
  float shapeLen(vec2 p){ // 丸と角丸の四角の間
    float n = mix(2., 5., uSquare);
    return pow(pow(abs(p.x),n)+pow(abs(p.y),n), 1./n);
  }
  float smin(float a, float b, float k){ float h = clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h) - k*h*(1.-h); }

  void main(){
    float asp = uRes.x/uRes.y;
    float px = 1./min(uRes.x, uRes.y);
    // 短い辺を 1 とする座標（縦長の画面でも、球が横にはみ出さない）
    vec2 p = (vUv-.5)*vec2(asp,1.)/min(asp,1.);
    if(uGlitch>0.){ float band = floor(p.y*24.), tick = mod(floor(uTime*2.5*uMotion), 64.);   // ずれ方の切り替えは、1 秒に 3 回まで
      p.x += (hash(vec2(band,tick))-.5)*.09*step(.72, hash(vec2(band*1.7,tick)))*uGlitch; }
    float R = .25*uSize*(1. + .012*sin(uTime*.9)*uMotion);

    // 二つの塊：ゆっくり回る。低い声は一方を、高い声はもう一方をふくらませる
    float turn = .5 + uTime*.12*uMotion;
    vec2 dir = vec2(cos(turn), sin(turn)*.45);
    vec2 c1 = -dir*uSplit*R, c2 = dir*uSplit*R*1.15;
    float r1 = R*(.74 + .20*uBass*uMotion + .06*uSplit);
    float r2 = R*(.52 + .32*uTreb*uMotion + .10*uLevel*uMotion);
    float ang = atan(p.y,p.x);
    float wob = (noise(vec3(cos(ang)*2.2, sin(ang)*2.2, uTime*.8*uMotion))-.5)*R*.22*uLevel*uMotion;
    float d = smin(shapeLen(p-c1)-r1, shapeLen(p-c2)-r2, R*.34) + wob*smoothstep(.3*R, R, length(p));

    // 塊ごとの面の向きを混ぜて、つなぎ目をなめらかにする
    float d1 = shapeLen(p-c1)/r1, d2 = shapeLen(p-c2)/r2;
    float w = smoothstep(-.35, .35, d1-d2);
    float near = min(d1,d2);
    vec2 q = mix((p-c1)/r1, (p-c2)/r2, w);
    vec3 n = normalize(vec3(q, max(sqrt(max(0., 1.-near*near)), .12)));
    vec3 col = shade(mix(fluid(n, uColors[1], 0.), fluid(n, uColors[2], 7.), w), n);
    col += uColors[3]*.09*smoothstep(1.05, .6, max(d1,d2));   // 重なったところは、少し明るい
    if(uCrack>0.) col *= 1. - .75*uCrack*cracks(p/R + vec2(0., uFlow*.02));
    if(uScan>0.){ col = mix(col, mix(vec3(dot(col,vec3(.3,.55,.15))), col, .55) * (.82 + .18*sin(vUv.y*uRes.y*1.3)), uScan); }

    vec3 bg = vec3(.022,.019,.026)
      + mix(uColors[1],uColors[2],.35)*exp(-max(0.,length(p)-R)*9.)*(.05+.17*uLevel);
    col = mix(bg, col, smoothstep(0., -2.*px, d));
    col += (hash(vUv*uRes + mod(floor(uTime*24.), 64.)) - .5) * .045;   // 粒（種を巻き戻す。大きくなると、精度が落ちて縦縞になる）
    outc = vec4(max(col, 0.), 1.);
  }`;
