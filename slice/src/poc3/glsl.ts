// Shader pieces for the lit table. Cards and cloth are ordinary lit materials with one thing added:
// what their element, or a blow, does to the paper. Each effect is written once and works on any card or banner.

export const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec2 hash22(vec2 p){ return vec2(hash21(p), hash21(p + 17.31)); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.0; a*=0.5; } return s; }
float ridged(vec2 p){ return 1.0 - abs(2.0*vnoise(p) - 1.0); }
vec2 rot2(vec2 p, float a){ float c=cos(a), s=sin(a); return vec2(p.x*c-p.y*s, p.x*s+p.y*c); }
float segd(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
`;

// ---------------------------------------------------------------- cards
// uEl: 0 plain, 1 fire, 2 cold, 3 lightning, 4 thunder, 5 steel, 6 psychic, 7 acid, 8 ward
// uRest: how much of its element the card shows while it sits in your hand. uDie: 0..1 as it is destroyed when played.
export const CARD_COMMON = /* glsl */ `
uniform float uEl, uRest, uDie, uTime, uSeed, uDim;
const float PAD = 1.34;
const vec2 CS = vec2(1.5, 2.25);
${NOISE}
float sdRR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q,0.0)) + min(max(q.x,q.y),0.0) - r; }
// nearest cell point of a jittered grid: the shards a frozen card breaks into
vec2 cellOf(vec2 p){ vec2 i = floor(p), best = i; float bd = 9.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c = i + vec2(float(x), float(y)); vec2 pt = c + 0.5 + (hash22(c + uSeed) - 0.5)*0.8; float d = length(p - pt); if(d < bd){ bd = d; best = c; } }
  return best; }
