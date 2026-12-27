/* The renderer of the figures: one WebGL 2 context in a worker for all figures
   of a page. The main thread (viz-gpu.js) sends the shapes of a figure as a
   list of items. This worker moves them with springs, lights them and draws
   them, so an animation does not need the main thread for its frames.

   A frame of a figure:
     1. shadows      R8,      half size     soft, and wider for a token that is higher
     2. light        RGBA16F, quarter size  the light that glowing items give to the floor
     3. the picture  RGBA16F, full size     floor, links, tokens, text, points
     4. bloom        RGBA16F, a chain       only in the dark theme
     5. the output   the drawing buffer, and a copy into the canvas of the figure

   The figures are made of glass, and gpu-looks.js draws it: these steps in another order, with the items and the
   targets of this file. The material in this file is for a figure with data-look="plain".

   All positions are CSS pixels of the figure. Colours are linear. */
"use strict";
importScripts("./spectral-lib.js?v=71ac0b64d2");
const { SPECTRAL_CORE_GLSL: SPEC_GLSL, CLEAN_GLSL: CLEAN, GROW_FS, Ring, Pace, Clock, Program, compiled } = self.TiraSpectral;

/* ----------------------------------------------------------------- shaders */
const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;
const COMMON = `
uniform vec2 uSize;     // the figure in CSS pixels
uniform float uDpr;
uniform vec3 uLight;    // the lamp: x, y in CSS pixels, and its height
uniform float uDark;    // 1: dark theme
uniform float uTime;
float sat(float x) { return clamp(x, 0., 1.); }
vec4 toClip(vec2 p) { vec2 c = p / uSize * 2. - 1.; return vec4(c.x, -c.y, 0., 1.); }
`;
const SHAPE_SDF = `
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float sdTri(vec2 p, vec2 b, float r) {            // an isosceles triangle with its top at -b.y
  p.x = abs(p.x); p.y += b.y;
  vec2 q = vec2(b.x, 2. * b.y);
  vec2 a = p - q * sat(dot(p, q) / dot(q, q));
  vec2 c = p - q * vec2(sat(p.x / q.x), 1.);
  float s = -sign(q.y);
  vec2 d = min(vec2(dot(a, a), s * (p.x * q.y - p.y * q.x)), vec2(dot(c, c), s * (p.y - q.y)));
  return -sqrt(d.x) * sign(d.y);
}
float sdShape(vec2 p, vec2 b, float r, float kind) {
  if (kind > 1.5) return sdTri(p, b, r);
  if (kind > .5) return length(p) - b.x;
  return sdBox(p, b, min(r, min(b.x, b.y)));
}
`;
const SHAPE_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aRect;    // centre, half size
layout(location=2) in vec4 aShape;   // radius, stroke width, height, glow
layout(location=3) in vec4 aFill;
layout(location=4) in vec4 aStroke;
layout(location=5) in vec4 aMisc;    // kind, opacity, flat, pulse
layout(location=6) in vec4 aMove;    // the way back to its place a moment ago, and the speed (0 to 1)
uniform float uMode;                 // 0: optical crystal, 1: shadow, 2: floor light, 3: spectral XYZ caustics
out vec2 vP; out vec2 vWorld;
flat out vec4 vRect; flat out vec4 vShape; flat out vec4 vFill; flat out vec4 vStroke; flat out vec4 vMisc; flat out vec3 vMove;
void main() {
  float pad = 2. + aShape.y;
  vec2 c = aRect.xy, more = vec2(0.);
  if (uMode > 2.5) {
    // Spectral photon-grid caustic footprint shifted away from overhead lamp
    pad = 22. + 32. * aShape.z + 18. * aShape.w;
    c += normalize(aRect.xy - uLight.xy + vec2(.001, 90.)) * (5. + 18. * aShape.z);
  }
  else if (uMode > 1.5) { pad = 3.2 * (20. + .55 * min(aRect.z, aRect.w) + .1 * max(aRect.z, aRect.w)); more = aMove.xy * .5; }
  else if (uMode > .5) { pad = 10. + 34. * aShape.z; c += normalize(aRect.xy - uLight.xy + vec2(.001, 90.)) * (1.5 + 13. * aShape.z); }
  else c.y -= 2.4 * aShape.z;        // a token that is higher moves up a little
  vP = aQuad * (aRect.zw + pad + abs(more)) + more;
  vWorld = c + vP; vMove = aMove.xyz;
  vRect = aRect; vShape = aShape; vFill = aFill; vStroke = aStroke; vMisc = aMisc;
  gl_Position = toClip(vWorld);
}`;
const SHAPE_FS = `${HEAD}${COMMON}${SPEC_GLSL}${SHAPE_SDF}
uniform sampler2D uBackdrop;
uniform vec2 uBackUV;
in vec2 vP; in vec2 vWorld;
flat in vec4 vRect; flat in vec4 vShape; flat in vec4 vFill; flat in vec4 vStroke; flat in vec4 vMisc; flat in vec3 vMove;
uniform float uMode;
out vec4 o;
float sd(vec2 p) { return sdShape(p, vRect.zw, vShape.x, vMisc.x); }
vec2 sdGrad(vec2 p) {
  vec2 e = vec2(.65, 0.);
  vec2 g = vec2(sd(p + e.xy) - sd(p - e.xy), sd(p + e.yx) - sd(p - e.yx));
  return g / max(length(g), 1e-4);
}
void main() {
  float d = sd(vP), op = vMisc.y, z = vShape.z, glow = vShape.w;
  if (uMode > 2.5) {
    // Pass 2b: Multi-band Spectral Photon-Grid Jacobian Caustics (additive CIE 1931 XYZ)
    if (vMisc.z > .5 || vFill.a < .12) discard;
    float minS = min(vRect.z, vRect.w);
    if (minS < 5.) discard;
    vec2 toL = normalize(uLight.xy - vRect.xy + vec2(.001, -90.));
    vec2 away = -toL;
    float bevel = clamp(minS * .45, 3., 12.);
    float chromaS = max(max(vFill.r, vFill.g), vFill.b) - min(min(vFill.r, vFill.g), vFill.b);
    float act = clamp(glow * 1.15 + smoothstep(.14, .45, chromaS) * .55, 0., 1.);
    if (act < .06) discard;
    vec3 tint = chromaS > .06 ? normalize(vFill.rgb + .08) : (vStroke.a > .2 ? normalize(vStroke.rgb + .15) : vec3(.82, .90, 1.));
    float energy = act * (.55 + .45 * z) * op * smoothstep(3., 9., minS);
    float jitter = specHash(gl_FragCoord.xy, floor(uTime * 30.));
    vec3 xyz = vec3(0.);
    // Trace 5 stratified Cauchy wavelengths [395..705 nm] and accumulate CIE 1931 XYZ
    for (int i = 0; i < 5; i++) {
      float lam = stratifiedLambda(i, 5, jitter);
      float ior = cauchyIOR(lam, CAUCHY_CRYSTAL);
      // Dispersion shifts focal crescent outward proportionally to (n(λ) - 1)
      float dispShift = (ior - 1.56) * (11. + 14. * z);
      vec2 q = vP - away * (dispShift + 2.8 * z);
      float dq = sd(q);
      vec2 g = sdGrad(q);
      // Curved bevel acts as a cylindrical converging lens concentrating light along the opposite rim
      float rimFocus = exp(-pow((dq + bevel * .28) / (4.0 + 2.8 * z), 2.));
      float dirAlign = smoothstep(-.10, .95, dot(g, away));
      // Jacobian area concentration factor (1 / |det J|) peaks at the focal caustic crescent
      float curv = 1. / max(minS * .075 + abs(dq) * .14, .32);
      float caustic = rimFocus * (.26 + 1.15 * dirAlign) * clamp(curv, .4, 1.9);
      // Subtle internal lens hotspot near center
      float coreFocus = exp(-pow(length(q - away * (minS * .22)) / max(minS * .52, 7.), 2.)) * .32;
      float bandI = (caustic + coreFocus) * energy;
      xyz += spectralWeightXYZ(lam, 5.) * bandI;
    }
    vec3 rgb = xyzToLinearRGB(xyz);
    // Modulate weakly by Beer-Lambert glass tint so chromatic fringes remain vivid and ordered
    rgb *= mix(vec3(1.), tint * 1.15, .45);
    float fade = smoothstep(24. + 22. * z, 0., max(d, 0.));
    o = vec4(rgb * fade * (uDark > .5 ? .34 : .20), 0.);
    return;
  }
  if (uMode > 1.5) {                                        // the light that this token gives to the floor
    float t = vMove.z > 0. ? sat(dot(vP, vMove.xy) / max(dot(vMove.xy, vMove.xy), 1e-3)) : 0.;   // a flying token leaves a trail
    if (glow + vMove.z < .003) discard;
    d = sd(vP - vMove.xy * t);
    float reach = 20. + .55 * min(vRect.z, vRect.w) + .1 * max(vRect.z, vRect.w);   // the thickness counts, not the length
    // The light has the more colourful one of the two colours: a white border gives no white light.
    vec2 k = vec2(max(max(vFill.r, vFill.g), vFill.b) - min(min(vFill.r, vFill.g), vFill.b), max(max(vStroke.r, vStroke.g), vStroke.b) - min(min(vStroke.r, vStroke.g), vStroke.b)) * vec2(vFill.a, vStroke.a);
    vec3 c = k.x > k.y * .8 ? vFill.rgb : vStroke.rgb;
    float sharp = mix(reach, 7., vMove.z * step(.001, t));                          // the trail is narrow
    float light = max(glow, vMove.z * .5) * pow(1. - t, 1.4);
    o = vec4(c * light * op * exp(-max(d, 0.) / sharp) * smoothstep(3.2 * reach, 0., d), 0.);
    return;
  }
  if (uMode > .5) {                                         // the shadow: sharp where the token is near the floor
    if (vMisc.z > .5) discard;
    float soft = 2.5 + 26. * z;
    float wide = 1. - smoothstep(-soft, soft, d), near = 1. - smoothstep(-2., 6. + 8. * z, d);
    o = vec4(op * max(.62 * wide, .5 * near * (1. - z)) * max(vFill.a, .35));
    return;
  }
  float px = 1. / uDpr, sw = vShape.y;
  float cover = sat(.5 - (d - sw * .5) / px);
  if (cover <= 0.) discard;
  float ring = sw > 0. ? sat(.5 + (d + sw * .5) / px) * vStroke.a : 0.;
  vec3 fill = vFill.rgb, line = vStroke.rgb;
  float a = vFill.a;
  if (vMisc.z < .5) {
    // 2027 Physical Optical Glass & Crystal Token:
    // Multi-interface Cauchy spectral refraction + explicit internal bounce & TIR + Beer-Lambert absorbance
    float minS = min(vRect.z, vRect.w);
    float bevel = clamp(minS * .46, 2.5, 11.);
    float t = sat(-d / bevel);
    vec2 g = sdGrad(vP);
    float edge = 1. - t;
    float edge2 = edge * edge;
    vec3 N = normalize(vec3(g * edge2 * 1.08, sqrt(max(1. - edge2 * .94, .04))));
    vec3 V = vec3(0., 0., 1.);
    vec3 L = normalize(vec3(uLight.xy - vWorld, uLight.z));
    vec3 H = normalize(L + V);
    float nl = sat(dot(N, L)), nh = sat(dot(N, H));
    float nv = sat(N.z);
    float sky = .5 - .5 * N.y;
    float up = -vP.y / max(vRect.w, 1.);

    // Studio IBL specular reflection with dual overhead softboxes
    vec3 R = reflect(-V, N);
    float envSoft1 = smoothstep(.55, .96, dot(R, normalize(vec3(-.35, -.55, .75))));
    float envSoft2 = smoothstep(.62, .97, dot(R, normalize(vec3(.55, .35, .75))));
    vec3 envCol = uDark > .5
      ? mix(vec3(.02, .035, .07), vec3(.48, .66, .98), sky) + vec3(1.1, 1.02, .92) * envSoft1 * .75 + vec3(.45, .75, 1.1) * envSoft2 * .45
      : mix(vec3(.82, .87, .94), vec3(1.05, 1.07, 1.12), sky) + vec3(1.0) * envSoft1 * .45;

    // Thickness profile through beveled optical prism
    float thick = clamp(minS * .35, 3., 18.) * (.35 + .65 * sqrt(max(t, .01)));
    vec3 sigma = tintToAbsorption(mix(vec3(.82), max(fill, vec3(.06)), uDark > .5 ? .72 : .55), .075);
    vec3 absorb = beerLambert(sigma, thick);

    // 5-band Cauchy spectral refraction + internal reflection + TIR edge dispersion
    vec2 screenUV = vec2(vWorld.x / uSize.x, 1. - vWorld.y / uSize.y);
    float jitter = specHash(gl_FragCoord.xy, floor(uTime * 30.));
    vec3 refrXYZ = vec3(0.), tirXYZ = vec3(0.);
    float fresSum = 0.;
    for (int i = 0; i < 5; i++) {
      float lam = stratifiedLambda(i, 5, jitter);
      float ior = cauchyIOR(lam, CAUCHY_CRYSTAL);
      float F = fresnelDielectric(nv, 1.0, ior);
      fresSum += F;
      vec3 T1;
      refractSnell(-V, N, 1.0 / ior, T1);
      // Multi-interface: exit refraction into backdrop OR internal reflection + TIR at steep bevel
      vec3 backN = normalize(vec3(-g * edge * .55, -sqrt(max(1. - edge * edge * .32, .1))));
      vec3 T2;
      bool escaped = refractSnell(T1, -backN, ior, T2);
      vec2 dispPx = T1.xy * thick * (1.25 + .65 * edge);
      vec2 suv = clamp((screenUV + vec2(dispPx.x, -dispPx.y) / uSize) * uBackUV, vec2(.001), uBackUV - vec2(.001));
      vec3 bg = texture(uBackdrop, suv).rgb;
      vec3 wXYZ = spectralWeightXYZ(lam, 5.);
      if (escaped) {
        refrXYZ += wXYZ * (dot(bg, vec3(.299, .587, .114)) * .55 + .45 * max(max(bg.r, bg.g), bg.b));
      } else {
        // Explicit Total Internal Reflection (TIR): bounce internally & catch bright studio highlight
        vec3 Rint = reflect(T1, backN);
        float glnt = pow(sat(dot(Rint, L)), 14.) * 1.4 + smoothstep(.2, .9, -Rint.y) * .55;
        tirXYZ += wXYZ * (.45 + glnt);
      }
    }
    fresSum *= .2;
    vec3 refrRGB = xyzToLinearRGB(refrXYZ) * absorb;
    vec3 tirRGB  = xyzToLinearRGB(tirXYZ) * mix(vec3(1.), max(fill, line * .8), .35);

    // Preserve clear semantic body color in the center so text remains 100% legible,
    // while giving beveled crystal walls physical refraction, dispersion, and TIR sparkle.
    float actSpec = clamp(glow * 1.1 + (max(max(fill.r, fill.g), fill.b) - min(min(fill.r, fill.g), fill.b)) * 1.8, 0., 1.);
    float glassMix = (uDark > .5 ? .24 : .18) + edge2 * (uDark > .5 ? .44 : .34);
    float spec = pow(nh, 110.) * .72 + pow(nh, 18.) * .11;
    vec3 body = fill;
    if (uDark > .5) {
      body = body * (.70 + .42 * nl) + body * .14 * up;
      body = mix(body, refrRGB * 1.25 + body * .58, glassMix * .56);
      body += fresSum * envCol * (.38 + .72 * edge);
      body += tirRGB * edge2 * (.18 + .92 * actSpec);
      body += spec * vec3(.82, .91, 1.05) * (.32 + .78 * edge);
    } else {
      body = body * (.88 + .15 * nl) + body * .03 * up;
      body = mix(body, refrRGB * .95 + body * .58, glassMix * .45);
      body += fresSum * (envCol - vec3(.78)) * (.35 + .55 * edge);
      body += tirRGB * edge2 * (.12 + .42 * actSpec);
      body += spec * (.45 + .45 * edge);
    }
    float core = 1. - smoothstep(0., 1., length(vP / max(vRect.zw, vec2(1.))));
    vec3 hot = max(body, line * vStroke.a * .65);
    body += hot * glow * (uDark > .5 ? .06 + .28 * core : .06);
    // Dichroic spectral rim along stroke (subtle smoked edge on inactive cells, rich prism on active tokens)
    vec3 rimPrism = xyzToLinearRGB(spectralWeightXYZ(455. + 185. * sky, 1.)) * (.10 + .28 * actSpec);
    line = mix(line, line * (.78 + .58 * sky) + rimPrism * (uDark > .5 ? .55 : .22), .62) * (1. + glow * (uDark > .5 ? .62 : .08));
    float pulse = vMisc.w;
    if (pulse > 0. && pulse < 1.) {
      float ringW = exp(-14. * abs(length(vP / vRect.zw) - pulse * 1.6)) * (1. - pulse);
      vec3 pSpec = xyzToLinearRGB(spectralWeightXYZ(420. + 260. * pulse, 1.)) * .65;
      body += (hot + pSpec) * (uDark > .5 ? .95 : .22) * ringW;
    }
    fill = body;
  }
  vec3 c = mix(fill * a, line, ring);
  float alpha = mix(a, 1., ring);
  o = vec4(c, alpha) * cover * op;
}`;
/* Links: a quadratic curve as a strip. gl_VertexID gives the place on the curve. */
const LINK_STEPS = 28;
const LINK_VS = `${HEAD}${COMMON}
layout(location=1) in vec4 aA;       // start, control
layout(location=2) in vec4 aB;       // end, width, glow
layout(location=3) in vec4 aColor;
layout(location=4) in vec4 aDash;    // on, off, flow, opacity
layout(location=5) in vec4 aHead;    // the arrow head: its length and half of its width; the way before this piece; its smooth joints
layout(location=6) in float aLen;    // exact length for a straight segment, or -1 for a curve
uniform float uMode;
out vec2 vUV; flat out vec4 vHead; flat out float vLen; flat out vec4 vColor; flat out vec4 vDash; flat out vec2 vWG; out vec2 vWorld;
vec2 at(float t) { return mix(mix(aA.xy, aA.zw, t), mix(aA.zw, aB.xy, t), t); }
void main() {
  int k = gl_VertexID / 2; float side = float(gl_VertexID % 2) * 2. - 1.;
  float t = float(k) / ${LINK_STEPS}.;
  vec2 p, dir;
  float len, here;
  if (aLen >= 0.) {
    p = mix(aA.xy, aB.xy, t);
    dir = aLen > 1e-5 ? (aB.xy - aA.xy) / aLen : vec2(1., 0.);
    len = aLen;
    here = aLen * t;
  } else {
    p = at(t);
    dir = mix(aA.zw - aA.xy, aB.xy - aA.zw, t);
    if (dot(dir, dir) < 1e-6) dir = aB.xy - aA.xy;
    float dl = length(dir);
    dir = dl > 1e-5 ? dir / dl : vec2(1., 0.);         // a line without a length is a dot
    len = 0.; here = 0.; vec2 q = aA.xy;               // the way along the curve, for even dashes
    for (int i = 1; i <= 12; i++) { vec2 r = at(float(i) / 12.); float s = distance(q, r); len += s; here += s * sat(t * 12. - float(i - 1)); q = r; }
  }
  float half_ = max(aB.z * .5, aHead.y) + (uMode > 1.5 ? 30. : 1.5);
  float end = t == 0. ? -1. : t == 1. ? 1. : 0.;
  vec2 pos = p + vec2(-dir.y, dir.x) * side * half_ + dir * end * half_;
  vUV = vec2(here + end * half_, side * half_);
  vLen = len; vColor = aColor; vDash = aDash; vWG = aB.zw; vWorld = pos; vHead = aHead;
  gl_Position = toClip(pos);
}`;
const LINK_FS = `${HEAD}${COMMON}${SPEC_GLSL}
in vec2 vUV; flat in float vLen; flat in vec4 vColor; flat in vec4 vDash; flat in vec2 vWG; in vec2 vWorld; flat in vec4 vHead;
uniform float uMode;
out vec4 o;
void main() {
  float r = vWG.x * .5, over = max(max(-vUV.x, vUV.x - vLen + .7 * vHead.x), 0.);   // with a head, the line ends inside it
  float d = length(vec2(over, vUV.y)) - r; bool tip = false;
  if (vHead.x > 0.) {
    float back = vLen - vUV.x, e = max((abs(vUV.y) * vHead.x - vHead.y * back) / length(vHead.xy), back - vHead.x) - .5;
    if (e < d) { d = e; tip = true; }
  }
  if (uMode > 1.5) { o = vec4(vColor.rgb * vWG.y * vDash.w * .68 * exp(-max(d, 0.) / 13.), 0.); return; }
  float px = 1. / uDpr, a = sat(.5 - d / px) * (tip ? 1. : min(1., vWG.x / px));
  if (mod(vHead.w, 2.) > .5) a *= sat(vUV.x / px + .5);                // a piece of a smooth curve ends where the next one starts
  if (vHead.w > 1.5) a *= sat((vLen - vUV.x) / px + .5);
  float way = vHead.z + vUV.x;
  if (vDash.y > 0. && !tip) {
    float period = vDash.x + vDash.y, s = mod(way - uTime * vDash.z * 30., period) - vDash.x * .5;
    a *= sat(.5 - (abs(s) - vDash.x * .5) / px);
  }
  if (a <= 0.) discard;
  vec3 c = vColor.rgb;
  if (vWG.x > 2.1 && !tip) {
    // Optical glass fiber conduit with Fresnel rim + internal spectral core
    float u = clamp(vUV.y / max(r, .5), -1., 1.);
    float across = abs(u);
    float fres = pow(across, 2.6);
    float spec = pow(sat(1. - abs(u + .38) * 1.9), 4.5);
    c *= 1.14 - .34 * across * across;
    c += (uDark > .5 ? .34 : .18) * spec + fres * mix(c, vec3(.75, .9, 1.1), .5) * (uDark > .5 ? .32 : .14);
    if (vWG.y > .15) {
      vec3 prism = xyzToLinearRGB(spectralWeightXYZ(430. + 240. * (.5 + .5 * u), 1.));
      c += prism * fres * vWG.y * (uDark > .5 ? .45 : .18);
    }
  }
  c *= 1. + vWG.y * (uDark > .5 ? 1.2 : .08);
  if (vDash.z > 0. && vDash.y <= 0.) {              // luminous spectral photon packets along active flows
    float s = fract((way - uTime * 105.) / 120.);
    float pkt = exp(-52. * s * s);
    vec3 pCol = mix(vColor.rgb, xyzToLinearRGB(spectralWeightXYZ(450. + 210. * s, 1.)), .35);
    c += pCol * (uDark > .5 ? 3.0 : .48) * pkt * vWG.y;
  }
  o = vec4(c, 1.) * a * vColor.a * vDash.w;
}`;
const POLY_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aPos; layout(location=1) in vec4 aCol;
out vec4 vCol; void main() { vCol = aCol; gl_Position = toClip(aPos); }`;
const POLY_FS = `${HEAD}
in vec4 vCol; out vec4 o; void main() { o = vec4(vCol.rgb * vCol.a, vCol.a); }`;
const TEXT_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aBox;     // left, top, width, height in CSS pixels
layout(location=2) in vec4 aUV;
layout(location=3) in vec4 aColor;
layout(location=4) in vec4 aTurn;    // cosine, sine, and the point that stays where it is
out vec2 vUV; flat out vec4 vColor;
void main() {
  vec2 q = aQuad * .5 + .5; vUV = mix(aUV.xy, aUV.zw, q); vColor = aColor;
  vec2 d = aBox.xy + aBox.zw * q - aTurn.zw;
  gl_Position = toClip(aTurn.zw + vec2(d.x * aTurn.x - d.y * aTurn.y, d.x * aTurn.y + d.y * aTurn.x));
}`;
const TEXT_FS = `${HEAD}
uniform sampler2D uAtlas; in vec2 vUV; flat in vec4 vColor; out vec4 o;
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() { float a = texture(uAtlas, vUV).r * vColor.a; if (a < .004) discard; o = vec4(srgb(vColor.rgb) * a, a); }`;
const FULL_VS = `${HEAD}
out vec2 vUV; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
// Pass 3: Optical-Depth / Illuminated-Mass Volumetric Light Shafts (quarter-res HDR)
const SHAFT_FS = `${HEAD}${COMMON}${SPEC_GLSL}
uniform sampler2D uGlow, uCaustic;
uniform vec2 uGlowUV, uCausticUV;
in vec2 vUV; out vec4 o;
void main() {
  vec2 lampUV = vec2(uLight.x / uSize.x, 1. - uLight.y / uSize.y);
  vec2 delta = (lampUV - vUV) / 12.;
  vec2 p = vUV;
  float jitter = specHash(gl_FragCoord.xy, floor(uTime * 30.));
  p += delta * jitter;
  vec3 acc = vec3(0.);
  float trans = 1.;
  // Henyey-Greenstein forward scattering from overhead lamp
  vec3 toLamp = normalize(vec3(lampUV - vUV, .42));
  float phase = hgPhase(toLamp.z, .58) * 1.85;
  for (int i = 0; i < 12; i++) {
    vec2 sp = clamp(p, vec2(.001), vec2(.999));
    vec3 g = texture(uGlow, sp * uGlowUV).rgb;
    vec3 cs = texture(uCaustic, sp * uCausticUV).rgb;
    vec3 illum = g * .72 + cs * .55;
    float dens = .09 + .18 * max(max(illum.r, illum.g), illum.b);
    acc += illum * trans * phase * .14;
    trans *= exp(-dens * .34);
    p += delta;
  }
  o = vec4(acc * (uDark > .5 ? .55 : .14), 1.);
}`;
// Transform-Feedback 2D Curl-Noise Photon Sparkles (react dynamically to caustic & shaft intensity)
const SPARK_N = 384;
const SPARK_UPD_VS = `${HEAD}
layout(location=0) in vec4 aState; // x, y in [0,1], life, seed
uniform float uDt, uTime;
out vec4 vNext;
vec2 hash22(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(vec2(p.x * p.y, p.x + p.y)); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash22(i).x, hash22(i + vec2(1,0)).x, f.x), mix(hash22(i + vec2(0,1)).x, hash22(i + vec2(1,1)).x, f.x), f.y);
}
void main() {
  vec2 p = aState.xy;
  float life = aState.z - uDt * (.16 + .22 * aState.w);
  float seed = aState.w;
  if (life <= 0. || p.x < -.05 || p.x > 1.05 || p.y < -.05 || p.y > 1.05) {
    vec2 r = hash22(vec2(float(gl_VertexID) * .173 + seed * 19., uTime * .37));
    p = r;
    life = .65 + .35 * hash22(r + seed).y;
  } else {
    float e = .015;
    vec2 q = p * 5.5 + vec2(uTime * .08, -uTime * .06);
    float dndy = (vn(q + vec2(0., e)) - vn(q - vec2(0., e))) / (2. * e);
    float dndx = (vn(q + vec2(e, 0.)) - vn(q - vec2(e, 0.))) / (2. * e);
    vec2 curl = vec2(dndy, -dndx);
    p += (curl * .022 + vec2(0., -.008)) * uDt;
  }
  vNext = vec4(p, life, seed);
  gl_Position = vec4(0.);
}`;
const SPARK_DRAW_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aState;
uniform sampler2D uGlow, uCaustic;
uniform vec2 uGlowUV, uCausticUV;
out vec2 vQ; out vec3 vCol; out float vAlpha;
void main() {
  vec2 uv = clamp(aState.xy, vec2(.002), vec2(.998));
  vec3 g = texture(uGlow, uv * uGlowUV).rgb + texture(uCaustic, uv * uCausticUV).rgb * 1.15;
  float lum = max(max(g.r, g.g), g.b);
  if (lum < .14) { gl_Position = vec4(2., 2., 0., 1.); return; }
  float fade = smoothstep(0., .2, aState.z) * smoothstep(1., .7, aState.z);
  float twk = .55 + .45 * sin(uTime * (4. + 5. * aState.w) + aState.w * 42.);
  float rad = (1.0 + 1.45 * aState.w) * (0.7 + 0.45 * min(lum, 1.4)) * twk;
  vec2 css = vec2(uv.x, 1. - uv.y) * uSize;
  vQ = aQuad;
  vCol = mix(g / max(lum, 1e-4), vec3(.9, .96, 1.1), .45) * (uDark > .5 ? 2.4 : .95);
  vAlpha = fade * smoothstep(.04, .35, lum) * twk * (uDark > .5 ? .72 : .28);
  gl_Position = toClip(css + aQuad * rad);
}`;
const SPARK_DRAW_FS = `${HEAD}
in vec2 vQ; in vec3 vCol; in float vAlpha; out vec4 o;
void main() {
  float r = length(vQ);
  if (r > 1.) discard;
  float star = exp(-r * r * 6.5) + exp(-abs(vQ.x) * 9.) * exp(-abs(vQ.y) * 2.5) * .35 + exp(-abs(vQ.y) * 9.) * exp(-abs(vQ.x) * 2.5) * .35;
  float a = star * vAlpha;
  o = vec4(vCol * a, a);
}`;
const FLOOR_FS = `${HEAD}${COMMON}
uniform sampler2D uShadow, uGlow, uCaustic, uShaft;
uniform vec2 uShadowUV, uGlowUV, uCausticUV, uShaftUV;
uniform vec3 uFloorA, uFloorB, uDot, uEdge; uniform float uFade, uRound; uniform vec4 uRipple[6]; uniform vec3 uRippleColor[6]; uniform vec3 uPointer; uniform float uGrid;
in vec2 vUV; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = vec2(vUV.x, 1. - vUV.y) * uSize;
  vec3 glow = texture(uGlow, vUV * uGlowUV).rgb;
  glow /= 1. + .9 * max(max(glow.r, glow.g), glow.b);   // many lights together do not burn out
  vec3 caustic = texture(uCaustic, vUV * uCausticUV).rgb;
  caustic /= 1. + .65 * max(max(caustic.r, caustic.g), caustic.b);
  vec3 shaft = texture(uShaft, vUV * uShaftUV).rgb;
  float sh = texture(uShadow, vUV * uShadowUV).r;
  float fall = length((p - uLight.xy) / vec2(max(uSize.x, 500.), max(uSize.y, 320.) * 1.35));
  vec3 c = mix(uFloorA, uFloorB, smoothstep(.0, 1.25, fall));
  float lum = dot(glow + caustic * .8, vec3(.3, .5, .2)), wave = 0.; vec3 tint = vec3(0.);
  for (int i = 0; i < 6; i++) {
    float t = uRipple[i].z; if (t <= 0. || t >= 1.) continue;
    float r = uRipple[i].w * (1. + 5. * (1. - pow(1. - t, 2.2))), w = exp(-pow((distance(p, uRipple[i].xy) - r) / 7., 2.)) * pow(1. - t, 1.6);
    wave += w; tint += uRippleColor[i] * w;
  }
  float hover = uPointer.z * exp(-pow(distance(p, uPointer.xy) / 95., 2.));
  vec2 cell = abs(fract(p / 22. + .5) - .5) * 22.;
  float dotR = .75 + .95 * sat(lum * 1.6 + wave + hover * .6), dotA = sat(.5 - (length(cell) - dotR) * uDpr) * uGrid;
  if (uDark > .5) {
    c *= 1. - .78 * sh;
    c += glow * .46 + caustic * .72 + shaft * .52 + tint * .34;
    c += dotA * (uDot * (1. + 2.5 * hover) + (glow + caustic * 1.2) * 1.1 + tint * 1.4) * (1. - .55 * sh);
  } else {
    c = mix(c, c * vec3(.52, .59, .76), .68 * sh);
    // Physically ordered white-plus-prismatic rainbow caustics on sunlit gallery stone
    c += caustic * .42 * (1. - .25 * sh) + shaft * .18;
    vec3 t = glow + tint * .8; float k = max(max(t.r, t.g), t.b);
    if (k > .001) c = mix(c, c * mix(vec3(1.), t / k, .52), min(k * .75, .45));
    c = mix(c, mix(uDot, uDot * .5, hover), dotA * (.75 + .25 * hover));
  }
  // Near its edges the floor fades into the surface of the figure (the background of the page element).
  vec2 mid = uSize * .5, q = abs(p - mid) - mid + uRound;
  float inside = smoothstep(0., 1., sat((uRound - length(max(q, 0.)) - min(max(q.x, q.y), 0.)) / uFade));
  c = mix(uEdge, c, inside);
  c += (hash(gl_FragCoord.xy) - .5) / 420. * inside;
  o = vec4(max(c, 0.), 1.);
}`;
const DOWN_FS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uTexel, uMaxUV; uniform float uThreshold; in vec2 vUV; out vec4 o;
vec3 s(vec2 q) { vec3 c = texture(uTex, clamp(q, uTexel, uMaxUV - uTexel)).rgb; return uThreshold > 0. ? c * smoothstep(uThreshold, uThreshold * 1.9, max(max(c.r, c.g), c.b)) : c; }
void main() { vec2 u = vUV * uMaxUV; o = vec4((s(u) * 4. + s(u - uTexel) + s(u + uTexel) + s(u + vec2(uTexel.x, -uTexel.y)) + s(u + vec2(-uTexel.x, uTexel.y))) / 8., 1.); }`;
const UP_FS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uTexel, uMaxUV; in vec2 vUV; out vec4 o;
vec3 s(vec2 q) { return texture(uTex, clamp(q, uTexel, uMaxUV - uTexel)).rgb; }
void main() { vec2 u = vUV * uMaxUV, h = uTexel * .5;
  o = vec4((s(u + vec2(-h.x * 2., 0.)) + s(u + vec2(-h.x, h.y)) * 2. + s(u + vec2(0., h.y * 2.)) + s(u + h) * 2. + s(u + vec2(h.x * 2., 0.)) + s(u + vec2(h.x, -h.y)) * 2. + s(u + vec2(0., -h.y * 2.)) + s(u - h) * 2.) / 12., 1.); }`;
const OUT_FS = `${HEAD}
uniform sampler2D uTex, uBloom; uniform vec2 uUV, uBloomUV, uSize; uniform float uBloomK, uFade; in vec2 vUV; out vec4 o;
vec3 shoulder(vec3 x) { vec3 k = vec3(.82); return mix(x, k + (1. - k) * (1. - exp(-(x - k) / (1. - k))), step(k, x)); }  // exact below 0.82: the palette stays as it is
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
${CLEAN}
void main() {
  vec3 c = texture(uTex, vUV * uUV).rgb;
  if (uBloomK > 0.) {
    vec2 rim = min(vUV, 1. - vUV) * uSize / uFade;        // no hard edge where the glow meets the border of the stage
    c += texture(uBloom, vUV * uBloomUV).rgb * uBloomK * smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
  }
  o = vec4(srgb(clean(uBloomK > 0. ? shoulder(c) : min(c, 1.))), 1.);     // the light theme has no light above white
}`;
importScripts("./gpu-looks.js?v=e95cd527a7");      // the look of the figures: it uses the shader parts above
/* A mesh: thousands of straight lines that stay where they are, such as the streets of a map. They live in
   buffers of the GPU, so a picture costs one call. A line can have two moments. Then it grows from its first
   end to its second end while the clock of the figure goes from one to the other, and its tip is hot. */
const MESH_KINDS = 32;
const MESH_VS = `${HEAD}${COMMON}
layout(location=0) in vec4 aEnds; layout(location=1) in vec3 aLook;    // the kind, and the two moments
uniform vec4 uFrame, uColor[${MESH_KINDS}]; uniform float uWidth[${MESH_KINDS}], uClock, uFade, uHeat, uMode, uFlat;
out vec2 vL; flat out vec4 vCol; flat out vec3 vCap;    // half length, radius, heat
void main() {
  int kind = int(aLook.x + .5);
  float t0 = aLook.y, t1 = aLook.z;
  bool timed = t0 >= 0.;
  float grown = !timed ? 1. : t1 > t0 ? sat((uClock - t0) / (t1 - t0)) : step(t0, uClock);
  float heat = timed && grown > 0. ? uHeat * exp(-max(uClock - t1, 0.) / uFade) : 0.;
  if (grown <= 0. || (uMode > 1.5 && heat < .03)) { gl_Position = vec4(2., 2., 0., 1.); return; }
  vec2 A = uFrame.xy + aEnds.xy * uFrame.zw, B = uFrame.xy + mix(aEnds.xy, aEnds.zw, grown) * uFrame.zw, d = B - A;
  float len = length(d), r = max(uWidth[kind] * uFrame.z * .5 * (1. + .9 * heat * (1. - uFlat)), .5 / uDpr), pad = 1. / uDpr;
  vec2 dir = len > .01 ? d / len : vec2(1., 0.);
  if (uMode > 1.5) { r = 11.; pad = 0.; }
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  vL = vec2(q.x * (len * .5 + r + pad), q.y * (r + pad));
  vCap = vec3(len * .5, r, heat); vCol = uColor[kind];
  gl_Position = toClip((A + B) * .5 + dir * vL.x + vec2(-dir.y, dir.x) * vL.y);
}`;
const MESH_FS = `${HEAD}${COMMON}
in vec2 vL; flat in vec4 vCol; flat in vec3 vCap; uniform float uMode, uFlat; out vec4 o;
void main() {
  float d = uFlat > .5 && uMode < 1.5 ? max(abs(vL.x) - vCap.x + vCap.y, abs(vL.y)) : length(vec2(max(abs(vL.x) - vCap.x, 0.), vL.y));
  if (uMode > 1.5) { float f = sat(1. - d / vCap.y); o = vec4(vCol.rgb * f * f * vCap.z * .2, 0.); return; }
  float a = sat(.5 - (d - vCap.y) * uDpr) * vCol.a;
  if (a <= 0.) discard;
  o = vec4(mix(vCol.rgb, vec3(1.), uDark * .45 * vCap.z) * (1. + uDark * 1.1 * vCap.z), 1.) * a;
}`;
/* Point clouds: the positions live on the GPU. A new target first writes the
   present positions into a buffer with transform feedback, so a step can start
   in the middle of another one. A cloud with moments does not move: each point
   gets its new colour and size when the clock of the figure comes to its moment. */
const POINT_MOVE = `
layout(location=0) in vec2 aFrom; layout(location=1) in vec2 aTo; layout(location=2) in vec4 aData;  // colour index, size, delay, seed
uniform float uT, uArc; uniform vec4 uFrame;   // the plot: left, top, width, height
float ease(float t) { return t < .5 ? 4. * t * t * t : 1. - pow(-2. * t + 2., 3.) / 2.; }
float own(float u) { return clamp((u - aData.z * .35) / .65, 0., 1.); }
vec2 at(float u) {
  float t = ease(own(u));
  vec2 d = aTo - aFrom;
  return mix(aFrom, aTo, t) + vec2(-d.y, d.x) * sin(3.14159 * t) * uArc * (aData.w - .5);
}`;
/* A point is a small ball. While it flies it is a streak from its place a moment
   ago to its place now, as in a photo with a long exposure. */
const POINT_VS = `${HEAD}${COMMON}${POINT_MOVE}
layout(location=3) in vec2 aQuad; layout(location=4) in vec2 aWas;    // the colour and the size before its moment
uniform sampler2D uPalette; uniform float uPointScale, uLit, uBefore, uMode, uTimed, uClock, uFade; uniform int uSkip;
flat out vec4 vCol; flat out vec3 vCap; out vec2 vL;    // speed, half length and radius of the streak
flat out float vHot;                                    // 1 for orange and yellow. A dark side or a dark gap would make them brown
float warm(vec3 c) { float s = c.r - c.b, q = (c.g - c.b) / max(s, 1e-4); return step(.12, s) * smoothstep(.05, .11, q) * (1. - smoothstep(1.3, 1.9, q)); }
void main() {
  // uTimed: 0 a cloud that moves, 1 a cloud with moments, 2 a cloud that moves and changes its colours and sizes on the way
  float since = uClock - aData.z, k = ease(own(uT)); bool grows = uTimed > 1.5, on = uTimed < .5 || grows || since >= 0.;
  float size = grows ? mix(aWas.y, aData.y, k) : on ? aData.y : aWas.y, heat = uTimed > .5 && !grows && on ? exp(-since / uFade) : 0.;
  if (size <= 0.) { gl_Position = vec4(2., 2., 0., 1.); return; }
  vec4 col = texelFetch(uPalette, ivec2(int((on ? aData.x : aWas.x) + .5), 0), 0);
  if (grows) col = mix(texelFetch(uPalette, ivec2(int(aWas.x + .5), 0), 0), col, k);
  vec2 A = uFrame.xy + at(uBefore) * uFrame.zw, B = uFrame.xy + at(uT) * uFrame.zw, d = B - A;
  float len = length(d), speed = max(min(len / 26., 1.), heat);
  vec2 dir = len > .02 ? d / len : vec2(1., 0.);
  vHot = warm(col.rgb) * uDark;
  float r = max(size * uPointScale * .5 * (1. + .8 * heat) * (1. + .16 * vHot), .35), pad = 1. / uDpr;
  if (uMode > 1.5) {                                     // the light: only a part of the points, but each gives more
    if (gl_InstanceID % uSkip != 0 || speed + uLit < .01) { gl_Position = vec4(2., 2., 0., 1.); return; }
    r = 9. + 3. * r; pad = 0.;
  }
  vL = vec2(aQuad.x * (len * .5 + r + pad), aQuad.y * (r + pad));
  vec2 p = (A + B) * .5 + dir * vL.x + vec2(-dir.y, dir.x) * vL.y;
  vCap = vec3(speed, len * .5, r); vCol = col;
  gl_Position = toClip(p);
}`;
const POINT_FS = `${HEAD}${COMMON}
flat in vec4 vCol; flat in vec3 vCap; in vec2 vL; flat in float vHot; uniform float uMode, uLit; uniform int uSkip; out vec4 o;
void main() {
  vec2 q = vec2(sign(vL.x) * max(abs(vL.x) - vCap.y, 0.), vL.y); float d = length(q), r = vCap.z;
  if (uMode > 1.5) { float f = sat(1. - d / r); o = vec4(vCol.rgb * vCol.a * f * f * (.016 * vCap.x + .012 * uLit) * float(uSkip), 0.); return; }
  float a = sat(.5 - (d - r) * uDpr) * min(1., r * 2. * uDpr) * vCol.a;
  if (a <= 0.) discard;
  vec2 u = q / max(r, .01); vec3 n = vec3(u.x, -u.y, sqrt(max(1. - dot(u, u), 0.)));
  float l = sat(dot(n, normalize(vec3(-.45, .7, .75))));
  float spread = 1. / (1. + .9 * vCap.y / max(r, .5));   // a long streak is thinner light
  vec3 c = vCol.rgb * (uDark > .5 ? mix(.6 + .6 * l, 1.12, vHot) + .55 * vCap.x + .5 * uLit : .8 + .26 * l) + pow(l, 24.) * (uDark > .5 ? .45 : .3) * (1. - vCap.x);
  o = vec4(c, 1.) * a * mix(1., spread, vCap.x);
}`;
/* A complex number as the hand of a clock, in a circle that stands for the length 1. A hand goes from its old length and
   angle to the new ones, so it turns and never shrinks through the middle. A large state has plain cells instead: the hue is
   the angle, and the brightness is the length. */
const DIAL_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aFrom; layout(location=2) in vec4 aTo;    // x, y, radius, opacity
layout(location=3) in vec4 aHand;                                    // length and angle before, length and angle after
layout(location=4) in vec4 aTime;                                    // delay, duration, hop, light
uniform vec4 uFrame; uniform float uT, uMode;
flat out vec4 vDial; flat out float vLit; out vec2 vP;               // radius, length, angle, opacity
float ease(float t) { return t < .5 ? 4. * t * t * t : 1. - pow(-2. * t + 2., 3.) / 2.; }
void main() {
  float u = aTime.y > 0. ? clamp((uT - aTime.x) / aTime.y, 0., 1.) : step(aTime.x, uT), k = ease(u);
  vec4 q = mix(aFrom, aTo, k); vec2 hand = mix(aHand.xy, aHand.zw, k);
  if (q.z <= 0. || q.w <= .002) { gl_Position = vec4(2., 2., 0., 1.); return; }
  float r = q.z * uFrame.z, up = 4. * k * (1. - k);
  vec2 c = uFrame.xy + vec2(q.x, q.y - aTime.z * up) * uFrame.z;
  vDial = vec4(r, hand.x, hand.y, q.w); vLit = aTime.w;
  vP = aQuad * (uMode > 1.5 ? 1.6 * r + 16. : max(1., hand.x) * r + 4.);
  gl_Position = toClip(c + vP);
}`;
const DIAL_FS = `${HEAD}${COMMON}
flat in vec4 vDial; flat in float vLit; in vec2 vP; uniform float uMode, uPlain; uniform vec3 uHue[8]; uniform vec3 uFace, uRim; out vec4 o;
vec3 hue(float a) { float t = fract(a / 6.2831853) * 8.; int i = int(t) % 8; return mix(uHue[i], uHue[(i + 1) % 8], fract(t)); }
vec4 over(vec4 below, vec3 c, float a) { return vec4(c, 1.) * a + below * (1. - a); }
void main() {
  float R = vDial.x, len = vDial.y, op = vDial.w, d = length(vP), px = 1. / uDpr;
  vec3 c = hue(vDial.z);
  if (uMode > 1.5) {                                                 // the light for the floor
    float reach = 1.6 * R + 16., f = sat(1. - d / reach), much = sat(len) * sat(len);
    o = vec4(c * op * f * f * (much * (uPlain > .5 ? .16 : .3) + .5 * vLit), 0.); return;
  }
  if (uPlain > .5) {                                                 // a cell of a large state
    vec2 q = abs(vP) - R * .9 + R * .3; float e = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - R * .3, a = sat(.5 - e / px) * op;
    if (a <= 0.) discard;
    float much = pow(sat(len), .72);
    vec3 k = mix(uFace, c, .1 * step(.004, len) + .9 * much) * (1. + uDark * .55 * much);
    k += pow(sat(1. - length(vP / R + vec2(.42, .5))), 3.) * .16 * much;
    o = vec4(k, 1.) * a; return;
  }
  vec2 tip = vec2(cos(vDial.z), -sin(vDial.z)) * len * R;
  float show = smoothstep(.004, .03, len), wide = clamp(R * .062, .8, 1.9);
  vec4 q = vec4(0.);
  float face = sat(.5 - (d - R) / px), dip = smoothstep(.55 * R, R, d);
  q = over(q, uFace * (1. - .1 * dip * (.5 - .5 * vP.y / R)), face * .92);
  float disc = sat(.5 - (d - len * R) / px);                         // how much of the circle the length fills
  q = over(q, c, disc * show * (.17 + .2 * smoothstep(.2, 1., d / max(len * R, 1.))));
  q = over(q, mix(uRim, c, .55 * show * sat(len)), sat(.5 - (abs(d - R + .55) - .55) / px));
  float t = sat(dot(vP, tip) / max(dot(tip, tip), 1e-4)), line = length(vP - tip * t) - wide * mix(1.15, .8, t), ball = length(vP - tip) - wide * 1.75, hub = d - wide * 1.25;
  float hand = max(sat(.5 - min(line, ball) / px), sat(.5 - hub / px));
  q = over(q, c * (uDark > .5 ? 1.35 + .5 * vLit : .92), hand * show);
  q = over(q, uRim, sat(.5 - hub / px) * (1. - show));
  if (q.a <= .002) discard;
  o = q * op;
}`;
const BAKE_VS = `${HEAD}${POINT_MOVE}
out vec2 vOut; void main() { vOut = at(uT); gl_Position = vec4(0.); }`;
const BAKE_FS = `${HEAD}
out vec4 o; void main() { o = vec4(0.); }`;

