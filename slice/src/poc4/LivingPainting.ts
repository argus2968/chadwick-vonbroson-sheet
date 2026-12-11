// Places as living paintings. A place is a few painted layers and something in the air.
// The ink drawing of a place is not a second picture: it is drawn here, from the painting itself.
// Paint arrives where the air carries it, and leaves the same way. Going somewhere else, the drawing is
// redrawn on the same paper, and whatever is in the air turns into what the next place has in its air.
// Nothing in this file knows which place it is showing: a place is a folder and a small settings file.
import * as THREE from 'three';

export interface LayerDef { id: string; paint: string; drawn?: string; depth: number; ink?: { eps?: number; p?: number; sigma?: number; hatch?: number }; drift?: number; lights?: [number, number, number][]; shadows?: boolean; sway?: { amp: number; pivot: [number, number]; hang?: boolean }; shift?: [number, number]; emit?: boolean; emitLights?: boolean; hot?: number; bold?: number }
export interface AirDef { sheet: string; cols: number; rows: number; wind: [number, number]; fall?: number; idle: number; gust: number; size: [number, number]; glow?: number; burst?: boolean; bias?: number }
/** where things can stand in a place: a line across the picture for each zone the rules know about (x and y from the top left, 0 to 1) */
export interface ZoneSpot { line: [number, number, number, number]; scale: number }
export interface PlaceDef { id: string; title: string; line: string; aspect: number; edge?: { kind: 'bloom' | 'burn'; hot: string }; titleAt?: [number, number, number]; air: AirDef; layers: LayerDef[]; zones?: Record<string, ZoneSpot> }
export type Phase = 'ink' | 'painting' | 'painted' | 'lifting' | 'turning';

const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.0; a*=0.5; } return s; }
vec2 rot2(vec2 p, float a){ float c=cos(a), s=sin(a); return vec2(p.x*c-p.y*s, p.x*s+p.y*c); }
`;

const LAYER_VERT = /* glsl */ `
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

const LAYER_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPaint, uField, uInk, uDrawn;
uniform vec2 uRes, uTexel;
uniform vec3 uLights[8];
uniform float uTime, uQuiet, uHush, uShadows, uDrift, uAsp, uHot, uGust, uBold, uGone, uSkyTone, uHatch, uHasDrawn, uPaperL, uS, uR, uEdgeKind;
uniform vec3 uEdgeHot;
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
float stroke(float d, float w){ return 1.0 - smoothstep(w*0.55, w, abs(fract(d) - 0.5)*2.0); }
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

  // ---- the ink drawing, made from the painting itself
  vec4 im = texture2D(uInk, uv);                  // r: pen line and filled shadow, g: how dark it is here, softly
  float line = im.r;
  float tone = im.g*uSkyTone;
  // hatching is laid in patches, each at its own angle, the way a hand fills an area and moves on
  vec2 q = uv*vec2(uAsp, 1.0);
  float pch = vnoise(q*2.6 + 11.0);
  float ang = (floor(pch*5.0)/5.0 - 0.4)*1.5 + 0.55;
  vec2 hp = rot2(q, ang)*130.0 + (vnoise(q*19.0) - 0.5)*1.4;
  float k1 = smoothstep(uHatch, uHatch + 0.16, tone), k2 = smoothstep(uHatch + 0.18, uHatch + 0.32, tone);
  float hat = max(k1*stroke(hp.y, 0.17), k2*stroke(rot2(hp, 1.05).y*1.1, 0.19));
  hat *= smoothstep(0.30, 0.55, vnoise(vec2(hp.x*0.035, floor(hp.y))*vec2(1.0, 7.3)) + 0.25 + tone*0.3);     // each stroke starts and stops
  hat *= 1.0 - smoothstep(0.03, 0.10, abs(fract(pch*5.0) - 0.5) - 0.42);                                    // a little bare paper where patches meet
  float inkA = clamp(max(line, hat*0.62), 0.0, 1.0);
  vec3 paper = paperAt(suv);
  vec3 inkTone = vec3(0.17, 0.115, 0.09);
  vec3 ink = mix(paper, inkTone, inkA*0.92);
  ink = mix(paper, ink, goneK);
  vec3 hotSrc = pc.rgb;
  if(uHasDrawn > 0.5){
    // this layer has a real pen drawing: use the hand's lines, on our own paper
    vec3 dp = texture2D(uDrawn, uv).rgb;
    line = smoothstep(uPaperL - 0.07, uPaperL - 0.46, lum(dp));
    ink = mix(paper, inkTone, line*0.95*goneK);
    hotSrc = dp;
  }
  // the one colour the drawing keeps: blossom in one place, flame in another
  if(uHot > 0.5){
    float hot = uHot < 1.5
      ? smoothstep(0.14, 0.30, hotSrc.r - hotSrc.g) * step(hotSrc.g, hotSrc.b + 0.04) * smoothstep(0.45, 0.7, hotSrc.r)
      : smoothstep(0.62, 0.80, lum(hotSrc)) * smoothstep(uHasDrawn > 0.5 ? 0.42 : 0.22, uHasDrawn > 0.5 ? 0.60 : 0.40, hotSrc.r - hotSrc.b);
    vec3 tint = uHot < 1.5 ? vec3(0.95, 0.50, 0.62) : vec3(0.98, 0.66, 0.22);
    vec3 wash = mix(paper, tint, 0.80) * (0.92 + 0.10*lum(pc.rgb));
    ink = mix(ink, mix(wash, inkTone, line*0.75), hot);
  }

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

