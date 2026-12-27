/* 2027 Spectral Architectural Twilight Skyline & Monotonic Stack WebGL 2 Worker (Chapter 11).
   Pure WebGL 2 cutting-edge optical pipeline inside dedicated OffscreenCanvas worker:
   - Multi-volume hollow-form analytic AABB ray tracing inside glass towers & monotonic-stack
     crystal slabs (exterior shell + hollow interior cavity + 3D parallax office interiors).
   - 5-band stratified Cauchy optical dispersion with explicit 2-bounce internal reflection,
     critical-angle Total Internal Reflection (TIR), Beer-Lambert absorbance, and CIE 1931 XYZ
     to linear sRGB reconstruction.
   - Real planar mirror avenue reflections + multi-band spectral water-ripple caustics.
   - Volumetric participating-media sightline shafts with Henyey-Greenstein phase scattering.
   - WebGL 2 Transform-Feedback GPGPU curl-noise atmospheric motes (768 particles).
   - Ping-pong temporal accumulation with 3x3 YCoCg variance neighborhood clipping + Kawase HDR bloom. */
"use strict";

importScripts("./spectral-lib.js?v=111838c35d", "./stage-lib.js?v=783ebb9b8e");

(() => {
  const { SPECTRAL_CORE_GLSL, MULTI_VOLUME_GLSL, FULL_VS, createTFParticles } = self.TiraSpectral;
  const {
    clamp, sub, norm, matMul, perspective, ortho, lookAt, invert4,
    createTarget, createShadowTarget, Instances, createBuffer, createVertexArray, createStage,
  } = self.TiraStage;

  function buildBox() {
    const b = 0.035, o = 0.5, in_ = 0.5 - b, y1 = 1 - b, bn = 0.70710678;
    const v = [], idx = [];
    const quad = (p0, p1, p2, p3, n) => {
      const k = v.length / 6;
      for (const p of [p0, p1, p2, p3]) v.push(p[0], p[1], p[2], n[0], n[1], n[2]);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    quad([-in_, 1, -in_], [-in_, 1, in_], [in_, 1, in_], [in_, 1, -in_], [0, 1, 0]);
    quad([-in_, 1, in_], [-o, y1, o], [o, y1, o], [in_, 1, in_], [0, bn, bn]);
    quad([in_, 1, -in_], [o, y1, -o], [-o, y1, -o], [-in_, 1, -in_], [0, bn, -bn]);
    quad([in_, 1, in_], [o, y1, o], [o, y1, -o], [in_, 1, -in_], [bn, bn, 0]);
    quad([-in_, 1, -in_], [-o, y1, -o], [-o, y1, o], [-in_, 1, in_], [-bn, bn, 0]);
    quad([-o, y1, o], [-o, 0, o], [o, 0, o], [o, y1, o], [0, 0, 1]);
    quad([o, y1, -o], [o, 0, -o], [-o, 0, -o], [-o, y1, -o], [0, 0, -1]);
    quad([o, y1, o], [o, 0, o], [o, 0, -o], [o, y1, -o], [1, 0, 0]);
    quad([-o, y1, -o], [-o, 0, -o], [-o, 0, o], [-o, y1, o], [-1, 0, 0]);
    return { vtx: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  /* ---------------------------------------------------------------- shaders */
  const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;
  const LIB = `
${SPECTRAL_CORE_GLSL}
${MULTI_VOLUME_GLSL}
float sat(float x) { return clamp(x, 0., 1.); }
float hash21(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 41.3); return fract(p.x * p.y); }
uniform sampler2DShadow uShadow;
uniform mat4 uVP, uLightVP;
uniform vec3 uSunDir, uSunCol, uSkyCol, uEye, uEdgeCol, uCurCol, uOkCol, uGoldCol;
uniform float uDark, uTime, uMirror, uFrame;

vec3 envSky(vec3 d) {
  vec3 u = normalize(d);
  vec3 top = uDark > .5 ? vec3(.025, .045, .13) : vec3(.58, .72, .94);
  vec3 hor = uDark > .5 ? vec3(.14, .21, .38) : vec3(.94, .96, 1.0);
  vec3 grd = uDark > .5 ? vec3(.018, .026, .055) : vec3(.62, .66, .74);
  vec3 c = u.y >= 0. ? mix(hor, top, pow(u.y, .55)) : mix(hor * .55, grd, pow(-u.y, .5));
  float sun = pow(max(dot(u, normalize(uSunDir)), 0.), 42.);
  float studioStrip = smoothstep(.78, .98, abs(dot(u, normalize(vec3(.55, .72, .42)))));
  float cityRim = exp(-abs(u.y) * 9.0) * (.5 + .5 * sin(atan(u.z, u.x) * 6.0));
  c += uSunCol * sun * 1.45 + vec3(.85, .94, 1.15) * studioStrip * (uDark > .5 ? .55 : .42);
  c += mix(uCurCol, uGoldCol, .45) * cityRim * (uDark > .5 ? .28 : .08);
  return c;
}

float sampleShadow(vec3 wp, vec3 n) {
  if (uMirror > .5) return 1.;
  vec4 lp = uLightVP * vec4(wp + n * .02, 1.);
  vec3 sc = lp.xyz / lp.w * .5 + .5;
  if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
  float sum = 0., rad = 2.0 / 1024.;
  for (int i = 0; i < 9; i++) {
    float r = sqrt((float(i) + .5) / 9.), th = float(i) * 2.3999632;
    sum += texture(uShadow, vec3(sc.xy + vec2(cos(th), sin(th)) * r * rad, sc.z - .0016));
  }
  return sum / 9.;
}
`;

  const SH_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 aI0;
layout(location=3) in vec4 aI1;
uniform mat4 uLightVP;
void main() {
  vec3 wp = vec3(aPos.x * aI0.w + aI0.x, aPos.y * aI1.x + aI0.y, aPos.z * aI1.y + aI0.z);
  gl_Position = uLightVP * vec4(wp, 1.);
}`;
  const SH_FS = `${HEAD}void main() {}`;

  // Architectural 3D Glass Towers with Hollow-Volume Parallax Rooms + Spectral Hollow Crystal Stack Slabs
  const BLDG_VS = `${HEAD}${LIB}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aI0; // x, y, z, w
layout(location=3) in vec4 aI1; // h, d, lit (0..1), state (0=normal, 1=cur, 2=hit, 3=stackSlab, 4=beacon)
layout(location=4) in vec4 aI2; // floors, cols, seed, opacity
out vec3 vW, vN, vLoc;
flat out vec4 vMeta, vWin;
flat out vec3 vScale;
void main() {
  vec3 s = vec3(aI0.w, aI1.x, aI1.y);
  vec3 wp = aPos * s + aI0.xyz;
  if (uMirror > .5) wp.y = -wp.y;
  vW = wp;
  vN = normalize(aNrm * (uMirror > .5 ? vec3(1., -1., 1.) : vec3(1.)));
  vLoc = aPos;
  vMeta = vec4(aI1.z, aI1.w, aI0.w, aI1.x);
  vWin = aI2;
  vScale = s;
  gl_Position = uVP * vec4(wp, 1.);
}`;

  const BLDG_FS = `${HEAD}${LIB}
in vec3 vW, vN, vLoc;
flat in vec4 vMeta, vWin;
flat in vec3 vScale;
out vec4 o;

// Multi-volume hollow-form analytic AABB ray tracer with 5-band Cauchy dispersion,
// interior hollow cavity, explicit 2-bounce internal reflection + critical-angle TIR,
// Beer-Lambert absorption, and CIE 1931 XYZ -> linear sRGB reconstruction.
vec3 traceHollowCrystalSlab(vec3 locPos, vec3 Nworld, vec3 Vworld, vec3 scale, vec3 tint, vec3 cauchyABC, float glowBoost) {
  vec3 invS = 1.0 / max(scale, vec3(0.05));
  vec3 Iworld = -Vworld;
  float jitter = specHash(gl_FragCoord.xy, uFrame);
  vec3 sigma = tintToAbsorption(tint, uDark > .5 ? 1.55 : 1.15);
  vec3 outerMin = vec3(-0.5, 0.0, -0.5);
  vec3 outerMax = vec3( 0.5, 1.0,  0.5);
  vec3 innerMin = vec3(-0.30, 0.16, -0.30);
  vec3 innerMax = vec3( 0.30, 0.84,  0.30);

  // The mirror direction is the same for all wavelengths
  vec3 reflCol = envSky(reflect(Iworld, Nworld));
  float cosV = dot(Vworld, Nworld);

  vec3 accXYZ = vec3(0.0);
  const int NBANDS = 5;
  for (int b = 0; b < NBANDS; b++) {
    float lam = stratifiedLambda(b, NBANDS, jitter);
    float nGlass = cauchyIOR(lam, cauchyABC);
    vec3 wXYZ = spectralWeightXYZ(lam, float(NBANDS));

    float F0 = fresnelDielectric(cosV, 1.0, nGlass);

    vec3 T1;
    bool ok1 = refractSnell(Iworld, Nworld, 1.0 / nGlass, T1);
    vec3 transCol = vec3(0.0);
    if (ok1) {
      vec3 roL = locPos + (T1 * invS) * 0.004;
      vec3 rdL = normalize(T1 * invS);
      vec3 nInNear, nInFar, nOutNear, nOutFar;
      vec2 hitIn  = intersectAABB(roL, rdL, innerMin, innerMax, nInNear, nInFar);
      vec2 hitOut = intersectAABB(roL, rdL, outerMin, outerMax, nOutNear, nOutFar);

      float pathGlass = max(hitOut.y, 0.04) * length(rdL * scale);
      vec3 coreEmissive = vec3(0.0);
      if (hitIn.x > 0.0 && hitIn.x < hitIn.y && hitIn.x < hitOut.y) {
        // Hollow interior chamber interface: subtract hollow air path & add inner optical filament glow
        float airLen = (hitIn.y - hitIn.x) * length(rdL * scale);
        pathGlass = max(pathGlass - airLen, 0.02);
        vec3 pCav = roL + rdL * (0.5 * (hitIn.x + hitIn.y));
        float fil = exp(-length(pCav.xz) * 7.5) * (0.65 + 0.35 * sin(uTime * 3.0 + lam * 0.02));
        coreEmissive = tint * (uDark > .5 ? 1.55 : 0.72) * fil * glowBoost;
      }

      // Exit / internal bounce 1 -> bounce 2 against outer AABB shell with explicit TIR test
      vec3 exitNworld = normalize(nOutFar * invS);
      vec3 T2;
      float thru = 1.0;
      vec3 att = beerLambert(sigma, pathGlass);
      if (refractSnell(T1, -exitNworld, nGlass, T2)) {
        float Fex = fresnelDielectric(dot(-T1, exitNworld), nGlass, 1.0);
        // 1 internal reflection bounce contribution
        vec3 Rint = reflect(T1, -exitNworld);
        vec3 b2N0, b2N1;
        vec2 hit2 = intersectAABB(roL + rdL * hitOut.y - normalize(Rint * invS) * 0.004, normalize(Rint * invS), outerMin, outerMax, b2N0, b2N1);
        float len2 = max(hit2.y, 0.05) * length(normalize(Rint * invS) * scale);
        vec3 envEx = envSky(T2);
        vec3 envInt = envSky(reflect(Rint, -normalize(b2N1 * invS)));
        transCol = (envEx * (1.0 - Fex) + envInt * Fex * beerLambert(sigma, len2)) * att + coreEmissive;
      } else {
        // Critical-angle Total Internal Reflection (TIR): vivid internal diamond-amber fire!
        vec3 Rtir = reflect(T1, -exitNworld);
        vec3 b2N0, b2N1;
        vec2 hit2 = intersectAABB(roL + rdL * hitOut.y + normalize(Rtir * invS) * 0.003, normalize(Rtir * invS), outerMin, outerMax, b2N0, b2N1);
        vec3 exitN2 = normalize(b2N1 * invS);
        vec3 T3;
        vec3 dir3 = refractSnell(Rtir, -exitN2, nGlass, T3) ? T3 : reflect(Rtir, -exitN2);
        float len2 = max(hit2.y, 0.05) * length(normalize(Rtir * invS) * scale);
        transCol = envSky(dir3) * 1.48 * beerLambert(sigma, pathGlass + len2) + coreEmissive * 1.35;
      }
      thru = 1.0 - F0;
      vec3 bandCol = reflCol * F0 + transCol * thru;
      // Modulate CIE XYZ weight by perceptual luminance of physical radiance at this wavelength
      float lum = dot(bandCol, vec3(0.2126, 0.7152, 0.0722));
      vec3 satMix = mix(vec3(lum), bandCol, 0.58);
      accXYZ += wXYZ * satMix;
    } else {
      accXYZ += wXYZ * reflCol;
    }
  }
  vec3 c = xyzToLinearRGB(accXYZ);
  // Crisp beveled architectural edge fire
  float edge = smoothstep(.40, .495, max(abs(locPos.x), abs(locPos.z))) + smoothstep(.90, .995, locPos.y);
  c += tint * sat(edge) * (uDark > .5 ? .55 : .22) * glowBoost;
  return c;
}

void main() {
  if (uMirror > .5 && vW.y > 0.) discard;
  vec3 N = normalize(vN), L = normalize(uSunDir), V = normalize(uEye - vW), H = normalize(L + V);
  float lit = vMeta.x, st = vMeta.y, floors = vWin.x, cols = vWin.y, seed = vWin.z, op = vWin.w;
  float sh = sampleShadow(vW, N), nl = sat(dot(N, L)), nh = sat(dot(N, H)), fres = pow(1. - sat(dot(N, V)), 3.2);

  if (st > 3.5) {
    // Rooftop observer crystal beacon (5-band Cauchy diamond hollow prism)
    vec3 bc = traceHollowCrystalSlab(vLoc, N, V, vScale, mix(uCurCol, vec3(.55, .92, 1.0), .4), CAUCHY_DIAMOND, 1.45);
    bc += uCurCol * (uDark > .5 ? 1.15 : 0.45);
    o = vec4(max(bc, 0.), op);
    return;
  }
  if (st > 2.5) {
    // 3D Monotonic Stack Pyramid Slab: multi-volume hollow optical amber crystal
    vec3 slabTint = mix(uGoldCol, vec3(1.0, .86, .46), .28);
    vec3 c = traceHollowCrystalSlab(vLoc, N, V, vScale, slabTint, CAUCHY_CRYSTAL, 1.25);
    c += slabTint * (.18 + .25 * nl * sh) + vec3(.85) * pow(nh, 64.) * .55;
    o = vec4(max(c, 0.), op);
    return;
  }

  // Architectural glass-curtain skyscraper facade with parallax hollow-room AABB ray tracing
  vec3 wall = uDark > .5 ? vec3(.062, .092, .155) : vec3(.80, .84, .90);
  if (st > .5 && st < 1.5) wall = mix(wall, uCurCol, uDark > .5 ? .26 : .18);
  else if (st > 1.5) wall = mix(wall, uOkCol, uDark > .5 ? .28 : .20);

  float ao = mix(.58, 1., smoothstep(0., .24, vLoc.y));
  vec3 col = wall * (uDark > .5 ? (.30 + .72 * nl * sh) : (.60 + .44 * nl * sh)) * ao;
  vec3 rSky = envSky(reflect(-V, N));
  col += rSky * fres * (uDark > .5 ? .34 : .22) + vec3(pow(nh, 52.) * .26 * sh);

  float sideFace = step(.4, abs(N.z) + abs(N.x)) * (1. - step(.4, abs(N.y)));
  if (sideFace > .5 && floors > .5) {
    float uCoord = abs(N.z) > .5 ? (vLoc.x + .5) : (vLoc.z + .5);
    float fCol = abs(N.z) > .5 ? cols : max(1., floor(cols * .7));
    float cx = fract(uCoord * fCol), cy = fract(vLoc.y * floors);
    float wMask = step(.15, cx) * step(cx, .85) * step(.16, cy) * step(cy, .82) * step(.04, vLoc.y) * step(vLoc.y, .94);
    if (wMask > .5) {
      vec2 cellId = vec2(floor(uCoord * fCol) + seed * 19., floor(vLoc.y * floors) + seed * 7.);
      float rnd = hash21(cellId);
      // Analytic parallax interior room box ray intersection (depth = 0.65)
      vec3 T_x = abs(N.z) > .5 ? vec3(sign(N.z), 0., 0.) : vec3(0., 0., -sign(N.x));
      vec3 T_y = vec3(0., 1., 0.);
      vec3 rdRoom = normalize(vec3(dot(-V, T_x), dot(-V, T_y), -abs(dot(-V, N)) * 0.72));
      vec3 roRoom = vec3((cx - .15) / .70, (cy - .16) / .66, 0.001);
      vec3 rn0, rn1;
      vec2 rHit = intersectAABB(roRoom, rdRoom, vec3(0., 0., -0.68), vec3(1., 1., 0.0), rn0, rn1);
      vec3 hitP = roRoom + rdRoom * max(rHit.y, 0.02);
      float ceilingLight = smoothstep(0.68, 0.96, hitP.y) * smoothstep(-0.55, -0.15, hitP.z);
      float floorShade = mix(0.55, 1.05, hitP.y);
      float depthAtt = exp(hitP.z * 0.95);

      // Glass window pane Fresnel + subtle Cauchy dispersion reflection
      float paneF = fresnelDielectric(dot(V, N), 1.0, 1.52);
      vec3 darkPane = (uDark > .5 ? vec3(.025, .048, .095) : vec3(.30, .38, .50)) * depthAtt + rSky * paneF * (uDark > .5 ? .58 : .42);
      vec3 warmBase = mix(vec3(1.18, .72, .22), vec3(1.48, 1.08, .56), rnd);
      vec3 warmRoom = warmBase * (0.65 * floorShade + 0.95 * ceilingLight) * depthAtt;
      float litWin = lit * (.74 + .26 * step(.10, rnd));
      col = mix(darkPane, warmRoom * (uDark > .5 ? 1.52 : 1.02) + rSky * paneF * .25, litWin);
    }
  }

  // Dichroic spectral glass fins on active (cyan) or blocking (emerald) skyscrapers
  float edgeRim = smoothstep(.42, .495, max(abs(vLoc.x), abs(vLoc.z))) + smoothstep(.93, .995, vLoc.y);
  if (st > .5) {
    float lam = 430.0 + fract(vLoc.y * 1.4 + dot(N, V) * 0.6) * 240.0;
    vec3 specEdge = xyzToLinearRGB(cie1931XYZ(lam)) * .65;
    vec3 accent = (st < 1.5) ? uCurCol : uOkCol;
    col += mix(accent, specEdge, 0.30) * sat(edgeRim) * (uDark > .5 ? 1.55 : .78);
  }
  o = vec4(max(col, 0.), op);
}`;

  // Atmospheric twilight / sunlit architectural sky backdrop with subtle horizon scattering
  const SKY_FS = `${HEAD}
uniform vec3 uEdgeCol;
uniform float uDark;
in vec2 vUV;
out vec4 o;
void main() {
  vec3 top = uDark > .5 ? vec3(.014, .022, .058) : vec3(.83, .89, .97);
  vec3 hor = uDark > .5 ? vec3(.062, .088, .168) : vec3(.96, .97, .99);
  vec3 c = mix(hor, top, smoothstep(.20, .94, vUV.y));
  // Subtle spectral twilight glow band near skyline horizon
  float band = exp(-pow((vUV.y - .34) * 5.2, 2.));
  c += (uDark > .5 ? vec3(.055, .075, .145) : vec3(.04, .03, .01)) * band;
  vec2 rim = min(vUV, 1. - vUV) * vec2(16., 10.);
  float inside = smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  o = vec4(mix(uEdgeCol, c, inside), 1.);
}`;

  // Reflective wet granite boulevard with planar mirror reflection + multi-band spectral caustics
  const AVE_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
uniform mat4 uVP;
out vec3 vW;
void main() {
  vW = vec3(aQuad.x * 16., 0., aQuad.y * 8.);
  gl_Position = uVP * vec4(vW, 1.);
}`;
  const AVE_FS = `${HEAD}${LIB}
uniform sampler2D uRefl;
uniform vec2 uSize; uniform float uFine;
uniform vec3 uStackPos;
uniform vec3 uCurPos;
in vec3 vW;
out vec4 o;

// Analytic wet-puddle / glass-tower multi-band Cauchy caustic shimmer pooled tightly under crystal stack & active tower
vec3 spectralBoulevardCaustic(vec2 xz) {
  vec3 xyz = vec3(0.0);
  float dStack = length(xz - uStackPos.xz);
  float dCur   = length(xz - uCurPos.xz);
  float env = exp(-dStack * 1.15) * 0.95 + exp(-dCur * 1.10) * 0.55;
  if (env < 0.025) return vec3(0.0);
  const int NB = 5;
  for (int i = 0; i < NB; i++) {
    float lam = stratifiedLambda(i, NB, 0.5);
    float n = cauchyIOR(lam, CAUCHY_CRYSTAL);
    float disp = (n - 1.66) * 2.2;
    vec2 p = xz * vec2(2.6, 3.8) + vec2(disp * 0.55, disp * 0.38);
    float w1 = sin(p.x * 2.1 + uTime * 1.15 + cos(p.y * 1.7 - uTime * 0.85));
    float w2 = cos(p.y * 2.6 - uTime * 0.95 + sin(p.x * 1.9 + uTime * 0.72));
    float focus = pow(max(0.0, 1.0 - abs(w1 + w2) * 0.60), 6.5);
    xyz += spectralWeightXYZ(lam, float(NB)) * focus;
  }
  return xyzToLinearRGB(xyz) * env * (uDark > .5 ? 0.34 : 0.14);
}

void main() {
  vec3 N = vec3(0., 1., 0.), V = normalize(uEye - vW);
  float sh = sampleShadow(vW, N), nl = sat(dot(N, normalize(uSunDir)));
  vec2 scr = gl_FragCoord.xy / uSize;
  float rip = sin(vW.z * 26. + uTime * 1.2) * cos(vW.x * 6.5 - uTime * .75);
  vec2 rUV = scr + vec2(rip * .0016, abs(rip) * .0006);
  // Subtle chromatic dispersion in wet mirror reflection
  vec3 refl = vec3(
    texture(uRefl, clamp(rUV + vec2(.0009, 0.), .002, .998)).r,
    texture(uRefl, clamp(rUV, .002, .998)).g,
    texture(uRefl, clamp(rUV - vec2(.0009, 0.), .002, .998)).b
  );
  vec3 base = uDark > .5 ? vec3(.018, .026, .048) : vec3(.84, .87, .91);
  float lane = exp(-pow((vW.z - .72) * 18., 2.)) * .28;
  vec3 col = base * (.52 + .48 * nl * sh) + (uDark > .5 ? vec3(.14, .18, .32) : vec3(-.06)) * lane;
  float fres = mix(.20, .66, pow(1. - sat(dot(N, V)), 2.6));
  col = mix(col, refl, fres * (uDark > .5 ? .76 : .32));
  col += spectralBoulevardCaustic(vW.xz) * (.35 + .65 * sh);

  vec2 rim = min(scr, 1. - scr) * uSize / (40. * uFine);
  float inside = smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  float rad = 1. - smoothstep(4.2, 11.5, length(vW.xz * vec2(.65, 1.3)));
  col = mix(uEdgeCol, col, inside * rad);
  o = vec4(max(col, 0.), 1.);
}`;

  // Volumetric Participating-Media Laser Sightlines & Stack Envelope with Henyey-Greenstein Scattering
  const RAY_VS = `${HEAD}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aA; // x0, y0, z0, halfW
layout(location=2) in vec4 aB; // x1, y1, z1, flareEnd
layout(location=3) in vec4 aC; // r, g, b, alpha
uniform mat4 uVP;
uniform vec3 uEye;
out vec2 vUV;
out vec3 vW, vDir;
flat out vec4 vCol;
flat out float vFlare;
void main() {
  vec3 p = mix(aA.xyz, aB.xyz, aQuad.x);
  vec3 tang = normalize(aB.xyz - aA.xyz + vec3(1e-5, 0., 0.));
  vec3 side = normalize(cross(tang, normalize(uEye - p)));
  vec3 wp = p + side * (aQuad.y * aA.w * 1.45);
  vUV = vec2(aQuad.x, aQuad.y);
  vW = wp;
  vDir = tang;
  vCol = aC; vFlare = aB.w;
  gl_Position = uVP * vec4(wp, 1.);
}`;
  const RAY_FS = `${HEAD}
${SPECTRAL_CORE_GLSL}
uniform vec3 uEye;
uniform float uTime, uDark;
in vec2 vUV;
in vec3 vW, vDir;
flat in vec4 vCol;
flat in float vFlare;
out vec4 o;
void main() {
  float ay = abs(vUV.y);
  float core = exp(-ay * 5.8);
  float shaft = exp(-ay * 1.65) * .48;
  // Henyey-Greenstein forward scattering + optical depth mist modulation
  vec3 V = normalize(uEye - vW);
  float hg = 0.65 + 2.2 * hgPhase(dot(-V, normalize(vDir)), 0.45);
  float mist = 0.78 + 0.22 * sin(vUV.x * 16.0 - uTime * 5.2) * cos(vUV.y * 5.0 + uTime * 2.1);
  float hitFlare = vFlare > .5 ? exp(-pow((1. - vUV.x) * 14., 2.)) * 1.65 : 0.;
  float a = clamp((core + shaft * mist + hitFlare) * vCol.a, 0., 1.);
  if (a < .005) discard;
  // Subtle spectral dispersion prism fringes on beam edges
  float edgeLam = 435.0 + clamp(vUV.y * 0.5 + 0.5, 0.0, 1.0) * 255.0;
  vec3 edgeSpec = xyzToLinearRGB(cie1931XYZ(edgeLam));
  vec3 tint = mix(vCol.rgb, edgeSpec, smoothstep(0.28, 0.92, ay) * 0.42);
  vec3 c = uDark > .5
    ? tint * 1.85 * hg * mist + vec3(core * .58 + hitFlare * .92)
    : mix(tint * .62, vec3(.06, .34, .88), .40) * (.92 + .14 * mist);
  o = vec4(c * a, a);
}`;

  /* ---------------------------------------------------------------- state */
  const HOME = { yaw: -0.14, pitch: 0.25, dist: 11.4 };
  let dark = true, edgeCol = [0.04, 0.06, 0.10], curCol = [0.22, 0.62, 1.0], okCol = [0.16, 0.82, 0.48], goldCol = [0.96, 0.68, 0.16];
  let scene = { H: [3, 5, 2, 4, 1, 4, 6], stack: [], result: [], cur: null, target: null, end: false, top: 7, few: true };
  let inStack = new Set(), curH = [], curLit = [], cam = { ...HOME }, goal = { ...HOME };

  // Built from the state above, and only when it changes
  let settled = false, houses = null, rays = null, curWorld = [0, 1.5, 0], pulls = [];
  let mesh = null, sparks = null, shadow = null, shadowOld = true, frameId = 0;
  const PULL = { speed: 0.72, spread: 2.2, height: 2.6 };
  const proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16), invVP = new Float32Array(16);

  const stage = createStage({
    name: "skyline", w: 860, h: 372,
    look: { levels: 4, knee: "1.8", exposure: "1.06", shoulder: [".22", ".85"], rim: "32.", clean: "all", dither: false },
    programs: { shadow: [SH_VS, SH_FS], bldg: [BLDG_VS, BLDG_FS], sky: [FULL_VS, SKY_FS], ave: [AVE_VS, AVE_FS], ray: [RAY_VS, RAY_FS] },
    setup, frame,
    targets: (W, H) => ({ main: createTarget(stage.gl, stage.hdr, W, H, { depth: true }), refl: createTarget(stage.gl, stage.hdr, W >> 1, H >> 1, { depth: true }) }),
    on: {
      tint(m) {
        dark = !!m.dark;
        if (m.edge) edgeCol = m.edge;
        if (m.cur) curCol = m.cur;
        if (m.ok) okCol = m.ok;
        if (m.gold) goldCol = m.gold;
        paint();
        stage.post.forget();
        stage.wake();
      },
      scene(m) {
        scene = { ...m.scene };
        inStack = new Set(scene.stack || []);
        settled = false;
        if (m.instant) { curH = scene.H.slice(); curLit = scene.H.map((_, j) => (inStack.has(j) ? 1 : 0)); stage.post.forget(); }
        stage.wake();
      },
      turn(m) {
        goal.yaw = clamp(goal.yaw + m.by[0], -0.75, 0.75);
        goal.pitch = clamp(goal.pitch + m.by[1], 0.08, 0.78);
        stage.wake();
      },
      home() { goal = { ...HOME }; stage.wake(); },
      probe(m) { self.postMessage({ type: "probed", hit: rayAt(m.at[0], m.at[1]), tag: m.tag }); },
    },
  });

  function setup(gl) {
    const box = buildBox(), vertices = createBuffer(gl, box.vtx), indices = createBuffer(gl, box.idx, gl.ELEMENT_ARRAY_BUFFER);
    houses = new Instances(gl, 12);
    rays = new Instances(gl, 12);
    mesh = {
      house: createVertexArray(gl, [[vertices, [3, 3]], [houses, [4, 4, 4]]], indices), houseCount: box.idx.length,
      avenue: createVertexArray(gl, [[createBuffer(gl, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), [2]]]),
      ray: createVertexArray(gl, [[createBuffer(gl, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1])), [2]], [rays, [4, 4, 4]]]),
    };
    shadow = createShadowTarget(gl, 1024);
    sparks = createTFParticles(gl, 768, [-5.0, 0.15, -1.8], [4.6, 4.2, 1.8]);
    const { ave } = stage.programs;
    gl.useProgram(ave.p);
    gl.uniform1i(ave.u.uRefl, 1);      // uShadow has the texture unit 0
    paint();
  }

  /* The light and the colours of the theme. */
  function paint() {
    const sunDir = norm(dark ? [-0.45, 0.78, 0.52] : [-0.42, 0.85, 0.48]);
    stage.share({
      uDark: dark ? 1 : 0, uSunDir: sunDir, uSunCol: dark ? [1.75, 1.62, 1.50] : [2.15, 2.08, 1.98], uSkyCol: dark ? [0.22, 0.36, 0.68] : [0.74, 0.82, 0.94],
      uLightVP: matMul(ortho(-6.6, 6.6, -4.5, 4.5, 2.0, 26.0), lookAt([sunDir[0] * 12, sunDir[1] * 12, sunDir[2] * 12], [0, 1.2, 0], [0, 1, 0]).m),
      uEdgeCol: edgeCol, uCurCol: curCol, uOkCol: okCol, uGoldCol: goldCol,
    });
    settled = false;
    shadowOld = true;
  }

  /* ---------------------------------------------------------------- geometry */
  function geo() {
    const n = scene.H.length, few = scene.few;
    const leftX = -4.2, rightX = 1.95, span = rightX - leftX, pitch = span / n;
    const unitY = 3.25 / (scene.top || 7);
    const sx = 3.45;
    return { n, few, leftX, rightX, pitch, wide: pitch * (few ? 0.72 : 0.80), depth: few ? 0.76 : 0.36, unitY, sx };
  }

  function rayAt(px, py) {
    if (!stage.drawn) return null;
    const nx = (px / stage.w) * 2 - 1, ny = 1 - (py / stage.h) * 2;
    const unp = (z) => {
      const m = invVP;
      const x = m[0] * nx + m[4] * ny + m[8] * z + m[12], y = m[1] * nx + m[5] * ny + m[9] * z + m[13];
      const zz = m[2] * nx + m[6] * ny + m[10] * z + m[14], ww = m[3] * nx + m[7] * ny + m[11] * z + m[15];
      return [x / ww, y / ww, zz / ww];
    };
    const p0 = unp(-1), p1 = unp(1), d = sub(p1, p0);
    if (Math.abs(d[2]) < 1e-5) return null;
    const t = (0 - p0[2]) / d[2];
    if (t < 0) return null;
    const hx = p0[0] + d[0] * t, hy = p0[1] + d[1] * t;
    const G = geo();
    if (hx < G.leftX - 0.1 || hx > G.rightX + 0.1 || hy < -0.2) return null;
    const j = clamp(Math.floor((hx - G.leftX) / G.pitch), 0, G.n - 1);
    const hVal = clamp(Math.round(hy / G.unitY), 1, scene.top || 7);
    return { j, hVal };
  }

  function step(dt) {
    const n = scene.H.length;
    if (curH.length !== n) { curH = scene.H.slice(); curLit = scene.H.map((_, j) => (inStack.has(j) ? 1 : 0)); }
    let moving = false;
    const f = stage.calm ? 1 : 1 - Math.exp(-dt * 12);
    for (let j = 0; j < n; j++) {
      const lit = inStack.has(j) ? 1 : 0, dh = scene.H[j] - curH[j], dl = lit - curLit[j];
      if (Math.abs(dh) > 0.005) { curH[j] += dh * f; moving = true; } else curH[j] = scene.H[j];
      if (Math.abs(dl) > 0.005) { curLit[j] += dl * f; moving = true; } else curLit[j] = lit;
    }
    for (const k of ["yaw", "pitch", "dist"]) {
      const d = goal[k] - cam[k];
      if (Math.abs(d) > 1e-4) { cam[k] += d * f; moving = true; } else cam[k] = goal[k];
    }
    return moving;
  }

  /* The houses, the slabs of the stack, the lines of sight, and what pulls the sparks. */
  function build() {
    const G = geo(), { H, stack, result, cur, target, end, few } = scene;
    const X = (j) => G.leftX + (j + 0.5) * G.pitch;
    houses.clear();
    rays.clear();
    curWorld = [0, 1.5, 0];
    for (let j = 0; j < G.n; j++) {
      const hY = curH[j] * G.unitY;
      const st = j === cur ? 1 : j === target ? 2 : 0;
      houses.push(X(j), 0, 0, G.wide, hY, G.depth, curLit[j], st, Math.max(1, Math.round(H[j])), few ? 3 : 1, (j * 0.37) % 1, 1);
      if (few) houses.push(X(j), hY, 0, G.wide * 0.72, 0.09, G.depth * 0.72, curLit[j], st, 0, 0, 0, 1);
      if (j === cur) {
        curWorld = [X(j), hY + 0.25, 0];
        houses.push(X(j), hY + (few ? 0.14 : 0.08), 0, few ? 0.16 : 0.10, few ? 0.26 : 0.16, few ? 0.16 : 0.10, 1, 4, 0, 0, 0, 1);
      }
    }
    const maxS = stack.length, slabH = few ? 0.34 : Math.min(0.24, 3.0 / Math.max(1, maxS));
    houses.push(G.sx, 0, 0, 1.85, 0.08, 0.95, 0, 0, 0, 0, 0.5, 1);
    stack.forEach((j, q) => {
      const wSlab = 0.42 + (1.28 * H[j]) / (scene.top || 7);
      houses.push(G.sx, 0.10 + q * (slabH + 0.05), 0, wSlab, slabH, 0.68, 1, 3, 0, 0, j * 0.13, 1);
    });
    const stackTopY = 0.18 + maxS * (slabH + 0.05);

    const pushRay = (j, to, strong, alpha) => {
      const y = curH[j] * G.unitY + (few ? 0.22 : 0.10);
      const x0 = X(j) - (few ? 0.08 : 0.03);
      const x1 = to >= 0 ? X(to) + G.wide * 0.52 : G.leftX - 0.55;
      const hw = strong ? (few ? 0.095 : 0.055) : (few ? 0.042 : 0.022);
      rays.push(x0, y, 0.06, hw, x1, y, 0.06, to >= 0 && strong ? 1 : 0, curCol[0], curCol[1], curCol[2], alpha);
    };
    if (end) {
      for (let j = 0; j < G.n; j++) {
        const active = j === cur;
        pushRay(j, result[j] ?? -1, active, active ? 1.0 : cur != null ? 0.14 : few ? 0.52 : 0.38);
      }
    } else if (cur != null && scene.out == null) {
      pushRay(cur, target != null ? target : -1, true, 1.0);
    }
    for (let q = 0; q < stack.length - 1; q++) {
      const a = stack[q], b = stack[q + 1], ya = curH[a] * G.unitY + 0.06, yb = curH[b] * G.unitY + 0.06;
      const xa = X(a), xb = X(b);
      rays.push(xa, ya, -0.46, 0.04, xb, ya, -0.46, 0, goldCol[0], goldCol[1], goldCol[2], 0.55);
      rays.push(xb, ya, -0.46, 0.04, xb, yb, -0.46, 0, goldCol[0], goldCol[1], goldCol[2], 0.55);
    }
    if (houses.send()) shadowOld = true;
    rays.send();

    pulls = [[G.sx, Math.max(0.6, stackTopY * 0.7), 0, 1.1], [curWorld[0], curWorld[1], 0.15, cur != null ? 1.35 : 0.4]];
    if (target != null && target >= 0) pulls.push([X(target), curH[target] * G.unitY * 0.85, 0.15, 0.9]);
  }

  function frame(dt) {
    const { gl, post, time, calm, programs: { shadow: shade, bldg, sky, ave, ray }, targets: { main, refl } } = stage;
    const moving = step(dt);
    let draws = 0;
    frameId++;
    if (moving || !settled) build();
    settled = !moving;      // the frame that arrives at the goal is not moving any more, but its houses are still new

    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const lookTarget = [-0.25, 1.48, 0];
    const eye = [lookTarget[0] + cam.dist * sy * cp, lookTarget[1] + cam.dist * sp, lookTarget[2] + cam.dist * cy * cp];
    const { right, up } = lookAt(eye, lookTarget, [0, 1, 0], view);
    matMul(perspective(32 * Math.PI / 180, stage.w / Math.max(1, stage.h), 0.3, 50, proj), view, vp);
    invert4(vp, invVP);
    const camera = ({ p, u }, mirror) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uVP, false, vp);
      gl.uniform3fv(u.uEye, eye);
      gl.uniform1f(u.uTime, time);
      if (u.uMirror) gl.uniform1f(u.uMirror, mirror);
      if (u.uFrame) gl.uniform1f(u.uFrame, frameId);
    };
    const drawHouses = () => { gl.bindVertexArray(mesh.house); gl.drawElementsInstanced(gl.TRIANGLES, mesh.houseCount, gl.UNSIGNED_SHORT, 0, houses.count); draws++; };

    // The sparks move in the GPU, towards the current house and the stack
    if (!calm) { sparks.step(dt, time, pulls, PULL); draws++; }

    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);

    /* Pass 1: the shadow map, but only when a house or the light is new */
    if (shadowOld) {
      shadowOld = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
      gl.viewport(0, 0, shadow.w, shadow.h);
      gl.cullFace(gl.BACK);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shade.p);
      drawHouses();
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadow.tex);

    /* Pass 2: the houses upside down, for the wet street */
    gl.bindFramebuffer(gl.FRAMEBUFFER, refl.fbo);
    gl.viewport(0, 0, refl.w, refl.h);
    gl.clearColor(edgeCol[0], edgeCol[1], edgeCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.cullFace(gl.FRONT);
    camera(bldg, 1);
    drawHouses();

    /* Pass 3: the scene */
    gl.bindFramebuffer(gl.FRAMEBUFFER, main.fbo);
    gl.viewport(0, 0, main.w, main.h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.useProgram(sky.p);
    gl.bindVertexArray(post.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;

    gl.enable(gl.DEPTH_TEST);
    camera(ave, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, refl.tex);
    gl.uniform2f(ave.u.uSize, main.w, main.h);
    gl.uniform3f(ave.u.uStackPos, geo().sx, 0, 0);
    gl.uniform3fv(ave.u.uCurPos, curWorld);
    gl.bindVertexArray(mesh.avenue);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    draws++;

    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    camera(bldg, 0);
    drawHouses();

    // Light without a surface: the lines of sight and the sparks
    gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND);
    if (rays.count) {
      gl.blendFunc(gl.ONE, dark ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      camera(ray, 0);
      gl.bindVertexArray(mesh.ray);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rays.count);
      draws++;
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    sparks.draw(vp, right, up, time, dark, curCol, goldCol, 0.052);
    draws++;
    gl.depthMask(true);

    /* Passes 4 and 5: the temporal filter, then the glow and the tone mapping */
    const picture = post.accumulate(main, !moving ? 0.24 : calm ? 1.0 : 0.62);
    stage.draws = draws + post.present(picture, { glow: dark ? 0.44 : 0.14, threshold: dark ? 0.80 : 1.15, dark });
    return moving;
  }
})();
