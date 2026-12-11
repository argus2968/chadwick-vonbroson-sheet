// One card, drawn one way, for everything in the game that is a card: the creatures standing in the room and the cards in
// your hand. A card is a small living painting made of the same stuff as the place: a real pen drawing on paper that turns
// into a real painting by the place's own edge. Lettering, torn edges, damage and the ways a card can be destroyed are all
// drawn here, in code. The only pictures are the painting and the pen drawing for its KIND.
import * as THREE from 'three';

const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.0; a*=0.5; } return s; }
`;
export const CARD_VERT = /* glsl */ `
uniform float uTime, uSeed, uKnock, uWind, uLift, uWear, uSway;
varying vec2 vUv;
void main(){
  vUv = uv; vec3 p = position;
  // it stands on its foot: everything above the foot leans with the air, rocks back when it is struck, and sags as it is worn down
  float h = uv.y;
  float lean = (sin(uTime*1.3 + uSeed*7.0)*0.010 + sin(uTime*2.9 + uSeed*3.0)*0.005)*(0.5 + uWind*0.6)*uSway + uKnock*0.22 + (uSeed - 0.5)*0.16*uWear;
  p.x += lean*h*h*1.4 + uKnock*0.03*h; p.y -= abs(lean)*h*0.12 + uWear*0.012*h;
  p.xy *= 1.0 + uLift*0.07; p.y += uLift*0.025;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
export const CARD_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPaint, uDrawn, uText, uQ, uDeco;
uniform float uTime, uSeed, uSeen, uPaintS, uEdgeKind, uPaperL, uWear, uDeath, uDeathKind, uDim, uGlow, uFlash, uHush, uVis;
uniform vec3 uSide, uDeathTint, uRoom;
uniform vec4 uW[8];            // a wound: where (x, y), how big, what kind
uniform vec4 uX[8];            // a wound: how old, its own randomness, its angle, how hard
uniform vec3 uCut;             // killed by a cut: a point on the cut and its angle
varying vec2 vUv;
const float AS = 0.6667;
${NOISE}
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
void main(){
  vec2 uv = vUv; vec2 p = vec2(uv.x*AS, uv.y);
  float fade = 1.0; float cutFlash = 0.0;
  // ---- killed by a cut: it is sliced in two. The upper piece slides off along the cut and drops; the lower piece goes after it.
  if(uDeath > 0.0 && uDeathKind > 0.5 && uDeathKind < 1.5){
    vec2 dir = vec2(cos(uCut.z), sin(uCut.z)); vec2 nrm = vec2(-dir.y, dir.x); if(nrm.y < 0.0) nrm = -nrm; if(dir.y > 0.0) dir = -dir;
    float t = uDeath;
    vec2 oU = dir*(0.10*t + 0.55*t*t) + vec2(0.0, -0.55*t*t);
    float tl = max(t - 0.22, 0.0); vec2 oL = vec2(-dir.x*0.05*tl, -0.75*tl*tl);
    vec2 pu = p - oU, pl = p - oL;
    bool okU = dot(pu - uCut.xy, nrm) > 0.0 && pu.x > 0.0 && pu.x < AS && pu.y > 0.0 && pu.y < 1.0;
    bool okL = dot(pl - uCut.xy, nrm) <= 0.0 && pl.x > 0.0 && pl.x < AS && pl.y > 0.0 && pl.y < 1.0;
    if(okU) p = pu; else if(okL) p = pl; else discard;
    uv = vec2(p.x/AS, p.y);
    cutFlash = exp(-abs(dot(p - uCut.xy, nrm))/0.006)*exp(-t*9.0);
    fade = 1.0 - smoothstep(0.55, 1.0, t);
  }
  // ---- the edge of the card is torn paper, not a rectangle
  vec2 q = abs(uv - 0.5)*vec2(AS, 1.0);
  float ed = min(AS*0.5 - q.x, 0.5 - q.y);
  float rag = (fbm(p*26.0 + uSeed*31.0) - 0.5)*0.022 + (vnoise(p*95.0 + uSeed) - 0.5)*0.006;
  float topTear = smoothstep(0.88, 1.0, uv.y)*max(fbm(vec2(p.x*34.0, uSeed*7.0)) - 0.34, 0.0)*0.075;
  float edge = ed + rag - 0.010 - topTear;
  if(edge < 0.0) discard;
  float lip = 1.0 - smoothstep(0.0, 0.007, edge);
  // worn down: a corner is torn away, and then another piece
  float w1 = smoothstep(0.45, 0.62, uWear), w2 = smoothstep(0.82, 0.98, uWear);
  float sideK = step(0.5, uSeed);
  float c1 = distance(p, vec2(AS*sideK, 1.0)) + (fbm(p*17.0 + uSeed*3.0) - 0.5)*0.10;
  float c2 = distance(p, vec2(AS*(1.0 - sideK), 0.40)) + (fbm(p*15.0 + uSeed*8.0) - 0.5)*0.12;
  float tearD = min(c1 - 0.25*w1, c2 - 0.17*w2);
  if(tearD < 0.0) discard;
  lip = max(lip, (1.0 - smoothstep(0.0, 0.009, tearD))*max(w1, w2));

  // ---- the picture. A wound to the mind pulls it out of true before anything else is drawn.
  vec2 auv = uv; float smear = 0.0;
  for(int i = 0; i < 8; i++){
    vec4 w = uW[i]; if(w.z <= 0.0 || abs(w.w - 8.0) > 0.4) continue; vec4 x = uX[i];
    vec2 dv = p - vec2(w.x*AS, w.y); float k = smoothstep(w.z*2.6, 0.0, length(dv))*(1.0 - exp(-x.x*5.0));
    float a = k*2.6*x.w*(fract(x.y*3.7) > 0.5 ? 1.0 : -1.0);
    auv += (vec2(dv.x*cos(a) - dv.y*sin(a), dv.x*sin(a) + dv.y*cos(a)) - dv)/vec2(AS, 1.0); smear += k;
  }
  vec3 paper = vec3(0.935, 0.89, 0.785); paper *= 0.95 + 0.08*fbm(p*7.0 + uSeed*9.0); paper *= 0.985 + 0.03*vnoise(gl_FragCoord.xy/2.3);
  vec3 dp = texture2D(uDrawn, auv).rgb; vec3 paint = texture2D(uPaint, auv).rgb;
  if(smear > 0.01) paint = mix(paint, vec3(texture2D(uPaint, auv + vec2(0.016*smear, 0.0)).r, paint.g, texture2D(uPaint, auv - vec2(0.016*smear, 0.0)).b), min(1.0, smear*1.3));
  float line = smoothstep(uPaperL - 0.07, uPaperL - 0.46, lum(dp));
  float sat = max(dp.r, max(dp.g, dp.b)) - min(dp.r, min(dp.g, dp.b));
  vec3 inkTone = vec3(0.17, 0.115, 0.09);
  vec3 pen = mix(paper, inkTone, line*0.95);
  pen = mix(pen, paper*clamp(dp/max(uPaperL, 0.5), 0.0, 1.1), smoothstep(0.16, 0.36, sat)*(1.0 - 0.6*line));     // the one colour its drawing keeps
  // its side, as one stroke of colour under its name
  float bn = fbm(vec2(uv.x*5.0 + uSeed*4.0, uv.y*60.0));
  float band = (1.0 - smoothstep(0.72, 1.0, abs((uv.y - 0.205)/0.062) + (bn - 0.5)*0.55))*smoothstep(0.03, 0.10, uv.x + (bn - 0.5)*0.06)*(1.0 - smoothstep(0.90, 0.985, uv.x + (bn - 0.5)*0.10));
  band *= 0.72 + 0.28*smoothstep(0.35, 0.6, fbm(vec2(uv.x*40.0, uv.y*4.0)));
  pen = mix(pen, pen*mix(vec3(1.0), uSide, 0.62), band);
  paint *= mix(1.0, 0.46, smoothstep(0.44, 0.06, uv.y))*mix(1.0, 0.70, smoothstep(0.74, 0.98, uv.y));
  paint = mix(paint, uSide*(0.72 + 0.4*lum(paint)), band*0.92);
  // its name and what can be said about it: ink on the drawing, light on the painting
  float tx = texture2D(uText, uv).a, tsh = texture2D(uText, uv + vec2(-0.007, 0.008)).a;
  pen = mix(pen, paper, smoothstep(0.03, 0.26, texture2D(uText, uv, 3.2).a)*0.88);     // the drawing is rubbed back to bare paper round the lettering
  pen = mix(pen, inkTone, tx*0.95);
  paint = mix(paint, vec3(0.03, 0.02, 0.03), tsh*0.75); paint = mix(paint, vec3(0.975, 0.94, 0.86), tx);
  // not yet seen: only a pencil guess on the back of the card
  float n0 = fbm(p*6.0 + uSeed);
  float seen = smoothstep(0.0, 0.10, uSeen*1.3 - n0*0.9 - 0.06);
  pen = mix(mix(paper, vec3(0.40, 0.38, 0.41), texture2D(uQ, uv).a*0.78), pen, seen);

  // ---- the paint arrives on the card the way it arrives in the room it stands in
  vec2 st = vec2(AS*(0.3 + 0.4*fract(uSeed*7.3)), 0.62);
  float A = distance(p, st)*1.15 + (fbm(p*4.5 + uSeed*5.0) - 0.5)*0.55;
  float e = (uPaintS*1.75 - 0.35) - A; float on = smoothstep(0.0, 0.06, uPaintS)*(1.0 - smoothstep(0.94, 1.0, uPaintS));
  vec3 col; vec3 glow = vec3(0.0);
  if(uEdgeKind > 0.5){
    float db = e*0.5 + (vnoise(p*46.0) - 0.5)*0.010 + (vnoise(p*150.0) - 0.5)*0.003;
    float through = smoothstep(-0.0015, 0.0015, db); float x = max(-db, 0.0); float crack = vnoise(p*300.0);
    vec3 pp = pen;
    pp *= mix(vec3(1.0), vec3(0.76, 0.55, 0.32), exp(-x/0.085)*on);
    pp = mix(pp, vec3(0.21, 0.10, 0.045), exp(-x/0.030)*0.9*on);
    pp = mix(pp, vec3(0.03, 0.02, 0.017) + 0.035*crack, smoothstep(0.018, 0.005, x + (crack - 0.5)*0.006)*on);
    float pulse = 0.72 + 0.28*sin(uTime*9.0 + crack*20.0);
    float rim = exp(-x/0.0035)*(1.0 - through)*on;
    vec3 under = paint*(1.0 - 0.4*exp(-max(db, 0.0)/0.008)*on) + vec3(1.0, 0.5, 0.16)*exp(-max(db, 0.0)/0.05)*0.25*pulse*on;
    col = mix(pp, under, through);
    glow += (vec3(1.0, 0.62, 0.20)*rim*1.5 + vec3(1.0, 0.95, 0.78)*rim*rim)*pulse;
  } else {
    float dw = e*0.5 + (fbm(p*9.0 + 3.0) - 0.5)*0.03;
    float wash = smoothstep(0.0, 0.004, dw);
    vec3 pale = 1.0 - (1.0 - paint)*0.62;
    vec3 washed = paper*mix(vec3(1.0), pale, 0.92); washed *= mix(vec3(1.0), pale*pale*0.92, exp(-pow((dw - 0.005)/0.004, 2.0))*0.85);
    washed = mix(washed, inkTone, max(line*seen, tx)*0.86);
    float full = smoothstep(0.0, 0.012, e - 0.16 + (fbm(vec2(p.x*10.0, p.y*70.0)) - 0.5)*0.16);
    col = mix(mix(pen, washed, wash), paint, full);
  }

  // ---- what has been done to it
  float hv = 0.0;           // how far the paper is gone here: past a half, it is a hole and the room shows through
  for(int i = 0; i < 8; i++){
    vec4 w = uW[i]; if(w.z <= 0.0) continue; vec4 x = uX[i];
    vec2 dv = p - vec2(w.x*AS, w.y); float d = length(dv); float r = w.z; float k = w.w; float age = x.x; float sd = x.y;
    if(d > r*5.0 + 0.2) continue;
    float grow = 1.0 - exp(-age*7.0), slow = 1.0 - exp(-age*1.2);
    float nz = fbm(p*11.0 + sd*13.0); float ang = atan(dv.y, dv.x);
    float bleed = 1.0; float core = d;
    if(k < 0.5){            // a blade: a slit through the paper, one lip lifted into the light
      vec2 dir = vec2(cos(x.z), sin(x.z)); float along = dot(dv, dir), across = dot(dv, vec2(-dir.y, dir.x)); float len = r*2.1*grow + 0.0001;
      float tt = clamp(along/len, -1.0, 1.0); float wd = (0.0035 + r*0.045)*(1.0 - tt*tt) + 0.0005;
      float inl = step(abs(along), len);
      float slit = smoothstep(wd, wd*0.45, abs(across) + (nz - 0.5)*0.004)*inl;
      hv = max(hv, slit*0.99);
      float lipk = smoothstep(wd*4.5, wd, abs(across))*inl*(1.0 - slit);
      col += vec3(0.20)*lipk*step(0.0, across); col *= 1.0 - 0.36*lipk*step(across, 0.0);
      core = length(vec2(max(abs(along) - len, 0.0), across))*1.25;
    } else if(k < 1.5){     // a point: a hole punched through, the paper torn round it
      float rh = r*0.36*grow*(1.0 + 0.9*smoothstep(0.62, 0.95, vnoise(vec2(ang*2.5 + sd*9.0, sd))));
      hv = max(hv, smoothstep(rh*1.5, rh*0.75, d + (nz - 0.5)*rh*0.8));
    } else if(k < 2.75){    // a blow: no hole. The paper is crumpled where it landed (2); thunder shakes it in rings (2.5)
      float kk = smoothstep(r*2.2, r*0.2, d)*grow;
      float rid = abs(fbm(p*24.0 + sd*5.0) - 0.5)*2.0; float crease = (1.0 - smoothstep(0.0, 0.10, rid))*kk;
      float ring = k > 2.25 ? sin(d*95.0 - 1.0)*smoothstep(r*3.6, r*0.2, d)*grow : 0.0;
      col *= 1.0 - 0.62*crease - 0.20*kk - 0.34*max(ring, 0.0);
      col += vec3(0.20)*smoothstep(0.10, 0.2, rid)*(1.0 - smoothstep(0.2, 0.3, rid))*kk + vec3(0.24)*max(-ring, 0.0);
      bleed = 0.6;
    } else if(k < 3.75){    // fire (3) burns a hole with a charred rim; radiance (3.5) bleaches one out with a gold rim
      float xx = d + (nz - 0.5)*r*0.9 - r*0.62*grow; float rad = step(3.25, k);
      if(xx < 0.0) hv = 1.0;
      float xs = max(xx, 0.0);
      vec3 toasted = col*mix(vec3(1.0), vec3(0.70, 0.48, 0.26), exp(-xs/(r*0.55))); toasted = mix(toasted, vec3(0.05, 0.03, 0.02), exp(-xs/(r*0.16))*0.92);
      vec3 bleached = mix(col, vec3(1.0, 0.97, 0.86), exp(-xs/(r*0.7))*0.85); bleached = mix(bleached, vec3(1.0, 0.80, 0.30), exp(-xs/(r*0.10))*0.9);
      col = mix(toasted, bleached, rad);
      glow += mix(vec3(1.0, 0.55, 0.15), vec3(1.0, 0.92, 0.6), rad)*exp(-xs/0.006)*(0.5 + 0.5*sin(uTime*10.0 + nz*30.0))*exp(-age*1.1)*1.6;
      bleed = 0.25;
    } else if(k < 4.5){     // cold: frost creeps over it in ferns, and the paper goes pale
      float kk = smoothstep(r*2.8, r*0.3, d + (nz - 0.5)*r*1.2)*slow;
      float fern = 1.0 - smoothstep(0.0, 0.22, abs(vnoise(vec2(ang*9.0 + sd*3.0, d*46.0)) - 0.5)*2.0);
      float fern2 = 1.0 - smoothstep(0.0, 0.16, abs(vnoise(p*70.0 + sd) - 0.5)*2.0);
      col = mix(col, vec3(0.80, 0.90, 1.0), kk*(0.42 + 0.5*max(fern, fern2*0.7)));
      glow += vec3(0.7, 0.85, 1.0)*step(0.985, hash21(floor(gl_FragCoord.xy/2.0) + floor(uTime*3.0)))*kk*0.6;
      bleed = 0.35;
    } else if(k < 5.75){    // acid (5) eats holes with a wet yellow rim; poison (5.5) only seeps into it
      float kk = smoothstep(r*2.4, r*0.25, d)*grow; float cn = vnoise(p*42.0 + sd*7.0)*0.7 + nz*0.3; float pois = step(5.25, k);
      float eat = (0.56*kk - cn)*(1.0 - pois) - pois;
      hv = max(hv, smoothstep(-0.02, 0.02, eat));
      float rimk = smoothstep(-0.14, -0.01, eat)*(1.0 - pois);
      col = mix(col, vec3(0.70, 0.76, 0.10)*(0.7 + 0.5*lum(col)), rimk*0.85); col *= 1.0 - 0.3*rimk;
      float seep = smoothstep(r*2.6*slow + 0.001, r*0.2, d + (nz - 0.5)*r*1.3)*pois;
      float vein = 1.0 - smoothstep(0.0, 0.10, abs(fbm(p*26.0 + sd*3.0) - 0.5)*2.0);
      col = mix(col, col*vec3(0.50, 0.74, 0.36), seep*0.8); col = mix(col, vec3(0.20, 0.08, 0.26), seep*vein*0.7);
      bleed = 0.3;
    } else if(k < 6.5){     // lightning: its branching track is burnt into the paper
      float rid = abs(fbm(vec2(ang*2.6 + sd*5.0, d*16.0 - sd*3.0)) - 0.5)*2.0;
      float reach = smoothstep(r*3.8*grow + 0.001, r*0.1, d);
      float trk = (1.0 - smoothstep(0.0, 0.07 + d*0.40, rid))*reach;
      col = mix(col, vec3(0.06, 0.035, 0.03), trk*0.92); col *= 1.0 - 0.25*reach*smoothstep(0.3, 0.0, rid);
      hv = max(hv, smoothstep(r*0.30, r*0.16, d + (nz - 0.5)*r*0.3)*grow);
      glow += vec3(0.65, 0.80, 1.0)*trk*exp(-age*3.0)*2.6 + vec3(0.9, 0.55, 0.2)*trk*0.10;
      bleed = 0.2;
    } else if(k < 7.5){     // rot: the paper blackens, goes soft and crumbles away
      float kk = smoothstep(r*2.8*slow + 0.001, r*0.2, d + (nz - 0.5)*r*1.4);
      float mot = fbm(p*34.0 + sd*9.0);
      col = mix(col, vec3(lum(col))*vec3(0.85, 0.88, 0.80) + vec3(0.16, 0.19, 0.15)*kk, kk*0.75);
      col = mix(col, vec3(0.42, 0.46, 0.36)*(0.6 + mot), kk*smoothstep(0.50, 0.62, fbm(p*60.0 + sd*4.0))*0.7);
      col = mix(col, vec3(0.05, 0.05, 0.04)*(0.5 + mot), kk*smoothstep(0.25, 0.55, mot + kk*0.45)*0.92);
      hv = max(hv, smoothstep(0.03, -0.01, mot - 0.36*kk));
      bleed = 0.3;
    } else {                // the mind: nothing touched the paper. The picture has been pulled out of true (above); it glows a moment
      glow += vec3(0.55, 0.20, 0.85)*smoothstep(r*2.6, 0.0, d)*exp(-age*1.6)*0.6;
      bleed = 0.22;
    }
    // it bleeds. Blood soaks out from the wound and runs down the paper: bright while it is wet, dark once it has dried.
    vec2 bq = dv; if(bq.y < 0.0) bq.y *= 0.42;
    float bd = (k < 0.5 ? core : length(bq)) + (nz - 0.5)*r*0.9;
    float br = r*(0.50 + 0.52*slow)*bleed + 0.0001;
    float soak = smoothstep(br, br*0.55, bd);
    float runLen = (0.08 + r*2.0)*slow*bleed + 0.0001;
    float run = smoothstep(0.010 + r*0.05, 0.0, abs(dv.x + sin(dv.y*40.0 + sd*20.0)*0.004 - (fract(sd*5.3) - 0.5)*r))*step(dv.y, 0.0)*smoothstep(-runLen, -runLen*0.6, dv.y);
    float bk = max(soak, run*0.9);
    float dry = smoothstep(1.5, 9.0, age);
    vec3 blood = mix(vec3(0.56, 0.015, 0.035), vec3(0.29, 0.03, 0.028), dry);
    col = mix(col, blood*(0.72 + 0.55*lum(col)), bk*0.88);
    col *= 1.0 - 0.38*smoothstep(br*0.72, br*0.98, bd)*soak*dry;             // dried blood is darkest at its edge
    glow += vec3(0.25, 0.0, 0.0)*bk*exp(-age*3.0);
  }
  if(hv > 0.5) discard;
  col = mix(col, vec3(0.97, 0.95, 0.90), smoothstep(0.10, 0.5, hv)*0.6);       // torn fibre round a hole
  col = mix(col, vec3(0.985, 0.97, 0.93), lip*0.8);                            // and round the edge of the card
  col *= 1.0 - 0.24*uWear*smoothstep(0.35, 0.7, fbm(p*5.0 + uSeed*2.0));       // grime

  // ---- how it dies
  if(uDeath > 0.0 && uDeathKind < 0.5){        // burnt away
    float B = fbm(p*vec2(3.3, 3.0) + uSeed*2.0)*0.62 + distance(p, vec2(AS*(0.5 + 0.3*sin(uSeed*9.0)), 0.25))*0.55;
    float x = (B - (uDeath*1.25 - 0.08))*0.55 + (vnoise(p*57.0) - 0.5)*0.012;
    if(x < 0.0) discard;
    float crack = vnoise(p*220.0);
    col *= mix(vec3(1.0), vec3(0.76, 0.55, 0.32), exp(-x/0.11)); col = mix(col, vec3(0.21, 0.10, 0.045), exp(-x/0.040)*0.9);
    col = mix(col, vec3(0.03, 0.02, 0.017) + 0.035*crack, smoothstep(0.024, 0.007, x));
    float rim = exp(-x/0.0045);
    glow += (vec3(1.0, 0.62, 0.20)*rim*1.6 + vec3(1.0, 0.95, 0.78)*rim*rim*1.1)*(0.72 + 0.28*sin(uTime*9.0 + crack*20.0)) + vec3(1.0, 0.38, 0.08)*exp(-x/0.035)*0.25;
  }
  if(uDeath > 0.0 && uDeathKind > 1.5){        // eaten, frozen or rotted away to nothing
    float B = fbm(p*7.0 + uSeed*2.0)*0.8 + vnoise(p*40.0)*0.2;
    float x = B - uDeath*1.15 + 0.08;
    if(x < 0.0) discard;
    col = mix(col, uDeathTint, exp(-x/0.035)*0.92); col = mix(col, uDeathTint*0.4, smoothstep(0.9, 0.2, uDeath)*0.0 + exp(-x/0.12)*0.35);
  }
  vec4 deco = texture2D(uDeco, uv); col = mix(col, deco.rgb, deco.a);      // anything stuck onto the card: a seal, a token
  col += vec3(1.0)*cutFlash;
  col = mix(col, col*vec3(0.50, 0.47, 0.50), uDim);
  col *= uRoom;                                                               // it stands in the room's light
  col += vec3(1.0, 0.93, 0.78)*uGlow*0.07 + glow + vec3(1.0, 0.97, 0.9)*uFlash*0.55;
  col *= 1.0 - 0.55*uHush;
  gl_FragColor = vec4(col, fade*uVis);
}`;

export const TW = 512, TH = 768;
export interface CardArt { paint: THREE.Texture; drawn: THREE.Texture; paperL: number }
function loadImage(src: string): Promise<HTMLImageElement> { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('missing picture ' + src)); i.src = src; }); }
/** load one kind's pair of pictures: its painting and its pen drawing */
export async function loadCardArt(base: string): Promise<CardArt> {
  const tex = (im: HTMLImageElement) => { const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
  const [paint, drawn] = await Promise.all([loadImage(`${base}.webp`), loadImage(`${base}_ink.webp`)]);
  // how light the bare paper of the drawing is, so its lines can be lifted off it
  const c = document.createElement('canvas'); c.width = 48; c.height = 72; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(drawn, 0, 0, 48, 72); const d = g.getImageData(0, 0, 48, 72).data; const ls: number[] = [];
  for (let i = 0; i < 48*72; i++) ls.push((d[i*4]*0.299 + d[i*4 + 1]*0.587 + d[i*4 + 2]*0.114)/255); ls.sort((a, b) => a - b);
  return { paint: tex(paint), drawn: tex(drawn), paperL: ls[Math.floor(ls.length*0.8)] };
}
let blank: THREE.DataTexture | null = null;
/** the uniforms and material for one card */
export function cardMaterial(art: CardArt, text: THREE.Texture, side: string): { material: THREE.ShaderMaterial; u: Record<string, { value: any }> } {
  if (!blank) { blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat); blank.needsUpdate = true; }
  const u: Record<string, { value: any }> = { uPaint: { value: art.paint }, uDrawn: { value: art.drawn }, uText: { value: text }, uQ: { value: blank }, uDeco: { value: blank }, uPaperL: { value: art.paperL }, uTime: { value: 0 }, uSeed: { value: Math.random() }, uSeen: { value: 0 }, uPaintS: { value: 0 }, uEdgeKind: { value: 1 },
    uWear: { value: 0 }, uDeath: { value: 0 }, uDeathKind: { value: 0 }, uDeathTint: { value: new THREE.Color('#fff') }, uCut: { value: new THREE.Vector3(0.33, 0.5, -0.5) }, uDim: { value: 0 }, uGlow: { value: 0 }, uFlash: { value: 0 }, uHush: { value: 0 }, uVis: { value: 0 },
    uSide: { value: new THREE.Color(side) }, uRoom: { value: new THREE.Color(1, 1, 1) }, uW: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uX: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uKnock: { value: 0 }, uWind: { value: 1 }, uLift: { value: 0 }, uSway: { value: 1 } };
  return { material: new THREE.ShaderMaterial({ uniforms: u, vertexShader: CARD_VERT, fragmentShader: CARD_FRAG, transparent: true, depthTest: false, depthWrite: false }), u };
}
/** how a card goes when a kind of damage finishes it: 0 burnt away, 1 sliced in two, 2 eaten away (and the colour of what ate it) */
export const DEATH: Record<string, [number, string]> = { slashing: [1, '#fff'], piercing: [1, '#fff'], bludgeoning: [1, '#fff'], force: [1, '#fff'], thunder: [1, '#fff'], fire: [0, '#fff'], radiant: [0, '#fff'], lightning: [0, '#fff'], acid: [2, '#b4c41a'], poison: [2, '#5c7a2a'], necrotic: [2, '#14130f'], cold: [2, '#dcecff'], psychic: [2, '#8a3ad0'] };