const AIR_VERT = /* glsl */ `
attribute vec3 iPos; attribute vec4 iRot; attribute vec3 iFx;
uniform vec2 uPar;
varying vec2 vUv; varying float vCell, vAlpha, vBlur, vLight, vKind;
void main(){
  vec2 q = position.xy; q.y *= mix(cos(iRot.y), 0.7 + 0.3*cos(iRot.y), iFx.z);       // a petal turns over; an ember only flickers
  float c = cos(iRot.x), s = sin(iRot.x); q = vec2(q.x*c - q.y*s, q.x*s + q.y*c)*iRot.z;
  vec2 p = iPos.xy + uPar*(iPos.z - 0.35) + q;
  vUv = uv; vCell = iRot.w; vAlpha = iFx.x; vBlur = iFx.y; vKind = iFx.z; vLight = 0.72 + 0.34*abs(cos(iRot.y));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
}`;
const AIR_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSheetA, uSoftA, uSheetB, uSoftB; uniform vec2 uGrid;
varying vec2 vUv; varying float vCell, vAlpha, vBlur, vLight, vKind;
void main(){
  float cx = mod(vCell, uGrid.x), cy = floor(vCell/uGrid.x);
  vec2 uv = (vec2(cx, uGrid.y - 1.0 - cy) + vUv)/uGrid;
  vec4 a = mix(texture2D(uSheetA, uv), texture2D(uSoftA, uv), vBlur);
  vec4 b = mix(texture2D(uSheetB, uv), texture2D(uSoftB, uv), vBlur*0.5);
  // kind 0 is the first sheet, drawn as a solid thing; kind 1 is the second, drawn as light
  float al = mix(a.a, b.a, vKind)*vAlpha; if(al < 0.008) discard;
  vec3 rgb = mix(a.rgb*vLight, b.rgb*(0.8 + 0.6*vLight), vKind);
  gl_FragColor = vec4(rgb*al, al*(1.0 - vKind*0.85));      // premultiplied: solid things cover, light adds
}`;
const TITLE_FRAG = /* glsl */ `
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
const PLAIN_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

interface Mote { x: number; y: number; z: number; vx: number; vy: number; rot: number; av: number; flip: number; fv: number; size: number; cell: number; life: number; age: number; grow: number; front: boolean; kind: number; kindT: number; fall: number }
interface PlaceRt { def: PlaceDef; group: THREE.Group; layers: { def: LayerDef; mesh: THREE.Mesh; u: Record<string, { value: any }> }[]; emit: [number, number][]; sheet: THREE.Texture; soft: THREE.Texture; title: THREE.Mesh; titleU: Record<string, { value: any }>; field: Float32Array; fieldTex: THREE.Texture }
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a)*(1 - Math.exp(-k*dt));
function loadImage(src: string): Promise<HTMLImageElement> { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('missing picture ' + src)); i.src = src; }); }
/** The pen drawing of one painted layer, made once when the place loads.
 *  Two blurs of the picture's light and dark are set against each other: where they disagree there is an edge, and the pen
 *  follows it; where the picture is simply very dark, the brush fills it in. (Known as an extended difference of Gaussians.) */
function inkMap(im: HTMLImageElement, o: { eps?: number; p?: number; sigma?: number } = {}): HTMLCanvasElement {
  const w = 1536, h = Math.round(1536*im.height/im.width); const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, w, h);
  const id = g.getImageData(0, 0, w, h); const d = id.data; const L = new Float32Array(w*h); let mean = 0, cnt = 0;
  for (let i = 0; i < w*h; i++) { const a = d[i*4 + 3]/255; const l = (d[i*4]*0.299 + d[i*4 + 1]*0.587 + d[i*4 + 2]*0.114)/255; L[i] = 1 + (l - 1)*a; if (a > 0.5) { mean += l; cnt++; } }
  mean = cnt ? mean/cnt : 0.5;
  const blur = (src: Float32Array, sigma: number): Float32Array => {
    const r = Math.max(1, Math.ceil(sigma*2.6)); const k = new Float32Array(r*2 + 1); let sum = 0; for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i*i)/(2*sigma*sigma)); sum += k[i + r]; } for (let i = 0; i < k.length; i++) k[i] /= sum;
    const tmp = new Float32Array(w*h), out = new Float32Array(w*h);
    for (let y = 0; y < h; y++) { const row = y*w; for (let x = 0; x < w; x++) { let v = 0; for (let j = -r; j <= r; j++) { const xx = x + j < 0 ? 0 : x + j >= w ? w - 1 : x + j; v += src[row + xx]*k[j + r]; } tmp[row + x] = v; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let j = -r; j <= r; j++) { const yy = y + j < 0 ? 0 : y + j >= h ? h - 1 : y + j; v += tmp[yy*w + x]*k[j + r]; } out[y*w + x] = v; }
    return out;
  };
  const sigma = o.sigma ?? 1.5, p = o.p ?? 17, phi = 9; const eps = o.eps ?? Math.min(0.33, Math.max(0.10, mean*0.62));
  const g1 = blur(L, sigma), g2 = blur(L, sigma*1.6), g3 = blur(L, 7);
  for (let i = 0; i < w*h; i++) {
    const sv = (1 + p)*g1[i] - p*g2[i]; const e = sv >= eps ? 1 : 1 + Math.tanh(phi*(sv - eps));
    const ink = 1 - Math.max(0, Math.min(1, e)); d[i*4] = ink*255; d[i*4 + 1] = Math.max(0, Math.min(1, 1 - g3[i]))*255; d[i*4 + 2] = 0; d[i*4 + 3] = 255;
  }
  g.putImageData(id, 0, 0); return cv;
}
/** sparks and embers, drawn here: no picture needed for a thing that is only light */
function emberSheet(cols: number, rows: number): HTMLCanvasElement {
  const C = 128; const cv = document.createElement('canvas'); cv.width = C*cols; cv.height = C*rows; const g = cv.getContext('2d')!;
  for (let i = 0; i < cols*rows; i++) {
    const cx = (i % cols)*C + C/2, cy = Math.floor(i/cols)*C + C/2; const r = 12 + (i*37 % 30), sx = 1 + (i % 3)*0.7;
    g.save(); g.translate(cx, cy); g.rotate(i*1.7); g.scale(sx, 1);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, 'rgba(255,246,214,1)'); gr.addColorStop(0.22, 'rgba(255,196,96,.95)'); gr.addColorStop(0.55, 'rgba(240,110,30,.45)'); gr.addColorStop(1, 'rgba(200,60,10,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
  }
  return cv;
}

