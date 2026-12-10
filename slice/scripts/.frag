
precision highp float;
#define N 16
uniform sampler2D uScene;
uniform vec2 uRes, uLight;
uniform float uTime, uMedium, uFrom, uMix, uJolt, uRelief;
uniform vec4 uEvA[N];      // x, y (screen uv), radius (in screen heights), age (seconds)
uniform vec4 uEvB[N];      // kind, seed, rotation, power
uniform vec3 uPaper, uInk;
varying vec2 vUv;

float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.0; a*=0.5; } return s; }

float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
float ridged(vec2 p){ return 1.0 - abs(2.0*vnoise(p) - 1.0); }
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(p.x*c - p.y*s, p.x*s + p.y*c); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
vec3 scene(vec2 uv, float lod){ return textureLod(uScene, uv, lod).rgb; }
float sobel(vec2 uv, float px){
  vec2 e = px / uRes;
  float a = luma(scene(uv+vec2(e.x,0.0),0.0)) - luma(scene(uv-vec2(e.x,0.0),0.0));
  float b = luma(scene(uv+vec2(0.0,e.y),0.0)) - luma(scene(uv-vec2(0.0,e.y),0.0));
  return length(vec2(a,b));
}

float sobelL(vec2 uv, float px, float lod){
  vec2 e = px / uRes;
  float a = luma(scene(uv+vec2(e.x,0.0),lod)) - luma(scene(uv-vec2(e.x,0.0),lod));
  float b = luma(scene(uv+vec2(0.0,e.y),lod)) - luma(scene(uv-vec2(0.0,e.y),lod));
  return length(vec2(a,b));
}
vec3 sat(vec3 c, float k){ return mix(vec3(luma(c)), c, k); }

// ---------- thick paint. The picture is already painted, so this only gives the paint a body: broad ridges that
// catch the light, a glow past the highlights, a little print dot deep in the shadows, a fringe on hard edges.
vec3 mPaint(vec2 uv, vec2 px, out float h){
  vec3 c = scene(uv, 0.0);
  float e = sobel(uv, 1.5);
  float ang = fbm(px/520.0) * 6.283;
  vec2 q = rot(px, ang);
  float stroke = vnoise(q*vec2(0.0055, 0.045)) * 0.65 + vnoise(q*vec2(0.014, 0.11)) * 0.35;
  vec3 glow = max(scene(uv, 4.6) - 0.46, 0.0) + max(scene(uv, 6.2) - 0.40, 0.0) * 0.8;
  c += glow * vec3(1.0, 0.80, 0.66) * 0.55;
  float l = luma(c);
  vec2 g = rot(px, 0.785) / (uRes.y / 118.0);
  float dots = smoothstep(0.34, 0.22, length(fract(g) - 0.5));
  c += dots * smoothstep(0.16, 0.03, l) * vec3(0.055, 0.03, 0.045);
  float fr = smoothstep(0.2, 0.5, e);
  c.r = mix(c.r, scene(uv + vec2(1.4,0.0)/uRes, 0.0).r, fr*0.5);
  c.b = mix(c.b, scene(uv - vec2(1.4,0.0)/uRes, 0.0).b, fr*0.5);
  h = (stroke - 0.5) * (0.5 + l*1.8);                  // paint stands up most where it is light
  return c;
}