/* ------------------------------------------------------------------- state */
let canvas, gl, prog, vaos, buffers, bufCap, targets = null, atlas, halfFloat = false, lost = false, sparks = null;
let fontReport = [], theme = null, reduced = false, looping = false, fontsReady = false, last = 0;
let clock = null, fine = 1;      // fine: how many times as many pixels in a row the picture has that is just being drawn
let lastLookFig = null, lastLookEpoch = 0, wholeFloor = false, waits = false, open = false;      // waits: another worker goes first. open: the programs of the start are done
const figures = new Map();
const stats = { frames: 0, cpu: new Ring(2000), gaps: new Ring(2000), lastFrame: 0 };
const post = (m) => self.postMessage(m);

/* The programs by their names. Each one is started when somebody asks for it the first time: those of the glass look right at the
   start (startLook in gpu-looks.js), those for points, lines and dials with the first of them, and the plain look only if a figure
   uses it. */
const SOURCES = () => ({
  shape: [SHAPE_VS, SHAPE_FS], link: [LINK_VS, LINK_FS], poly: [POLY_VS, POLY_FS], text: [TEXT_VS, TEXT_FS],
  floor: [FULL_VS, FLOOR_FS], shaft: [FULL_VS, SHAFT_FS],
  sparkUpd: [SPARK_UPD_VS, BAKE_FS, ["vNext"]], sparkDraw: [SPARK_DRAW_VS, SPARK_DRAW_FS],
  down: [FULL_VS, DOWN_FS], up: [FULL_VS, UP_FS], out: [FULL_VS, OUT_FS],
  point: [POINT_VS, POINT_FS], bake: [BAKE_VS, BAKE_FS, ["vOut"]], mesh: [MESH_VS, MESH_FS], dial: [DIAL_VS, DIAL_FS],
});
function programs() {
  const all = {};
  for (const [name, source] of Object.entries(SOURCES())) {
    let made = null;
    Object.defineProperty(all, name, { get: () => made || (made = new Program(gl, ...source)) });
  }
  return all;
}