/** For every point of a place: the moment, from 0 to 1, at which the paint reaches it.
 *  Outdoors the wind brings it: it comes from upwind in long streaks, with islands of colour ahead of the front where things land first.
 *  Indoors it spreads from the lights. Made once when the place loads, so the scroll can run it forwards and backwards. */
const FW = 384, FH = 216;
function makeField(def: PlaceDef): Float32Array {
  let seed = 0; for (const ch of def.id) seed = (seed*31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0)/4294967296; };
  const G = 64; const grid = new Float32Array(G*G); for (let i = 0; i < G*G; i++) grid[i] = rnd();
  const vn = (x: number, y: number) => { const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx*fx*fx*(fx*(fx*6 - 15) + 10); fy = fy*fy*fy*(fy*(fy*6 - 15) + 10); const g = (a: number, b: number) => grid[(((b % G) + G) % G)*G + (((a % G) + G) % G)]; return (g(xi, yi)*(1 - fx) + g(xi + 1, yi)*fx)*(1 - fy) + (g(xi, yi + 1)*(1 - fx) + g(xi + 1, yi + 1)*fx)*fy; };
  const fbm = (x: number, y: number) => vn(x, y)*0.5 + vn(x*2.03 + 17, y*2.03 + 17)*0.25 + vn(x*4.1 + 31, y*4.1 + 31)*0.125 + vn(x*8.3 + 47, y*8.3 + 47)*0.0625;
  const soft = (x: number, y: number) => vn(x, y)*0.62 + vn(x*2.03 + 17, y*2.03 + 17)*0.30 + vn(x*4.1 + 31, y*4.1 + 31)*0.08;
  const f = new Float32Array(FW*FH); const A = def.aspect; const lights = def.layers.flatMap((l) => (def.air.burst ? l.lights ?? [] : []));
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const u = x/(FW - 1), v = y/(FH - 1); let a: number;
    if (lights.length) { a = 9; for (const L of lights) a = Math.min(a, Math.hypot((u - L[0])*A, v - L[1])/(0.55 + L[2]*1.6)); a += (soft(u*6, v*4.2) - 0.47)*0.60; }
    else a = u*0.80 + (1 - v)*0.06 + (soft(u*2.4, v*12) - 0.47)*0.66 + (soft(u*7, v*7) - 0.47)*0.10;
    f[y*FW + x] = a;
  }
  if (!lights.length) for (let k = 0; k < 15; k++) {        // drops of colour that land ahead of the front and spread
    const cx = 0.14 + rnd()*0.82, cy = 0.12 + rnd()*0.76, lead = 0.07 + rnd()*0.16, r = 0.03 + rnd()*0.065; const base = f[Math.floor(cy*(FH - 1))*FW + Math.floor(cx*(FW - 1))] - lead;
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const d = Math.hypot((x/(FW - 1) - cx)*A*0.8, y/(FH - 1) - cy); const i = y*FW + x; const val = base + Math.pow(d/r, 1.5)*lead*1.1; if (val < f[i]) f[i] = val; }
  }
  let mn = 1e9, mx = -1e9; for (const v of f) { if (v < mn) mn = v; if (v > mx) mx = v; } for (let i = 0; i < f.length; i++) f[i] = (f[i] - mn)/(mx - mn);
  return f;
}
/** the field as a picture the shaders can read: the moment in red, and how steeply it changes across and down in green and blue */
function fieldTexture(f: Float32Array): THREE.DataTexture {
  const d = new Uint16Array(FW*FH*4); const h = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = y*FW + x; const xl = Math.max(0, x - 1), xr = Math.min(FW - 1, x + 1), yd = Math.max(0, y - 1), yu = Math.min(FH - 1, y + 1);
    d[i*4] = h(f[i]); d[i*4 + 1] = h((f[y*FW + xr] - f[y*FW + xl])/(xr - xl)*(FW - 1)); d[i*4 + 2] = h((f[yu*FW + x] - f[yd*FW + x])/(yu - yd)*(FH - 1)); d[i*4 + 3] = h(1);
  }
  const t = new THREE.DataTexture(d, FW, FH, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t;
}

