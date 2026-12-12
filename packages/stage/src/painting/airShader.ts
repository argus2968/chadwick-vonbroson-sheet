// Whatever is in the air of a place: petals, embers, snow, dust. One flock, drawn as instanced quads.
export const AIR_VERT = /* glsl */ `
attribute vec3 iPos; attribute vec4 iRot; attribute vec3 iFx;
uniform vec2 uPar; uniform float uLightA, uLightB;
varying vec2 vUv; varying float vCell, vAlpha, vBlur, vLight, vKind;
void main(){
  float light = mix(uLightA, uLightB, iFx.z);
  vec2 q = position.xy; q.y *= mix(cos(iRot.y), 0.7 + 0.3*cos(iRot.y), light);       // a solid thing turns over; a light only flickers
  float c = cos(iRot.x), s = sin(iRot.x); q = vec2(q.x*c - q.y*s, q.x*s + q.y*c)*iRot.z;
  vec2 p = iPos.xy + uPar*(iPos.z - 0.35) + q;
  vUv = uv; vCell = iRot.w; vAlpha = iFx.x; vBlur = iFx.y; vKind = iFx.z; vLight = 0.72 + 0.34*abs(cos(iRot.y));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
}`;
export const AIR_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSheetA, uSoftA, uSheetB, uSoftB; uniform vec2 uGridA, uGridB; uniform float uLightA, uLightB;
varying vec2 vUv; varying float vCell, vAlpha, vBlur, vLight, vKind;
vec2 cellUv(float cell, vec2 grid){ float c = mod(cell, grid.x*grid.y); return (vec2(mod(c, grid.x), grid.y - 1.0 - floor(c/grid.x)) + vUv)/grid; }
void main(){
  // two sheets are bound at once: what is in the air of the place you are leaving, and of the place you are coming to
  vec2 ua = cellUv(vCell, uGridA), ub = cellUv(vCell, uGridB);
  vec4 a = mix(texture2D(uSheetA, ua), texture2D(uSoftA, ua), vBlur*mix(1.0, 0.5, uLightA));
  vec4 b = mix(texture2D(uSheetB, ub), texture2D(uSoftB, ub), vBlur*mix(1.0, 0.5, uLightB));
  float al = mix(a.a, b.a, vKind)*vAlpha; if(al < 0.008) discard;
  vec3 ca = mix(a.rgb*vLight, a.rgb*(0.8 + 0.6*vLight), uLightA), cb = mix(b.rgb*vLight, b.rgb*(0.8 + 0.6*vLight), uLightB);
  float light = mix(uLightA, uLightB, vKind);
  gl_FragColor = vec4(mix(ca, cb, vKind)*al, al*(1.0 - light*0.85));      // premultiplied: solid things cover, light adds
}`;