function setup() {
  gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) throw new Error("no WebGL 2 in the worker");
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) throw new Error("no float render targets");
  halfFloat = true;
  prog = programs();
  open = false;
  if (clock) clock.stop();
  clock = new Clock(gl, (ms, note, sure) => { if (note.fig.pace.fine === note.fine) note.fig.pace.add(ms, 1, sure); });
  if (!waits) startLook();
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  buffers = { quad, shape: gl.createBuffer(), link: gl.createBuffer(), poly: gl.createBuffer(), text: gl.createBuffer() };
  bufCap = { shape: 0, extra: 0, link: 0, poly: 0, text: 0 };
  const instanced = (buffer, first, count, withQuad) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    if (withQuad) { gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < count; i++) { gl.enableVertexAttribArray(first + i); gl.vertexAttribPointer(first + i, 4, gl.FLOAT, false, count * 16, i * 16); gl.vertexAttribDivisor(first + i, 1); }
    return v;
  };
  const linkVao = gl.createVertexArray();
  gl.bindVertexArray(linkVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.link);
  for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 84, i * 16); gl.vertexAttribDivisor(1 + i, 1); }
  gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 1, gl.FLOAT, false, 84, 80); gl.vertexAttribDivisor(6, 1);
  vaos = { shape: instanced(buffers.shape, 1, 6, true), link: linkVao, text: instanced(buffers.text, 1, 4, true), full: gl.createVertexArray(), poly: gl.createVertexArray() };
  gl.bindVertexArray(vaos.poly);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.poly);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);
  gl.bindVertexArray(null);
  // Transform-Feedback GPGPU curl-noise sparkles (100% GPU-resident ping-pong buffers)
  const spInit = new Float32Array(SPARK_N * 4);
  for (let i = 0, s = 918273; i < SPARK_N; i++) {
    const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    spInit[i * 4] = r(); spInit[i * 4 + 1] = r(); spInit[i * 4 + 2] = r(); spInit[i * 4 + 3] = r();
  }
  const spBuf = [gl.createBuffer(), gl.createBuffer()];
  for (const b of spBuf) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, spInit, gl.DYNAMIC_COPY); }
  const spUpdV = [gl.createVertexArray(), gl.createVertexArray()];
  const spDrwV = [gl.createVertexArray(), gl.createVertexArray()];
  for (let k = 0; k < 2; k++) {
    gl.bindVertexArray(spUpdV[k]);
    gl.bindBuffer(gl.ARRAY_BUFFER, spBuf[k]);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(spDrwV[k]);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, spBuf[k]);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
  }
  gl.bindVertexArray(null);
  sparks = { buf: spBuf, updV: spUpdV, drwV: spDrwV, tf: gl.createTransformFeedback(), idx: 0, lastNow: 0 };
  compileLooks();
  targets = null;
  lastLookFig = null;
  atlas = new Atlas();
  for (const f of figures.values()) { for (const q of f.clouds.values()) q.upload(); for (const q of f.meshes.values()) q.upload(); for (const q of f.dials.values()) q.upload(); f.dirty = true; }
}