export class LivingPainting {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  places: PlaceRt[] = []; cur = 0; w = 100; h = 100; time = 0; phase: Phase = 'ink'; painted = 0; wind = 1; gust = 0; gustT = 0; quiet = 0; quietT = 0;
  /** where you are: 0 is the first place as a drawing, 1 is it painted, 2 is the next place as a drawing, 3 is that painted, and so on */
  T = 0; Tt = 0; minT = 0; hush = 0; hushT = 0;
  onPhase: ((p: Phase) => void) | null = null;
  /** other things that live in the picture (the fight, the dice) are moved here, just before each frame is drawn */
  onFrame: ((dt: number, t: number) => void) | null = null;
  motes: Mote[] = []; private airBack!: THREE.Mesh; private airFront!: THREE.Mesh; private airU!: Record<string, { value: any }>;
  par = new THREE.Vector2(); private parT = new THREE.Vector2(); private ptr = new THREE.Vector2(9, 9); private ptrV = new THREE.Vector2();
  private idleAcc = 0; private frontAcc = 0; hw = 1; hh = 1; private running = false; private last = 0; private windV = new THREE.Vector2(0.3, 0); private fall = -0.05; private kindNow = 0;
  private auto = false; private lastScrub = -9; private Tv = 0; rest = 0;
  /** called once, when a painted place has been left alone long enough for its name to have gone */
  onRest: (() => void) | null = null;
  private readonly MAXM = 760;

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;       // the pictures are shown exactly as painted
    this.renderer.setClearColor(0xe9dfc6, 1);
    this.cam.position.z = 1;
  }
  get place(): PlaceDef { return this.places[this.cur].def; }
  /** a point of the picture (0 to 1 from its top left) as a point of the scene, for something standing at this depth */
  spot(u: number, v: number, depth = 0.5): [number, number] { const A = this.place.aspect, s = 1.07 + depth*0.03, d = depth - 0.35; return [(u - 0.5)*2*A*s + this.par.x*0.085*d, (0.5 - v)*2*s + this.par.y*0.045*d]; }
  /** a point of the scene as a point of the window, in pixels */
  toScreen(x: number, y: number): { x: number; y: number } { const z = this.cam.zoom; return { x: (x*z/this.hw*0.5 + 0.5)*this.w, y: (0.5 - y*z/this.hh*0.5)*this.h }; }
  /** a point of the window as a point of the scene */
  toScene(px: number, py: number): [number, number] { const z = this.cam.zoom; return [((px/this.w) - 0.5)*2*this.hw/z, (0.5 - py/this.h)*2*this.hh/z]; }
  get maxT(): number { return Math.max(0, (this.places.length - 1)*2 + 1); }
  private tex(im: HTMLImageElement | HTMLCanvasElement): THREE.Texture { const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }

  async load(bases: string[]): Promise<void> {
    try { await (document as any).fonts.load('900 200px Archivo'); } catch { /* falls back */ }
    for (const base of bases) this.places.push(await this.loadPlace(base));
    // what is in the air: one flock, shared by every place
    const p0 = this.places[0], p1 = this.places.find((p) => p.def.air.glow) ?? this.places[0];
    this.airU = { uSheetA: { value: p0.sheet }, uSoftA: { value: p0.soft }, uSheetB: { value: p1.sheet }, uSoftB: { value: p1.soft }, uGrid: { value: new THREE.Vector2(p0.def.air.cols, p0.def.air.rows) }, uPar: { value: new THREE.Vector2() } };
    const mkAir = (order: number) => {
      const pl = new THREE.PlaneGeometry(1, 1); const g = new THREE.InstancedBufferGeometry(); g.index = pl.index; g.setAttribute('position', pl.getAttribute('position')); g.setAttribute('uv', pl.getAttribute('uv'));
      g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(this.MAXM*3), 3)); g.setAttribute('iRot', new THREE.InstancedBufferAttribute(new Float32Array(this.MAXM*4), 4)); g.setAttribute('iFx', new THREE.InstancedBufferAttribute(new Float32Array(this.MAXM*3), 3)); g.instanceCount = 0;
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.airU, vertexShader: AIR_VERT, fragmentShader: AIR_FRAG, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return m;
    };
    this.airBack = mkAir(70); this.airFront = mkAir(95);
    this.show(0);
    for (let i = 0; i < 22; i++) this.spawn(true);
  }
  private async loadPlace(base: string): Promise<PlaceRt> {
    const def: PlaceDef = await (await fetch(`${base}/place.json`)).json();
    const imgs = await Promise.all(def.layers.map((l) => loadImage(`${base}/${l.paint}`)));
    const drawn = await Promise.all(def.layers.map((l) => (l.drawn ? loadImage(`${base}/${l.drawn}`) : Promise.resolve(null))));
    const sheetIm: HTMLImageElement | HTMLCanvasElement = def.air.sheet.startsWith('@') ? emberSheet(def.air.cols, def.air.rows) : await loadImage(`${base}/${def.air.sheet}`);
    const softC = document.createElement('canvas'); softC.width = sheetIm.width; softC.height = sheetIm.height; const sg = softC.getContext('2d')!; sg.filter = 'blur(9px)'; sg.drawImage(sheetIm, 0, 0);
    const group = new THREE.Group(); group.visible = false; this.scene.add(group);
    const field = makeField(def); const fieldTex = fieldTexture(field);
    const rt: PlaceRt = { def, group, layers: [], emit: [], sheet: this.tex(sheetIm), soft: this.tex(softC), title: null as unknown as THREE.Mesh, titleU: {}, field, fieldTex };
    const A = def.aspect;
    def.layers.forEach((ld, i) => {
      const im = imgs[i]; const t = this.tex(im);
      const lights = Array.from({ length: 8 }, (_, k) => new THREE.Vector3(...(ld.lights?.[k] ?? [0, 0, 0])));
      const dr = drawn[i]; const inkT = this.tex(dr ? document.createElement('canvas') : inkMap(im, ld.ink)); inkT.minFilter = THREE.LinearFilter; inkT.generateMipmaps = false;
      let paperL = 0.86; if (dr) { const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(dr, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data; const ls: number[] = []; for (let k = 0; k < 64*36; k++) ls.push((d[k*4]*0.299 + d[k*4 + 1]*0.587 + d[k*4 + 2]*0.114)/255); ls.sort((x, y) => x - y); paperL = ls[Math.floor(ls.length*0.8)]; }
      const u = { uPaint: { value: t }, uInk: { value: inkT }, uDrawn: { value: dr ? this.tex(dr) : inkT }, uHasDrawn: { value: dr ? 1 : 0 }, uPaperL: { value: paperL }, uHatch: { value: ld.ink?.hatch ?? 0.5 }, uField: { value: fieldTex }, uS: { value: 0 }, uR: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uTexel: { value: new THREE.Vector2(1/im.width, 1/im.height) }, uLights: { value: lights },
        uTime: { value: 0 }, uQuiet: { value: 0 }, uShadows: { value: ld.shadows ? 1 : 0 }, uDrift: { value: 0 }, uAsp: { value: A }, uHot: { value: ld.hot ?? 0 }, uGust: { value: 0 }, uBold: { value: ld.bold ?? 0 }, uGone: { value: 0 }, uSkyTone: { value: ld.depth < 0.1 ? 0.5 : 1 },
        uWind: { value: 1 }, uEdgeKind: { value: def.edge?.kind === 'burn' ? 1 : 0 }, uEdgeHot: { value: new THREE.Color(def.edge?.hot ?? '#ff86b0') }, uSwayAmp: { value: ld.sway?.amp ?? 0 }, uHang: { value: ld.sway?.hang ? 1 : 0 }, uHush: { value: 0 }, uPivot: { value: new THREE.Vector2(...(ld.sway?.pivot ?? [0.5, 0.5])) } };
      const s = 1.07 + ld.depth*0.03;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2*A*s, 2*s, ld.sway ? 48 : 1, ld.sway ? 27 : 1), new THREE.ShaderMaterial({ uniforms: u, vertexShader: LAYER_VERT, fragmentShader: LAYER_FRAG, transparent: true, depthTest: false, depthWrite: false }));
      mesh.renderOrder = Math.round(ld.depth*100) + 1; group.add(mesh); rt.layers.push({ def: ld, mesh, u });
      if (ld.emit) {       // where the hot colour is on this layer is where the air picks things up
        const cw = 256, ch = Math.round(256*im.height/im.width); const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, cw, ch); const d = g.getImageData(0, 0, cw, ch).data;
        for (let k = 0; k < 9000 && rt.emit.length < 500; k++) { const x = Math.floor(Math.random()*cw), y = Math.floor(Math.random()*ch), o = (y*cw + x)*4; if (d[o + 3] > 140 && d[o] - d[o + 1] > 55 && d[o + 2] >= d[o + 1] - 8 && d[o] > 150) rt.emit.push([(x/cw - 0.5)*2*A*s, (0.5 - y/ch)*2*s]); }
      }
      if (ld.emitLights && ld.lights) for (const L of ld.lights) for (let k = 0; k < 40; k++) rt.emit.push([(L[0] - 0.5)*2*A*s + (Math.random() - 0.5)*L[2]*0.5, (L[1] - 0.5)*2*s + (Math.random() - 0.5)*L[2]*0.4]);
    });
    // the name of the place, standing inside the picture: behind whatever is near, in front of whatever is far
    const tc = document.createElement('canvas'); tc.width = 2048; tc.height = 520; const tg = tc.getContext('2d')!; tg.textBaseline = 'alphabetic'; tg.textAlign = 'center';
    try { (tg as any).letterSpacing = '-10px'; } catch { /* older browsers */ }
    let fs = 400; tg.font = `900 ${fs}px Archivo, 'Arial Black', sans-serif`; while (tg.measureText(def.title).width > 1960 && fs > 80) { fs -= 10; tg.font = `900 ${fs}px Archivo, 'Arial Black', sans-serif`; }
    tg.fillStyle = '#ff0000'; tg.fillText(def.title, 1024, 400); tg.globalCompositeOperation = 'lighter'; tg.strokeStyle = '#00ff00'; tg.lineWidth = 7; tg.lineJoin = 'round'; tg.strokeText(def.title, 1024, 400);
    const ta = def.titleAt ?? [0, 0.1, 3.0];
    rt.titleU = { uTex: { value: this.tex(tc) }, uField: { value: fieldTex }, uEdgeKind: { value: def.edge?.kind === 'burn' ? 1 : 0 }, uS: { value: 0 }, uR: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uOpacity: { value: 0 } };
    rt.title = new THREE.Mesh(new THREE.PlaneGeometry(ta[2], ta[2]*520/2048), new THREE.ShaderMaterial({ uniforms: rt.titleU, vertexShader: PLAIN_VERT, fragmentShader: TITLE_FRAG, transparent: true, depthTest: false, depthWrite: false }));
    rt.title.renderOrder = def.layers.length > 1 ? Math.round(def.layers[0].depth*100) + 3 : 60; group.add(rt.title);
    return rt;
  }
  private show(i: number): void {
    this.cur = i; const P = this.places[i];
    this.kindNow = P.def.air.glow ? 1 : 0; this.fall = P.def.air.fall ?? -0.05;
    if (!P.def.air.glow && this.airU) { this.airU.uSheetA.value = P.sheet; this.airU.uSoftA.value = P.soft; } else if (this.airU) { this.airU.uSheetB.value = P.sheet; this.airU.uSoftB.value = P.soft; }
    this.fit();
  }
  private fit(): void {
    const asp = this.w/this.h; const A = this.places.length ? this.place.aspect : 16/9; this.hh = Math.min(1, A/asp)*0.985; this.hw = this.hh*asp;
    this.cam.left = -this.hw; this.cam.right = this.hw; this.cam.top = this.hh; this.cam.bottom = -this.hh; this.cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ what you can ask of it
  /** your hand on the scroll: the paint follows it, forwards and back, and stops when you stop */
  scrub(deltaPx: number): void { this.auto = false; this.lastScrub = this.time; this.Tt = Math.max(this.minT, Math.min(this.maxT, this.Tt + deltaPx/1150)); }
  /** let the paint come in on its own */
  arrive(): void { this.auto = true; this.Tt = Math.min(this.maxT, Math.floor(this.T/2)*2 + 1); }
  /** let the paint leave on its own */
  leave(): void { this.auto = true; this.Tt = Math.max(this.minT, Math.floor(this.T/2)*2); }
  toggle(): void { if (this.T - Math.floor(this.T/2)*2 < 0.5) this.arrive(); else this.leave(); }
  /** go to another place: this one's paint leaves, the drawing is redrawn, and the new place's paint arrives */
  travel(i: number): void { if (i < 0 || i >= this.places.length) return; this.auto = true; this.Tt = Math.max(this.minT, i*2 + 1); }
  /** let something go into the air from this point of the scene: a petal off a branch, a spark off something burning */
  emit(x: number, y: number, vx = 0, vy = 0): void { this.spawn(false, [x, y], [vx, vy]); }
  /** a push of wind, from your hand */
  blow(s: number): void { this.gustT = Math.min(2.4, this.gustT + s); }
  /** the world goes quiet, back to ink, while you read something */
  setQuiet(on: boolean): void { this.quietT = on ? 1 : 0; }
  /** everything in the picture steps back a little (the dice are about to decide something) */
  setHush(on: boolean): void { this.hushT = on ? 1 : 0; }
  resize(w: number, h: number): void {
    this.w = w; this.h = h; const dpr = Math.min(window.devicePixelRatio || 1, 1.5); this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.fit();
    for (const p of this.places) { for (const l of p.layers) l.u.uRes.value.set(w*dpr, h*dpr); p.titleU.uRes.value.set(w*dpr, h*dpr); }
  }
  pointer(x: number, y: number): void { const nx = (x/this.w)*2 - 1, ny = -((y/this.h)*2 - 1); this.ptrV.set(nx*this.hw - this.ptr.x, ny*this.hh - this.ptr.y); this.ptr.set(nx*this.hw, ny*this.hh); this.parT.set(nx, ny); }
  start(): void { if (this.running) return; this.running = true; this.last = performance.now(); const loop = () => { if (!this.running) return; const now = performance.now(); const dt = Math.min(0.05, (now - this.last)/1000); this.last = now; if (dt > 0) this.frame(dt); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  stop(): void { this.running = false; }

  // ------------------------------------------------------------ the air
  private spawn(scatter = false, at?: [number, number], push?: [number, number]): void {
    if (this.motes.length >= this.MAXM) return;
    const P = this.places[this.cur]; const a = P.def.air; const z = at ? 0.25 + Math.random()*0.6 : Math.pow(Math.random(), 1.6)*1.15 + 0.12; const front = z > 0.74;
    let x: number, y: number, vx = 0, vy = 0;
    if (at) { x = at[0]; y = at[1]; vx = push?.[0] ?? 0; vy = push?.[1] ?? 0; }
    else if (P.emit.length) { const e = P.emit[Math.floor(Math.random()*P.emit.length)]; x = e[0] + (Math.random() - 0.5)*0.05; y = e[1] + (Math.random() - 0.5)*0.05; vx = Math.random()*0.05; vy = -Math.random()*0.03; }
    else { x = -this.hw - 0.2; y = (Math.random()*2 - 1)*this.hh; }
    if (scatter) { x = (Math.random()*2 - 1)*this.hw; y = (Math.random()*2 - 1)*this.hh; }
    const size = (a.size[0] + (a.size[1] - a.size[0])*Math.pow(Math.max(0, z - 0.12)/1.15, 2.3))*(0.75 + Math.random()*0.5);
    this.motes.push({ x, y, z, vx, vy, rot: Math.random()*6.28, av: (Math.random() - 0.5)*3, flip: Math.random()*6.28, fv: 1.3 + Math.random()*2.8, size, cell: Math.floor(Math.random()*a.cols*a.rows), life: 12 + Math.random()*10, age: 0, grow: at ? 0 : 1, front, kind: this.kindNow, kindT: this.kindNow, fall: this.fall });
  }

  // ------------------------------------------------------------ every frame
  frame(dt: number): void {
    this.time += dt; const t = this.time;
    // ---- where you are. The scroll sets where you want to be; the picture follows smoothly and stops when you stop.
    const n = this.places.length;
    if (!this.auto && t - this.lastScrub > 0.4) { const k = Math.round(this.Tt); if (Math.abs(this.Tt - k) < 0.17 && k >= this.minT) this.Tt = damp(this.Tt, k, 3.5, dt); }      // near a resting place, settle onto it
    const maxV = this.auto ? 0.36 : 2.4; const want = Math.max(-maxV, Math.min(maxV, (this.Tt - this.T)*(this.auto ? 3 : 7)));
    this.Tv = damp(this.Tv, want, 9, dt); this.T += this.Tv*dt; if (Math.abs(this.Tt - this.T) < 0.0006 && Math.abs(this.Tv) < 0.002) { this.T = this.Tt; this.Tv = 0; }
    const c = Math.min(n - 1, Math.floor(this.T/2 + 1e-6)); const lt = this.T - c*2;
    this.quiet = damp(this.quiet, this.quietT, 3.4, dt); this.hush = damp(this.hush, this.hushT, 7, dt);
    // while you read or are being asked something, the paint leaves by the same edge it came by
    const S = Math.max(0, Math.min(1, lt))*(1 - this.quiet), R = Math.max(0, Math.min(1, (lt - 1)/0.5)), gone = Math.max(0, Math.min(1, (lt - 1.5)/0.5));
    if (c !== this.cur) this.show(c);
    const P = this.places[c]; const N = gone > 0 && c + 1 < n ? this.places[c + 1] : null; const a = P.def.air;
    for (let i = 0; i < n; i++) {
      const pl = this.places[i]; pl.group.visible = pl === P || pl === N;
      const s = pl === P ? S : 0, r = pl === P ? R : 0;
      for (const l of pl.layers) { l.u.uS.value = s; l.u.uR.value = r; l.u.uGone.value = pl === P ? gone : 0; l.mesh.renderOrder = Math.round(l.def.depth*100) + 1 - (pl === N ? 200 : 0); }
      pl.titleU.uS.value = s; pl.titleU.uR.value = r;
    }
    this.painted = S*(1 - R);
    const ph: Phase = lt < 0.012 ? 'ink' : lt < 0.988 ? (this.Tv >= 0 ? 'painting' : 'lifting') : lt <= 1.012 ? 'painted' : lt < 1.5 ? (this.Tv >= 0 ? 'lifting' : 'painting') : 'turning';
    if (ph !== this.phase) { this.phase = ph; this.onPhase?.(ph); }
    const was = this.rest; this.rest = ph === 'painted' ? this.rest + dt : 0; if (was < 3.3 && this.rest >= 3.3) this.onRest?.();

    // ---- the air: the harder you scroll, the harder it blows
    this.gustT = damp(this.gustT, 0, 1.1, dt); this.gust = damp(this.gust, Math.max(this.gustT, Math.min(1.7, Math.abs(this.Tv)*1.5)), 3.5, dt);
    this.wind = 0.8 + this.gust + 0.16*Math.sin(t*0.37) + 0.08*Math.sin(t*1.13 + 2);
    const aw = N && gone > 0.5 ? N.def.air : a; this.windV.lerp(new THREE.Vector2(aw.wind[0], aw.wind[1]), 1 - Math.exp(-1.5*dt)); const toKind = N && gone > 0.35 ? (N.def.air.glow ? 1 : 0) : this.kindNow; if (N && gone > 0.35) this.fall = N.def.air.fall ?? -0.05;
    this.idleAcc += a.idle*(0.55 + this.gust*1.6)*dt; while (this.idleAcc >= 1) { this.idleAcc -= 1; this.spawn(); }
    // where the edge of the paint is right now, things take to the air: they are what carries it
    const moving = Math.abs(this.Tv) > 0.015 && ((lt > 0.01 && lt < 0.99) || (lt > 1.01 && lt < 1.49));
    if (moving) {
      const edge = lt < 1 ? S*1.34 - 0.13 : R*1.34 - 0.13; this.frontAcc += Math.min(260, 90 + Math.abs(this.Tv)*420)*dt;
      while (this.frontAcc >= 1) {
        this.frontAcc -= 1;
        for (let tries = 0; tries < 7; tries++) { const u = Math.random(), v = Math.random(); const A = P.field[Math.floor(v*(FH - 1))*FW + Math.floor(u*(FW - 1))]; if (Math.abs(A - edge) < 0.04) { const sp = 0.25 + Math.random()*0.5; this.spawn(false, [(u*2 - 1)*this.hw, (v*2 - 1)*this.hh], a.burst ? [(Math.random() - 0.5)*0.5, 0.1 + Math.random()*0.3] : [this.windV.x*sp*2, this.windV.y*sp*2 + (lt > 1 ? 0.12 + Math.random()*0.2 : (Math.random() - 0.5)*0.1)]); break; } }
      }
    }
    // move it: the wind, the swirl in it, a little fall or rise, and the flutter of a thing turning over
    const wx = this.windV.x*this.wind, wy = this.windV.y*this.wind;
    let nb = 0, nf = 0;
    const bp = this.airBack.geometry.getAttribute('iPos') as THREE.InstancedBufferAttribute, br = this.airBack.geometry.getAttribute('iRot') as THREE.InstancedBufferAttribute, bf = this.airBack.geometry.getAttribute('iFx') as THREE.InstancedBufferAttribute;
    const fp = this.airFront.geometry.getAttribute('iPos') as THREE.InstancedBufferAttribute, fr = this.airFront.geometry.getAttribute('iRot') as THREE.InstancedBufferAttribute, ff = this.airFront.geometry.getAttribute('iFx') as THREE.InstancedBufferAttribute;
    const px = this.par.x*0.085, py = this.par.y*0.045; const pv = Math.min(3, this.ptrV.length()/Math.max(dt, 0.001));
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i]; m.age += dt; m.kindT = toKind;
      const sc = 0.5 + m.z*0.8;
      const tx = Math.sin(m.y*3.1 + t*0.6 + m.z*5)*0.10 + Math.sin(m.x*2.3 - t*0.9)*0.06, ty = Math.cos(m.x*2.7 + t*0.5 + m.z*3)*0.08 + Math.sin(m.y*4.1 + t*1.1)*0.04;
      const flut = Math.sin(m.flip)*0.07*(1 - m.kind);
      const k = 1 - Math.exp(-1.9*dt);
      m.fall = damp(m.fall, this.fall, 1.2, dt); m.kind = damp(m.kind, m.kindT, 1.6, dt);
      m.vx += ((wx + tx*this.wind*(0.4 + 0.6*(1 - m.kind)))*sc - m.vx)*k; m.vy += ((wy + ty*this.wind*(0.4 + 0.6*(1 - m.kind)) + m.fall + flut)*sc - m.vy)*k;
      // your hand stirs what is near it
      const dx = m.x - this.ptr.x, dy = m.y - this.ptr.y, d2 = dx*dx + dy*dy; if (d2 < 0.09 && pv > 0.05) { const f = (1 - d2/0.09)*dt*5; m.vx += this.ptrV.x/Math.max(dt, 0.001)*f*0.10 + dx*f*0.5; m.vy += this.ptrV.y/Math.max(dt, 0.001)*f*0.10 + dy*f*0.5; }
      m.x += m.vx*dt; m.y += m.vy*dt; m.rot += m.av*dt*(0.5 + this.wind*0.35); m.flip += m.fv*dt*(0.55 + this.wind*0.35);
      m.grow = Math.min(1, m.grow + dt*4);
      if (m.x > this.hw + 0.45 || m.x < -this.hw - 0.9 || m.y < -this.hh - 0.4 || m.y > this.hh + 0.6 || m.age > m.life) { this.motes.splice(i, 1); continue; }
      const al = Math.min(1, m.age*3)*Math.min(1, (m.life - m.age)*1.2);
      const blur = Math.max(THREE.MathUtils.smoothstep(m.z, 0.85, 1.25), 0.12*(1 - m.z));
      const Pp = m.front ? fp : bp, Rr = m.front ? fr : br, F = m.front ? ff : bf; const q = m.front ? nf++ : nb++;
      Pp.setXYZ(q, m.x, m.y, m.z); Rr.setXYZW(q, m.rot, m.flip, m.size*2.2*m.grow, m.cell); F.setXYZ(q, al, blur, m.kind);
    }
    bp.needsUpdate = br.needsUpdate = bf.needsUpdate = fp.needsUpdate = fr.needsUpdate = ff.needsUpdate = true; this.airBack.geometry.instanceCount = nb; this.airFront.geometry.instanceCount = nf;
    this.ptrV.multiplyScalar(Math.exp(-8*dt));

    // ---- the picture itself
    this.par.lerp(this.parT, 1 - Math.exp(-2.6*dt));
    this.cam.zoom = 1 + 0.010*Math.sin(t*0.21); this.cam.updateProjectionMatrix();
    for (const pl of this.places) {
      if (!pl.group.visible) continue;
      for (const l of pl.layers) {
        const d = l.def.depth - 0.35;
        l.mesh.position.set(this.par.x*0.085*d + (l.def.shift?.[0] ?? 0), this.par.y*0.045*d + (l.def.shift?.[1] ?? 0), 0);
        l.u.uTime.value = t; l.u.uQuiet.value = this.quiet; l.u.uHush.value = this.hush; l.u.uWind.value = this.wind; l.u.uGust.value = Math.min(1, this.gust*0.5);
        l.u.uDrift.value = l.def.drift ? Math.sin(t*0.05)*l.def.drift*8 : 0;
      }
    }
    this.airU.uPar.value.set(px, py);
    // the name stands inside the picture. It rises as the paint comes, an outline first, filled where the paint has reached it.
    // It is tied to where you are, so it can never jump.
    const ss = (e0: number, e1: number, x: number) => { const k = Math.max(0, Math.min(1, (x - e0)/(e1 - e0))); return k*k*(3 - 2*k); };
    for (const pl of this.places) {
      if (pl !== P) { pl.titleU.uOpacity.value = 0; continue; }
      const ta = pl.def.titleAt ?? [0, 0.1, 3.0]; const up = 1 - Math.pow(1 - ss(0.02, 0.75, lt), 2);
      const alpha = ss(0.04, 0.3, lt)*(1 - ss(1.0, 1.3, lt))*(1 - ss(1.6, 3.4, this.rest));
      pl.title.position.set(ta[0] - this.par.x*0.085*0.25, ta[1] - 0.42*(1 - up) + Math.min(0.05, this.rest*0.01), 0); pl.titleU.uOpacity.value = alpha*(1 - this.quiet);
    }
    this.onFrame?.(dt, t);
    this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.cam);
  }
  dispose(): void { this.running = false; this.renderer.dispose(); }
}
