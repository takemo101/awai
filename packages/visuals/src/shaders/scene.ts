// 場面を描く段：素の声と作った声の、二つの塊でできた球。中を流体が蠢き、声の低い帯域と高い帯域が、それぞれの塊をふくらませる。
// 周りには、声のスペクトルの光の針・舞う粒・波紋などの飾り。場面の違いは、色・形・飾りの強さの値だけ（look.ts）。
import { BINS } from "../reactive";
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
  // 声のスペクトル（低い声が下、高い声が上。左右対称）と、飾りの強さ [光の針, 粒, 波紋, 朝の光] [格子, 通知の点, 破線の輪, 切り貼りの棒]
  uniform float uSpec[${BINS}]; uniform vec4 uFx[2];
  const float TAU = 6.28318530718;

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

  // 球の周りへ伸びる、放射状のスペクトル（細い光の針）。声が大きい角度ほど、長く明るい
  float halo(vec2 p, float r){
    float d = length(p);
    float a = atan(p.x, p.y);                                   // 真上が 0、真下が ±π
    float x = (1. - abs(a)/3.14159265) * ${BINS - 1}.;
    int i = int(floor(x));
    float s = mix(uSpec[i], uSpec[min(i+1, ${BINS - 1})], fract(x));
    float ticks = pow(abs(sin(a*44.)), 16.);
    float len = r*(.10 + .95*s*s);
    return ticks * smoothstep(r*1.05 + len, r*1.05, d) * step(r*1.05, d) * s;
  }
  float dust(vec2 p, float t, float amount){
    float sum = 0.;
    for(int i=0;i<3;i++){
      float fi = float(i)+1.;
      vec2 q = p*(5.+fi*3.) + vec2(t*.02*fi, -t*.05*fi);
      vec2 g = floor(q), f = fract(q)-.5;
      float h = hash(g+fi*7.1);
      vec2 o = vec2(hash(g+3.1), hash(g+9.7))-.5;
      sum += step(1.-amount, h) * smoothstep(.07, 0., length(f-o*.6)) * (.5+.5*sin(uTime*.25*uMotion+h*TAU));
    }
    return sum;
  }
  // 球の後ろの飾り
  vec3 around(vec2 p, float R, float px){
    float t = uTime;
    vec3 col = vec3(0.);
    float r = R*(1.4 + .5*uSplit);                               // 二つの塊の外側
    vec3 tint = mix(uColors[1], uColors[3], .55);
    if(uFx[0].x>0.) col += tint * halo(p, r) * uFx[0].x * uMotion;
    if(uFx[0].z>0.){                                             // 波紋の重なり
      vec2 q = p + (noise(vec3(p*3., t*.2*uMotion))-.5)*.025;
      for(int i=0;i<4;i++){
        float ph = fract(t*.18*uMotion + float(i)*.25);
        float d = abs(length(q) - (R*1.2 + ph*.55));
        col += uColors[3] * (smoothstep(.004+ph*.006, 0., d)*.55 + exp(-d*40.)*.08) * (1.-ph) * uFx[0].z;
      }
    }
    if(uFx[0].w>0.){                                             // 朝の光：下から差す筋
      vec2 from = p - vec2(0., -.5/min(uRes.x/uRes.y, 1.) - .05);   // 画面の下端の少し外
      float ray = noise(vec3(normalize(from)*5., t*.08*uMotion));
      col += uColors[1] * (pow(ray,3.)*.55*smoothstep(1.1,0.,length(from)) + .18*exp(-length(from)*2.)) * uFx[0].w;
    }
    if(uFx[1].x>0.){                                             // 冷たい格子と、上の白い帯
      vec2 g = abs(fract(p*7.)-.5);
      float flick = .85 + .15*sin(t*1.6 + sin(t*.37)*2.);        // 1 秒に 3 回未満
      float grid = smoothstep(.485,.5,max(g.x,g.y));
      float band = exp(-pow((p.y-.36)/.01, 2.)) * smoothstep(.9,0.,abs(p.x));
      col += (uColors[1]*grid*.35 + uColors[3]*band*.3) * flick * uFx[1].x;
    }
    if(uFx[1].y>0.){                                             // 遠くの通知の点と、細い光の線
      for(int i=0;i<6;i++){
        float fi = float(i);
        vec2 c = vec2(-.7+fi*.28+.1*sin(fi*3.1), .34*sin(fi*5.3));
        c.x *= min(1., max(uRes.x/uRes.y, 1.)/1.4);              // 狭い画面では、内側へ寄せる
        float on = smoothstep(.0,.6, sin(t*.35+fi*1.9));
        col += uColors[3] * exp(-length(p-c)*42.) * (.3+.75*on) * uFx[1].y;
      }
      col += vec3(1.,.95,.85)*.09*exp(-pow((p.y-.45)/.006,2.))*smoothstep(0.,.6,sin(t*.2))*uFx[1].y;
    }
    if(uFx[1].z>0.){                                             // 回る破線の輪
      float ang = atan(p.y, p.x) + t*.35*uMotion;
      float d = abs(length(p) - r*.98);
      float dash = smoothstep(.15,.25, abs(sin(ang*9.)));
      col += uColors[1] * (smoothstep(3.*px, 0., d)*dash*.8 + exp(-d*30.)*.12) * uFx[1].z;
    }
    if(uFx[1].w>0.){                                             // 切り貼りの棒
      float cols = 28.;
      float x = floor((p.x+.8)*cols/1.6);
      float tick = floor(t*1.5*uMotion);                         // 切り替えは、1 秒に 3 回未満
      float h = .05+.28*noise(vec3(x*.7, tick*.5, 0.))*(.6+.8*uLevel);
      float shift = floor(hash(vec2(x, mod(tick, 64.)))*3.)*.03;
      float bar = step(0.,x)*step(x,cols-1.) * step(abs(fract((p.x+.8)*cols/1.6)-.5),.38) * step(abs(p.y+.15-shift),h);
      col += uColors[1]*bar*.28*uFx[1].w;
    }
    return col;
  }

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
      + mix(uColors[1],uColors[2],.35)*exp(-max(0.,length(p)-R)*9.)*(.05+.17*uLevel)
      + around(p, R, px);
    col = mix(bg, col, smoothstep(0., -2.*px, d));
    // 舞う粒は、球の手前にも通る。流れの時刻で動かす（声が大きいほど速い。戻らない）
    col += uColors[3] * dust(p, (uTime*.4 + uFlow*.6)*uMotion, .11) * .45 * uFx[0].y;   // 数は変えない（声で増減させると、瞬いて見える）
    col += (hash(vUv*uRes + mod(floor(uTime*24.), 64.)) - .5) * .045;   // 粒（種を巻き戻す。大きくなると、精度が落ちて縦縞になる）
    outc = vec4(max(col, 0.), 1.);
  }`;