// ---------- comic print: flat bright inks, dots carrying the mid-tones, hatching in the darks, a black line round
// everything, and the colour plates a hair out of register.
vec3 mPrint(vec2 uv, vec2 px, out float h){
  float j = (2.4 / uRes.y) + uJolt*0.011;
  vec3 c = vec3(scene(uv + vec2(j, j*0.4), 0.6).r, scene(uv, 0.6).g, scene(uv - vec2(j, j*0.4), 0.6).b);
  c = pow(clamp(c, 0.0, 1.0), vec3(0.70));              // open up a dark picture before it is printed
  c = sat(c, 1.42);
  c = clamp((c - 0.06) * 1.28, 0.0, 1.0);
  c = mix(c, floor(c*5.0 + 0.5)/5.0, 0.66);             // flat inks
  float l = luma(c);
  float cell = uRes.y / 112.0;
  vec2 g = rot(px, 0.262) / cell;
  float rad = clamp(0.60 - (l - 0.16)*1.25, 0.0, 0.60);
  float d = smoothstep(rad, rad - 0.10, length(fract(g) - 0.5));
  float band = smoothstep(0.10, 0.22, l) * (1.0 - smoothstep(0.52, 0.70, l));
  c = mix(c, c*0.56, d*band);
  c = mix(c, vec3(0.045, 0.035, 0.075), smoothstep(0.13, 0.05, l));          // the darks go to solid ink
  float hat = smoothstep(0.30, 0.18, abs(fract((px.x + px.y)/(cell*1.6)) - 0.5));
  c += hat * smoothstep(0.12, 0.03, l) * vec3(0.07, 0.05, 0.12);
  c = mix(c, vec3(0.97, 0.95, 0.90), smoothstep(0.80, 0.97, l)*0.8);         // the lights go to bare paper
  float line = smoothstep(0.20, 0.36, max(sobelL(uv, 1.6, 1.0), sobelL(uv, 3.2, 1.6)*0.9));
  c = mix(c, vec3(0.03, 0.025, 0.05), line*0.95);
  c *= vec3(1.0, 0.985, 0.945);                                              // newsprint
  h = 0.0;
  return c;
}

// ---------- watercolour: pigment is a thin wash on white paper. It is soft where it was wet, it pools darker at the
// edge of each wash, it settles into the tooth of the paper, the lights are the paper itself, and it never goes black.
vec3 mWater(vec2 uv, vec2 px, out float h){
  vec2 wob = (vec2(fbm(px/230.0), fbm(px/230.0 + 31.7)) - 0.5) * 16.0 / uRes;
  vec2 u2 = uv + wob;
  float n = fbm(px/260.0 + 3.0);
  vec3 c = mix(scene(u2, 2.1), scene(u2, 3.9), smoothstep(0.38, 0.78, n) * 0.55);     // wet-in-wet in patches
  c = mix(c, scene(u2, 0.9), 0.28);                                                   // a little drawing kept
  float l1 = luma(scene(u2, 1.0)), l4 = luma(scene(u2, 4.0));
  vec3 T = pow(clamp(c, 0.0, 1.0), vec3(0.46));
  T = sat(T, 1.38);
  T *= 0.93 + 0.14*n;                                                                 // an uneven wash
  float lT = luma(T);
  float bare = smoothstep(0.70, 0.96, lT + (n - 0.5)*0.22);
  T = mix(T, vec3(1.0), bare*0.9);
  float edge = smoothstep(0.03, 0.2, abs(l1 - l4));
  T *= 1.0 - edge*0.22;
  float tooth = vnoise(px/3.4)*0.55 + vnoise(px/9.0)*0.45;
  T *= 1.0 - (1.0 - lT) * (tooth - 0.5) * 0.22;
  vec3 col = uPaper * clamp(T, 0.0, 1.0);
  float pencil = smoothstep(0.16, 0.34, sobelL(u2, 1.4, 0.4)) * (0.55 + 0.45*vnoise(px/4.0));
  col = mix(col, vec3(0.22, 0.20, 0.24), pencil*0.30);
  float mrg = min(uv.x, 1.0 - uv.x);
  float rag = smoothstep(0.010, 0.05, mrg + (fbm(px/120.0) - 0.5)*0.055);
  col = mix(uPaper, col, rag);
  h = (tooth - 0.5) * 0.9;
  return col;
}
vec3 medium(float m, vec2 uv, vec2 px, out float h){
  if(m < 0.5) return mPaint(uv, px, h);
  if(m < 1.5) return mPrint(uv, px, h);
  return mWater(uv, px, h);
}