function texture(w, h, internal, format, type, filter) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function target(w, h, hdr) {
  const tex = hdr === 8 ? texture(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR) : hdr ? texture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR) : texture(w, h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  return { tex, fbo, w, h };
}
/* One set of render targets, as large as the largest figure: the figures use a
   part of them, so a second figure does not make new textures in each frame. */
function ensureTargets(w, h) {
  if (targets && targets.w >= w && targets.h >= h) return;
  const W = Math.max(w, targets ? targets.w : 0), H = Math.max(h, targets ? targets.h : 0);
  if (targets) for (const t of targets.all) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
  const at = (k, hdr = true) => target(Math.ceil(W / k), Math.ceil(H / k), hdr);
  const t = { w: W, h: H, main: at(1), floorBuf: at(1), shadow: at(2, false), caustic: at(2), shaft: at(4), glow: at(4), glow2: at(8), glow3: at(16), bloom: [at(2), at(4), at(8), at(16)] };
  t.all = [t.main, t.floorBuf, t.shadow, t.caustic, t.shaft, t.glow, t.glow2, t.glow3, ...t.bloom];
  targets = t;
  lastLookFig = null;
  canvas.width = W;
  canvas.height = H;
}

/* ------------------------------------------------------------------- text */
/* All labels are in one texture. The new labels of a picture wait in a strip, which is a
   canvas with the width of the texture, and flush() sends them all at once. Don't read the
   canvas back for each label: in Firefox, every such call waits for the upload before it
   (about 60 ms), so a figure with 60 new labels stood still for some seconds. */
