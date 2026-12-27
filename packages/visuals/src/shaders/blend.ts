import { TRANSITIONS } from "../transition";
import { HASH } from "./common";

// 切り替え：前の場面と次の場面の絵を、重ね方を変えて合わせる（uK は 0→1。0 で前の絵、1 で次の絵と一致する）
export const BLEND = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform sampler2D uFrom; uniform sampler2D uTo;
  uniform vec2 uRes; uniform float uK; uniform int uKind;
  const float PI = 3.14159265;

  ${HASH}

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