vec2 cardWarp(vec2 quv, out float kill, out vec3 glow, out float charr, out float frostA){
  kill = 0.0; glow = vec3(0.0); charr = 0.0; frostA = 0.0;
  vec2 cuv = (quv - 0.5) * PAD + 0.5;
  vec2 P = (cuv - 0.5) * CS;
  float die = uDie;
  if(uEl > 4.5 && uEl < 5.5 || uEl > 2.5 && uEl < 3.5){
    // steel, lightning: one line through the card, and the halves come apart
    bool bolt = uEl < 4.0;
    vec2 n = normalize(vec2(0.42, 1.0)); vec2 tdir = vec2(n.y, -n.x);
    float jag = bolt ? (vnoise(vec2(dot(P, tdir)*6.0, uSeed)) - 0.5)*0.30 + (vnoise(vec2(dot(P, tdir)*17.0, uSeed+4.0)) - 0.5)*0.10 : 0.0;
    float s0 = dot(P, n) + jag;
    float side = s0 > 0.0 ? 1.0 : -1.0;
    float e = die*die;
    vec2 shift = side * (n * (0.10*die + 0.75*e) + tdir * 0.28 * e) + vec2(0.0, -0.9*e*step(side, 0.0));
    vec2 P2 = P - shift;
    float s2 = dot(P2, n) + jag;
    if(s2 * side < 0.0) kill = 1.0;
    P = P2; cuv = P / CS + 0.5;
    float line = smoothstep(bolt ? 0.05 : 0.028, 0.0, abs(s2));
    glow += (bolt ? vec3(0.62, 0.80, 1.0) : vec3(1.0, 0.94, 0.84)) * line * smoothstep(0.0, 0.06, die) * (1.0 - smoothstep(0.12, 0.55, die)) * 4.0;
    if(bolt) charr = max(charr, smoothstep(0.03, 0.0, abs(s2)) * uRest * 0.75 * (1.0 - smoothstep(0.0, 0.05, die)));
    else if(die < 0.001){
      // steel at rest: a blade has already nicked it. The slit opens toward one edge and shows what is under the card.
      float along = dot(P, tdir); float a = smoothstep(-0.25, 0.9, along); float w = 0.024 * a * uRest;
      if(abs(s0) < w) kill = 1.0;
      glow += vec3(1.0, 0.94, 0.84) * smoothstep(w + 0.02, w, abs(s0)) * step(0.0, s0) * a * 0.42;
      charr = max(charr, smoothstep(w + 0.03, w, abs(s0)) * step(s0, 0.0) * a * 0.7);
    }
    if(bolt) glow += vec3(0.55, 0.72, 1.0) * smoothstep(0.012, 0.0, abs(s2)) * uRest * (0.25 + 0.75*step(0.93, fract(uTime*0.7 + uSeed))) * (1.0 - step(0.001, die));
    if(die > 0.6 && hash21(floor(gl_FragCoord.xy)) < (die - 0.6)*2.6) kill = 1.0;
  } else if(uEl > 1.5 && uEl < 2.5){
    // cold: it freezes through, then breaks into shards that fly apart
    vec2 cell = cellOf(P * 1.7);
    vec2 dir = normalize(hash22(cell + 3.0 + uSeed) - 0.5 + (cell + 0.5)/1.7*0.6);
    float e = smoothstep(0.28, 1.0, die);
    vec2 P2 = P - dir * e * (0.5 + hash21(cell + uSeed)*0.9) - vec2(0.0, -0.8*e*e);
    P2 = rot2(P2 - (cell + 0.5)/1.7, (hash21(cell + 9.0) - 0.5) * e * 2.2) + (cell + 0.5)/1.7;
    if(e > 0.001 && cellOf(P2 * 1.7) != cell) kill = 1.0;
    P = P2; cuv = P / CS + 0.5;
    if(die > 0.7 && hash21(floor(gl_FragCoord.xy)) < (die - 0.7)*3.4) kill = 1.0;
  } else if(uEl > 3.5 && uEl < 4.5){
    // thunder: the card rings, then bursts outward in broken rings
    float e = smoothstep(0.12, 1.0, die);
    float rr = length(P);
    P = P / (1.0 + e*1.7) + (vec2(vnoise(vec2(uTime*40.0, 1.0)), vnoise(vec2(1.0, uTime*40.0))) - 0.5) * 0.10 * smoothstep(0.0, 0.1, die) * (1.0 - e);
    cuv = P / CS + 0.5;
    float ang = atan(P.y, P.x);
    float wob = (vnoise(vec2(ang*2.2 + uSeed, rr*1.5)) - 0.5) * 2.6;
    if(e > 0.02 && sin(rr*12.0 - e*20.0 + wob) < -0.25 + (1.0 - e)*1.2 - 1.0) kill = 1.0;
    // the rings break into arcs as they go
    if(e > 0.05 && vnoise(vec2(ang*3.0 + uSeed*2.0, floor(rr*3.4) + uSeed)) < e*1.15 - 0.12) kill = 1.0;
    if(e > 0.0 && hash21(floor(gl_FragCoord.xy)) < e*e*1.25) kill = 1.0;
  } else if(uEl > 5.5 && uEl < 6.5){
    // psychic: it comes apart in slices that slide past each other
    float band = floor(cuv.y * 16.0);
    float tw = step(0.86, hash21(vec2(band, floor(uTime*3.0) + uSeed))) * uRest * step(cuv.y, 0.58) * step(0.10, cuv.y) * (1.0 - step(0.001, die));
    cuv.x += (hash21(vec2(band, uSeed)) - 0.5) * (die * die * 1.5 + tw * 0.085);
    P = (cuv - 0.5) * CS;
    if(die > 0.35 && hash21(vec2(band, floor(uTime*24.0))) < (die - 0.35)*1.2) kill = 1.0;
  }
  float d = sdRR(P, CS*0.5, 0.075);
  if(d > 0.0) kill = 1.0;
  if(uEl > 0.5 && uEl < 1.5){
    // fire: a corner is already burnt; played, the ember front crosses the whole card
    vec2 c0 = vec2(-0.75, -1.125);
    float r = length(P - c0) + (fbm(P*3.4 + uSeed) - 0.5)*0.55;
    float R = mix(0.50*uRest, 3.6, die*die*(3.0 - 2.0*die));
    if(r < R) kill = 1.0;
    charr = max(charr, smoothstep(R + 0.42, R + 0.03, r));
    float ember = smoothstep(0.075, 0.0, abs(r - R - 0.02));
    float fl = 0.6 + 0.4*sin(uTime*9.0 + r*30.0 + uSeed) * sin(uTime*5.3 + P.x*11.0);
    glow += vec3(1.0, 0.36, 0.06) * ember * fl * (1.1 + 3.0*step(0.001, die)) + vec3(1.0, 0.8, 0.4) * ember*ember * 0.6;
  } else if(uEl > 6.5 && uEl < 7.5){
    // acid: pitted at rest; played, the holes grow until nothing is left
    float c = vnoise(P*3.6 + uSeed*3.0) * 0.75 + vnoise(P*9.0 + uSeed)*0.25;
    float th = mix(1.0 - 0.26*uRest, 0.16, die*die*(3.0 - 2.0*die));
    if(c > th) kill = 1.0;
    charr = max(charr, smoothstep(th - 0.10, th, c) * 0.65);
    glow += vec3(0.55, 1.0, 0.18) * smoothstep(0.045, 0.0, abs(c - th)) * (0.55 + 0.45*sin(uTime*13.0 + c*50.0)) * (0.8 + 2.0*step(0.001, die));
  } else if(uEl > 1.5 && uEl < 2.5){
    // frost creeping in from the edge while it waits
    float e = -d;
    float cr = pow(ridged(P*11.0 + uSeed) * ridged(rot2(P, 1.05)*15.0), 1.1);
    float reach = (0.16 + 0.30*fbm(P*2.6 + uSeed)) * uRest + smoothstep(0.0, 0.28, die) * 2.0;
    frostA = clamp(smoothstep(reach, reach*0.25, e) * (0.35 + 0.95*cr), 0.0, 1.0);
    glow += vec3(0.7, 0.88, 1.0) * pow(cr, 6.0) * frostA * (0.5 + 0.5*sin(uTime*2.3 + P.x*9.0 + P.y*7.0)) * 0.9;
    glow += vec3(0.8, 0.92, 1.0) * smoothstep(0.2, 0.3, die) * (1.0 - smoothstep(0.3, 0.5, die)) * 1.6;
  } else if(uEl < 0.5 || uEl > 7.5){
    // plain and ward: when played it is painted out from one side, a gold line leading
    float nz = fbm(P*2.6 + uSeed) * 0.5 + (cuv.x*0.6 + (1.0 - cuv.y)*0.4) * 0.6;
    float th = die * 1.35 - 0.12;
    if(nz < th) kill = 1.0;
    glow += vec3(1.0, 0.82, 0.45) * smoothstep(0.06, 0.0, abs(nz - th)) * step(0.001, die) * 2.4;
  } else if(uEl > 5.5 && uEl < 6.5){
    float pb = fract(cuv.y*16.0); float pt = step(0.86, hash21(vec2(floor(cuv.y*16.0), floor(uTime*3.0) + uSeed))) * step(cuv.y, 0.58) * step(0.10, cuv.y) * uRest * (1.0 - step(0.001, die));
    charr = max(charr, pt * (step(pb, 0.07) + step(0.93, pb)) * 0.8);
  } else if(uEl > 3.5 && uEl < 4.5){
    glow += vec3(0.75, 0.86, 1.0) * smoothstep(0.0, 0.1, die) * (1.0 - smoothstep(0.1, 0.4, die)) * 1.2;
  }
  return cuv;
}`;
export const CARD_MAP = /* glsl */ `
  float cKill = 0.0; vec3 cardGlow = vec3(0.0); float cChar = 0.0; float cFrost = 0.0;
  vec2 cuv = cardWarp(vMapUv, cKill, cardGlow, cChar, cFrost);
  if(cKill > 0.5) discard;
  vec4 sampledDiffuseColor = texture2D(map, cuv);
  if(uEl > 5.5 && uEl < 6.5){      // psychic: the colour plates never quite line up
    float o = 0.004*uRest*(0.6 + 0.4*sin(uTime*3.0 + uSeed)) + uDie*0.07;
    sampledDiffuseColor.r = texture2D(map, cuv + vec2(o, 0.0)).r; sampledDiffuseColor.b = texture2D(map, cuv - vec2(o, 0.0)).b;
  }
  if(uEl > 3.5 && uEl < 4.5){      // thunder: a second print, shaken loose
    float o = 0.006*uRest*(0.5 + 0.5*sin(uTime*21.0 + uSeed)) + uDie*0.05;
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, max(sampledDiffuseColor.rgb, texture2D(map, cuv + vec2(o, o*0.6)).rgb), 0.45);
  }
  diffuseColor *= sampledDiffuseColor;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.014, 0.010), cChar);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.90, 1.0), cFrost*0.85);
  diffuseColor.rgb *= 1.0 - uDim*0.62;
