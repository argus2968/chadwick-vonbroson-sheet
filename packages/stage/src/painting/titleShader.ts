// The name of a place, standing inside its picture: an outline on the drawing, filled where the paint has reached it.
import { NOISE } from '../glsl/noise';

export const PLAIN_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const TITLE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uTex, uField; uniform vec2 uRes; uniform float uOpacity, uS, uR, uEdgeKind;
varying vec2 vUv;
${NOISE}
void main(){
  vec4 t = texture2D(uTex, vUv);
  float sasp = uRes.x/uRes.y; vec2 suv = gl_FragCoord.xy/uRes; vec2 qs = suv*vec2(sasp, 1.0);
  vec4 F = texture2D(uField, suv);
  float slope = clamp(length(vec2(F.g/sasp, F.b)), 0.8, 7.0);
  float e = min((uS*1.34 - 0.13) - F.r, F.r - (uR*1.34 - 0.13));
  float p;
  if(uEdgeKind > 0.5){      // under the burning paper: the letters are uncovered exactly as the paper goes
    p = smoothstep(-0.0007, 0.0007, e/slope + (fbm(qs*5.0 + 1.0) - 0.5)*0.034 + (vnoise(qs*27.0) - 0.5)*0.0065 + (vnoise(qs*95.0) - 0.5)*0.0016);
  } else {                  // brushed in, with the same dry brush as the paint
    float n = fbm(rot2(qs, -0.10)*vec2(8.0, 64.0));
    p = smoothstep(0.0, 0.010, e - 0.060 + (n - 0.5)*0.125);
  }
  float a = mix(t.g, t.r, p); vec3 c = mix(vec3(0.17, 0.115, 0.09), vec3(0.975, 0.94, 0.86), p);     // drawn in outline, then filled as the paint reaches it
  gl_FragColor = vec4(c, a*uOpacity);
}`;