class Atlas {
  constructor() {
    this.size = 2048;
    this.tex = texture(this.size, this.size, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR);
    this.reset();
  }
  reset() {
    if (!this.cv) { this.cv = new OffscreenCanvas(this.size, 256); this.cx = this.cv.getContext("2d", { willReadFrequently: true }); }
    this.wipe();
    this.map = new Map(); this.x = 0; this.y = 0; this.row = 0; this.epoch = (this.epoch || 0) + 1;
  }
  wipe() { this.cx.setTransform(1, 0, 0, 1, 0, 0); this.cx.clearRect(0, 0, this.cv.width, this.cv.height); this.fresh = []; }
  get(text, font, spacing, scale) {
    const key = `${scale}|${font}|${spacing}|${text}`;
    let g = this.map.get(key);
    if (g) return g;
    const cx = this.cx;
    const style = () => { cx.font = font; if ("letterSpacing" in cx) cx.letterSpacing = spacing || "0px"; cx.textBaseline = "alphabetic"; };
    style();
    const m = cx.measureText(text);
    const up = Math.ceil(m.fontBoundingBoxAscent || 12), down = Math.ceil(m.fontBoundingBoxDescent || 4), pad = 2;
    const cw = m.width + 2 * pad, ch = up + down + 2 * pad, w = Math.min(this.size, Math.ceil(cw * scale)), h = Math.ceil(ch * scale);
    if (w < 1 || h < 1) return null;
    if (this.x + w > this.size) { this.x = 0; this.y += this.row + 1; this.row = 0; }
    if (this.y + h > this.size) { this.reset(); return this.get(text, font, spacing, scale); }
    if (this.fresh.length && this.y + h - this.top > this.cv.height) this.flush();
    if (!this.fresh.length) { this.top = this.y; if (this.cv.height < h) this.cv.height = h; }
    const line = this.fresh.at(-1), sy = this.y - this.top;       // the lines of the strip are the lines of the texture
    if (line && line.y === this.y) { line.x1 = this.x + w; line.h = Math.max(line.h, h); } else this.fresh.push({ x0: this.x, x1: this.x + w, y: this.y, h });
    cx.save();
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.beginPath(); cx.rect(this.x, sy, w, h); cx.clip();
    cx.setTransform(scale, 0, 0, scale, this.x, sy);
    style();
    cx.fillStyle = "#fff";
    cx.fillText(text, pad, pad + up);
    cx.restore();
    // The middle of the capital letters is the vertical centre, as `dominant-baseline: central` does it.
    const mid = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
    g = { u0: this.x / this.size, v0: this.y / this.size, u1: (this.x + w) / this.size, v1: (this.y + h) / this.size, w: w / scale, h: h / scale, adv: m.width, pad, up, mid };
    this.x += w + 1;
    this.row = Math.max(this.row, h);
    this.map.set(key, g);
    return g;
  }
  flush() {
    if (!this.fresh.length) return;
    const last = this.fresh.at(-1), left = Math.min(...this.fresh.map((q) => q.x0)), wide = Math.max(...this.fresh.map((q) => q.x1)) - left;
    const data = this.cx.getImageData(left, 0, wide, last.y + last.h - this.top).data;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const q of this.fresh) {
      const w = q.x1 - q.x0, one = new Uint8Array(w * q.h);
      for (let y = 0, i = 0; y < q.h; y++) for (let x = 0, j = 4 * ((q.y - this.top + y) * wide + q.x0 - left) + 3; x < w; x++, j += 4) one[i++] = data[j];
      gl.texSubImage2D(gl.TEXTURE_2D, 0, q.x0, q.y, w, q.h, gl.RED, gl.UNSIGNED_BYTE, one);
    }
    this.wipe();
  }
}

/* ------------------------------------------------------- items with springs */
const NUM = { box: ["x", "y", "w", "h", "r", "sw", "z", "g"], link: ["x1", "y1", "cx", "cy", "x2", "y2", "w", "g"], text: ["x", "y"], poly: [] };
const K = 190, DAMP = 23;       // slightly less than critical: a small, quick settle
const isBox = (t) => t === "box" || t === "disc" || t === "tri";
const props = (it) => (isBox(it.t) ? NUM.box : NUM[it.t]);

/* A shape moves with a spring if its spec has no `time`. With `time` it needs exactly
   that many seconds, and `ease` gives the kind of the move. With `delay` it waits first.
   `seq` is the number of the step: a spec with the same number does not start again. */
const EASE = { lin: (t) => t, in: (t) => t * t, out: (t) => 1 - (1 - t) * (1 - t), io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2) };
const COLORS = ["fill", "stroke", "color", "tone"];
const copy = (spec) => { const c = { ...spec }; for (const k of COLORS) if (spec[k]) c[k] = [...spec[k]]; return c; };

class Item {
  constructor(spec, order, enter, index) {
    this.o = enter ? 0 : spec.o == null ? 1 : spec.o;
    this.pulse = 0;
    this.gone = false;
    this.order = order;
    this.s = spec;
    const flies = enter && spec.fx != null;
    this.wait = enter ? spec.delay || (flies ? 0 : Math.min(index * 0.012, 0.16)) : 0;
    this.v = {};
    this.c = copy(spec);
    if (flies) {                                       // it begins at another place; a line grows from its first point
      const c = this.c;
      if (spec.t === "link") { c.x1 = c.cx = c.x2 = spec.x1 + spec.fx; c.y1 = c.cy = c.y2 = spec.y1 + spec.fy; } else { c.x += spec.fx; c.y += spec.fy; if (isBox(spec.t)) { c.w += spec.fw || 0; c.h += spec.fh || 0; } }
    } else if (isBox(spec.t) && enter) { this.c.w *= 0.72; this.c.h *= 0.72; }
    this.run = enter && spec.time && (flies || spec.from != null) ? { t: 0, a: { ...this.c } } : null;
    this.way = this.far();
  }
  far() { return this.s.hop ? Math.hypot(this.s.x - this.c.x, this.s.y - this.c.y) : 0; }
  // On its way, a shape with `hop` rises from the floor and comes down again: 0 at both ends, 1 in the middle.
  rise() {
    if (!this.s.hop || this.way < 4) return 0;
    const u = Math.min(1, this.far() / this.way);
    return 4 * u * (1 - u);
  }
  // Returns true if the shape starts to glow: then the floor gets a wave.
  set(spec, order) {
    this.order = order;
    this.gone = false;
    if (spec.seq != null && this.next && this.next.spec.seq === spec.seq) { this.next.spec = spec; return false; }   // it still waits
    const again = spec.seq != null && spec.seq === this.s.seq;
    if (!again && spec.delay) { this.next = { spec, wait: spec.delay }; return false; }
    this.next = null;
    return this.start(spec, again);
  }
  start(spec, again) {
    const old = this.s;
    this.s = spec;
    if (!again) { this.run = spec.time ? { t: 0, a: { ...this.c } } : null; this.way = this.far(); }
    if (isBox(spec.t) && spec.g > 0.3 && (old.g < 0.3 || (spec.id != null && spec.id !== old.id))) { this.pulse = 0.001; return true; }
    return false;
  }
  snap() {
    if (this.next) { this.s = this.next.spec; this.next = null; }
    this.c = copy(this.s);
    this.v = {};
    this.o = this.gone ? 0 : this.s.o == null ? 1 : this.s.o;
    this.wait = 0;
    this.pulse = 0;
    this.run = null;
  }
  step(dt, fig) {
    let moving = false, snapped = false;
    if (this.wait > 0) { this.wait -= dt; return 2; }
    if (this.next && !this.gone) {
      this.next.wait -= dt;
      moving = true;
      if (this.next.wait <= 0) { const n = this.next.spec; this.next = null; if (this.start(n, false)) fig.ripple(n); }
    }
    const s = this.s, c = this.c, v = this.v;
    if (this.run) {
      const r = this.run;
      r.t = Math.min(1, r.t + dt / s.time);
      const k = (EASE[s.ease] || EASE.lin)(r.t);
      for (const q of props(s)) { const x = r.a[q] == null ? s[q] : r.a[q]; const to = x + (s[q] - x) * k; v[q] = dt > 0 ? (to - c[q]) / dt : 0; c[q] = to; }
      moving = true;
      if (r.t >= 1) { this.run = null; for (const q of props(s)) { c[q] = s[q]; v[q] = 0; } }
    } else for (const k of props(s)) {
      const to = s[k], d = to - c[k];
      let vel = v[k] || 0;
      if (Math.abs(d) < 0.02 && Math.abs(vel) < 0.4) {
        if (d !== 0 || vel !== 0) { c[k] = to; v[k] = 0; snapped = true; }
        continue;
      }
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) { vel += ((to - c[k]) * K - vel * DAMP) * h; c[k] += vel * h; }
      v[k] = vel;
      moving = true;
    }
    const f = 1 - Math.exp(-dt * 13), quick = 1 - Math.exp(-dt * 60);
    for (const k of COLORS) {
      if (!s[k]) continue;
      const g = Math.hypot(s[k][0] - c[k][0], s[k][1] - c[k][1], s[k][2] - c[k][2]) > 0.3 ? quick : f;      // halfway from green to red there is a brown, so the way to another colour is short
      for (let i = 0; i < 4; i++) {
        const d = s[k][i] - c[k][i];
        if (Math.abs(d) > 0.002) { c[k][i] += d * (i < 3 ? g : f); moving = true; }
        else if (d !== 0) { c[k][i] = s[k][i]; snapped = true; }
      }
    }
    const o = this.gone ? 0 : s.o == null ? 1 : s.o, od = o - this.o;
    if (Math.abs(od) > 0.004) { this.o += od * f; moving = true; }
    else if (od !== 0) { this.o = o; snapped = true; }
    if (this.pulse > 0) { this.pulse += dt * 1.7; if (this.pulse >= 1) this.pulse = 0; moving = true; }
    return moving ? 2 : snapped ? 1 : 0;
  }
  speed() { return Math.hypot(this.v.x || 0, this.v.y || 0); }
  // The text of a number that counts up from `from` to the number in the text.
  text() {
    const s = this.s;
    if (s.from == null || !this.run) return null;
    if (!s.num) { const m = /-?\d[\d,]*(?:\.\d+)?/.exec(s.s); s.num = m ? { a: s.s.slice(0, m.index), b: s.s.slice(m.index + m[0].length), to: +m[0].replace(/,/g, ""), d: (m[0].split(".")[1] || "").length, group: m[0].includes(",") } : {}; }
    if (s.num.to == null) return null;
    const x = s.from + (s.num.to - s.from) * (EASE[s.ease] || EASE.lin)(this.run.t);
    let t = x.toFixed(s.num.d);
    if (s.num.group) t = t.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return s.num.a + t + s.num.b;
  }
}

/* Ear clipping for the small filled polygons of charts and arrow heads. */
function triangulate(p) {
  let n = p.length / 2;
  while (n > 3 && p[0] === p[2 * n - 2] && p[1] === p[2 * n - 1]) n--;     // a closed path names its first point twice
  const out = [];
  if (n < 3) return out;
  const same = (a, b) => p[2 * a] === p[2 * b] && p[2 * a + 1] === p[2 * b + 1];
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += p[2 * j] * p[2 * i + 1] - p[2 * i] * p[2 * j + 1];
  const idx = Array.from({ length: n }, (_, i) => (area > 0 ? i : n - 1 - i));
  const cross = (a, b, c) => (p[2 * b] - p[2 * a]) * (p[2 * c + 1] - p[2 * a + 1]) - (p[2 * b + 1] - p[2 * a + 1]) * (p[2 * c] - p[2 * a]);
  let guard = 2 * n * n;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) <= 0) continue;
      if (idx.some((q) => q !== a && q !== b && q !== c && !same(q, a) && !same(q, b) && !same(q, c) && cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0)) continue;
      out.push(a, b, c);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(...idx);
  return out;
}

/* ------------------------------------------------------------ point clouds */
class Cloud {
  constructor(spec) { this.t = 1; this.dur = 1.4; this.lit = this.glow = 0; this.apply(spec); }
  apply(spec) {
    if (spec.data) { this.data = spec.data; this.n = spec.data.length / 4; this.pos = spec.to; this.from = null; this.was = spec.was || null; }
    Object.assign(this, { frame: spec.frame || this.frame, palette: spec.palette || this.palette, scale: spec.scale || this.scale || 1, arc: spec.arc == null ? this.arc || 0 : spec.arc, under: spec.under == null ? this.under : spec.under, ground: spec.ground == null ? this.ground : spec.ground });
    if (gl) this.upload();
  }
  upload() {
    this.free();
    const make = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_COPY); return b; };
    this.b = { from: make(this.pos), to: make(this.pos), data: make(this.data), bake: make(new Float32Array(2 * this.n)), was: make(this.was || new Float32Array(2 * this.n)) };
    this.tf = gl.createTransformFeedback();
    this.vao = gl.createVertexArray();
    this.vaoBake = gl.createVertexArray();
    this.bind();
    this.pal = gl.createTexture();
    this.colors(this.palette);
  }
  bind() {
    for (const [vao, div] of [[this.vao, 1], [this.vaoBake, 0]]) {
      gl.bindVertexArray(vao);
      [["from", 2], ["to", 2], ["data", 4]].forEach(([k, n], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, this.b[k]); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, div); });
      if (!div) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.quad); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.b.was); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(4, 1);
    }
    gl.bindVertexArray(null);
  }
  colors(list) {
    this.palette = list;
    if (!this.pal) return;
    gl.bindTexture(gl.TEXTURE_2D, this.pal);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, list.length, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(list.flat()));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  move(to, data, dur, instant, was, grows) {
    // Write the present positions into `bake`, and make them the start of the new step.
    if (this.b && !instant && this.t < 1) {
      gl.useProgram(prog.bake.p);
      gl.uniform1f(prog.bake.u.uT, this.t);
      gl.uniform1f(prog.bake.u.uArc, this.arc);
      gl.bindVertexArray(this.vaoBake);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.tf);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, this.b.bake);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, this.n);
      gl.endTransformFeedback();
      gl.disable(gl.RASTERIZER_DISCARD);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      [this.b.from, this.b.bake] = [this.b.bake, this.b.from];
    } else [this.b.from, this.b.to] = [this.b.to, this.b.from];
    this.pos = to;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b.to);
    gl.bufferData(gl.ARRAY_BUFFER, to, gl.DYNAMIC_COPY);
    if (data) { this.data = data; gl.bindBuffer(gl.ARRAY_BUFFER, this.b.data); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_COPY); }
    this.grows = !!grows && !instant;       // `was` has the colours and the sizes from which the points come
    this.was = (!grows && was) || null;
    if (was) { gl.bindBuffer(gl.ARRAY_BUFFER, this.b.was); gl.bufferData(gl.ARRAY_BUFFER, was, gl.DYNAMIC_COPY); }
    this.bind();
    this.t = instant || this.was ? 2 : 0;
    this.dur = dur || 1.4;
  }
  free() {
    if (!this.b) return;
    for (const b of Object.values(this.b)) gl.deleteBuffer(b);
    gl.deleteVertexArray(this.vao); gl.deleteVertexArray(this.vaoBake); gl.deleteTexture(this.pal); gl.deleteTransformFeedback(this.tf);
    this.b = null;
  }
}