`;
export const CARD_DEPTH_FRAG = /* glsl */ `
#include <packing>
varying vec2 vMapUv;
${CARD_COMMON}
void main(){ float k; vec3 g; float c; float f; cardWarp(vMapUv, k, g, c, f); if(k > 0.5) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }`;
export const UV_DEPTH_VERT = /* glsl */ `
varying vec2 vMapUv;
void main(){ vMapUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// ---------------------------------------------------------------- cloth and paper that take blows
// A banner or a sheet. uHp tears it away from the bottom. Up to 8 marks stay where blows landed.
// mark kinds: 1 burn, 2 cut, 3 frost, 4 acid, 5 fork (lightning), 6 stain, 7 bleach, 8 bruise (crumple), 9 split
export const CLOTH_COMMON = /* glsl */ `
#define NM 8
uniform float uHp, uTime, uSeed, uDim, uGone, uPaint, uTails;
uniform vec4 uMk[NM];      // x, y (uv), radius (uv of height), age
uniform vec4 uMkB[NM];     // kind, seed, rotation, power
uniform float uAsp;        // width / height
${NOISE}
float clothKill(vec2 uv, out vec3 glow, out float charr, out float frost, out vec3 tint, out float tintA){
  glow = vec3(0.0); charr = 0.0; frost = 0.0; tint = vec3(0.0); tintA = 0.0;
  float kill = 0.0;
  // swallow tails at the bottom of a banner
  if(uTails > 0.5){ float notch = abs(uv.x - 0.5) * 2.0; if(uv.y < 0.20 * (1.0 - notch)) kill = 1.0; }
  // what is left of it: torn away from the bottom as it is worn down
  float tear = (1.0 - uHp) * 0.66 + (fbm(vec2(uv.x*7.0 + uSeed, uSeed)) - 0.5) * 0.16 * step(uHp, 0.995) + (vnoise(vec2(uv.x*38.0, uSeed)) - 0.5)*0.03*step(uHp, 0.995);
  if(uv.y < tear) kill = 1.0;
  charr = max(charr, smoothstep(tear + 0.05, tear, uv.y) * 0.35 * step(uHp, 0.995));
  // torn off the pole altogether
  if(uGone > 0.001){ float n = fbm(uv*vec2(4.0, 5.0) + uSeed*3.0); if(n < uGone*1.2 - 0.1) kill = 1.0; glow += vec3(1.0, 0.8, 0.5) * smoothstep(0.05, 0.0, abs(n - (uGone*1.2 - 0.1))) * 1.5; }
  for(int i=0;i<NM;i++){
    vec4 A = uMk[i]; if(A.z <= 0.0) continue; vec4 B = uMkB[i];
    vec2 d = (uv - A.xy) * vec2(uAsp, 1.0); float R = A.z, age = A.w, kind = B.x, seed = B.y, pw = B.w;
    float r = length(d);
    float nz = fbm(d * (3.2 / max(R, 0.02)) + seed) - 0.5;
    float rn = r + nz*R*0.6;
    if(kind < 1.5){
      float grow = R * (0.22 + 0.78*smoothstep(0.0, 1.5, age));
      if(rn < grow*0.66) kill = 1.0;
      charr = max(charr, smoothstep(grow*1.3, grow*0.66, rn));
      float em = smoothstep(0.03, 0.0, abs(rn - grow*0.68)) * (1.0 - smoothstep(1.4, 4.0, age));
      glow += vec3(1.0, 0.36, 0.06) * em * (0.65 + 0.35*sin(uTime*11.0 + rn*60.0)) * 2.6 + vec3(1.0, 0.8, 0.4) * em*em;
    } else if(kind < 2.5){
      vec2 q = rot2(d, -B.z); float len = R * smoothstep(0.0, 0.08, age);
      float along = clamp(q.x, -len, len); float dl = length(q - vec2(along, 0.0));
      float w = 0.010 * (1.0 - abs(q.x)/max(R, 0.001)*0.8);
      if(dl < w && abs(q.x) < len) kill = 1.0;
      charr = max(charr, smoothstep(w*3.0, w, dl) * step(abs(q.x), len) * 0.5);
      glow += vec3(1.0, 0.95, 0.85) * smoothstep(w*4.0, 0.0, dl) * step(abs(q.x), len) * (1.0 - smoothstep(0.0, 0.35, age)) * 2.0;
    } else if(kind < 3.5){
      float grow = R * smoothstep(0.0, 0.8, age);
      float cr = pow(ridged(d*34.0 + seed) * ridged(rot2(d, 1.05)*46.0), 1.1);
      frost = max(frost, clamp(smoothstep(grow, grow*0.2, rn) * (0.4 + 0.9*cr), 0.0, 1.0) * pw);
    } else if(kind < 4.5){
      float grow = smoothstep(0.0, 1.8, age);
      float cells = vnoise(d * (4.0 / max(R, 0.02)) + seed*3.0);
      float m = smoothstep(R*1.15, R*0.3, r);
      float th = mix(1.05, 0.58, grow*m);
      if(cells > th) kill = 1.0;
      charr = max(charr, smoothstep(th - 0.10, th, cells) * m * 0.55);
      glow += vec3(0.55, 1.0, 0.18) * smoothstep(0.05, 0.0, abs(cells - th)) * m * (1.0 - smoothstep(1.6, 4.5, age)) * 1.6;
    } else if(kind < 5.5){
      vec2 q = rot2(d, -B.z); float dm = 9.0; vec2 a0 = vec2(-R, R*0.32);
      for(int k=0;k<6;k++){ float fk = float(k);
        vec2 b0 = a0 + vec2(R*0.34, -R*0.11) + (vec2(hash21(vec2(fk, seed)), hash21(vec2(seed, fk + 3.0))) - 0.5) * R*0.36;
        dm = min(dm, segd(q, a0, b0));
        if(k == 2 || k == 4){ vec2 br = b0 + vec2(R*0.08, -R*0.42) + (vec2(hash21(vec2(fk + 9.0, seed)), 0.5) - 0.5) * R*0.3; dm = min(dm, segd(q, b0, br)); }
        a0 = b0; }
      if(dm < 0.006) kill = 1.0;
      charr = max(charr, smoothstep(0.030, 0.006, dm) * 0.9);
      glow += vec3(0.62, 0.80, 1.0) * smoothstep(0.03, 0.0, dm) * (1.0 - smoothstep(0.05, 0.8, age)) * 3.0;
    } else if(kind < 6.5){
      float grow = R * (0.2 + 0.8*smoothstep(0.0, 2.2, age));
      float s = smoothstep(grow, grow*0.7, rn) * 0.6 + smoothstep(0.03*R + 0.004, 0.0, abs(rn - grow*0.9)) * 0.5;
      if(s * pw > tintA){ tintA = s * pw; tint = vec3(0.30, 0.46, 0.12); }
    } else if(kind < 7.5){
      float grow = R * smoothstep(0.0, 0.3, age);
      float s = smoothstep(grow, grow*0.2, rn) * pw;
      if(s > tintA){ tintA = s; tint = vec3(1.0, 0.95, 0.78); }
      glow += vec3(1.0, 0.88, 0.55) * s * (1.0 - smoothstep(0.2, 1.6, age)) * 1.4;
    } else if(kind < 8.5){
      float s = smoothstep(R*1.1, R*0.2, rn) * pw * (0.4 + 0.6*(1.0 - smoothstep(0.3, 2.5, age)));
      float cr = pow(ridged(d*22.0 + seed), 3.0);
      charr = max(charr, s * cr * 0.45);
    } else {
      float s = smoothstep(R*1.5, R*0.2, r) * pw * (1.0 - smoothstep(0.3, 1.6, age));
      if(s*0.8 > tintA){ tintA = s*0.8; tint = vec3(0.62, 0.22, 0.85); }
    }
  }
  return kill;
}`;
export const CLOTH_MAP = /* glsl */ `
  vec3 clGlow = vec3(0.0); float clChar = 0.0; float clFrost = 0.0; vec3 clTint = vec3(0.0); float clTintA = 0.0;
  if(clothKill(vMapUv, clGlow, clChar, clFrost, clTint, clTintA) > 0.5) discard;
  vec4 sampledDiffuseColor = texture2D(map, vMapUv);
  if(sampledDiffuseColor.a < 0.5) discard;
  diffuseColor.rgb *= sampledDiffuseColor.rgb;
  // not seen yet: bare canvas with no colour on it. When it is seen, the paint comes down it from the top.
  float clLum = dot(sampledDiffuseColor.rgb, vec3(0.3, 0.5, 0.2));
  float clPm = smoothstep(0.0, 0.10, uPaint*1.7 - 0.25 - (1.0 - vMapUv.y) - (fbm(vMapUv*vec2(7.0, 3.0) + uSeed) - 0.5)*0.4);
  diffuseColor.rgb = mix(vec3(clLum*0.62 + 0.02) * vec3(0.98, 0.9, 0.94), diffuseColor.rgb, clPm);
  clGlow += vec3(1.0, 0.85, 0.6) * smoothstep(0.0, 0.05, clPm) * (1.0 - smoothstep(0.05, 0.6, clPm)) * 0.9;
  float clEdge = min(min(vMapUv.x, 1.0 - vMapUv.x) * uAsp, 1.0 - vMapUv.y);
  float clRim = smoothstep(0.06, 0.0, clEdge);
  if (uMedium > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), smoothstep(0.016, 0.009, clEdge));
  diffuseColor.rgb *= 1.0 + uHot*0.45;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.9, 0.74), uFlash*0.16);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*clTint*2.2 + clTint*0.06, clamp(clTintA, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.014, 0.010), clChar);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.90, 1.0), clFrost*0.85);
  diffuseColor.rgb *= 1.0 - uDim*0.6;
`;
export const CLOTH_DEPTH_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D map;
varying vec2 vMapUv;
${CLOTH_COMMON}
void main(){ vec3 g; float c; float f; vec3 t; float ta; if(clothKill(vMapUv, g, c, f, t, ta) > 0.5) discard; if(texture2D(map, vMapUv).a < 0.5) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }`;
