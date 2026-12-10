// GLSL for the stage. One figure shader draws every step of the art ladder
// from a single picture: pencil, ink shadow, or full paint. That is the point:
// every effect on the stage works on a plain shadow as well as on a painting.

export const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.0; a*=0.5; } return s; }
`;

export const FIGURE_VERT = /* glsl */ `
uniform float uTime, uSeed, uSway, uBreath, uSquash, uLean, uTrail, uTilt, uBend, uAspect, uPivot;
varying vec2 vUv;
void main(){
  vUv = uv;
  vec3 p = position;
  // while it lunges the quad widens so after-images have somewhere to be drawn
  float wide = abs(uTrail) * 0.9;
  p.x *= 1.0 + wide; vUv.x = (uv.x - 0.5) * (1.0 + wide) + 0.5;
  float h = uv.y;                       // 0 at the feet, 1 at the head
  // paper-cut life: the top sways, the whole figure breathes
  float t = uTime*0.9 + uSeed*6.283;
  p.x += sin(t + h*2.2) * uSway * h * h;
  p.x += sin(t*2.3 + h*5.0 + uSeed*3.0) * uSway * 0.25 * h;
  p.y *= 1.0 + sin(t*1.3) * uBreath * h;
  // squash and lean for hits and lunges (pivot at the feet)
  p.y *= 1.0 - uSquash * 0.5;
  p.x = uPivot + (p.x - uPivot) * (1.0 + uSquash * 0.35);
  p.x += uLean * h * h * 0.12;
  // ONE picture, every pose: the body bends above the hips and the whole cut-out tips on its feet.
  // Worked in units of the figure's height so a wide picture and a narrow one move alike.
  float X = (p.x - uPivot) * uAspect, Y = p.y;
  float up = h*h*(3.0 - 2.0*h);         // the legs stay planted; the bend lives in the upper body
  X += uBend * 0.11 * up;
  Y -= abs(uBend) * 0.035 * up;         // bending forward or back also brings the head down a little
  float c = cos(uTilt), sn = sin(uTilt);
  p.x = uPivot + (X*c + Y*sn) / max(0.05, uAspect);
  p.y = -X*sn + Y*c;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const FIGURE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap, uMap2, uDecal;
uniform float uMix, uTime, uSeed, uTier, uFlash, uDissolve, uHot, uDim, uAlpha, uOutline, uGhost, uPale, uFlip, uDouble, uGrey, uFrost, uSpot, uTrail, uSil;
uniform vec2 uTexel, uTexel2;
uniform vec3 uRim, uInk, uPaper, uOutlineCol, uTint;
varying vec2 vUv;
${NOISE}
vec4 pose(vec2 uv){
  if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0) return vec4(0.0);
  vec4 a = texture2D(uMap, uv);
  if(uMix > 0.001){ vec4 b = texture2D(uMap2, uv); a = mix(a, b, uMix); }
  return a;
}
float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
void main(){
  vec2 uv = vUv;
  // boil: a hand-drawn wobble that steps a few times a second
  float step8 = floor(uTime*7.0);
  vec2 jit = (vec2(hash21(vec2(step8, uSeed)), hash21(vec2(uSeed, step8))) - 0.5) * uTexel * 1.2;
  vec4 c = pose(uv + jit * (1.0 - smoothstep(1.5, 2.0, uTier)));
  // thunder: a second print out of register
  if(uDouble > 0.001){ vec4 d = pose(uv + vec2(uDouble*0.045, uDouble*0.012)); c = max(c, d*0.55); }
  // psychic: colour ghosts split off
  if(uGhost > 0.001){
    vec4 g1 = pose(uv + vec2(uGhost*0.05, 0.0)); vec4 g2 = pose(uv - vec2(uGhost*0.05, 0.0));
    c.rgb = mix(c.rgb, vec3(g1.r*1.4, c.g*0.7, g2.b*1.6), 0.7); c.a = max(c.a, max(g1.a, g2.a)*0.6);
  }
  float a = c.a;
  vec3 col = a > 0.001 ? c.rgb / a : vec3(0.0);   // textures are premultiplied
  float l = luma(col);

  // edges, from colour and from the outline of the shape
  vec2 e = uTexel * 1.6;
  vec4 n1 = pose(uv+vec2(e.x,0.0)), n2 = pose(uv-vec2(e.x,0.0)), n3 = pose(uv+vec2(0.0,e.y)), n4 = pose(uv-vec2(0.0,e.y));
  float gx = luma(n1.rgb) - luma(n2.rgb), gy = luma(n3.rgb) - luma(n4.rgb);
  float edge = smoothstep(0.05, 0.22, length(vec2(gx,gy)));
  float aedge = smoothstep(0.08, 0.5, abs(n1.a-n2.a) + abs(n3.a-n4.a));

  // --- the three steps of the ladder
  // pencil: chalk lines and a little hatching, nothing filled
  float hatch = step(0.62, fract((uv.x*uTexel.y/uTexel.x + uv.y) * 46.0)) * smoothstep(0.42, 0.12, l) * 0.35;
  float pencilA = clamp(max(edge*0.9, aedge) + hatch, 0.0, 1.0) * a;
  pencilA *= 0.75 + 0.25*hash21(floor(uv*220.0) + step8);
  vec3 pencilC = uPaper;
  // ink: a block print. Four flat tones cut from the picture, drawn lines kept, the scene's light on the high side
  float w1 = smoothstep(0.085, 0.115, l), w2 = smoothstep(0.215, 0.25, l), w3 = smoothstep(0.42, 0.46, l), w4 = smoothstep(0.66, 0.72, l);
  vec3 inkLo = uInk, inkMid = mix(uInk, uRim, 0.20) + vec3(0.012, 0.0, 0.03), inkHi = mix(uInk, uRim, 0.56), inkTop = mix(uRim, uPaper, 0.42);
  vec3 inkC = mix(inkLo, inkMid, w1); inkC = mix(inkC, inkHi, w2 * 0.9); inkC = mix(inkC, inkTop, w3 * 0.85); inkC = mix(inkC, uPaper, w4 * 0.7);
  inkC = mix(inkC, mix(uPaper, uRim, 0.35), edge * 0.34 * (1.0 - w3));          // the drawing shows through the shadow
  inkC = mix(inkC, uPaper, aedge * 0.42);                                         // a chalk line round the shape
  inkC *= 0.93 + 0.07 * hash21(floor(uv * 260.0));                                // paper tooth
  // paint: the picture as given
  vec3 paintC = col;

  float t01 = clamp(uTier, 0.0, 1.0), t12 = clamp(uTier-1.0, 0.0, 1.0);
  // steps paint in through noise instead of fading
  float nz = fbm(uv*vec2(7.0, 9.0) + uSeed*13.0);
  float m01 = smoothstep(nz-0.08, nz+0.08, t01*1.2-0.1);
  float m12 = smoothstep(nz-0.08, nz+0.08, t12*1.2-0.1);
  vec3 rgb = mix(pencilC, inkC, m01);
  float alpha = mix(pencilA, a, m01);
  rgb = mix(rgb, paintC, m12);
  // a bright seam where the paint is arriving
  float seam = (smoothstep(0.0,0.06, abs(nz - (t12*1.2-0.1))) ) ;
  if(t12 > 0.01 && t12 < 0.99) rgb += (1.0-seam) * uPaper * 0.6 * a;

  // traces left on the figure: cuts, holes, scorches (kept for the scene)
  vec4 dk = texture2D(uDecal, uv);
  rgb = mix(rgb, dk.rgb, dk.a * step(0.02, a));

  // states
  float g = luma(rgb);
  rgb = mix(rgb, vec3(g)*vec3(0.92,0.9,0.86), uGrey);                       // drained, petrified, down
  rgb = mix(rgb, vec3(0.75,0.9,1.0)*(g*0.6+0.5), uFrost*0.7);
  rgb *= uTint;
  rgb *= 1.0 - uDim*0.45;
  rgb += uSpot * vec3(0.16,0.10,0.05) * a;
  // the hit: for a heartbeat the figure is only line art on paper
  vec3 lineArt = mix(uPaper, uInk, clamp(edge*1.4 + aedge, 0.0, 1.0));
  rgb = mix(rgb, lineArt, uFlash);
  rgb += uHot * vec3(1.0, 0.86, 0.7);

  // torn from the page / painted onto it
  float dn = fbm(uv*vec2(5.0,7.0) + uSeed*7.0);
  float cut = smoothstep(uDissolve-0.02, uDissolve+0.02, dn + (1.0-uv.y)*0.0);
  float tornEdge = smoothstep(0.0, 0.05, abs(dn - uDissolve));
  if(uDissolve > 0.001){ rgb = mix(uPaper, rgb, tornEdge); alpha *= cut; }
  // what is left behind: a pale shape on the paper
  float pale = uPale * a * 0.16;
  rgb = mix(rgb, uPaper, step(alpha, 0.001) * step(0.001, pale));
  alpha = max(alpha, pale);

  // the impact frame: everyone but the one struck is a flat shadow with a chalk edge
  rgb = mix(rgb, mix(uInk, uPaper, clamp(aedge, 0.0, 1.0)), uSil);
  // the lunge: after-images strung out behind the figure
  if(abs(uTrail) > 0.01){
    float tr = 0.0;
    for(int i=1;i<=4;i++){ float fi=float(i); float ga = pose(uv + vec2(uTrail*0.11*fi, 0.0)).a; tr = max(tr, ga * (1.0 - fi/5.0) * abs(uTrail) * 0.6); }
    vec3 trc = mix(uRim, uPaper, 0.45);
    float keep = clamp(alpha / max(max(alpha, tr), 0.0001), 0.0, 1.0);
    rgb = mix(trc, rgb, keep); alpha = max(alpha, tr);
  }
  // the hairline that marks what you may choose
  if(uOutline > 0.001){
    float o = 0.0; vec2 r = uTexel * 5.0;
    o = max(o, pose(uv+vec2(r.x,0.0)).a); o = max(o, pose(uv-vec2(r.x,0.0)).a);
    o = max(o, pose(uv+vec2(0.0,r.y)).a); o = max(o, pose(uv-vec2(0.0,r.y)).a);
    o = max(o, pose(uv+r*0.7).a); o = max(o, pose(uv-r*0.7).a);
    o = max(o, pose(uv+vec2(r.x,-r.y)*0.7).a); o = max(o, pose(uv+vec2(-r.x,r.y)*0.7).a);
    float ring = clamp(o - a, 0.0, 1.0) * uOutline;
    rgb = mix(rgb, uOutlineCol, ring); alpha = max(alpha, ring);
  }
  alpha *= uAlpha;
  gl_FragColor = vec4(rgb*alpha, alpha);
}`;

export const BACK_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const BACK_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform float uTime, uReveal, uFlash, uDark, uSeed, uBlur, uSpotOn, uImpact, uStreak;
uniform vec2 uTexel, uSpot, uHit;
uniform vec3 uGrade, uPaper, uInk, uLift, uRim;
varying vec2 vUv;
${NOISE}
float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
void main(){
  vec2 uv = vUv;
  vec3 col = texture2D(uMap, uv).rgb;
  vec2 e = uTexel*1.5;
  float gx = luma(texture2D(uMap, uv+vec2(e.x,0.0)).rgb) - luma(texture2D(uMap, uv-vec2(e.x,0.0)).rgb);
  float gy = luma(texture2D(uMap, uv+vec2(0.0,e.y)).rgb) - luma(texture2D(uMap, uv-vec2(0.0,e.y)).rgb);
  float edge = smoothstep(0.03, 0.16, length(vec2(gx,gy)));
  // the place starts as an engraving on paper and paints in as you enter
  vec3 engr = mix(uPaper, uInk, edge) * (0.9 + 0.1*vnoise(uv*900.0));
  float n = fbm(uv*vec2(5.0,3.5) + uSeed);
  float front = uReveal*1.5 - 0.25;
  float wipe = smoothstep(front-0.10, front+0.02, n*0.6 + uv.x*0.35 + (1.0-uv.y)*0.25);
  float m = 1.0 - wipe;
  vec3 rgb = mix(engr, col, m);
  rgb += (1.0 - smoothstep(0.0, 0.05, abs(wipe-0.5)*2.0)) * uPaper * 0.35 * step(0.01, uReveal) * step(uReveal, 0.99);
  // lanterns breathe
  float fl = 0.5 + 0.5*sin(uTime*7.3 + uv.x*9.0) * sin(uTime*3.1 + 1.7);
  rgb += col * smoothstep(0.55, 0.95, luma(col)) * fl * 0.10 * m;
  // grade for the vibe, darkness for focus
  rgb = rgb * uGrade + uLift;
  float sp = uSpotOn * smoothstep(0.75, 0.05, distance(uv*vec2(1.77,1.0), uSpot*vec2(1.77,1.0)));
  rgb *= 1.0 - uDark * (1.0 - sp*0.85);
  // the whip: when someone lunges the place smears sideways and streaks
  if(abs(uStreak) > 0.001){
    vec3 sm = vec3(0.0); for(int i=0;i<6;i++){ sm += texture2D(uMap, uv + vec2(uStreak*0.010*float(i), 0.0)).rgb; }
    rgb = mix(rgb, (sm/6.0) * uGrade + uLift, min(1.0, abs(uStreak)) * 0.9);
    float ln = pow(vnoise(vec2(uv.y*260.0, floor(uTime*24.0) + uSeed)), 7.0);
    rgb += uPaper * ln * 0.5 * abs(uStreak);
  }
  // the impact frame: two flat tones, and lines bursting from the blow
  if(uImpact > 0.001){
    vec2 dd = (uv - uHit) * vec2(1.77, 1.0); float ang = atan(dd.y, dd.x), rr = length(dd);
    float lc = luma(col);
    vec3 two = mix(uInk*0.45, uRim*0.78, smoothstep(0.07, 0.10, lc)); two = mix(two, mix(uRim, uPaper, 0.55), smoothstep(0.50, 0.54, lc));
    float cell = ang*30.0/6.2832; float rnd = hash21(vec2(floor(cell), uSeed + 3.0));
    float wedge = 1.0 - smoothstep(0.10 + rnd*0.25, 0.14 + rnd*0.25, abs(fract(cell)-0.5));
    float burst = step(0.45, rnd) * wedge * smoothstep(0.05 + rnd*0.22, 0.09 + rnd*0.22, rr);
    two = mix(two, uPaper, burst);
    rgb = mix(rgb, two, uImpact);
  }
  // the hit: one beat of line art
  rgb = mix(rgb, mix(uPaper, uInk, edge), uFlash);
  gl_FragColor = vec4(rgb, 1.0);
}`;