/* ------------------------------------------------------------------ meshes */
class Mesh {
  constructor(m) { this.set(m); }
  set(m) { Object.assign(this, { ends: m.ends, look: m.look, n: m.ends.length / 4, timed: !!m.timed, fade: m.fade, light: m.light ?? 1, flat: m.flat ? 1 : 0 }); this.colors(m.kinds); if (m.frame) this.frame = m.frame; if (gl) this.upload(); }
  colors(kinds) { this.color = new Float32Array(4 * MESH_KINDS); this.width = new Float32Array(MESH_KINDS); kinds.forEach(([c, w], i) => { this.color.set(c, 4 * i); this.width[i] = w; }); }
  upload() {
    this.free();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.b = [[this.ends, 4], [this.look, 3]].map(([d, k], i) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, 1); return b; });
    gl.bindVertexArray(null);
  }
  free() { if (!this.b) return; this.b.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(this.vao); this.b = null; }
}

/* ------------------------------------------------------------------- dials */
/* `to` has ten numbers for each dial: x, y, radius, opacity, length, angle, delay, duration, hop, light. `prev` is the number
   that this dial had in the last list, or -1. */
class Dials {
  constructor(m) { this.n = this.t = this.end = 0; this.list = new Float32Array(0); this.set(m); }
  now(i) {                                                           // where is this dial at the moment?
    const q = this.list.subarray(16 * i, 16 * i + 16), u = q[13] > 0 ? Math.min(1, Math.max(0, (this.t - q[12]) / q[13])) : +(this.t >= q[12]), k = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2, at = (a, b) => a + (b - a) * k;
    return [at(q[0], q[4]), at(q[1], q[5]) - q[14] * 4 * k * (1 - k), at(q[2], q[6]), at(q[3], q[7]), at(q[8], q[10]), at(q[9], q[11])];
  }
  set(m) {
    if (m.frame) this.frame = m.frame;
    if (m.palette) this.colors(m.palette);
    if (m.under != null) { this.under = m.under; this.plain = m.plain ? 1 : 0; }
    const n = m.to.length / 10, list = new Float32Array(16 * n);
    let end = 0;
    for (let i = 0; i < n; i++) {
      const q = m.to.subarray(10 * i, 10 * i + 10), p = m.prev[i], old = p >= 0 && p < this.n ? this.now(p) : [q[0], q[1], 0.5 * q[2], 0, q[4], q[5]];
      let [, , , , len, angle] = q, a = old[5];
      if (old[4] < 1e-3) a = angle; else if (len < 1e-3) angle = a;  // a hand without a length has no angle
      list.set([old[0], old[1], old[2], old[3], q[0], q[1], q[2], q[3], old[4], a, len, angle, q[6], q[7], q[8], q[9]], 16 * i);
      end = Math.max(end, q[6] + q[7]);
    }
    Object.assign(this, { n, list, end, t: m.instant ? end + 1 : 0 });
    if (gl) this.upload();
  }
  colors(list) { this.hues = new Float32Array(list.slice(0, 8).flatMap((c) => c.slice(0, 3))); this.face = list[8]; this.rim = list[9]; }
  upload() {
    if (!this.vao || !gl.isVertexArray(this.vao)) { this.vao = gl.createVertexArray(); this.b = gl.createBuffer(); }
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b); gl.bufferData(gl.ARRAY_BUFFER, this.list, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 64, 16 * i); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(null);
  }
  free() { if (this.vao) { gl.deleteVertexArray(this.vao); gl.deleteBuffer(this.b); this.vao = null; } }
}

/* ----------------------------------------------------------------- figures */
class Figure {
  constructor(m) {
    this.id = m.id;
    this.canvas = m.canvas;
    this.cx = m.canvas.getContext("2d", { alpha: false });
    this.items = new Map();
    this.meshes = new Map();
    this.clouds = new Map();
    this.dials = new Map();
    this.clock = this.goal = this.rate = 0;    // the time of the meshes and of the clouds with moments
    this.visible = false;
    this.dirty = true;
    this.busyUntil = 0;
    this.pointer = { x: 0, y: 0, on: 0, to: 0, tx: 0, ty: 0 };
    this.ripples = [];
    this.look = 0;                             // a number from LOOK in gpu-looks.js, or 0 for the plain material of this file
    this.grid = 1;
    this.first = true;
    this.fine = 1;                             // of its last picture
    this.pace = new Pace(13);                  // the copy into the page takes up to 3 ms more
    this.resize(m);
  }
  resize(m) {
    this.w = m.w; this.h = m.h; this.dpr = m.dpr;
    this.pw = Math.max(1, Math.round(m.w * m.dpr)); this.ph = Math.max(1, Math.round(m.h * m.dpr));
    if (this.canvas.width !== this.pw) this.canvas.width = this.pw;
    if (this.canvas.height !== this.ph) this.canvas.height = this.ph;
    this.pace.forget();
    this.dirty = true;
  }
  update(list, instant) {
    const seen = new Set();
    let fresh = 0;
    list.forEach((spec, i) => {
      if (typeof spec === "string") {                // only its key: this shape is the same as before
        const it = this.items.get(spec);
        seen.add(spec); it.order = i; it.gone = false;
        if (instant || reduced) it.snap();
        return;
      }
      seen.add(spec.k);
      let it = this.items.get(spec.k);
      if (it && it.s.t !== spec.t) { this.items.delete(spec.k); it = null; }
      if (!it) this.items.set(spec.k, (it = new Item(spec, i, !instant && !this.first, fresh++)));
      else if (it.set(spec, i) && !instant && !reduced) this.ripple(spec);
      if (instant || reduced) it.snap();
    });
    for (const [k, it] of this.items) if (!seen.has(k)) { it.gone = true; if (instant || reduced) this.items.delete(k); }
    this.first = false;
    this.dirty = true;
  }
  ripple(spec) {
    if (this.ripples.length < 6 && spec.w * spec.h > 260) this.ripples.push({ x: spec.x, y: spec.y, r: Math.max(spec.w, spec.h) * 0.5, t: 0.001, c: spec.stroke && spec.stroke[3] > 0.5 ? spec.stroke : spec.fill });
  }
  get filled() { return this.items.size + this.meshes.size + this.clouds.size + this.dials.size > 0; }
  // Bit 1: needs another frame. Bit 2: scene state changed (cannot reuse static look targets).
  /* Points, lines and dials have programs of their own. Until they're done, this figure waits, and the others go on. */
  get ready() {
    const { clouds, meshes, dials } = this;
    return (!clouds.size || (prog.point.done && prog.bake.done)) && (!meshes.size || (prog.mesh.done && strand().done)) && (!dials.size || prog.dial.done);
  }
  step(dt) {
    let moving = false, changed = false;
    for (const [k, it] of this.items) {
      const st = it.step(dt, this);
      if (st === 2) moving = changed = true;
      else if (st === 1) changed = true;
      if (it.gone && it.o < 0.01) { this.items.delete(k); changed = true; }
    }
    if (this.ripples.length) {
      for (const r of this.ripples) r.t += dt * 1.05;
      this.ripples = this.ripples.filter((r) => r.t < 1);
      changed = true;
      if (this.ripples.length) moving = true;
    }
    const p = this.pointer, f = 1 - Math.exp(-dt * 9);
    for (const [a, b] of [["x", "tx"], ["y", "ty"], ["on", "to"]]) {
      const d = p[b] - p[a];
      if (Math.abs(d) > (a === "on" ? 0.004 : 0.2)) { p[a] += d * f; moving = changed = true; }
      else if (d !== 0) { p[a] = p[b]; changed = true; }
    }
    if (this.clock !== this.goal) {
      const left = this.goal - this.clock, way = this.rate * dt;
      this.clock = way >= Math.abs(left) ? this.goal : this.clock + Math.sign(left) * way;
      moving = changed = true;
    }
    for (const cl of this.clouds.values()) {
      if (cl.t < 1 + 0.03 / cl.dur) { cl.t += dt / cl.dur; moving = changed = true; }          // a moment more: the last streak becomes a point
      const d = cl.lit - cl.glow;
      if (Math.abs(d) > 0.004) { cl.glow += d * (1 - Math.exp(-dt * 4)); moving = changed = true; }
      else if (d !== 0) { cl.glow = cl.lit; changed = true; }
    }
    for (const q of this.dials.values()) if (q.t <= q.end) { q.t += dt; moving = changed = true; }
    let flows = false;
    if (!reduced) {
      for (const it of this.items.values()) {
        if (it.s.flow > 0 && (!this.look || (it.s.dash && it.s.dash[1] > 0))) { flows = true; break; }
      }
    }
    return (moving || flows ? 1 : 0) | (changed ? 2 : 0);
  }
}

/* ----------------------------------------------------------------- drawing */
const F = { shape: new Float32Array(24 * 4096), link: new Float32Array(21 * 8192), text: new Float32Array(16 * 4096), poly: new Float32Array(6 * 4096) };
function room(name, floats) { if (F[name].length < floats) { const b = new Float32Array(Math.max(floats, F[name].length * 2)); b.set(F[name]); F[name] = b; } return F[name]; }

function common(p, fig, now, mode) {
  gl.useProgram(p.p);
  gl.uniform2f(p.u.uSize, fig.w, fig.h);
  if (p.u.uDpr) gl.uniform1f(p.u.uDpr, fig.dpr * fine);
  if (p.u.uLight) gl.uniform3f(p.u.uLight, fig.lamp[0], fig.lamp[1], fig.lamp[2]);
  if (p.u.uDark) gl.uniform1f(p.u.uDark, theme.dark ? 1 : 0);
  if (p.u.uTime) gl.uniform1f(p.u.uTime, now);
  if (p.u.uMode) gl.uniform1f(p.u.uMode, mode || 0);
}
const full = () => { gl.bindVertexArray(vaos.full); gl.drawArrays(gl.TRIANGLES, 0, 3); };
const bindTex = (unit, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };
const into = (t, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, w, h); };

/* The items in the sequence of the figure, as runs of one kind: each run is one draw call. */
/* For each piece of a line with many corners: the way before it, and which of its ends are smooth
   joints (1: the start, 2: the end). The pieces do not overlap there, so a clear line has no beads. */
function joints(p) {
  const n = p.length / 2 - 1, out = new Float32Array(2 * n);
  let way = 0;
  for (let i = 0; i < n; i++) {
    const ax = p[2 * i + 2] - p[2 * i], ay = p[2 * i + 3] - p[2 * i + 1], len = Math.hypot(ax, ay);
    out[2 * i] = way;
    way += len;
    if (i === n - 1) break;
    const bx = p[2 * i + 4] - p[2 * i + 2], by = p[2 * i + 5] - p[2 * i + 3];
    if (ax * bx + ay * by > 0.97 * len * Math.hypot(bx, by)) { out[2 * i + 1] += 2; out[2 * i + 3] += 1; }
  }
  return out;
}

