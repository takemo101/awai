import { TRANSITIONS } from "../transition";

// 切り替え：前の場面と次の場面の絵を、重ね方を変えて合わせる（uK は 0→1。0 で前の絵、1 で次の絵と一致する）
export const BLEND = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outc;
  uniform sampler2D uFrom; uniform sampler2D uTo;
  uniform vec2 uRes; uniform float uK; uniform int uKind;
  const float PI = 3.14159265;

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
    } else {                                                   // morph・fade
      col = mix(at(uFrom, uv), at(uTo, uv), e);
    }
    outc = vec4(col, 1.);
  }`;
