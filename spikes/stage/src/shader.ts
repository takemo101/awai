// GLSL の見本（spikes/visuals/index.html）のシェーダーを、そのまま移したもの。場面は uScene（0〜9）で選ぶ。
export const VERT = `#version 300 es
  in vec2 a; out vec2 vUv;
  void main(){ vUv = a*0.5+0.5; gl_Position = vec4(a,0.,1.); }`;

export const FRAG = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform vec2 uRes; uniform float uTime; uniform float uLevel; uniform int uScene; uniform float uFade;

  float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
  const float TAU = 6.28318530718;

  // 輪：半径 r、太さ w、角度ごとのゆらぎ wob。返り値は 0..1 の強さ（芯）と光
  vec2 ringField(vec2 p, float r, float w, float wob, float t){
    float ang = atan(p.y, p.x);
    float rr = r + wob * (fbm(vec2(cos(ang), sin(ang))*1.6 + t*0.35) - 0.5);
    float d = abs(length(p) - rr);
    float core = smoothstep(w, 0., d);
    float glow = exp(-d*9.0);
    return vec2(core, glow);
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
      float r = .20 + .012*breath + .03*lv;
      vec2 f = ringField(p, r, .006+.004*lv, .035+.05*lv, t);
      vec3 warm = vec3(1.0,.72,.38);
      col += warm*(f.x*(.55+.3*lv) + f.y*(.16+.22*lv));
      col += vec3(.10,.06,.03)*exp(-length(p)*2.2);
      col += vec3(1.,.85,.6)*dust(p,t,.06)*.35;
    } else if(sc==1){ // 特定が広がる：波紋の重なり
      float warp = fbm(p*3.+t*.2);
      vec2 q = p + (warp-.5)*.02;
      for(int i=0;i<4;i++){
        float ph = fract(t*.18 + float(i)*.25);
        vec2 f = ringField(q, .10+ph*.65, .004+ph*.006, .02, t+float(i));
        col += vec3(.9,.92,1.)*(f.x*.6+f.y*.10)*(1.-ph);
      }
      vec2 c = ringField(p, .16, .004, .03+.04*lv, t);
      col += vec3(.95,.95,1.)*(c.x*.7+c.y*.2);
    } else if(sc==2){ // 選択：小さな輪が「聞いている」
      float r = .105 + .004*sin(t*1.3);
      vec2 f = ringField(p, r, .004, .01, t);
      col += vec3(1.,.9,.7)*(f.x*.6+f.y*.20);
      col += vec3(.04,.03,.02);
      col += vec3(1.,.9,.7)*.05*exp(-abs(p.y+.33)*26.) * smoothstep(.5,0.,abs(p.x));
    } else if(sc==3){ // 記憶：炎上の夜（色は後段で褪せさせる）
      float r = .19 + .01*sin(t*.4);
      vec2 f = ringField(p, r, .006, .06, t*.5);
      col += vec3(.9,.8,.65)*(f.x*.4+f.y*.12);
      col += vec3(.07,.05,.04)*exp(-length(p)*2.);
    } else if(sc==4){ // 職場：冷たい格子と、ほとんど消えた輪
      vec2 g = abs(fract(p*7.)-.5);
      float grid = smoothstep(.485,.5,max(g.x,g.y));
      float flick = .85 + .15*sin(t*1.6 + sin(t*.37)*2.);  // 1 秒に 3 回未満
      col += vec3(.45,.6,.75)*grid*.07*flick;
      float band = exp(-pow((p.y-.36)/.012, 2.)) * smoothstep(.9,.0,abs(p.x));
      col += vec3(.75,.88,1.)*band*.35*flick;
      vec2 f = ringField(p, .12, .003, .025, t);
      col += vec3(.8,.9,1.)*(f.x*.12+f.y*.03)*(.35+lv*1.2);
      col += vec3(.02,.03,.05);
    } else if(sc==5){ // 山場：輪だけ
      vec2 f = ringField(p, .09+.01*lv, .004, .02, t);
      col += vec3(.95,.9,.85)*(f.x*.5+f.y*.14);
    } else if(sc==6){ // 成功の結末：朝の光
      float ang = atan(p.y, p.x+.0001);
      float rays = fbm(vec2(ang*3.+t*.05, length(p)*1.5-t*.04));
      float rise = smoothstep(-.6,.5,p.y*-1.+.15) ;
      float k = smoothstep(.0,1.,uFade);
      col += vec3(1.,.8,.5)*pow(rays,2.)*.35*k*smoothstep(.9,0.,length(p-vec2(0.,-.55)));
      col += vec3(1.,.72,.40)*.28*exp(-length(p-vec2(0.,-.5))*1.6)*k;
      vec2 f = ringField(p, .20+.05*k, .005, .03, t);
      col += vec3(1.,.9,.7)*(f.x*.7+f.y*.2);
      col += vec3(1.,.9,.7)*dust(p+vec2(0.,t*.01),t,.10)*.5*k;
    } else if(sc==7){ // 作った声：ピンクの破線の輪
      float ang = atan(p.y, p.x) + t*.35;
      float dash = smoothstep(.15,.25, abs(sin(ang*9.)));
      vec2 f = ringField(p, .20, .006, .01, t);
      col += vec3(1.,.35,.65)*(f.x*dash*.9 + f.y*.18);
      col += vec3(.20,.03,.10)*exp(-length(p)*1.4);
    } else if(sc==8){ // 閉じた部屋：暗転と、遠くの通知の点
      col += vec3(.012,.012,.02);
      for(int i=0;i<4;i++){
        float fi=float(i);
        vec2 c = vec2(-.6+fi*.38+.1*sin(fi*3.1), .22*sin(fi*5.3));
        float on = smoothstep(.0,.6, sin(t*.35+fi*1.9));
        col += vec3(.45,.6,.9)*exp(-length(p-c)*60.)*(.15+.5*on);
      }
      col += vec3(1.,.95,.85)*.05*exp(-pow((p.y-.45)/.006,2.))*smoothstep(0.,.6,sin(t*.2));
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
    vec2 p = (uv-.5)*vec2(asp,1.);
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
    float vig = smoothstep(1.15, .25, length((uv-.5)*vec2(1.1,1.)));
    col *= mix(.55,1.,vig);
    col = col / (1. + col*.35);                                  // 軽いトーンマップ
    outc = vec4(pow(col, vec3(1./1.05)), 1.);
  }`;