export const MARK_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// One quad, many effects: uKind picks the picture, uT runs 0..1 over its life.
export const MARK_FRAG = /* glsl */ `
precision highp float;
uniform float uT, uKind, uSeed, uPower;
uniform vec3 uColA, uColB;
varying vec2 vUv;
${NOISE}
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
void main(){
  vec2 p = vUv*2.0-1.0;
  float t = uT;
  vec3 rgb = vec3(0.0); float a = 0.0;
  if(uKind < 0.5){
    // the cut: a blade of light that opens and closes along its length
    float along = p.x;
    float head = mix(-1.3, 1.3, smoothstep(0.0, 0.35, t));
    float tail = mix(-1.3, 1.3, smoothstep(0.25, 1.0, t));
    float w = 0.085 * (1.0 - abs(along)) * (0.6 + uPower);
    float body = smoothstep(w, 0.0, abs(p.y)) * step(tail, along) * step(along, head);
    float core = smoothstep(w*0.25, 0.0, abs(p.y)) * step(tail, along) * step(along, head);
    rgb = mix(uColB, uColA, core); a = max(body*0.85, core);
  } else if(uKind < 1.5){
    // impact: a spiky white spark for two frames, then a thin ring leaving
    float r = length(p); float ang = atan(p.y,p.x);
    float R = (0.2 + 0.62*pow(abs(sin(ang*2.5 + uSeed*17.0)), 8.0) + 0.25*pow(abs(sin(ang*6.0 + uSeed*5.0)), 12.0)) * smoothstep(0.0, 0.07, t);
    float star = smoothstep(R, R*0.55, r) * (1.0 - smoothstep(0.16, 0.32, t));
    float rr = mix(0.2, 0.95, 1.0-pow(1.0-t, 3.0));
    float ring = smoothstep(0.03, 0.0, abs(r-rr)) * (1.0-t) * (1.0-t) * 0.65;
    a = max(star, ring); rgb = mix(uColB, uColA, star);
  } else if(uKind < 2.5){
    // fire: a scorch that blooms and licks upward
    vec2 q = p; q.y -= t*0.5;
    float n = fbm(q*3.0 + vec2(0.0, -uT*3.5) + uSeed*5.0);
    float shape = smoothstep(1.0, 0.1, length(p*vec2(1.0,0.8)) + (n-0.5)*0.9);
    float life = smoothstep(0.0,0.12,t) * (1.0 - smoothstep(0.55,1.0,t));
    a = shape * life; rgb = mix(uColB, uColA, smoothstep(0.3, 0.9, shape*n*1.8));
    rgb += vec3(1.0,0.9,0.6) * smoothstep(0.75,1.0,shape*n*1.7);
  } else if(uKind < 3.5){
    // lightning: a forked burn that flashes twice
    float d = 9.0; vec2 a0 = vec2(-0.9, 0.75);
    for(int i=0;i<7;i++){ float fi=float(i);
      vec2 b0 = a0 + vec2(0.27, -0.22) + (vec2(hash21(vec2(fi,uSeed)), hash21(vec2(uSeed,fi+3.0)))-0.5)*0.34;
      d = min(d, seg(p, a0, b0));
      if(i==2||i==4){ vec2 br = b0 + vec2(0.05,-0.4) + (vec2(hash21(vec2(fi+9.0,uSeed)),0.5)-0.5)*0.4; d = min(d, seg(p, b0, br)); }
      a0 = b0; }
    float flick = step(0.5, fract(t*3.2 + 0.2)) * (1.0-t) + (1.0 - smoothstep(0.0,0.12,t));
    a = (smoothstep(0.045, 0.0, d) + smoothstep(0.22,0.0,d)*0.35) * clamp(flick,0.0,1.0);
    rgb = mix(uColB, uColA, smoothstep(0.03,0.0,d));
  } else if(uKind < 4.5){
    // thunder / force: hard-edged rings shoving outward
    float r = length(p); float k = 0.0;
    for(int i=0;i<3;i++){ float tt = clamp(t*1.3 - float(i)*0.14, 0.0, 1.0); float rr = tt*1.05; k = max(k, smoothstep(0.05,0.0,abs(r-rr)) * (1.0-tt)); }
    a = k; rgb = mix(uColB, uColA, k);
  } else if(uKind < 5.5){
    // psychic: a spike and a ripple of doubled colour
    float d = seg(p, vec2(-1.2, 0.5), vec2(0.0, 0.0));
    float grow = smoothstep(0.0, 0.25, t);
    float spike = smoothstep(0.05*(1.0-t), 0.0, d) * step(p.x, mix(-1.2, 0.05, grow)) * (1.0 - smoothstep(0.5,1.0,t));
    float r = length(p); float rip = smoothstep(0.08,0.0,abs(r - (t-0.2)*1.1)) * step(0.2,t) * (1.0-t);
    a = max(spike, rip*0.8); rgb = mix(uColB, uColA, spike);
  } else if(uKind < 6.5){
    // piercing: the point goes straight through. A thrust line, a glint where it enters, a small dark hole with tears
    float r = length(p); float ang = atan(p.y,p.x);
    float life = 1.0 - smoothstep(0.6,1.0,t);
    float hole = smoothstep(0.10,0.07,r);
    float tears = smoothstep(0.34 + 0.1*sin(ang*7.0+uSeed*9.0), 0.1, r) * pow(max(0.0, sin(ang*5.0+uSeed*30.0)), 8.0);
    float flash = 1.0 - smoothstep(0.0,0.22,t);
    float glint = smoothstep(0.55*flash, 0.0, r + 0.3*abs(sin(ang*2.0 + uSeed*4.0))) * flash;
    float head = mix(-1.4, 1.0, smoothstep(0.0,0.16,t));
    float tail = mix(-1.4, 1.0, smoothstep(0.1,0.42,t));
    float w = 0.04 * smoothstep(-1.4, 0.6, p.x);
    float thrust = smoothstep(w, w*0.3, abs(p.y)) * step(tail, p.x) * step(p.x, head);
    a = max(max(hole*0.9, tears*0.7)*life, max(thrust, glint));
    rgb = mix(vec3(0.05,0.03,0.04), uColA, max(thrust, glint)); rgb = mix(rgb, uColB, tears*(1.0-glint)*0.6);
  } else if(uKind < 7.5){
    // healing: gold motes rising and a stitch drawn across
    float m = 0.0;
    for(int i=0;i<9;i++){ float fi=float(i); vec2 c = vec2(hash21(vec2(fi,uSeed))*1.6-0.8, fract(hash21(vec2(uSeed,fi))+t*0.9)*2.2-1.1);
      m = max(m, smoothstep(0.07,0.0,length(p-c)) * sin(3.14159*fract(hash21(vec2(uSeed,fi))+t*0.9))); }
    float st = smoothstep(0.02,0.0,abs(p.y - 0.12*sin(p.x*18.0))) * step(p.x, mix(-0.7,0.7,smoothstep(0.1,0.6,t))) * step(-0.7,p.x) * (1.0-smoothstep(0.7,1.0,t));
    a = max(m*(1.0-smoothstep(0.7,1.0,t)), st); rgb = mix(uColB, uColA, max(m,st));
  } else if(uKind < 8.5){
    // the shield: a sheet of paper snapping up, struck, then folding away
    float up = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.72, 1.0, t));
    vec2 q = p; q.y = (q.y + 1.0) / max(0.001, up) - 1.0;
    float sheet = step(abs(q.x), 0.62 + 0.03*sin(q.y*9.0+uSeed)) * step(abs(q.y), 1.0);
    float rimS = smoothstep(0.62, 0.52, abs(q.x)) ;
    float crack = smoothstep(0.03,0.0, seg(q, vec2(-0.15,0.15), vec2(0.25,-0.2))) * step(0.18, t);
    a = sheet * 0.92 * step(0.001, up); rgb = mix(uColB, uColA, rimS) - crack*0.5;
    rgb += (1.0-smoothstep(0.0,0.25,abs(t-0.2)))*0.35;
  } else if(uKind < 9.5){
    // bludgeoning: a blunt flash, broken shock arcs shoved outward, cracks, chips flying
    float r = length(p); float ang = atan(p.y,p.x);
    float thud = smoothstep(0.55, 0.0, r) * (1.0 - smoothstep(0.0, 0.22, t));
    float rr = mix(0.15, 0.9, 1.0 - pow(1.0 - t, 2.5));
    float gaps = step(0.38, fract(ang*0.95 + uSeed*3.0 + sin(ang*3.0)*0.3));
    float arc = smoothstep(0.15*(1.0-t)+0.03, 0.0, abs(r-rr)) * gaps * (1.0-t*t);
    float jag = ang + 0.12*sin(r*18.0 + uSeed*9.0);
    float cr = pow(max(0.0, sin(jag*5.0 + uSeed*12.0)), 40.0) * smoothstep(rr+0.05, 0.05, r) * step(0.06, r) * (1.0 - smoothstep(0.5,1.0,t));
    float chips = 0.0;
    for(int i=0;i<8;i++){ float fi=float(i); float aa = hash21(vec2(fi,uSeed))*6.283; float sp = 0.5 + hash21(vec2(uSeed,fi))*0.6;
      vec2 c = vec2(cos(aa),sin(aa))*sp*t*1.05 - vec2(0.0, t*t*0.5);
      vec2 d = p - c; float sz = 0.045 + 0.04*hash21(vec2(fi+4.0,uSeed));
      chips = max(chips, step(max(abs(d.x)+abs(d.y)*0.6, abs(d.y)), sz)); }
    chips *= (1.0-t) * step(0.04, t);
    a = max(max(thud*0.9, arc), max(cr*0.85, chips)); rgb = mix(uColB, uColA, max(thud, max(arc, cr)));
  } else if(uKind < 10.5){
    // a bolt in flight (fire bolt, dagger glint): bright head, tapering tail
    float head = smoothstep(0.22,0.0,length((p-vec2(0.75,0.0))*vec2(1.0,1.6)));
    float tail = smoothstep(0.16*(p.x*0.5+0.5),0.0,abs(p.y + 0.05*sin(p.x*14.0 - uT*30.0))) * smoothstep(-1.0,0.7,p.x) * step(p.x,0.78);
    a = max(head, tail*0.8); rgb = mix(uColB, uColA, max(head, tail*tail));
  } else if(uKind < 11.5){
    // dust and leaves kicked up
    float m = 0.0;
    for(int i=0;i<12;i++){ float fi=float(i); vec2 v = vec2(hash21(vec2(fi,uSeed))-0.5, hash21(vec2(uSeed,fi))*0.9) * 2.0;
      vec2 c = v * t + vec2(0.0, -0.9 + 0.0) - vec2(0.0, t*t*0.6); m = max(m, smoothstep(0.06,0.0,length(p-c))); }
    a = m * (1.0-t); rgb = mix(uColB, uColA, m);
  } else if(uKind < 12.5){
    // acid: holes eaten through the paper, bright rims, drips running down
    float m = 0.0, rim = 0.0;
    for(int i=0;i<7;i++){ float fi=float(i);
      vec2 c = (vec2(hash21(vec2(fi,uSeed)), hash21(vec2(uSeed,fi+2.0)))-0.5)*1.25;
      float born = hash21(vec2(fi+7.0,uSeed))*0.3;
      float g = smoothstep(born, born+0.45, t);
      float rad = (0.07 + 0.15*hash21(vec2(fi+3.0,uSeed))) * g;
      float d = length(p-c) + (fbm(p*6.0 + fi)-0.5)*0.07;
      m = max(m, smoothstep(rad, rad-0.02, d) * step(0.001, g));
      rim = max(rim, smoothstep(0.035, 0.0, abs(d-rad)) * step(0.001, g));
      float run = 0.55*smoothstep(born+0.2, 1.0, t)*hash21(vec2(fi,uSeed+3.0));
      float dl = smoothstep(0.018, 0.0, abs(p.x-c.x)) * step(p.y, c.y - rad*0.8) * step(c.y - rad - run, p.y);
      rim = max(rim, dl*0.8*g); }
    float life = 1.0 - smoothstep(0.75,1.0,t);
    a = max(m*0.92, rim) * life; rgb = mix(vec3(0.05,0.035,0.02), uColB, rim); rgb = mix(rgb, uColA, rim*rim);
  } else if(uKind < 13.5){
    // poison: a stain that blooms like ink in wet paper, veins inside it, bubbles rising
    float n = fbm(p*2.6 + uSeed*4.0);
    float grow = smoothstep(0.0, 0.55, t);
    float edge = length(p*vec2(1.0,1.1)) + (n-0.5)*0.75;
    float stain = smoothstep(grow*0.85, grow*0.85-0.14, edge) * step(0.02, grow);
    float ringE = smoothstep(0.04, 0.0, abs(edge - grow*0.85)) * step(0.02, grow);
    float v = smoothstep(0.035, 0.0, abs(fbm(p*5.0 + uSeed) - 0.5)) * stain;
    float bub = 0.0;
    for(int i=0;i<7;i++){ float fi=float(i); float ph = fract(hash21(vec2(fi,uSeed)) + t*1.1);
      vec2 c = vec2((hash21(vec2(uSeed,fi))-0.5)*1.1 + 0.05*sin(ph*12.0+fi), -0.5 + ph*1.4);
      float rr = 0.03 + 0.035*hash21(vec2(fi+5.0,uSeed));
      bub = max(bub, smoothstep(0.014, 0.0, abs(length(p-c)-rr)) * sin(3.14159*ph)); }
    float life = 1.0 - smoothstep(0.7,1.0,t);
    a = max(max(stain*0.34, ringE*0.5), max(v*0.7, bub)) * life;
    rgb = mix(uColB*0.6, uColA, max(ringE, bub)); rgb = mix(rgb, uColB*0.22, v*0.8);
  } else if(uKind < 14.5){
    // necrotic: black veins creep out from the wound, ash falls
    float r = length(p); float ang = atan(p.y,p.x);
    float reach = smoothstep(0.0, 0.6, t) * 0.95 + 0.001;
    float veins = 0.0;
    for(int i=0;i<6;i++){ float fi=float(i); float a0 = fi*1.047 + uSeed*6.0 + hash21(vec2(fi,uSeed))*0.5;
      float wob = a0 + 0.35*sin(r*7.0 + fi*2.0 + uSeed) + 0.15*sin(r*17.0 + fi);
      float da = abs(atan(sin(ang-wob), cos(ang-wob)));
      float w = 0.05*(1.0 - r/reach);
      veins = max(veins, smoothstep(max(w,0.0)+0.006, 0.0, da*r) * step(r, reach) * step(0.0, w)); }
    float core = smoothstep(0.3, 0.0, r) * (1.0 - smoothstep(0.0,0.35,t));
    float ash = 0.0;
    for(int i=0;i<10;i++){ float fi=float(i); float ph = fract(hash21(vec2(fi,uSeed)) + t*0.8);
      vec2 c = vec2((hash21(vec2(uSeed,fi))-0.5)*1.5 + 0.08*sin(ph*9.0+fi), 0.6 - ph*1.5);
      ash = max(ash, smoothstep(0.03,0.0,length((p-c)*vec2(1.0,0.6))) * sin(3.14159*ph)); }
    float life = 1.0 - smoothstep(0.72,1.0,t);
    a = max(max(veins*0.95, core*0.8), ash*0.7) * life;
    rgb = mix(vec3(0.035,0.025,0.045), uColA, max(core*0.7, ash*0.8));
  } else if(uKind < 15.5){
    // radiant: light breaks through. Long rays, a white core, a shaft from above
    float r = length(p); float ang = atan(p.y,p.x);
    float open = smoothstep(0.0,0.15,t), close = 1.0 - smoothstep(0.45,1.0,t);
    float rays = pow(abs(sin(ang*6.0 + uSeed*9.0 + t*0.6)), 22.0) + 0.6*pow(abs(sin(ang*11.0 - uSeed*4.0 - t*0.9)), 34.0);
    float rayA = rays * smoothstep(open, 0.08, r) * open * close;
    float core = smoothstep(0.42*open + 0.02, 0.0, r) * close;
    float shaft = smoothstep(0.16, 0.0, abs(p.x)) * step(0.0, p.y) * smoothstep(1.0, 0.1, p.y) * open * close * 0.55;
    float halo = smoothstep(0.06, 0.0, abs(r - mix(0.2,0.9,t))) * (1.0-t) * 0.6;
    a = max(max(rayA, core), max(shaft, halo)); rgb = mix(uColB, uColA, max(core, rayA*0.7));
  } else if(uKind < 16.5){
    // cold: sharp crystals shoot out and hang, a breath of mist
    float r = length(p); float ang = atan(p.y,p.x);
    float grow = 1.0 - pow(1.0 - smoothstep(0.0,0.4,t), 3.0);
    float cry = 0.0;
    for(int i=0;i<7;i++){ float fi=float(i);
      float a0 = fi*0.898 + uSeed*6.283 + (hash21(vec2(fi,uSeed))-0.5)*0.5;
      float len = (0.45 + 0.5*hash21(vec2(uSeed,fi))) * grow + 0.001;
      vec2 dir = vec2(cos(a0), sin(a0)); vec2 nrm = vec2(-dir.y, dir.x);
      float along = dot(p, dir); float side = dot(p, nrm);
      float w = 0.075 * (1.0 - along/len);
      float shard = step(0.0, along) * step(along, len) * smoothstep(w, w-0.012, abs(side));
      cry = max(cry, shard * (0.62 + 0.38*step(0.0, side))); }
    float mist = fbm(p*2.2 + vec2(0.0, -t*0.8) + uSeed) * smoothstep(1.0, 0.2, r) * smoothstep(0.0,0.3,t) * 0.3;
    float glint = pow(max(0.0, sin(ang*7.0 + uSeed*3.0)), 30.0) * smoothstep(0.9,0.2,r) * (1.0 - smoothstep(0.0,0.25,t));
    float life = 1.0 - smoothstep(0.7,1.0,t);
    a = max(max(cry*0.92, mist), glint) * life; rgb = mix(uColB, uColA, max(step(0.8, cry), glint)); rgb = mix(rgb, vec3(1.0), glint*0.5);
  } else if(uKind < 17.5){
    // torn paper: scraps thrown up from where the figure stood, turning as they fall
    float m = 0.0; float shade = 0.0;
    for(int i=0;i<16;i++){ float fi=float(i);
      float a0 = hash21(vec2(fi,uSeed))*6.283; float sp = 0.35 + hash21(vec2(uSeed,fi))*0.75;
      vec2 c = vec2(cos(a0)*sp*t*0.95, sin(a0)*sp*t*0.6 + 0.55*t - 1.35*t*t);
      float rot = uSeed + fi*1.7 + t*(4.0 + 7.0*hash21(vec2(fi+2.0,uSeed)));
      vec2 d = p - c; d = vec2(d.x*cos(rot) - d.y*sin(rot), d.x*sin(rot) + d.y*cos(rot));
      float flip = abs(cos(t*9.0 + fi*2.3));                      // a scrap turning shows its edge
      vec2 sz = vec2(0.05 + 0.05*hash21(vec2(fi+5.0,uSeed)), (0.03 + 0.04*hash21(vec2(fi+8.0,uSeed))) * (0.25 + 0.75*flip));
      float tri = step(abs(d.x), sz.x) * step(abs(d.y) + d.x*0.35, sz.y);
      if(tri > m){ m = tri; shade = 0.72 + 0.28*flip; } }
    a = m * (1.0 - smoothstep(0.72, 1.0, t)); rgb = mix(uColB, uColA, shade);
  } else if(uKind < 18.5){
    // the swing: a crescent of light sweeping over and down, for a figure that has no attack picture
    float r = length(p); float q = -atan(p.y, p.x);                 // clockwise from the right
    float lead = mix(-2.3, 1.0, smoothstep(0.0, 0.5, t));
    float tail = mix(-2.3, 1.0, smoothstep(0.18, 0.95, t));
    float along = clamp((lead - q) / 1.6, 0.0, 1.0);                 // 0 at the leading edge, 1 far behind it
    float inner = mix(0.56, 0.86, along);                            // the crescent thins toward its tail
    float band = smoothstep(0.93, 0.88, r) * smoothstep(inner, inner + 0.05, r);
    a = band * step(tail, q) * step(q, lead) * (1.0 - smoothstep(0.75, 1.0, t));
    rgb = mix(uColB, uColA, 1.0 - along);
  } else {
    a = 0.0;
  }
  a = clamp(a, 0.0, 1.0);
  gl_FragColor = vec4(rgb*a, a);
}`;

export const MOTE_VERT = /* glsl */ `
attribute float aSize; attribute float aPhase; attribute vec3 aCol;
uniform float uTime, uPx;
varying float vA; varying vec3 vCol;
void main(){
  vCol = aCol;
  vA = 0.35 + 0.65*abs(sin(uTime*1.3 + aPhase*6.283));
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPx;
}`;
export const MOTE_FRAG = /* glsl */ `
precision highp float;
varying float vA; varying vec3 vCol;
void main(){ vec2 p = gl_PointCoord*2.0-1.0; float d = dot(p,p); float a = smoothstep(1.0, 0.0, d) * vA; gl_FragColor = vec4(vCol*a, a); }`;