void main(){
  vec2 uv = vUv; vec2 px = uv * uRes; float asp = uRes.x / uRes.y; vec2 P = vec2(uv.x*asp, uv.y);
  float wet=0.0, frost=0.0, crease=0.0, hole=0.0, holeIn=0.0, charr=0.0, ember=0.0, spark=0.0, fizz=0.0, stain=0.0, bleed=0.0, bleach=0.0, split=0.0, dent=0.0, slit=0.0, lip=0.0;
  vec2 warp = vec2(0.0);
  for(int i=0;i<N;i++){
    vec4 A = uEvA[i]; if(A.z <= 0.0) continue; vec4 B = uEvB[i];
    vec2 d = (uv - A.xy) * vec2(asp, 1.0); float R = A.z, age = A.w, kind = B.x, seed = B.y, pw = B.w;
    float r = length(d);
    if(kind < 13.5 && r > R*3.2) continue;
    float nz = fbm(d * (3.2 / max(R, 0.02)) + seed) - 0.5;
    float rn = r + nz*R*0.55;
    if(kind < 1.5){                                   // burn: an ember front crawls outward, char behind it, a hole behind that
      float grow = R * (0.22 + 0.78*smoothstep(0.0, 1.7, age));
      hole = max(hole, smoothstep(grow*0.70, grow*0.64, rn));
      holeIn = max(holeIn, smoothstep(grow*0.70, grow*0.30, rn));
      charr = max(charr, smoothstep(grow*1.28, grow*0.68, rn));
      ember = max(ember, smoothstep(0.020, 0.0, abs(rn - grow*0.68)) * (1.0 - smoothstep(1.3, 3.4, age)));
    } else if(kind < 2.5){                            // wet: soaks in, then runs downward
      vec2 dd = d; if(dd.y < 0.0) dd.y *= mix(1.0, 0.36, smoothstep(0.0, 3.2, age));
      float rw = length(dd) + nz*R*0.5;
      wet = max(wet, smoothstep(R, R*0.35, rw) * pw * smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(14.0, 26.0, age)));
    } else if(kind < 3.5){                            // frost: crystals creep outward
      float grow = R * smoothstep(0.0, 0.95, age);
      frost = max(frost, smoothstep(grow, grow*0.22, rn) * pw * (1.0 - smoothstep(10.0, 18.0, age)));
    } else if(kind < 4.5){                            // crumple: the sheet is crushed here, then mostly smoothed out
      crease = max(crease, smoothstep(R*1.15, R*0.22, rn) * pw * smoothstep(0.0, 0.06, age) * (0.42 + 0.58*(1.0 - smoothstep(0.35, 2.6, age))));
    } else if(kind < 5.5){                            // cut: a slit along a line, one lip lifted
      vec2 q = rot(d, -B.z); float len = R * smoothstep(0.0, 0.10, age);
      float along = clamp(q.x, -len, len); float dl = length(q - vec2(along, 0.0));
      float w = 0.0034 * (1.0 - abs(q.x)/max(R, 0.001)*0.78);
      float on = step(abs(q.x), len);
      slit = max(slit, smoothstep(w, w*0.35, dl) * on);
      lip = max(lip, smoothstep(w*5.5, w, dl) * on * step(0.0, q.y));
    } else if(kind < 6.5){                            // punch: a small clean hole, fibres torn at the rim
      float g2 = R * smoothstep(0.0, 0.05, age); float rp = r + nz*R*0.22;
      hole = max(hole, smoothstep(g2*0.62, g2*0.55, rp));
      holeIn = max(holeIn, smoothstep(g2*0.62, g2*0.2, rp));
      charr = max(charr, smoothstep(g2*0.95, g2*0.6, rp) * 0.22);
    } else if(kind < 7.5){                            // stain: blooms through wet paper and dries with a tide line
      float grow = R * (0.2 + 0.8*smoothstep(0.0, 2.3, age));
      float s = smoothstep(grow, grow*0.72, rn);
      float tide = smoothstep(0.035*R + 0.004, 0.0, abs(rn - grow*0.9));
      stain = max(stain, (s*0.6 + tide*0.5) * pw);
      wet = max(wet, s * 0.5 * (1.0 - smoothstep(4.0, 9.0, age)));
    } else if(kind < 8.5){                            // bleed: black ink soaking through from the back of the page
      float grow = R * (0.15 + 0.85*smoothstep(0.0, 2.7, age));
      bleed = max(bleed, smoothstep(grow, grow*0.3, rn + (fbm(d*42.0 + seed) - 0.5)*R*0.4) * pw);
    } else if(kind < 9.5){                            // bleach: burnt out to white-gold
      float grow = R * smoothstep(0.0, 0.32, age);
      bleach = max(bleach, smoothstep(grow, grow*0.2, rn) * pw * (0.3 + 0.7*(1.0 - smoothstep(0.3, 2.0, age))));
    } else if(kind < 10.5){                           // split: the colour plates slide apart
      split = max(split, smoothstep(R*1.5, R*0.2, r) * pw * (1.0 - smoothstep(0.4, 1.8, age)));
    } else if(kind < 11.5){                           // acid: many small holes eaten through, fizzing at their rims
      float grow = smoothstep(0.0, 1.9, age);
      float cells = vnoise(d * (4.2 / max(R, 0.02)) + seed*3.0);
      float m = smoothstep(R*1.15, R*0.3, r);
      float th = mix(1.05, 0.60, grow*m);
      hole = max(hole, smoothstep(th, th + 0.025, cells));
      holeIn = max(holeIn, smoothstep(th, th + 0.12, cells));
      fizz = max(fizz, smoothstep(0.05, 0.0, abs(cells - th)) * m * (1.0 - smoothstep(1.6, 4.0, age)));
      charr = max(charr, smoothstep(th - 0.10, th, cells) * m * 0.5);
    } else if(kind < 12.5){                           // fork: lightning leaves a forked burn
      vec2 q = rot(d, -B.z); float dm = 9.0; vec2 a0 = vec2(-R, R*0.32);
      for(int k=0;k<6;k++){ float fk = float(k);
        vec2 b0 = a0 + vec2(R*0.34, -R*0.11) + (vec2(hash21(vec2(fk, seed)), hash21(vec2(seed, fk + 3.0))) - 0.5) * R*0.36;
        dm = min(dm, seg(q, a0, b0));
        if(k == 2 || k == 4){ vec2 br = b0 + vec2(R*0.08, -R*0.42) + (vec2(hash21(vec2(fk + 9.0, seed)), 0.5) - 0.5) * R*0.3; dm = min(dm, seg(q, b0, br)); }
        a0 = b0; }
      charr = max(charr, smoothstep(0.011, 0.002, dm) * 0.95);
      spark = max(spark, smoothstep(0.007, 0.0, dm) * (1.0 - smoothstep(0.08, 0.9, age)));
    } else if(kind < 13.5){                           // emboss: a clean shove pressed into the sheet
      dent = max(dent, smoothstep(R*1.02, R*0.95, r) * pw * (0.3 + 0.7*(1.0 - smoothstep(0.2, 1.7, age))));
    } else {                                          // ripple: a shock ring travelling through the whole sheet
      float rr = age * 1.7;
      float ring = smoothstep(0.10, 0.0, abs(r - rr)) * (1.0 - smoothstep(0.2, 0.95, age)) * pw;
      warp += normalize(d + 1e-5) * ring * 0.014;
      split = max(split, ring * 0.5);
    }
  }

  // ---- the body of the sheet: fibre, cockling where wet, a crease network where crushed
  float fibre = vnoise(px/3.1)*0.55 + vnoise(px/8.7)*0.45;
  float buckle = fbm(P*5.5 + 2.0);
  float cr = pow(ridged(P*12.0 + 7.0), 3.0)*0.65 + pow(ridged(P*27.0 + 1.0), 4.0)*0.35;
  vec2 uvS = uv + warp;
  uvS += (vec2(vnoise(P*12.0 + 7.3), vnoise(P*12.0 + 19.1)) - 0.5) * crease * 0.013;
  uvS.y += wet * 0.010 * (0.4 + fbm(P*26.0));                          // colour runs down the wet paper
  uvS += (vec2(buckle, fbm(P*5.5 + 9.0)) - 0.5) * wet * 0.006;

  float hm = 0.0, hf = 0.0;
  vec3 c = medium(uMedium, uvS, px, hm);
  if(uMix < 0.999){ vec3 cf = medium(uFrom, uvS, px, hf); float nn = fbm(P*3.0 + 5.0); float k = smoothstep(nn - 0.12, nn + 0.12, uMix*1.3 - 0.15); c = mix(cf, c, k); hm = mix(hf, hm, k); }

  if(split > 0.001){ vec2 o = vec2(0.012, 0.004) * split; c = mix(c, vec3(scene(uvS + o, 0.0).r*1.35, c.g*0.72, scene(uvS - o, 0.0).b*1.6), split*0.8); }
  // wet: darker, richer, colours soften into each other
  c = mix(c, c*vec3(0.78, 0.80, 0.86), wet*0.85);
  c = mix(vec3(luma(c)), c, 1.0 + wet*0.3);
  // stain
  vec3 sc = vec3(0.36, 0.52, 0.18);
  c = mix(c, c*sc*1.7 + sc*0.09, clamp(stain * (0.7 + 0.6*(fibre - 0.5)), 0.0, 1.0));
  // ink from behind, and the colour leaves
  c = mix(c, vec3(luma(c))*0.6, bleed*0.75);
  c = mix(c, vec3(0.03, 0.025, 0.04), smoothstep(0.4, 0.92, bleed)*0.88);
  // bleached
  c = mix(c, vec3(1.0, 0.97, 0.84), bleach*0.85); c += vec3(1.0, 0.88, 0.55) * bleach*bleach*0.4;
  // frost crystals
  float crys = pow(ridged(P*44.0) * ridged(rot(P, 1.05)*58.0), 1.15);
  float fr = clamp(frost * (0.35 + 0.9*crys), 0.0, 1.0);
  c = mix(c, c*vec3(0.78, 0.90, 1.06), frost*0.45);
  c = mix(c, vec3(0.87, 0.94, 1.0), fr*0.82);
  // creases crack the paint down to bare paper
  c = mix(c, uPaper*0.96, smoothstep(0.72, 0.97, cr) * crease * 0.6);
  // char
  c = mix(c, c*vec3(0.42, 0.29, 0.20), smoothstep(0.0, 0.5, charr));
  c = mix(c, vec3(0.05, 0.035, 0.03), smoothstep(0.45, 1.0, charr));

  // ---- light rakes across the surface
  float H = (fibre - 0.5)*0.012 + buckle*wet*0.55 + cr*crease*0.9 - dent*0.5 + hm*0.10 + crys*frost*0.12;
  vec2 gH = vec2(dFdx(H), dFdy(H)) * uRes.y * 0.035;
  vec3 nrm = normalize(vec3(-gH, 1.0));
  vec3 L = normalize(vec3((uLight - uv) * vec2(asp, 1.0), 0.30));
  float sh = dot(nrm, L) - L.z;
  c *= 1.0 + sh * uRelief;
  c += pow(max(sh, 0.0), 2.0) * (wet*0.35 + frost*0.25) * vec3(1.0, 0.97, 0.92);

  // ---- holes: the next sheet down is the pencil drawing of this same scene
  if(hole > 0.001 || slit > 0.001){
    float pl = smoothstep(0.07, 0.2, sobel(uv, 1.4));
    vec3 under = uPaper * (0.90 + (fibre - 0.5)*0.10);
    under = mix(under, vec3(0.22, 0.2, 0.23), pl * (0.45 + 0.4*vnoise(px/2.7)));
    under *= mix(0.42, 1.0, holeIn);                                    // the sheet above throws a shadow on it
    c = mix(c, under, smoothstep(0.5, 0.58, hole));
    c = mix(c, c*1.3 + 0.05, lip*0.45);
    c = mix(c, uInk*0.35, slit*0.92);
  }
  // ---- things that glow
  float flick = 0.72 + 0.28*sin(uTime*31.0 + P.x*40.0) * sin(uTime*17.0 + P.y*31.0);
  c += vec3(1.0, 0.42, 0.10) * ember * flick * 1.5 + vec3(1.0, 0.85, 0.45) * ember*ember * 0.6;
  c += vec3(0.75, 0.88, 1.0) * spark * 1.6;
  c += vec3(0.62, 1.0, 0.30) * fizz * (0.6 + 0.4*sin(uTime*40.0 + cr*30.0)) * 0.9;

  gl_FragColor = vec4(c, 1.0);
}