function collect(fig) {
  const list = [...fig.items.values()].filter((i) => i.o > 0.003 && i.wait <= 0).sort((a, b) => a.order - b.order);
  const runs = [];
  let nS = 0, nL = 0, nT = 0, nP = 0;
  if (fig.look) joinCells(list, fig.dpr);
  const add = (kind, first, count) => { if (fig.look && kind === "text") return; const r = runs[runs.length - 1]; if (r && r.kind === kind) r.count += count; else runs.push({ kind, first, count }); };
  for (const it of list) {
    const c = it.c, s = it.s;
    if (isBox(s.t)) {
      const v = it.speed(), b = room("shape", (nS + 1) * 24), up = it.rise(), lift = s.flat ? 0 : Math.min(1, c.z + Math.min(v / 900, 0.55) + 0.4 * up);
      const far = s.flat || reduced || v < 90 ? 0 : Math.min(v * 0.06, 130) / v;       // the length of the trail: the way of the last 60 ms
      const k = nS * 24;
      b[k] = c.x; b[k + 1] = c.y - (s.hop || 0) * up; b[k + 2] = Math.max(c.w * 0.5, 0.01); b[k + 3] = Math.max(c.h * 0.5, 0.01);
      b[k + 4] = c.r; b[k + 5] = c.sw; b[k + 6] = lift; b[k + 7] = c.g;
      b[k + 8] = c.fill[0]; b[k + 9] = c.fill[1]; b[k + 10] = c.fill[2]; b[k + 11] = c.fill[3];
      b[k + 12] = c.stroke[0]; b[k + 13] = c.stroke[1]; b[k + 14] = c.stroke[2]; b[k + 15] = c.stroke[3];
      b[k + 16] = s.t === "disc" ? 1 : s.t === "tri" ? 2 : 0; b[k + 17] = it.o; b[k + 18] = s.flat ? 1 : 0; b[k + 19] = it.pulse;
      b[k + 20] = far ? -(it.v.x || 0) * far : 0; b[k + 21] = far ? -(it.v.y || 0) * far : 0; b[k + 22] = far ? Math.min((v - 90) / 900, 1) : 0; b[k + 23] = there(it);
      it.lift = lift;
      if (fig.look) pushExtra(it, nS);
      add("shape", nS++, 1);
      if (fig.look && s.role !== 1 && s.role !== 3 && s.role !== 4) runs[runs.length - 1].solid = true;
    } else if (s.t === "link") {
      const n = s.segs ? s.segs.length / 4 : s.pts ? s.pts.length / 2 - 1 : 1, b = room("link", (nL + n) * 21), hd = s.head || 0;
      if (s.pts && !s.joints) s.joints = joints(s.pts);
      const d0 = s.dash ? s.dash[0] : 0, d1 = s.dash ? s.dash[1] : 0, flw = reduced ? 0 : s.flow || 0;
      for (let i = 0; i < n; i++) {
        let x1, y1, cx, cy, x2, y2, straight;
        if (s.segs) {
          const g = s.segs;
          x1 = g[4 * i]; y1 = g[4 * i + 1]; x2 = g[4 * i + 2]; y2 = g[4 * i + 3];
          cx = (x1 + x2) * 0.5; cy = (y1 + y2) * 0.5; straight = true;
        } else if (s.pts) {
          x1 = s.pts[2 * i]; y1 = s.pts[2 * i + 1]; x2 = s.pts[2 * i + 2]; y2 = s.pts[2 * i + 3];
          cx = (x1 + x2) * 0.5; cy = (y1 + y2) * 0.5; straight = true;
        } else {
          x1 = c.x1; y1 = c.y1; cx = c.cx; cy = c.cy; x2 = c.x2; y2 = c.y2;
          straight = Math.abs(cx - (x1 + x2) * 0.5) < 1e-4 && Math.abs(cy - (y1 + y2) * 0.5) < 1e-4;
        }
        const k = (nL + i) * 21;
        b[k] = x1; b[k + 1] = y1; b[k + 2] = cx; b[k + 3] = cy;
        b[k + 4] = x2; b[k + 5] = y2; b[k + 6] = c.w; b[k + 7] = c.g;
        b[k + 8] = c.color[0]; b[k + 9] = c.color[1]; b[k + 10] = c.color[2]; b[k + 11] = c.color[3];
        b[k + 12] = d0; b[k + 13] = d1; b[k + 14] = flw; b[k + 15] = it.o;
        b[k + 16] = i === n - 1 ? hd : 0; b[k + 17] = i === n - 1 ? hd * 0.42 : 0;
        b[k + 18] = s.joints ? s.joints[2 * i] : 0; b[k + 19] = s.joints ? s.joints[2 * i + 1] : 0;
        b[k + 20] = straight ? Math.hypot(x2 - x1, y2 - y1) : -1;
      }
      add("link", nL, n);
      nL += n;
    } else if (s.t === "text") {
      const count = it.text();
      if (count != null) {                                 // the digits have equal widths, so the number does not shake
        const wide = atlas.get("0", s.font, s.ls, fig.dpr), parts = [...count].map((ch) => [atlas.get(ch, s.font, s.ls, fig.dpr), /\d/.test(ch)]);
        const all = parts.reduce((w, [q, digit]) => w + (digit ? wide.adv : q.adv), 0);
        let x = c.x - (s.a === "middle" ? all / 2 : s.a === "end" ? all : 0);
        for (const [q, digit] of parts) {
          const b = room("text", (nT + 1) * 16), w = digit ? wide.adv : q.adv, y = c.y - q.pad - (s.b === "alphabetic" ? q.up : q.up - q.mid);
          b.set([Math.round((x - q.pad + (w - q.adv) / 2) * fig.dpr) / fig.dpr, Math.round(y * fig.dpr) / fig.dpr, q.w, q.h, q.u0, q.v0, q.u1, q.v1, c.color[0], c.color[1], c.color[2], c.color[3] * it.o, 1, 0, 0, 0], nT * 16);
          add("text", nT++, 1);
          x += w;
        }
        continue;
      }
      const g = atlas.get(s.s, s.font, s.ls, fig.dpr);
      if (!g) continue;
      const b = room("text", (nT + 1) * 16);
      let x = c.x - (s.a === "middle" ? g.adv / 2 : s.a === "end" ? g.adv : 0) - g.pad, y = c.y - g.pad - (s.b === "alphabetic" ? g.up : g.up - g.mid);
      if (s.up) y -= 2.4 * s.up;
      const lift = (s.hop || 0) * it.rise();
      y -= lift;
      if (it.speed() < 2 && !s.turn) { x = Math.round(x * fig.dpr) / fig.dpr; y = Math.round(y * fig.dpr) / fig.dpr; }  // sharp letters at rest
      const turn = s.turn || 0;
      b.set([x, y, g.w, g.h, g.u0, g.v0, g.u1, g.v1, c.color[0], c.color[1], c.color[2], c.color[3] * it.o, Math.cos(turn), Math.sin(turn), c.x, c.y - lift], nT * 16);
      add("text", nT++, 1);
    } else if (s.t === "poly") {
      if (!s.mesh) { const p = s.pts; s.mesh = new Float32Array(triangulate(p).flatMap((i) => [p[2 * i], p[2 * i + 1]])); }
      const n = s.mesh.length / 2, b = room("poly", (nP + n) * 6), f = c.fill, al = f[3] * it.o;
      for (let i = 0, k = nP * 6; i < n; i++, k += 6) { b[k] = s.mesh[2 * i]; b[k + 1] = s.mesh[2 * i + 1]; b[k + 2] = f[0]; b[k + 3] = f[1]; b[k + 4] = f[2]; b[k + 5] = al; }
      add("poly", nP, n);
      nP += n;
    }
  }
  const up = (name, arr, floats) => {
    if (!floats) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
    if (floats > bufCap[name]) {
      bufCap[name] = Math.max(floats, bufCap[name] * 2 || 256);
      gl.bufferData(gl.ARRAY_BUFFER, bufCap[name] * 4, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr, 0, floats);
  };
  const epoch = atlas.epoch;
  atlas.flush();
  up("shape", F.shape, nS * 24);
  if (fig.look && nS) up("extra", extra.data, nS * 16);
  up("link", F.link, nL * 21); up("text", F.text, nT * 16);
  up("poly", F.poly, nP * 6);
  return { runs, nS, nL, nT, epoch };
}

function drawShapes(first, count) {
  // WebGL 2 has no base instance: move the attribute pointers to the first instance of the run.
  gl.bindVertexArray(vaos.shape);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.shape);
  for (let i = 0; i < 6; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 96, first * 96 + i * 16);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
}
function drawLinks(first, count) {
  gl.bindVertexArray(vaos.link);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.link);
  for (let i = 0; i < 5; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 84, first * 84 + i * 16);
  gl.vertexAttribPointer(6, 1, gl.FLOAT, false, 84, first * 84 + 80);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (LINK_STEPS + 1), count);
}
function drawText(first, count) {
  gl.bindVertexArray(vaos.text);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.text);
  for (let i = 0; i < 4; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 64, first * 64 + i * 16);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
}
function drawCloud(c, fig, now, mode) {
  const p = prog.point;
  common(p, fig, now, mode);
  gl.uniform1f(p.u.uT, c.t); gl.uniform1f(p.u.uArc, c.arc); gl.uniform4fv(p.u.uFrame, c.frame);
  gl.uniform1f(p.u.uPointScale, c.scale); gl.uniform1f(p.u.uLit, c.glow);
  gl.uniform1f(p.u.uBefore, reduced ? c.t : Math.max(0, c.t - 0.03 / c.dur));
  gl.uniform1i(p.u.uSkip, Math.max(1, Math.round(c.n / 2500)));
  gl.uniform1f(p.u.uTimed, c.grows ? 2 : c.was ? 1 : 0); gl.uniform1f(p.u.uClock, fig.clock); gl.uniform1f(p.u.uFade, 0.03);
  bindTex(3, c.pal, p.u.uPalette);
  gl.bindVertexArray(c.vao);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c.n);
}

function drawDials(q, fig, now, mode) {
  if (!q.n) return;
  const p = prog.dial;
  common(p, fig, now, mode);
  gl.uniform4fv(p.u.uFrame, q.frame); gl.uniform1f(p.u.uT, q.t); gl.uniform1f(p.u.uPlain, q.plain);
  gl.uniform3fv(p.u.uHue, q.hues); gl.uniform3f(p.u.uFace, q.face[0], q.face[1], q.face[2]); gl.uniform3f(p.u.uRim, q.rim[0], q.rim[1], q.rim[2]);
  gl.bindVertexArray(q.vao);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.n);
}

function drawMesh(q, fig, now, mode, p = prog.mesh) {
  common(p, fig, now, mode);
  gl.uniform4fv(p.u.uFrame, q.frame); gl.uniform4fv(p.u.uColor, q.color); gl.uniform1fv(p.u.uWidth, q.width);
  gl.uniform1f(p.u.uClock, fig.clock); gl.uniform1f(p.u.uFade, q.fade); gl.uniform1f(p.u.uHeat, q.light); gl.uniform1f(p.u.uFlat, q.flat);
  gl.bindVertexArray(q.vao);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.n);
}

/* What a figure has besides its items: points, lines and dials. Both materials draw them in this order. */
function drawLamps(fig, now) {                // their light on the floor
  for (const c of fig.clouds.values()) if (!c.ground) drawCloud(c, fig, now, 2);
  for (const q of fig.meshes.values()) if (q.timed) drawMesh(q, fig, now, 2);
  for (const q of fig.dials.values()) drawDials(q, fig, now, 2);
}
function drawBelow(fig, now, mesh) {          // below the items. mesh(): the program for the lines
  for (const c of fig.clouds.values()) if (c.ground) drawCloud(c, fig, now, 0);
  for (const q of fig.meshes.values()) drawMesh(q, fig, now, 0, mesh && mesh());
  for (const c of fig.clouds.values()) if (c.under && !c.ground) drawCloud(c, fig, now, 0);
  for (const q of fig.dials.values()) if (q.under) drawDials(q, fig, now, 0);
}
function drawAbove(fig, now) {
  for (const q of fig.dials.values()) if (!q.under) drawDials(q, fig, now, 0);
  for (const c of fig.clouds.values()) if (!c.under && !c.ground) drawCloud(c, fig, now, 0);
}

