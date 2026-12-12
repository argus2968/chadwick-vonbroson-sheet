// One painted layer of a place: its pen drawing, its painting, and the edge between them.
// The edge is chosen by the place: a wet wash (water, a pale first wash, then dry brush) or burnt paper.
import { NOISE } from '../glsl/noise';

export const LAYER_VERT = /* glsl */ `
uniform float uTime, uWind, uSwayAmp, uHang; uniform vec2 uPivot;
varying vec2 vUv;
void main(){
  vUv = uv; vec3 p = position;
  // branches move more the further they are from where the trunk meets the ground
  float w = smoothstep(0.10, 0.95, distance(uv, uPivot)) * smoothstep(uPivot.y + 0.06, uPivot.y + 0.42, uv.y);
  // a thing that hangs swings more the further it is below where it is tied
  if(uHang > 0.5) w = smoothstep(0.0, 0.75, uPivot.y - uv.y);
  float s1 = sin(uTime*1.15 + uv.x*5.0 + uv.y*3.0), s2 = sin(uTime*2.6 + uv.x*13.0 - uv.y*8.0), s3 = sin(uTime*0.41 + 1.7);
  p.xy += vec2(0.62*s1 + 0.22*s2 + 0.55*s3 + 0.5, 0.22*s2 - 0.18*s1) * uSwayAmp * w * (0.35 + uWind);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const LAYER_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPaint, uField, uDrawn;
uniform vec2 uRes;
uniform vec3 uLights[8];
uniform float uTime, uHush, uShadows, uDrift, uAsp, uGust, uGone, uPaperL, uS, uR, uEdgeKind;
uniform vec4 uGrade;      // the light of the place: a colour to multiply by, and how much colour is left
varying vec2 vUv;
${NOISE}
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 paperAt(vec2 s){
  vec3 p = vec3(0.928, 0.880, 0.772);
  p *= 0.955 + 0.07*fbm(s*vec2(uRes.x/uRes.y, 1.0)*5.0);
  p *= 0.985 + 0.03*vnoise(s*uRes/2.5);
  vec2 d = s - 0.5; p *= 1.0 - 0.30*dot(d, d);
  return p;
}
void main(){
  vec2 suv = gl_FragCoord.xy / uRes;
  vec2 uv = vUv; uv.x += uDrift;
  vec4 pc = texture2D(uPaint, uv);
  if(pc.a < 0.012) discard;
  // going somewhere else: this drawing is rubbed off the paper in streaks, and the next one is under it
  float goneN = fbm(rot2(suv*vec2(uRes.x/uRes.y, 1.0), -0.08)*vec2(3.0, 22.0)) + (vnoise(gl_FragCoord.xy*vec2(0.04, 0.5)) - 0.5)*0.12;
  float gth = uGone*1.25 - 0.12; float goneK = uGone > 0.001 ? smoothstep(gth, gth + 0.11, goneN) : 1.0;
  if(uGone > 0.001 && goneN < gth) discard;
  vec3 paint = pc.rgb;
  // cloud shadows sliding over the land
  if(uShadows > 0.5){
    float sh = smoothstep(0.50, 0.66, fbm(vec2(uv.x*1.7 - uTime*0.016, uv.y*4.2 + 2.0) + 0.6*fbm(uv*3.0 + uTime*0.01)));
    sh *= smoothstep(0.02, 0.30, 1.0 - uv.y);
    paint = mix(paint, paint*vec3(0.40, 0.44, 0.66), sh*0.72);
    paint += vec3(0.10, 0.08, 0.0) * (1.0 - sh) * 0.35 * smoothstep(0.3, 0.9, lum(paint));
  }
  // lights in the picture breathe and flicker: the sun behind a cloud, a lantern
  for(int i = 0; i < 8; i++){
    vec3 L = uLights[i]; if(L.z <= 0.0) continue;
    float g = exp(-distance(uv*vec2(uAsp, 1.0), L.xy*vec2(uAsp, 1.0))/L.z*2.2);
    float fl = 0.55 + 0.25*sin(uTime*(0.6 + float(i)*0.9)*(L.z < 0.3 ? 9.0 : 1.0) + float(i)*2.1)*sin(uTime*(L.z < 0.3 ? 3.7 : 0.31) + float(i)) + 0.5*uGust;
    paint += vec3(1.0, 0.78, 0.48)*g*fl*(L.z < 0.3 ? 0.30 : 0.16);
  }

  paint = mix(vec3(lum(paint)), paint, uGrade.w)*uGrade.rgb;

  // ---- the pen drawing: the hand's own lines, lifted off their paper and laid on ours
  vec3 paper = paperAt(suv);
  vec3 inkTone = vec3(0.17, 0.115, 0.09);
  vec3 dp = texture2D(uDrawn, uv).rgb;
  float line = smoothstep(uPaperL - 0.07, uPaperL - 0.46, lum(dp));
  vec3 ink = mix(paper, inkTone, line*0.95*goneK);
  // whatever colour the drawing itself was given, it keeps: blossom in one place, a flame in another
  float sat = max(dp.r, max(dp.g, dp.b)) - min(dp.r, min(dp.g, dp.b));
  ink = mix(ink, paper*clamp(dp/max(uPaperL, 0.5), 0.0, 1.1), smoothstep(0.16, 0.36, sat)*(1.0 - 0.6*line)*goneK);

  // ---- how much paint is here.
  // Every point of the place has a moment at which the paint reaches it. Where you are in the scroll decides which moments have come.
  // e is how far past its moment this point is (negative: not yet). d is the same thing measured across the screen, so that the
  // edge keeps one width everywhere: a line two pixels wide stays two pixels wide whether the paint is racing or creeping.
  float sasp = uRes.x/uRes.y; vec2 qs = suv*vec2(sasp, 1.0);
  vec4 F = texture2D(uField, suv);
  float A = F.r; float slope = clamp(length(vec2(F.g/sasp, F.b)), 0.8, 7.0);
  float e = min((uS*1.34 - 0.13) - A, A - (uR*1.34 - 0.13));
  float d = e/slope;
  float grain = hash21(floor(gl_FragCoord.xy/1.6) + 3.0);                         // pigment, speck by speck
  float tooth = vnoise(gl_FragCoord.xy/2.2);                                      // the tooth of the paper
  vec3 col;
  if(uEdgeKind > 0.5){
    // ---- burnt. The drawing is a sheet of paper lying over the painting, and it burns away.
    // Ahead of the fire the paper toasts, then scorches, then chars black; the rim glows where it is still alight and
    // smoulders dull red where it is going out; behind it the painting is simply there, lit for a moment by the fire.
    float db = d + (fbm(qs*5.0 + 1.0) - 0.5)*0.034 + (vnoise(qs*27.0) - 0.5)*0.0065 + (vnoise(qs*95.0) - 0.5)*0.0016;
    float through = smoothstep(-0.0007, 0.0007, db);
    float x = max(-db, 0.0);
    vec3 pp = ink;
    pp *= mix(vec3(1.0), vec3(0.76, 0.55, 0.32), exp(-x/0.066));                      // toast
    pp = mix(pp, vec3(0.21, 0.10, 0.045), exp(-x/0.021)*0.90);                         // scorch
    float crack = vnoise(qs*230.0)*0.6 + 0.4*vnoise(qs*vec2(60.0, 410.0));
    float charK = smoothstep(0.0125, 0.0035, x + (crack - 0.5)*0.005);
    pp = mix(pp, vec3(0.030, 0.020, 0.017) + 0.035*crack, charK);                     // char, cracked
    float alive = smoothstep(0.34, 0.66, vnoise(qs*7.0 + vec2(0.0, uTime*0.22)) + 0.16*sin(uTime*2.1 + qs.x*17.0 + qs.y*9.0) + 0.35*uGust);
    float pulse = 0.72 + 0.28*sin(uTime*9.0 + crack*20.0)*sin(uTime*3.3 + qs.x*30.0);
    float rim = exp(-x/0.0020)*(1.0 - through);
    float veins = smoothstep(0.62, 0.9, crack)*exp(-x/0.007)*(1.0 - through);         // fire in the cracks of the char
    vec3 under = paint;
    under *= 1.0 - 0.42*exp(-max(db, 0.0)/0.0045);                                    // the lip of the paper throws a little shadow
    under += vec3(1.0, 0.50, 0.16)*exp(-max(db, 0.0)/0.030)*0.30*alive*pulse;         // firelight on what has just been uncovered
    col = mix(pp, under, through);
    col += (vec3(1.0, 0.62, 0.20)*rim*1.5 + vec3(1.0, 0.95, 0.78)*rim*rim*1.1 + vec3(1.0, 0.45, 0.10)*veins*0.9)*alive*pulse;
    col += vec3(0.55, 0.07, 0.02)*rim*(1.0 - alive)*0.8;                              // smouldering
    col += vec3(1.0, 0.38, 0.08)*exp(-abs(db)/0.017)*0.22*alive*pulse;                // the glow in the air around it
    // ash: pale flecks that have let go of the rim
    vec2 ag = gl_FragCoord.xy/3.0; float ah = hash21(floor(ag) + 5.0);
    col = mix(col, vec3(0.74, 0.70, 0.66), step(0.972, ah)*exp(-x/0.012)*(1.0 - through)*0.55*smoothstep(0.8, 0.2, length(fract(ag) - 0.5)*2.0));
  } else {
    // ---- wet. The paint is laid the way a painter lays it: water first, then a pale first wash, then the paint proper.
    float dw = d + (fbm(qs*6.0 + 3.0) - 0.5)*0.020 + (vnoise(qs*34.0) - 0.5)*0.0035;
    float wash = smoothstep(0.0, 0.0020, dw + (tooth - 0.5)*0.0012);                  // a first wash has a hard edge
    vec3 blk = texture2D(uPaint, uv, 3.4).rgb;                                        // big flat shapes, no detail yet
    float bl = lum(blk); vec3 pale = mix(vec3(bl), blk, 1.5); pale = 1.0 - (1.0 - pale)*0.62;      // the same colours, thinned with water
    pale = clamp(pale, 0.0, 1.0);
    vec3 washed = paper*mix(vec3(1.0), pale, 0.92)*(0.965 + 0.07*tooth);              // pigment settles into the tooth of the paper
    float tide = exp(-pow((dw - 0.0026)/0.0019, 2.0));                                // and pools along the edge as it dries
    float ring = exp(-pow((dw - 0.020 - 0.012*vnoise(qs*4.0 + 9.0))/0.0035, 2.0))*smoothstep(0.35, 0.6, vnoise(qs*3.0 + 2.0));
    washed *= mix(vec3(1.0), pale*pale*0.92, clamp(tide*0.85 + ring*0.30, 0.0, 1.0));
    washed = mix(washed, inkTone, line*0.86);                                         // the pen still shows through it
    // water runs ahead of the colour: the paper darkens a touch and the pen lines soften
    float dampK = smoothstep(-0.030, -0.002, dw)*(1.0 - wash);
    vec3 dry = ink*mix(vec3(1.0), vec3(0.955, 0.962, 0.975), dampK);
    // the paint proper follows behind, dragged on with a dry brush: it catches in streaks before it covers
    float n = fbm(rot2(uv*vec2(uAsp, 1.0), -0.10)*vec2(8.0, 64.0));
    float ef = e - 0.110 + (n - 0.5)*0.125;
    float full = smoothstep(0.0, 0.010, ef + (grain - 0.5)*0.012);
    col = mix(mix(dry, washed, wash), paint, full);
    col *= 1.0 - 0.10*exp(-pow(ef/0.006, 2.0))*wash;                                  // wet paint is a shade darker at its lip
  }
  col *= 1.0 - 0.5*uHush;       // everything steps back while the dice decide something
  gl_FragColor = vec4(col, pc.a);
}`;
