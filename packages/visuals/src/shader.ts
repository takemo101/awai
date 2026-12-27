// GLSL の見本（spikes/visuals/index.html）のシェーダーを、そのまま移したもの。場面は uScene（0〜9）で選ぶ。
import { TRANSITIONS } from "./transition";

export const VERT = `#version 300 es
  in vec2 a; out vec2 vUv;
  void main(){ vUv = a*0.5+0.5; gl_Position = vec4(a,0.,1.); }`;

export const FRAG = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform vec2 uRes; uniform float uTime; uniform float uLevel; uniform int uScene; uniform float uFade;
  // 中心の輪の半径（場面ごとの値は visual.ts の表。切り替えで輪をつなぐのに使う）
  uniform float uRing;
  // 音への反応：スペクトル（低い声が下、高い声が上。左右対称）・帯域・きっかけ・動きを許すか（視差効果を減らす設定なら 0）
  uniform float uSpec[32]; uniform float uBass; uniform float uMid; uniform float uTreb; uniform float uPulse; uniform float uMotion;

  float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
  const float TAU = 6.28318530718;

  // 角度（真上が 0、真下が ±π）→ スペクトル。下が低い声、上が高い声
  float specAt(float a2){
    float x = (1. - abs(a2)/3.14159265) * 31.;
    int i0 = int(floor(x)); int i1 = min(i0+1, 31);
    return mix(uSpec[i0], uSpec[i1], fract(x));
  }
  // 輪の中心の、ゆるい揺れ（低い声が上下、中の声が左右）
  vec2 driftOf(float t){
    return vec2(sin(t*.63)*uMid*.5 + sin(t*1.7)*uTreb*.2, cos(t*.51)*uBass*.5) * .035 * uMotion;
  }
  // 輪：半径 r、太さ w、角度ごとのゆらぎ wob。返り値は 0..1 の強さ（芯）と光
  vec2 ringPlain(vec2 p, float r, float w, float wob, float t){
    float ang = atan(p.y, p.x);
    float rr = r + wob * (fbm(vec2(cos(ang), sin(ang))*1.6 + t*0.35) - 0.5);
    float d = abs(length(p) - rr);
    float core = smoothstep(w, 0., d);
    float glow = exp(-d*9.0);
    return vec2(core, glow);
  }
  // 中心の輪：声のスペクトルで形が変わり、強い発声で、ふくらんで光る
  vec2 ringField(vec2 p, float r, float w, float wob, float t){
    vec2 q = p - driftOf(t);
    float ang = atan(q.y, q.x);
    float dev = specAt(atan(q.x, q.y)) * uMotion;
    float rr = r + wob * (fbm(vec2(cos(ang), sin(ang))*1.6 + t*0.35) - 0.5) + dev*r*.30 + uPulse*uMotion*r*.05;
    float d = abs(length(q) - rr);
    float core = smoothstep(w*(1.+.35*uPulse*uMotion), 0., d);
    float glow = exp(-d*9.0) * (1. + uPulse*uMotion*.9);
    return vec2(core, glow);
  }
  // 輪の外へ伸びる、放射状のスペクトル（細い光の針）。声が大きい角度ほど、長く明るい
  vec3 halo(vec2 p, float r, vec3 tint, float amt){
    vec2 q = p - driftOf(uTime);
    float d = length(q);
    float a2 = atan(q.x, q.y);
    float s = specAt(a2);
    float ticks = pow(abs(sin(a2*44.)), 16.);
    float len = r*(.10 + .95*s*s);
    float inside = smoothstep(r*1.05 + len, r*1.05, d) * step(r*1.05, d);
    return tint * ticks * inside * s * amt * uMotion;
  }
  float dust(vec2 p, float t, float amount){
    float s = 0.;
    for(int i=0;i<3;i++){
      float fi = float(i)+1.;
      vec2 q = p*(5.+fi*3.) + vec2(t*0.02*fi, -t*0.05*fi);
      vec2 g = floor(q), f = fract(q)-.5;
      float h = hash(g+fi*7.1);
      vec2 o = vec2(hash(g+3.1), hash(g+9.7))-.5;
      float d = length(f-o*.6);
      s += step(1.-amount, h) * smoothstep(.06, 0., d) * (.5+.5*sin(t*.25+h*TAU));
    }
    return s;
  }

  vec3 baseScene(vec2 p, float t, int sc){
    float lv = uLevel;
    vec3 col = vec3(0.);
    if(sc==0){ // 配信：暖色の輪が呼吸
      float breath = .5+.5*sin(t*.9);
      float r = uRing + .012*breath + .03*lv;
      vec2 f = ringField(p, r, .006+.004*lv, .035+.05*lv, t);
      vec3 warm = mix(vec3(1.0,.72,.38), vec3(1.,.92,.8), uTreb*uMotion);   // 高い声のとき、白く
      col += warm*(f.x*(.55+.3*lv) + f.y*(.16+.22*lv));
      col += vec3(.10,.06,.03)*exp(-length(p)*2.2);
      col += vec3(1.,.85,.6)*dust(p,t*(1.+uLevel*uMotion),.06+.10*uTreb*uMotion)*.35;
      col += halo(p, r, warm, .9);
    } else if(sc==1){ // 特定が広がる：波紋の重なり
      float warp = fbm(p*3.+t*.2);
      vec2 q = p + (warp-.5)*.02;
      for(int i=0;i<4;i++){
        float ph = fract(t*.18 + float(i)*.25);
        vec2 f = ringPlain(q, .10+ph*.65, .004+ph*.006, .02, t+float(i));
        col += vec3(.9,.92,1.)*(f.x*.6+f.y*.10)*(1.-ph);
      }
      vec2 c = ringField(p, uRing, .004, .03+.04*lv, t);
      col += vec3(.95,.95,1.)*(c.x*.7+c.y*.2);
      col += halo(p, uRing, vec3(.85,.9,1.), .8);
    } else if(sc==2){ // 選択：小さな輪が「聞いている」
      float r = uRing + .004*sin(t*1.3);
      vec2 f = ringField(p, r, .004, .01, t);
      col += vec3(1.,.9,.7)*(f.x*.6+f.y*.20);
      col += vec3(.04,.03,.02);
      col += vec3(1.,.9,.7)*.05*exp(-abs(p.y+.33)*26.) * smoothstep(.5,0.,abs(p.x));
      col += halo(p, r, vec3(1.,.9,.7), .7);
    } else if(sc==3){ // 記憶：炎上の夜（色は後段で褪せさせる）
      float r = uRing + .01*sin(t*.4);
      vec2 f = ringField(p, r, .006, .06, t*.5);
      col += vec3(.9,.8,.65)*(f.x*.65+f.y*.2);
      col += vec3(.1,.07,.055)*exp(-length(p)*2.);
      col += halo(p, r, vec3(.9,.8,.65), .8);
    } else if(sc==4){ // 職場：冷たい格子と、ほとんど消えた輪
      vec2 g = abs(fract(p*7.)-.5);
      float grid = smoothstep(.485,.5,max(g.x,g.y));
      float flick = .85 + .15*sin(t*1.6 + sin(t*.37)*2.);  // 1 秒に 3 回未満
      col += vec3(.45,.6,.75)*grid*.14*flick;
      float band = exp(-pow((p.y-.36)/.012, 2.)) * smoothstep(.9,.0,abs(p.x));
      col += vec3(.75,.88,1.)*band*.35*flick;
      vec2 f = ringField(p, uRing, .003, .025, t);
      col += vec3(.8,.9,1.)*(f.x*.24+f.y*.06)*(.5+lv*1.2);
      col += vec3(.025,.038,.062);
    } else if(sc==5){ // 山場：輪だけ
      vec2 f = ringField(p, uRing+.01*lv, .004, .02, t);
      col += vec3(.95,.9,.85)*(f.x*.5+f.y*.14);
      col += halo(p, uRing+.01*lv, vec3(.95,.9,.85), .8);
    } else if(sc==6){ // 成功の結末：朝の光
      vec2 dir = p / max(length(p), .001);
      float rays = fbm(dir*3. + vec2(t*.05, length(p)*1.5-t*.04));
      float rise = smoothstep(-.6,.5,p.y*-1.+.15) ;
      float k = smoothstep(.0,1.,uFade);
      col += vec3(1.,.8,.5)*pow(rays,2.)*.35*k*smoothstep(.9,0.,length(p-vec2(0.,-.55)));
      col += vec3(1.,.72,.40)*.28*exp(-length(p-vec2(0.,-.5))*1.6)*k;
      vec2 f = ringField(p, uRing+.05*k, .005, .03, t);
      col += vec3(1.,.9,.7)*(f.x*.7+f.y*.2);
      col += vec3(1.,.9,.7)*dust(p+vec2(0.,t*.01),t,.10)*.5*k;
      col += halo(p, uRing+.05*k, vec3(1.,.9,.7), 1.1*k);
    } else if(sc==7){ // 作った声：ピンクの破線の輪
      float ang = atan(p.y, p.x) + t*.35;
      float dash = smoothstep(.15,.25, abs(sin(ang*9.)));
      vec2 f = ringField(p, uRing, .006, .01, t);
      col += vec3(1.,.35,.65)*(f.x*dash*.9 + f.y*.18);
      col += vec3(.20,.03,.10)*exp(-length(p)*1.4);
      col += halo(p, uRing, vec3(1.,.35,.65), .8);
    } else if(sc==8){ // 閉じた部屋：暗転と、遠くの通知の点
      col += vec3(.012,.012,.02);
      for(int i=0;i<4;i++){
        float fi=float(i);
        vec2 c = vec2(-.6+fi*.38+.1*sin(fi*3.1), .22*sin(fi*5.3));
        c.x *= min(1., max(uRes.x/uRes.y, 1.)/1.4);        // 狭い画面では、内側へ寄せる
        float on = smoothstep(.0,.6, sin(t*.35+fi*1.9));
        col += vec3(.45,.6,.9)*exp(-length(p-c)*42.)*(.3+.75*on);
      }
      col += vec3(1.,.95,.85)*.09*exp(-pow((p.y-.45)/.006,2.))*smoothstep(0.,.6,sin(t*.2));
    } else { // 9 消費される：切り貼りの棒
      float cols = 28.;
      float x = floor((p.x+.8)*cols/1.6);
      float h = .05+.28*noise(vec2(x*.7, floor(t*2.)*.5))*(.6+.8*lv);
      float shift = floor(hash(vec2(x, floor(t*1.5)))*3.)*.03;
      float inBar = step(0.,x)*step(x,cols-1.) * step(abs(fract((p.x+.8)*cols/1.6)-.5),.38) * step(abs(p.y+.15-shift),h);
      col += vec3(.85,.68,.40)*inBar*.6;
      col += vec3(.04,.03,.02);
    }
    return col;
  }

  void main(){
    vec2 uv = vUv;
    float asp = uRes.x/uRes.y;
    float t = uTime;
    // 短い辺を 1 とする座標（縦長の画面でも、輪が横にはみ出さない）
    vec2 p = (uv-.5)*vec2(asp,1.)/min(asp,1.);
    vec3 col;
    if(uScene==3){
      // 古い録画：横の揺れ・色収差・走査線・褪せ・ざらつき
      float tr = smoothstep(.97,1.,sin(uv.y*3.+t*.2))*.02;      // ときどき横に引きずる帯
      float jit = (noise(vec2(uv.y*60., floor(t*8.)))-.5)*.004 + tr;
      vec2 pp = p + vec2(jit,0.);
      float ab = .006 + .01*uLevel;
      col = vec3(baseScene(pp+vec2(ab,0.),t,3).r, baseScene(pp,t,3).g, baseScene(pp-vec2(ab,0.),t,3).b);
      float scan = .86 + .14*sin(uv.y*uRes.y*1.6);
      col *= scan;
      float g = dot(col, vec3(.3,.55,.15));
      col = mix(vec3(g), col, .38) * vec3(1.05,.98,.88);       // 褪せ
      col += (hash(uv*uRes + floor(t*12.)) - .5) * .06;         // ざらつき
    } else if(uScene==9) {
      // 消費される：切り取られ、何度も再生される。ノイズ・横のちぎれ・ブロックのずれ・色のずれ・こだま
      float band = floor(uv.y*28.);
      float tick = floor(t*3.);                                   // ずれ方は、1 秒に 3 回まで切り替える
      float tear = (hash(vec2(band, tick)) - .5) * .07 * step(.70, hash(vec2(band*1.7, tick)));
      vec2 blk = floor(uv*vec2(16.,9.));
      float jump = step(.93, hash(blk + floor(t*6.)));            // ところどころ、ブロックが飛ぶ
      vec2 pp = p + vec2(tear + (hash(blk+floor(t*6.)+4.)-.5)*.12*jump, 0.);
      float ab = .005 + .007*uLevel + .012*jump;
      vec3 c0 = vec3(baseScene(pp+vec2(ab,0.),t,9).r, baseScene(pp,t,9).g, baseScene(pp-vec2(ab,0.),t,9).b);
      vec3 echo1 = baseScene(pp*vec2(1.,1.)+vec2(-.09,.0),t-.35,9) * vec3(.6,.55,.9) * .45;   // こだま
      vec3 echo2 = baseScene(pp+vec2(-.18,.0),t-.7,9) * vec3(.5,.5,.8) * .25;
      col = c0 + echo1 + echo2;
      // 走査線の荒れ・砂嵐
      float fine = hash(uv*uRes + floor(t*12.));
      float coarse = hash(floor(uv*vec2(240.,135.)) + floor(t*8.));
      col += vec3((fine-.5)*.20 + (coarse-.5)*.14);
      col += vec3(.9,.7,.4) * step(.995, hash(floor(uv*vec2(120.,70.))+floor(t*6.))) * .5;  // 白い欠け
      col *= .88 + .12*sin(uv.y*uRes.y*1.2);
      col = max(col, 0.);
    } else if(uScene==4) {
      col = baseScene(p, t, 4);
      col += (hash(uv*uRes) - .5) * .015;
    } else {
      col = baseScene(p, t, uScene);
      col += (hash(uv*uRes + floor(t*24.)) - .5) * .012;       // 薄いフィルムの粒
    }
    outc = vec4(max(col, 0.), 1.);   // 線形のまま。ビネット・ブルーム・トーンマップは、あとの段（POST）
  }`;

// 切り替え：前の場面と次の場面の絵を、重ね方を変えて合わせる（uK は 0→1。0 で前の絵、1 で次の絵と一致する）
export const BLEND = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform sampler2D uFrom; uniform sampler2D uTo;
  uniform vec2 uRes; uniform float uK; uniform int uKind;
  const float PI = 3.14159265;

  float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }

  vec3 at(sampler2D s, vec2 uv){ return textureLod(s, uv, 0.).rgb; }
  // ぼかし：半径 r（画面の高さを 1 とする）の円を、縮小版から拾う
  vec3 soft(sampler2D s, vec2 uv, float r){
    if(r < .001) return at(s, uv);
    float lod = log2(max(r*uRes.y*.3, 1.));
    vec3 c = vec3(0.);
    for(int i=0;i<12;i++){
      float a = float(i)*2.39996; float d = sqrt((float(i)+.5)/12.)*r;
      c += textureLod(s, uv + vec2(cos(a)*uRes.y/uRes.x, sin(a))*d, lod).rgb;
    }
    return c/12.;
  }

  // 絵が細かい粒にほどけて、外へ散る（s：ほどけ具合。0 で元の絵、1 で消える）。
  // 粒ごとに違う場所を読むので、明るい輪は、砂のように広がる（背景に穴は開かない）
  vec3 scattered(sampler2D tex, vec2 uv, float s){
    vec2 cell = floor(uv*uRes/3.);
    vec2 jitter = vec2(hash(cell), hash(cell + 17.3)) - .5;
    vec2 out_ = normalize(uv - .5 + .0001) * (.3 + .7*hash(cell + 5.1));
    return at(tex, uv - (out_*.11 + jitter*.14)*s*s)*(1. - smoothstep(.45, 1., s));
  }

  void main(){
    vec2 uv = vUv;
    vec2 c = uv - .5;
    vec2 aspect = vec2(uRes.x/uRes.y, 1.)/min(uRes.x/uRes.y, 1.);
    vec2 p = c*aspect;            // 短い辺を 1 とする座標（場面のシェーダーと同じ）
    float k = uK;
    float e = smoothstep(0., 1., k);
    vec3 col;
    if(uKind == ${TRANSITIONS.memoryIn.id}){
      float len = max(length(p), .001);
      float ripple = sin(len*38. - k*24.)*.035*sin(k*PI)*smoothstep(0., .12, len);
      vec2 ua = .5 + c*(1. + k*k*2.5) + c/len*ripple;
      float inside = 1. - smoothstep(.3, .62, length((ua - .5)*aspect));   // 縮む絵の端は、丸くぼかす（四角い枠を見せない）
      vec3 a = at(uFrom, ua) * mix(1., inside, smoothstep(0., .25, k));
      a = mix(a, vec3(dot(a, vec3(.3,.55,.15))), e);          // 色が抜ける
      col = a*(1. - smoothstep(.45, .85, k)) + at(uTo, uv + c/len*ripple*.2)*smoothstep(.3, .85, k);
      col *= 1. - .25*sin(k*PI)*(.5 + .5*sin(uv.y*uRes.y*1.6));  // 走査線
    } else if(uKind == ${TRANSITIONS.memoryOut.id}){
      col = soft(uFrom, uv, .05*k)*(1. - smoothstep(.15, .6, k))
          + soft(uTo, uv, .07*(1.-k)*(1.-k))*smoothstep(.1, .75, k);
    } else if(uKind == ${TRANSITIONS.dawn.id}){
      float front = mix(-.4, 1.5, e);
      float y = uv.y + c.x*c.x*.7;                             // 中央が先に昇る、弧の形の前線
      col = mix(at(uFrom, uv), at(uTo, uv), 1. - smoothstep(front-.35, front+.15, y));
      col += vec3(1.,.74,.42)*.09*exp(-pow((y-front+.1)/.22, 2.))*sin(k*PI);
    } else if(uKind == ${TRANSITIONS.scatter.id}){
      col = scattered(uFrom, uv, k) + at(uTo, uv)*smoothstep(.25, 1., k);
    } else if(uKind == ${TRANSITIONS.gather.id}){
      col = at(uFrom, uv)*(1. - smoothstep(0., .75, k)) + scattered(uTo, uv, 1. - k);
    } else {                                                   // morph・fade
      col = mix(at(uFrom, uv), at(uTo, uv), e);
    }
    outc = vec4(col, 1.);
  }`;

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

// 仕上げ：ブルーム（にじむ光）・放射光・色収差・ビネット・フィルムの粒・トーンマップ
export const POST = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform sampler2D uTex; uniform vec2 uRes; uniform float uTime;
  uniform float uBloom; uniform float uStreak; uniform float uAb; uniform float uGrain; uniform float uVig;
  // 場面を飛ばした合図：uSkip は絵を横へ流す強さ（動きを減らす設定では 0）、uMark は早送りの印の濃さ
  uniform float uSkip; uniform float uMark;
  // 飛ばせない合図：uBlock は斜線の入った印の濃さ、uShake は絵の左右の揺れ（動きを減らす設定では 0）
  uniform float uBlock; uniform float uShake;
  float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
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
    col *= mix(1.-uVig, 1., vig);
    col += (hash(uv*uRes + floor(uTime*24.)) - .5) * uGrain;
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