function draw(fig, now, flowOnly = false) {
  if (fig.look) { drawLook(fig, now, flowOnly); return; }
  lastLookFig = null;
  fine = 1;
  ensureTargets(fig.pw, fig.ph);
  const T = targets, dark = theme.dark, w = fig.pw, h = fig.ph;
  const p = fig.pointer;
  fig.lamp = [fig.w * 0.3 + (p.x - fig.w * 0.3) * 0.55 * p.on, -fig.h * 0.25 - 60 + (p.y + 120) * 0.35 * p.on, 300];
  let data = collect(fig);
  if (data.epoch !== atlas.epoch) data = collect(fig);   // the atlas was full and started again
  const size = (k) => [Math.ceil(w / k), Math.ceil(h / k)];
  gl.enable(gl.BLEND);

  // 1. shadows: the darkest one counts, two shadows do not add
  let [sw, sh] = size(2);
  into(T.shadow, sw, sh);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  if (data.nS) { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); common(prog.shape, fig, now, 1); drawShapes(0, data.nS); gl.blendEquation(gl.FUNC_ADD); }

  // 2. light on the floor + multi-band spectral photon-grid Jacobian caustics
  [sw, sh] = size(4);
  into(T.glow, sw, sh);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.blendFunc(gl.ONE, gl.ONE);
  // Links first, and the strongest light counts: the short pieces of a curve must not add up.
  if (data.nL) { gl.blendEquation(gl.MAX); common(prog.link, fig, now, 2); drawLinks(0, data.nL); gl.blendEquation(gl.FUNC_ADD); }
  if (data.nS) { common(prog.shape, fig, now, 2); drawShapes(0, data.nS); }
  drawLamps(fig, now);

  // 2b. Half-res additive spectral CIE XYZ caustic accumulation pass
  const [cw, ch] = size(2);
  into(T.caustic, cw, ch);
  gl.clear(gl.COLOR_BUFFER_BIT);
  if (data.nS) {
    gl.blendFunc(gl.ONE, gl.ONE);
    common(prog.shape, fig, now, 3);
    drawShapes(0, data.nS);
  }
  gl.disable(gl.BLEND);
  const filter = (pr, from, fw, fh, to, tw, th, threshold) => {
    into(to, tw, th);
    gl.useProgram(pr.p);
    bindTex(0, from.tex, pr.u.uTex);
    gl.uniform2f(pr.u.uTexel, 1 / from.w, 1 / from.h);
    gl.uniform2f(pr.u.uMaxUV, fw / from.w, fh / from.h);
    if (pr.u.uThreshold) gl.uniform1f(pr.u.uThreshold, threshold || 0);
    full();
  };
  filter(prog.down, T.glow, ...size(4), T.glow2, ...size(8));
  filter(prog.down, T.glow2, ...size(8), T.glow3, ...size(16));
  filter(prog.up, T.glow3, ...size(16), T.glow2, ...size(8));
  filter(prog.up, T.glow2, ...size(8), T.glow, ...size(4));

  // 2c. Optical-depth / illuminated-mass volumetric light shafts
  into(T.shaft, ...size(4));
  common(prog.shaft, fig, now);
  bindTex(0, T.glow.tex, prog.shaft.u.uGlow);
  bindTex(1, T.caustic.tex, prog.shaft.u.uCaustic);
  gl.uniform2f(prog.shaft.u.uGlowUV, size(4)[0] / T.glow.w, size(4)[1] / T.glow.h);
  gl.uniform2f(prog.shaft.u.uCausticUV, cw / T.caustic.w, ch / T.caustic.h);
  full();

  // 3. floor backdrop (with shadows, spectral caustics, and volumetric shafts)
  into(T.floorBuf, w, h);
  const fl = prog.floor;
  common(fl, fig, now);
  bindTex(0, T.shadow.tex, fl.u.uShadow); bindTex(1, T.glow.tex, fl.u.uGlow);
  bindTex(2, T.caustic.tex, fl.u.uCaustic); bindTex(3, T.shaft.tex, fl.u.uShaft);
  gl.uniform2f(fl.u.uShadowUV, size(2)[0] / T.shadow.w, size(2)[1] / T.shadow.h);
  gl.uniform2f(fl.u.uGlowUV, size(4)[0] / T.glow.w, size(4)[1] / T.glow.h);
  gl.uniform2f(fl.u.uCausticUV, cw / T.caustic.w, ch / T.caustic.h);
  gl.uniform2f(fl.u.uShaftUV, size(4)[0] / T.shaft.w, size(4)[1] / T.shaft.h);
  gl.uniform3fv(fl.u.uFloorA, theme.floorA); gl.uniform3fv(fl.u.uFloorB, theme.floorB); gl.uniform3fv(fl.u.uDot, theme.dot); gl.uniform3fv(fl.u.uEdge, theme.edge); gl.uniform1f(fl.u.uFade, Math.min(110, fig.h * 0.36)); gl.uniform1f(fl.u.uRound, Math.min(190, fig.h * 0.5, fig.w * 0.5));
  gl.uniform3f(fl.u.uPointer, p.x, p.y, p.on); gl.uniform1f(fl.u.uGrid, fig.grid);
  const rip = new Float32Array(24), ripC = new Float32Array(18);
  fig.ripples.slice(0, 6).forEach((r, i) => { rip.set([r.x, r.y, r.t, r.r], 4 * i); ripC.set([r.c[0], r.c[1], r.c[2]], 3 * i); });
  gl.uniform4fv(fl.u.uRipple, rip); gl.uniform3fv(fl.u.uRippleColor, ripC);
  full();

  // Copy floor backdrop into T.main so optical crystal shapes can refract T.floorBuf with zero feedback hazard
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.floorBuf.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.main.fbo);
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  into(T.main, w, h);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  // From the ground up: clouds on the ground, lines, clouds under the shapes, the optical crystal shapes, and the other clouds.
  drawBelow(fig, now);
  for (const r of data.runs) {
    if (r.kind === "shape") {
      common(prog.shape, fig, now, 0);
      bindTex(0, T.floorBuf.tex, prog.shape.u.uBackdrop);
      gl.uniform2f(prog.shape.u.uBackUV, w / T.floorBuf.w, h / T.floorBuf.h);
      drawShapes(r.first, r.count);
    }
    else if (r.kind === "link") { common(prog.link, fig, now, 0); drawLinks(r.first, r.count); }
    else if (r.kind === "poly") { common(prog.poly, fig, now); gl.bindVertexArray(vaos.poly); gl.drawArrays(gl.TRIANGLES, r.first, r.count); }
  }
  drawAbove(fig, now);

  // 3b. Transform-Feedback GPGPU curl-noise micro-sparkles reacting to active caustics & glow
  if (sparks && !reduced) {
    const dtSp = sparks.lastNow ? Math.min(0.04, Math.max(0.001, now - sparks.lastNow)) : 0.016;
    if (dtSp > 0.004) {
      sparks.lastNow = now;
      const next = 1 - sparks.idx;
      gl.useProgram(prog.sparkUpd.p);
      gl.uniform1f(prog.sparkUpd.u.uDt, dtSp);
      gl.uniform1f(prog.sparkUpd.u.uTime, now);
      gl.bindVertexArray(sparks.updV[sparks.idx]);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, sparks.tf);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, sparks.buf[next]);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, SPARK_N);
      gl.endTransformFeedback();
      gl.disable(gl.RASTERIZER_DISCARD);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      sparks.idx = next;
    }
    gl.blendFunc(gl.ONE, gl.ONE);
    common(prog.sparkDraw, fig, now);
    bindTex(0, T.glow.tex, prog.sparkDraw.u.uGlow);
    bindTex(1, T.caustic.tex, prog.sparkDraw.u.uCaustic);
    gl.uniform2f(prog.sparkDraw.u.uGlowUV, size(4)[0] / T.glow.w, size(4)[1] / T.glow.h);
    gl.uniform2f(prog.sparkDraw.u.uCausticUV, cw / T.caustic.w, ch / T.caustic.h);
    gl.bindVertexArray(sparks.drwV[sparks.idx]);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, SPARK_N);
    gl.bindVertexArray(null);
  }
  gl.disable(gl.BLEND);

  // 4. bloom
  if (dark) {
    const B = T.bloom;
    filter(prog.down, T.main, w, h, B[0], ...size(2), 0.62);
    for (let i = 1; i < 4; i++) filter(prog.down, B[i - 1], ...size(2 ** i), B[i], ...size(2 ** (i + 1)));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = 3; i > 0; i--) filter(prog.up, B[i], ...size(2 ** (i + 1)), B[i - 1], ...size(2 ** i));
    gl.disable(gl.BLEND);
  }

  // 5. to the screen
  into(null, w, h);
  gl.useProgram(prog.out.p);
  bindTex(0, T.main.tex, prog.out.u.uTex); bindTex(1, T.bloom[0].tex, prog.out.u.uBloom);
  gl.uniform2f(prog.out.u.uUV, w / T.main.w, h / T.main.h);
  gl.uniform2f(prog.out.u.uBloomUV, size(2)[0] / T.bloom[0].w, size(2)[1] / T.bloom[0].h);
  gl.uniform1f(prog.out.u.uBloomK, dark ? 0.26 : 0);
  gl.uniform2f(prog.out.u.uSize, fig.w, fig.h); gl.uniform1f(prog.out.u.uFade, 34);
  full();
  // The text is the last step: no glow over the letters.
  if (data.nT) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); common(prog.text, fig, now); bindTex(0, atlas.tex, prog.text.u.uAtlas); drawText(0, data.nT); gl.disable(gl.BLEND); }
  present(fig, w, h);
}

function present(fig, w, h) {
  fig.cx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
  if (!fig.shown && fig.filled) { fig.shown = true; post({ type: "drawn", id: fig.id }); }
}

function frame(ms) {
  looping = false;
  if (lost || !gl || !theme || !fontsReady) return;
  if (!open && !(open = !waits && compiled())) { loop(); return; }
  if (clock.behind) { loop(); return; }
  clock.ask();
  const now = ms / 1000, dt = Math.min(0.05, last ? now - last : 0.016), gap = last ? 1000 * (now - last) : 0;
  const t0 = performance.now();
  let again = false, drew = false, timed = false, later = false, next = null;      // later: a figure waits for its programs. next: a figure outside the window that has no picture yet
  for (const fig of figures.values()) {
    if (!fig.w || !fig.h) continue;
    if (!fig.ready) { later = true; continue; }
    if (!fig.visible) { if (!fig.shown && fig.dirty && fig.filled && !next) next = fig; continue; }
    const st = fig.step(dt);
    // On a slow chip, the pictures of a motion have fewer pixels (see Pace). Its last picture always has all of them.
    const quick = st === 3 && fig.look > 0, againFig = (st & 1) !== 0, fullRedraw = fig.dirty || (st & 2) !== 0 || (fig.fine < 1 && !quick), first = quick && !timed;
    if (fullRedraw || againFig) {
      fig.dirty = false; fig.fine = quick ? fig.pace.fine : 1;
      if (first) { timed = true; clock.begin({ fig, fine: fig.fine }); }
      draw(fig, now, !fullRedraw); drew = true;
      if (first) clock.end(gap);
    }
    if (againFig) again = true;
  }
  if (next && !drew) { next.step(dt); next.dirty = false; draw(next, now); }      // it's there when the reader comes, and it never disturbs a motion
  if (drew) {
    stats.frames++;
    stats.cpu.add(performance.now() - t0);
    if (stats.lastFrame && last) stats.gaps.add(ms - stats.lastFrame);
    stats.lastFrame = ms;
  }
  last = again ? now : 0;
  if (!again) stats.lastFrame = 0;
  if (again || next || later) loop();
}
function loop() {
  if (looping) return;
  looping = true;
  if (self.requestAnimationFrame) self.requestAnimationFrame(frame);
  else setTimeout(() => frame(performance.now()), 16);
}

/* ---------------------------------------------------------------- messages */
self.onmessage = async ({ data: m }) => {
  const fig = m.id != null ? figures.get(m.id) : null, cloud = fig && fig.clouds.get(m.layer || 0);
  try {
    switch (m.type) {
      case "init":
        theme = m.theme;
        reduced = m.reduced;
        waits = !!m.wait;
        canvas = new OffscreenCanvas(64, 64);
        setup();
        canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; post({ type: "lost" }); });
        canvas.addEventListener("webglcontextrestored", () => { lost = false; setup(); post({ type: "restored" }); loop(); });
        // Wait for the fonts before the first picture. A worker that asks for a font too
        // early gets the font of the system, and it remembers that answer.
        if (self.fonts && self.FontFace) {
          const load = Promise.allSettled(m.fonts.map(async (f) => { const face = new FontFace(f.family, `url(${f.url})`, { weight: f.weight || "100 900", style: "normal" }); await face.load(); self.fonts.add(face); }));
          fontReport = (await Promise.race([load, new Promise((done) => setTimeout(done, 2500, []))])) || [];
        }
        fontsReady = true;
        for (const r of fontReport) if (r.status === "rejected") post({ type: "note", message: `a font did not load: ${r.reason}` });
        post({ type: "ready", halfFloat });
        break;
      case "go": if (waits) { waits = false; if (gl && !lost) startLook(); } break;
      case "add": figures.set(m.id, new Figure(m)); break;
      case "remove": if (fig) { if (lastLookFig === fig) lastLookFig = null; for (const q of fig.clouds.values()) q.free(); for (const q of fig.meshes.values()) q.free(); for (const q of fig.dials.values()) q.free(); figures.delete(m.id); } break;
      case "resize": if (fig) fig.resize(m); break;
      case "items": if (fig) { fig.look = LOOK[m.look] || 0; fig.update(m.items, m.instant); } break;
      case "grid": if (fig) { fig.grid = m.value; fig.dirty = true; } break;
      case "cloud": if (fig) { if (cloud) cloud.free(); fig.clouds.set(m.layer || 0, new Cloud(m)); fig.dirty = true; } break;
      case "cloud-frame": if (cloud) { cloud.frame = m.frame; if (m.scale) cloud.scale = m.scale; fig.dirty = true; } break;
      case "cloud-move": if (cloud) { cloud.move(m.to, m.data, m.duration, m.instant || reduced, m.was, m.grows); if (m.lit != null) cloud.lit = m.lit; fig.dirty = true; } break;
      case "cloud-clear": if (cloud) { cloud.free(); fig.clouds.delete(m.layer || 0); fig.dirty = true; } break;
      case "cloud-colors": if (cloud) { cloud.colors(m.palette); fig.dirty = true; } break;
      case "mesh": if (fig) { const q = fig.meshes.get(m.layer); if (q) q.set(m); else fig.meshes.set(m.layer, new Mesh(m)); fig.dirty = true; } break;
      case "mesh-frame": if (fig) { const q = fig.meshes.get(m.layer); if (q) q.frame = m.frame; fig.dirty = true; } break;
      case "mesh-colors": if (fig) { const q = fig.meshes.get(m.layer); if (q) q.colors(m.kinds); fig.dirty = true; } break;
      case "dials": if (fig) { const q = fig.dials.get(m.layer); if (reduced) m.instant = true; if (q) q.set(m); else fig.dials.set(m.layer, new Dials(m)); fig.dirty = true; } break;
      case "dials-frame": if (fig) { const q = fig.dials.get(m.layer); if (q) q.frame = m.frame; fig.dirty = true; } break;
      case "dials-colors": if (fig) { const q = fig.dials.get(m.layer); if (q) q.colors(m.palette); fig.dirty = true; } break;
      case "clock": if (fig) { fig.goal = m.to; if (m.time > 0 && !reduced) fig.rate = Math.abs(m.to - fig.clock) / m.time; else fig.clock = m.to; fig.dirty = true; } break;
      case "pointer": if (fig) { const p = fig.pointer; if (m.on && p.on < 0.02) { p.x = m.x; p.y = m.y; } p.tx = m.x; p.ty = m.y; p.to = m.on && !reduced ? 1 : 0; } break;
      case "visible": if (fig) { fig.visible = m.on; fig.dirty = true; } break;
      case "theme": theme = m.theme; lastLookFig = null; for (const f of figures.values()) f.dirty = true; break;
      case "reduced": reduced = m.on; break;
      case "stats": {
        const q = (a, p) => { const s = a.sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : null; };
        post({ type: "stats", token: m.token, frames: stats.frames, fine: Math.min(1, ...[...figures.values()].filter((f) => f.visible).map((f) => f.pace.fine)), cpu50: q(stats.cpu.newest(), 0.5), cpu99: q(stats.cpu.newest(), 0.99), gap50: q(stats.gaps.newest(), 0.5), gap99: q(stats.gaps.newest(), 0.99), gapMax: q(stats.gaps.newest(), 1), figures: figures.size, fonts: fontsReady });
        if (m.reset) { stats.frames = 0; stats.cpu.clear(); stats.gaps.clear(); }
        return;
      }
      default: return;
    }
    if (gl && !lost) loop();
  } catch (err) {
    post({ type: "error", message: String(err && err.message ? err.message : err) });
  }
};

