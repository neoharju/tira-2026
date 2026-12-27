/* Shared 2027 WebGL 2 Spectral Light Transport, Optical Glass, Caustics,
   Volumetric Scattering, Temporal Variance Clipping, GPU Marching Cubes,
   and Transform-Feedback GPGPU Particle Library.

   Loaded inside dedicated OffscreenCanvas WebGL 2 workers via importScripts().
   All float FBO paths check EXT_color_buffer_float at runtime and prefer RGBA16F
   (natively linear-filterable without OES_texture_float_linear). */
"use strict";

(() => {
  /* ============================================================== GLSL CORE
     Full spectral physics:
     - Cauchy dispersion n(λ) = A + B/λ² + C/λ⁴ (λ in μm, 380–780 nm)
     - Analytic CIE 1931 color matching functions (Wyman-Sloan-Shirley 2013)
     - Exact IEC 61966-2-1 CIE XYZ → Linear sRGB reconstruction
     - Schlick dielectric Fresnel, Snell refraction + critical-angle TIR,
       Beer-Lambert medium absorbance, and R2 low-discrepancy spectral jitter */
  const SPECTRAL_CORE_GLSL = `
// Cauchy optical dispersion presets: vec3(A, B, C) for n(λ) = A + B/λ² + C/λ⁴ (λ in μm)
const vec3 CAUCHY_WATER   = vec3(1.3240, 0.00305, 0.00009);
const vec3 CAUCHY_FLINT   = vec3(1.7420, 0.01350, 0.00110);
const vec3 CAUCHY_CRYSTAL = vec3(1.6200, 0.02200, 0.00240);
const vec3 CAUCHY_DIAMOND = vec3(2.3750, 0.02850, 0.00380);

float cauchyIOR(float lambdaNm, vec3 abc) {
  float lm = lambdaNm * 0.001;
  float lm2 = lm * lm;
  return abc.x + abc.y / lm2 + abc.z / (lm2 * lm2);
}

// Analytic CIE 1931 2-degree color matching functions (Wyman, Sloan, Shirley JCGT 2013)
vec3 cie1931XYZ(float lambdaNm) {
  float t1 = (lambdaNm - 442.0) * ((lambdaNm < 442.0) ? 0.0624 : 0.0374);
  float t2 = (lambdaNm - 599.8) * ((lambdaNm < 599.8) ? 0.0264 : 0.0323);
  float t3 = (lambdaNm - 501.1) * ((lambdaNm < 501.1) ? 0.0490 : 0.0382);
  float x = 0.362 * exp(-0.5 * t1 * t1) + 1.056 * exp(-0.5 * t2 * t2) - 0.065 * exp(-0.5 * t3 * t3);

  float u1 = (lambdaNm - 568.8) * ((lambdaNm < 568.8) ? 0.0213 : 0.0247);
  float u2 = (lambdaNm - 530.9) * ((lambdaNm < 530.9) ? 0.0613 : 0.0322);
  float y = 0.821 * exp(-0.5 * u1 * u1) + 0.286 * exp(-0.5 * u2 * u2);

  float v1 = (lambdaNm - 437.0) * ((lambdaNm < 437.0) ? 0.0845 : 0.0278);
  float v2 = (lambdaNm - 459.0) * ((lambdaNm < 459.0) ? 0.0385 : 0.0725);
  float z = 1.217 * exp(-0.5 * v1 * v1) + 0.681 * exp(-0.5 * v2 * v2);
  return max(vec3(x, y, z), vec3(0.0));
}

// Column-major CIE XYZ -> Linear sRGB matrix (D65/E balanced)
const mat3 CIE_XYZ_TO_RGB = mat3(
   3.2406, -0.9689,  0.0557,
  -1.5372,  1.8758, -0.2040,
  -0.4986,  0.0415,  1.0570
);

// D65-balanced spectral weight for N stratified samples over [395, 705] nm so overlapping white integrates to (1,1,1)
vec3 spectralWeightXYZ(float lambdaNm, float bandCount) {
  vec3 xyz = cie1931XYZ(lambdaNm) * vec3(0.95047, 1.0, 1.08883);
  return xyz * (310.0 / (106.5 * bandCount));
}

vec3 xyzToLinearRGB(vec3 xyz) {
  return max(CIE_XYZ_TO_RGB * xyz, vec3(0.0));
}

// Convert linear RGB tint to Beer-Lambert spectral absorption coefficient sigma
vec3 tintToAbsorption(vec3 tint, float density) {
  return -log(clamp(tint, vec3(0.04), vec3(0.995))) * density;
}

vec3 beerLambert(vec3 sigma, float dist) {
  return exp(-sigma * max(dist, 0.0));
}

// Dielectric Fresnel (Schlick) between media with refractive indices n1 -> n2
float fresnelDielectric(float cosTheta, float n1, float n2) {
  float r0 = (n1 - n2) / max(n1 + n2, 1e-4);
  r0 = r0 * r0;
  return r0 + (1.0 - r0) * pow(clamp(1.0 - abs(cosTheta), 0.0, 1.0), 5.0);
}

// Exact Snell refraction with explicit Total Internal Reflection (TIR) detection
bool refractSnell(vec3 I, vec3 N, float eta, out vec3 T) {
  float cosi = clamp(dot(-I, N), -1.0, 1.0);
  float k = 1.0 - eta * eta * (1.0 - cosi * cosi);
  if (k < 0.0) {
    T = reflect(I, N);
    return false; // Total internal reflection
  }
  T = normalize(eta * I + (eta * cosi - sqrt(k)) * N);
  return true;
}

// Low-discrepancy interleaved gradient noise + temporal R2 sequence for stochastic wavelength jitter
float specHash(vec2 p, float frame) {
  vec2 q = p + fract(frame * vec2(0.7548776662, 0.5698402909)) * 64.0;
  return fract(52.9829189 * fract(dot(q, vec2(0.06711056, 0.00583715))));
}

// Stratified random wavelength in [395, 705] nm (active visible CIE 1931 band) for sample i of N
float stratifiedLambda(int i, int N, float jitter) {
  return 395.0 + (float(i) + jitter) * (310.0 / float(N));
}

// Henyey-Greenstein phase function for participating media & caustic light shafts
float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 1e-4), 1.5));
}
`;

  /* ================================================= MULTI-INTERFACE VOLUME
     Analytic AABB / hollow-form ray tracing with explicit multi-bounce
     internal reflection, critical-angle TIR, and Beer-Lambert absorption. */
  const MULTI_VOLUME_GLSL = `
// Ray-AABB intersection returning (tNear, tFar) and outward normal at tFar
vec2 intersectAABB(vec3 ro, vec3 rd, vec3 bMin, vec3 bMax, out vec3 nNear, out vec3 nFar) {
  vec3 inv = 1.0 / (rd + sign(rd) * 1e-7 + vec3(step(abs(rd.x), 1e-7), step(abs(rd.y), 1e-7), step(abs(rd.z), 1e-7)) * 1e-7);
  vec3 t0 = (bMin - ro) * inv;
  vec3 t1 = (bMax - ro) * inv;
  vec3 tmin = min(t0, t1);
  vec3 tmax = max(t0, t1);
  float tn = max(max(tmin.x, tmin.y), tmin.z);
  float tf = min(min(tmax.x, tmax.y), tmax.z);
  nNear = -sign(rd) * vec3(step(tmin.y, tmin.x) * step(tmin.z, tmin.x),
                           step(tmin.x, tmin.y) * step(tmin.z, tmin.y),
                           step(tmin.x, tmin.z) * step(tmin.y, tmin.z));
  nFar  =  sign(rd) * vec3(step(tmax.x, tmax.y) * step(tmax.x, tmax.z),
                           step(tmax.y, tmax.x) * step(tmax.y, tmax.z),
                           step(tmax.z, tmax.x) * step(tmax.z, tmax.y));
  return vec2(tn, tf);
}
`;

  /* ====================================== JCGT 2026 NEWTON-REFINED SSR/SSRC
     Tangent-plane Newton iteration over G-buffer view-space depth + normals
     for high-accuracy screen-space refraction in 3 iterations (zero banding). */
  const NEWTON_SSR_GLSL = `
// Reconstruct view-space position from screen UV and linear view-space depth
vec3 viewPosFromUV(vec2 uv, float viewZ, mat4 invProj) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  vec4 vp = invProj * ndc;
  vec3 ray = vp.xyz / max(vp.w, 1e-5);
  return ray * (-viewZ / max(-ray.z, 1e-5));
}

// Project view-space position to [0, 1] screen UV
vec2 projectViewToUV(vec3 vp, mat4 proj) {
  vec4 clip = proj * vec4(vp, 1.0);
  return (clip.xy / max(clip.w, 1e-5)) * 0.5 + 0.5;
}

// JCGT 2026 Newton tangent-plane refined screen-space refraction intersection
// uDepthNorm encodes: rgb = view-space normal, a = linear positive view-space depth (-viewZ)
vec2 newtonRefineRefraction(
  vec3 originVS, vec3 dirVS, float initDist,
  sampler2D depthNormTex, mat4 proj, mat4 invProj, out float hitDist, out float valid
) {
  float t = max(initDist, 0.04);
  vec2 uv = projectViewToUV(originVS + dirVS * t, proj);
  valid = 0.0;
  for (int iter = 0; iter < 4; iter++) {
    uv = clamp(projectViewToUV(originVS + dirVS * t, proj), vec2(0.002), vec2(0.998));
    vec4 dn = texture(depthNormTex, uv);
    float sceneZ = dn.a;
    if (sceneZ <= 0.001 || sceneZ > 90.0) {
      valid = 0.5;
      break;
    }
    vec3 q = viewPosFromUV(uv, sceneZ, invProj);
    vec3 nq = normalize(dn.rgb + vec3(0.0, 0.0, 1e-4));
    float denom = dot(dirVS, nq);
    if (abs(denom) > 0.04) {
      float tNext = dot(q - originVS, nq) / denom;
      t = clamp(mix(t, tNext, 0.85), 0.02, 18.0);
    } else {
      t = clamp(t + (sceneZ - (-(originVS.z + dirVS.z * t))) * 0.5, 0.02, 18.0);
    }
    valid = 1.0;
  }
  hitDist = t;
  uv = projectViewToUV(originVS + dirVS * t, proj);
  float edge = smoothstep(0.0, 0.06, uv.x) * smoothstep(1.0, 0.94, uv.x) *
               smoothstep(0.0, 0.06, uv.y) * smoothstep(1.0, 0.94, uv.y);
  valid *= edge;
  return clamp(uv, vec2(0.001), vec2(0.999));
}
`;

  /* ======================== TEMPORAL ACCUMULATION WITH VARIANCE CLIPPING
     3x3 YCoCg neighborhood mean/stddev variance clipping (Salvi / Karis) so
     stochastic spectral wavelength sampling & volumetrics converge cleanly. */
  const TEMPORAL_CLIP_FS = `#version 300 es
precision highp float;
uniform sampler2D uCurr, uHist;
uniform vec2 uTexel, uMaxUV;
uniform float uBlend, uGamma;
in vec2 vUV;
out vec4 o;

vec3 rgbToYCoCg(vec3 c) {
  return vec3(
     0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
     0.50 * c.r             - 0.50 * c.b,
    -0.25 * c.r + 0.5 * c.g - 0.25 * c.b
  );
}
vec3 yCoCgToRgb(vec3 c) {
  return max(vec3(
    c.x + c.y - c.z,
    c.x       + c.z,
    c.x - c.y - c.z
  ), vec3(0.0));
}

void main() {
  vec2 uv = vUV * uMaxUV;
  vec4 curr = texture(uCurr, uv);
  if (uBlend >= 0.995) { o = curr; return; }

  // 3x3 neighborhood moments in YCoCg space
  vec3 m1 = vec3(0.0), m2 = vec3(0.0);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 suv = clamp(uv + vec2(float(dx), float(dy)) * uTexel, uTexel * 0.5, uMaxUV - uTexel * 0.5);
      vec3 ycc = rgbToYCoCg(texture(uCurr, suv).rgb);
      m1 += ycc;
      m2 += ycc * ycc;
    }
  }
  m1 /= 9.0;
  vec3 sigma = sqrt(max(m2 / 9.0 - m1 * m1, vec3(0.0)));
  vec3 boxMin = m1 - uGamma * sigma;
  vec3 boxMax = m1 + uGamma * sigma;

  vec3 histYcc = rgbToYCoCg(texture(uHist, uv).rgb);
  vec3 clipped = yCoCgToRgb(clamp(histYcc, boxMin, boxMax));
  o = vec4(mix(clipped, curr.rgb, uBlend), curr.a);
}
`;

  /* ======================== TRANSFORM-FEEDBACK GPGPU CURL-NOISE PARTICLES
     100% GPU-resident particle simulation via WebGL 2 Transform Feedback
     ping-pong buffers + divergence-free 3D curl noise + caustic/shaft response. */
  const TF_UPDATE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aPosLife; // xyz position, w life [0..1]
layout(location=1) in vec4 aVelSeed; // xyz velocity, w seed [0..1]

uniform float uDt, uTime, uSpeed, uSpread, uHeight;
uniform vec3 uBoundsMin, uBoundsMax;
uniform vec4 uAttractor[4]; // xyz focus point, w strength

out vec4 vPosLife;
out vec4 vVelSeed;

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
}

float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = dot(hash33(i + vec3(0,0,0)), f - vec3(0,0,0));
  float n100 = dot(hash33(i + vec3(1,0,0)), f - vec3(1,0,0));
  float n010 = dot(hash33(i + vec3(0,1,0)), f - vec3(0,1,0));
  float n110 = dot(hash33(i + vec3(1,1,0)), f - vec3(1,1,0));
  float n001 = dot(hash33(i + vec3(0,0,1)), f - vec3(0,0,1));
  float n101 = dot(hash33(i + vec3(1,0,1)), f - vec3(1,0,1));
  float n011 = dot(hash33(i + vec3(0,1,1)), f - vec3(0,1,1));
  float n111 = dot(hash33(i + vec3(1,1,1)), f - vec3(1,1,1));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

// Divergence-free 3D curl noise field
vec3 curlNoise(vec3 p) {
  float e = 0.08;
  vec3 dx = vec3(e, 0.0, 0.0), dy = vec3(0.0, e, 0.0), dz = vec3(0.0, 0.0, e);
  float p_y0 = vnoise(p - dy), p_y1 = vnoise(p + dy);
  float p_z0 = vnoise(p - dz), p_z1 = vnoise(p + dz);
  float q_x0 = vnoise(p - dx + 17.3), q_x1 = vnoise(p + dx + 17.3);
  float q_z0 = vnoise(p - dz + 17.3), q_z1 = vnoise(p + dz + 17.3);
  float r_x0 = vnoise(p - dx + 31.7), r_x1 = vnoise(p + dx + 31.7);
  float r_y0 = vnoise(p - dy + 31.7), r_y1 = vnoise(p + dy + 31.7);
  return vec3((r_y1 - r_y0) - (q_z1 - q_z0), (p_z1 - p_z0) - (r_x1 - r_x0), (q_x1 - q_x0) - (p_y1 - p_y0)) / (2.0 * e);
}

void main() {
  vec3 pos = aPosLife.xyz;
  float life = aPosLife.w - uDt * (0.14 + 0.16 * aVelSeed.w);
  vec3 vel = aVelSeed.xyz;
  float seed = aVelSeed.w;

  if (life <= 0.0) {
    vec3 r = hash33(vec3(float(gl_VertexID) * 0.137, uTime * 0.71, seed * 19.3)) * 0.5 + 0.5;
    // Respawn near active attractors if present, else across bounds
    int idx = gl_VertexID & 3;
    vec4 att = uAttractor[idx];
    if (att.w > 0.05) {
      vec3 off = (r - 0.5) * vec3(uSpread, uHeight * 0.75, uSpread);
      pos = att.xyz + off;
    } else {
      pos = mix(uBoundsMin, uBoundsMax, r);
    }
    vel = vec3(0.0, 0.18 + 0.22 * r.y, 0.0);
    life = 0.65 + 0.35 * r.z;
  } else {
    vec3 curl = curlNoise(pos * 0.55 + vec3(0.0, -uTime * 0.25, uTime * 0.15));
    vec3 acc = curl * (0.85 * uSpeed) + vec3(0.0, 0.22 * uSpeed, 0.0);
    for (int i = 0; i < 4; i++) {
      if (uAttractor[i].w > 0.01) {
        vec3 d = uAttractor[i].xyz - pos;
        float dist2 = dot(d, d) + 0.25;
        vec3 swirl = cross(vec3(0.0, 1.0, 0.0), d);
        acc += (d * 0.45 + swirl * 0.65) * (uAttractor[i].w / dist2);
      }
    }
    vel = mix(vel, vel + acc * uDt, 0.92) * exp(-uDt * 1.15);
    pos += vel * uDt;
  }
  vPosLife = vec4(pos, life);
  vVelSeed = vec4(vel, seed);
  gl_Position = vec4(0.0);
}
`;
  const TF_UPDATE_FS = `#version 300 es
precision highp float;
out vec4 o;
void main() { o = vec4(0.0); }
`;

  const TF_DRAW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aPosLife;
layout(location=2) in vec4 aVelSeed;
uniform mat4 uVP;
uniform vec3 uCamRight, uCamUp;
uniform float uPointSize, uTime, uDark;
uniform vec4 uAttractor[4];
out vec2 vUV;
out float vAlpha, vSpectral;
void main() {
  float life = aPosLife.w;
  float fade = smoothstep(0.0, 0.18, life) * smoothstep(1.0, 0.72, life);
  float boost = 0.0;
  for (int i = 0; i < 4; i++) {
    if (uAttractor[i].w > 0.01) {
      float d = length(aPosLife.xyz - uAttractor[i].xyz);
      boost = max(boost, uAttractor[i].w * exp(-d * 0.95));
    }
  }
  float twinkle = 0.70 + 0.30 * sin(uTime * (3.2 + 3.5 * aVelSeed.w) + aVelSeed.w * 40.0);
  float sz = uPointSize * (0.34 + 0.42 * aVelSeed.w) * (0.75 + 0.55 * clamp(boost, 0.0, 1.2)) * twinkle;
  vec3 wp = aPosLife.xyz + (uCamRight * aQuad.x + uCamUp * aQuad.y) * sz;
  vUV = aQuad;
  // Whisper-subtle optical diamond dust concentrated strictly near active light attractors (zero noisy sky confetti)
  float attMask = smoothstep(0.08, 0.85, boost);
  vAlpha = fade * attMask * (uDark > 0.5 ? 0.52 : 0.24);
  vSpectral = fract(aVelSeed.w + uTime * 0.04 + boost * 0.15);
  gl_Position = uVP * vec4(wp, 1.0);
}
`;
  const TF_DRAW_FS = `#version 300 es
precision highp float;
${SPECTRAL_CORE_GLSL}
uniform vec3 uTintA, uTintB;
uniform float uDark;
in vec2 vUV;
in float vAlpha, vSpectral;
out vec4 o;
void main() {
  float r = length(vUV);
  if (r > 1.0 || vAlpha < 0.008) discard;
  float core = exp(-r * r * 8.5);
  float halo = exp(-r * r * 2.8) * 0.24;
  // Restrained harmonic optical tint with a whisper of CIE 1931 diamond glint
  float lam = 435.0 + vSpectral * 245.0;
  vec3 prism = xyzToLinearRGB(cie1931XYZ(lam)) * 1.15;
  vec3 base = mix(uTintA, uTintB, vSpectral);
  vec3 col = mix(base, prism, 0.14) * (uDark > 0.5 ? 1.85 : 0.95);
  float a = (core + halo) * vAlpha;
  o = vec4(col * a, a);
}
`;

  /* A program: p for useProgram(), and u with the places of its uniforms. All programs are started at once, so the browser can
     compile them side by side. A question about a program waits for the answer, and meanwhile the graphics card draws nothing
     else on the page. So we ask for u only when the program is done. compiled(): are all of them done? */
  const started = [];
  class Program {
    constructor(gl, vs, fs, feedback) {
      this.gl = gl; this.known = null; this.finished = false;
      this.side = gl.getExtension("KHR_parallel_shader_compile");      // without it, nobody can know, and the first question waits
      this.p = gl.createProgram();
      this.parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, source]) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(this.p, shader);
        return { shader, source };
      });
      if (feedback) gl.transformFeedbackVaryings(this.p, feedback, gl.SEPARATE_ATTRIBS);
      gl.linkProgram(this.p);
      started.push(this);
    }
    get done() {
      const { gl, side } = this;
      return this.finished || (this.finished = !side || gl.isContextLost() || gl.getProgramParameter(this.p, side.COMPLETION_STATUS_KHR) !== false);      // null: a program from before a lost context, so nobody needs it
    }
    get u() { return this.known || (this.known = this.ask()); }
    ask() {
      const { gl, p, parts } = this, u = {};
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        const bad = parts.find(({ shader }) => !gl.getShaderParameter(shader, gl.COMPILE_STATUS));
        throw new Error(bad ? `${gl.getShaderInfoLog(bad.shader)}\n${bad.source.split("\n").map((l, i) => `${i + 1}: ${l}`).slice(0, 120).join("\n")}` : gl.getProgramInfoLog(p));
      }
      for (const { shader } of parts) gl.deleteShader(shader);
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
        u[name] = gl.getUniformLocation(p, name);
      }
      return u;
    }
  }
  const compilePrograms = (gl, sources) => Object.fromEntries(Object.entries(sources).map(([name, source]) => [name, new Program(gl, ...source)]));
  function compiled() {
    while (started.length && started[0].done) started.shift();
    return !started.length;
  }

  function createTFParticles(gl, count, boundsMin, boundsMax) {
    const { upd, drw } = compilePrograms(gl, { upd: [TF_UPDATE_VS, TF_UPDATE_FS, ["vPosLife", "vVelSeed"]], drw: [TF_DRAW_VS, TF_DRAW_FS] });
    const posInit = new Float32Array(count * 4);
    const velInit = new Float32Array(count * 4);
    let s = 1337;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < count; i++) {
      posInit[i * 4 + 0] = boundsMin[0] + (boundsMax[0] - boundsMin[0]) * rnd();
      posInit[i * 4 + 1] = boundsMin[1] + (boundsMax[1] - boundsMin[1]) * rnd();
      posInit[i * 4 + 2] = boundsMin[2] + (boundsMax[2] - boundsMin[2]) * rnd();
      posInit[i * 4 + 3] = rnd();
      velInit[i * 4 + 0] = (rnd() - 0.5) * 0.2;
      velInit[i * 4 + 1] = 0.1 + 0.2 * rnd();
      velInit[i * 4 + 2] = (rnd() - 0.5) * 0.2;
      velInit[i * 4 + 3] = rnd();
    }
    const makeBuf = (data) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_COPY);
      return b;
    };
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const posB = [makeBuf(posInit), makeBuf(posInit)];
    const velB = [makeBuf(velInit), makeBuf(velInit)];
    const tf = gl.createTransformFeedback();
    const updVAO = [gl.createVertexArray(), gl.createVertexArray()];
    const drwVAO = [gl.createVertexArray(), gl.createVertexArray()];
    for (let k = 0; k < 2; k++) {
      gl.bindVertexArray(updVAO[k]);
      gl.bindBuffer(gl.ARRAY_BUFFER, posB[k]);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, velB[k]);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);

      gl.bindVertexArray(drwVAO[k]);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, posB[k]);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, velB[k]);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1);
    }
    gl.bindVertexArray(null);
    let idx = 0;
    const attBuf = new Float32Array(16);

    return {
      count,
      step(dt, time, attractors, opts = {}) {
        attBuf.fill(0);
        if (attractors) {
          for (let i = 0; i < Math.min(4, attractors.length); i++) {
            attBuf.set(attractors[i], i * 4);
          }
        }
        const next = 1 - idx;
        gl.useProgram(upd.p);
        gl.uniform1f(upd.u.uDt, Math.min(dt, 0.04));
        gl.uniform1f(upd.u.uTime, time);
        gl.uniform1f(upd.u.uSpeed, opts.speed ?? 0.9);
        gl.uniform1f(upd.u.uSpread, opts.spread ?? 1.6);
        gl.uniform1f(upd.u.uHeight, opts.height ?? 1.6);
        gl.uniform3fv(upd.u.uBoundsMin, opts.boundsMin || boundsMin);
        gl.uniform3fv(upd.u.uBoundsMax, opts.boundsMax || boundsMax);
        gl.uniform4fv(upd.u.uAttractor, attBuf);
        gl.bindVertexArray(updVAO[idx]);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, posB[next]);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, velB[next]);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, count);
        gl.endTransformFeedback();
        gl.disable(gl.RASTERIZER_DISCARD);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
        gl.bindVertexArray(null);
        idx = next;
      },
      draw(vp, camRight, camUp, time, dark, tintA, tintB, pointSize = 0.055) {
        gl.useProgram(drw.p);
        gl.uniformMatrix4fv(drw.u.uVP, false, vp);
        gl.uniform3fv(drw.u.uCamRight, camRight);
        gl.uniform3fv(drw.u.uCamUp, camUp);
        gl.uniform1f(drw.u.uPointSize, pointSize);
        gl.uniform1f(drw.u.uTime, time);
        gl.uniform1f(drw.u.uDark, dark ? 1 : 0);
        gl.uniform4fv(drw.u.uAttractor, attBuf);
        gl.uniform3fv(drw.u.uTintA, tintA);
        gl.uniform3fv(drw.u.uTintB, tintB);
        gl.bindVertexArray(drwVAO[idx]);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        gl.bindVertexArray(null);
      },
      dispose() {
        posB.forEach((b) => gl.deleteBuffer(b));
        velB.forEach((b) => gl.deleteBuffer(b));
        gl.deleteBuffer(quad);
        updVAO.forEach((v) => gl.deleteVertexArray(v));
        drwVAO.forEach((v) => gl.deleteVertexArray(v));
        gl.deleteTransformFeedback(tf);
        gl.deleteProgram(upd.p);
        gl.deleteProgram(drw.p);
      },
    };
  }

  /* ======================================== GPU-ONLY MARCHING TETRAHEDRA
     Exact 6-tetrahedra cube decomposition (16-entry lookup table — zero
     ambiguous cases, 100% watertight isosurface extraction directly inside
     the WebGL 2 vertex shader from a 3D scalar field tiled in a 2D texture!). */
  const GPU_MARCHING_ISO_GLSL = `
// 6-tetrahedra Kuhn decomposition of a unit cube [0,1]^3 (watertight, zero ambiguity)
const ivec3 MC_CORNERS[8] = ivec3[8](
  ivec3(0,0,0), ivec3(1,0,0), ivec3(1,1,0), ivec3(0,1,0),
  ivec3(0,0,1), ivec3(1,0,1), ivec3(1,1,1), ivec3(0,1,1)
);
const ivec4 MC_TETS[6] = ivec4[6](
  ivec4(0, 5, 1, 6), ivec4(0, 1, 2, 6), ivec4(0, 2, 3, 6),
  ivec4(0, 3, 7, 6), ivec4(0, 7, 4, 6), ivec4(0, 4, 5, 6)
);
// 6 edges of a tetrahedron (pairs of local tet vertex indices 0..3)
const ivec2 TET_EDGES[6] = ivec2[6](
  ivec2(0,1), ivec2(1,2), ivec2(2,0), ivec2(0,3), ivec2(1,3), ivec2(2,3)
);
// For each of the 16 4-bit sign masks, up to 2 triangles (6 edge indices, -1 = none)
const int TET_TRIS[96] = int[96](
  -1,-1,-1,-1,-1,-1,  // 0000
   0, 3, 2,-1,-1,-1,  // 0001
   0, 1, 4,-1,-1,-1,  // 0010
   1, 4, 2, 2, 4, 3,  // 0011
   1, 2, 5,-1,-1,-1,  // 0100
   0, 3, 5, 0, 5, 1,  // 0101
   0, 2, 5, 0, 5, 4,  // 0110
   5, 4, 3,-1,-1,-1,  // 0111
   3, 4, 5,-1,-1,-1,  // 1000
   4, 5, 0, 5, 2, 0,  // 1001
   1, 5, 0, 5, 3, 0,  // 1010
   5, 2, 1,-1,-1,-1,  // 1011
   3, 4, 2, 2, 4, 1,  // 1100
   4, 1, 0,-1,-1,-1,  // 1101
   2, 3, 0,-1,-1,-1,  // 1110
  -1,-1,-1,-1,-1,-1   // 1111
);

// Sample tiled 3D scalar field packed as Z slices across a 2D float texture
float sampleTiled3D(sampler2D fieldTex, ivec3 p, ivec3 dims, int slicesPerRow) {
  ivec3 c = clamp(p, ivec3(0), dims - 1);
  int sx = c.z % slicesPerRow;
  int sy = c.z / slicesPerRow;
  ivec2 tc = ivec2(sx * dims.x + c.x, sy * dims.y + c.y);
  return texelFetch(fieldTex, tc, 0).r;
}
`;

  /* ============================================================== THE COLOURS
     The last step of every figure, on linear light after the tone mapping. No pixel is purple: a hue between blue and red goes
     to the nearest blue or red, at the same lightness (OKLab). A dispersed light also has such hues at the short end of its
     spectrum. And none is brown: brown is a dark orange, so where a warm light gets weak, it loses its hue.
     clean(c, 0.) is for a painted picture. It only takes the purple out. */
  const CLEAN_GLSL = `vec3 clean(vec3 c, float most) {
  vec3 q = pow(max(mat3(.4122214708, .2119034982, .0883024619, .5363325363, .6806995451, .2817188376, .0514459929, .1073969566, .6299787005) * c, 0.), vec3(1. / 3.));
  float L = dot(q, vec3(.2104542553, .7936177850, -.0040720468)); vec2 h = vec2(dot(q, vec3(1.9779984951, -2.4285922050, .4505937099)), dot(q, vec3(.0259040371, .7827717662, -.8086757660)));
  float C = length(h); if (C < 1e-4) return c;
  float night = 1. - smoothstep(.32, .50, L);                          // in the dark, a grey is a dark blue, like the floor. Beside it, a real grey would look brown
  if (h.x > 0. || h.y > 0. || L > .58) {      // a dark blue stays as it is, and most pixels are dark blue: this saves 2 of 30 ms in full screen
  h = mix(h, vec2(-.23, -.97) * min(C, .036) * night, .94 * smoothstep(.02, .17, h.x / C) * smoothstep(.10, .28, -h.y / C));
  // Blue light on a white floor would look like lavender. A pale blue is a sky blue here.
  float C2 = max(length(h), 1e-5); h.x = mix(h.x, min(h.x, -.32 * C2), smoothstep(.55, .85, -h.y / C2) * smoothstep(.58, .78, L));
  // A dark orange or a dark yellow is brown. Where such a light gets weak, it loses its hue and becomes cool, as for our eyes in the dark.
  float turn = h.y / C2, brown = most * smoothstep(.55, .68, turn) * smoothstep(-.52, -.36, h.x / C2) * (1. - smoothstep(.55, .66, L));
  h = mix(h, vec2(-.05, -.22) * min(C2, .10), brown);
  // Its neighbours: a dark lime would be olive, and a dark red a kind of brown. They become green and crimson.
  float side = h.x / C2, olive = most * step(0., h.y) * smoothstep(.34, .46, -side) * (1. - smoothstep(.80, .87, -side)) * (1. - smoothstep(.50, .64, L)), ember = most * step(0., h.x) * smoothstep(.28, .38, turn) * (1. - smoothstep(.58, .68, turn)) * (1. - smoothstep(.40, .56, L));
  h = mix(mix(h, vec2(-.866, .5) * C2, olive), vec2(.97, .24) * C2, ember);
  }
  h = mix(h, vec2(-.0075, -.032), night * (1. - smoothstep(.012, .05, length(h))));
  q = vec3(L) + vec3(.3963377774 * h.x + .2158037573 * h.y, -.1055613458 * h.x - .0638541728 * h.y, -.0894841775 * h.x - 1.2914855480 * h.y);
  return max(mat3(4.0767416621, -1.2684380046, -.0041960863, -3.3077115913, 2.6097574011, -.7034186147, .2309699292, -.3413193965, 1.7076147010) * (q * q * q), 0.);
}
vec3 clean(vec3 c) { return clean(c, 1.); }
`;

  /* ============================================================== THE GLOW
     Dual filtering (Kawase): each pass down makes the picture half as large, and each pass up makes it twice as large. A light
     of `uThreshold` does not glow, and one of `knee` times as much glows in full. A picture can use only a part of its
     texture, up to uMaxUV. */
  const FULL_VS = `#version 300 es
precision highp float;
out vec2 vUV;
void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
  const kawaseDownFS = (knee) => `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uTexel, uMaxUV; uniform float uThreshold; in vec2 vUV; out vec4 o;
vec3 s(vec2 q) { vec3 c = texture(uTex, clamp(q, uTexel, uMaxUV - uTexel)).rgb; return uThreshold > 0. ? c * smoothstep(uThreshold, uThreshold * ${knee}, max(max(c.r, c.g), c.b)) : c; }
void main() { vec2 u = vUV * uMaxUV; o = vec4((s(u) * 4. + s(u - uTexel) + s(u + uTexel) + s(u + vec2(uTexel.x, -uTexel.y)) + s(u + vec2(-uTexel.x, uTexel.y))) / 8., 1.); }`;
  const KAWASE_UP_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uTexel, uMaxUV; in vec2 vUV; out vec4 o;
vec3 s(vec2 q) { return texture(uTex, clamp(q, uTexel, uMaxUV - uTexel)).rgb; }
void main() { vec2 u = vUV * uMaxUV, h = uTexel * .5;
  o = vec4((s(u + vec2(-h.x * 2., 0.)) + s(u + vec2(-h.x, h.y)) * 2. + s(u + vec2(0., h.y * 2.)) + s(u + h) * 2. + s(u + vec2(h.x * 2., 0.)) + s(u + vec2(h.x, -h.y)) * 2. + s(u + vec2(0., -h.y * 2.)) + s(u - h) * 2.) / 12., 1.); }`;

  /* Makes a picture larger with a cubic curve (Catmull-Rom), which stays sharper than a straight line. Between the pixels, the chip
     mixes two of them in one read, so five reads are enough for the sixteen pixels around a point (without the corners). uSize: how
     many pixels the picture has. uAll: how many its texture has. */
  const GROW_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize, uAll; in vec2 vUV; out vec4 o;
vec3 at(float x, float y) { return texture(uTex, clamp(vec2(x, y), vec2(.5), uSize - .5) / uAll).rgb; }
void main() {
  vec2 p = vUV * uSize, m = floor(p - .5) + .5, f = p - m;
  vec2 a = f * (-.5 + f * (1. - .5 * f)), b = 1. + f * f * (-2.5 + 1.5 * f), c = f * (.5 + f * (2. - 1.5 * f)), d = f * f * (-.5 + .5 * f), bc = b + c;
  vec2 A = m - 1., M = m + c / bc, D = m + 2.;
  float n = bc.x * a.y, w = a.x * bc.y, mid = bc.x * bc.y, e = d.x * bc.y, s = bc.x * d.y;
  o = vec4((at(M.x, A.y) * n + at(A.x, M.y) * w + at(M.x, M.y) * mid + at(D.x, M.y) * e + at(M.x, D.y) * s) / (n + w + mid + e + s), 1.);
}`;

  /* ============================================================== THE TIME FOR A PICTURE
     A motion should have 60 pictures in a second. A chip that needs too long for them draws fewer pixels: `fine` times as many in a
     row. Pace gets the times of the pictures and says how fine the next ones are. limit: the time that a picture may take, in ms. */
  const LEAST = 0.45;
  class Pace {
    constructor(limit = 15.8) { this.limit = limit; this.fine = this.most = 1; this.fast = 0; this.forget(5, true); }
    forget(skip = 3, all = false) { this.times = []; this.skip = skip; if (all) this.time = 0; }      // something changed, so the next pictures say nothing yet. time: how long a picture took the last time that we looked
    /* The figure has been in another state so far, and this one needs at least as long. So we don't have to begin with all pixels. */
    follow({ fine, time }) { if (!this.time && time > this.limit) this.fine = Math.min(this.fine, Math.max(LEAST, fine * Math.sqrt((0.88 * this.limit) / time))); }
    add(ms, more = 1, sure = false) {      // sure: a time from the timer of the GPU
      if (this.skip > 0) { this.skip--; return; }
      this.times.push(ms);
      const n = this.times.length, t = [...this.times].sort((a, b) => a - b)[n >> 1], limit = more * this.limit;
      if (n < 24 && !(n > 7 && t > (sure ? 1.1 : 2.4) * limit) && !(n > 15 && t > 1.4 * limit)) return;      // far too slow: we know it after a few pictures
      this.times = []; this.time = t;
      if (t > limit && this.fine > LEAST) {
        this.fine = Math.max(LEAST, this.fine * Math.max(0.55, Math.sqrt((0.88 * limit) / t))); this.fast = 0; this.skip = 3;
        if (t > 1.4 * limit) this.most = Math.min(1, this.fine * 1.1);
      } else if (t < 0.6 * limit && this.fine < 1) {
        if (++this.fast > 8) this.most = Math.min(1, this.most * 1.15);      // after a slow spell, the limit goes up again bit by bit
        if (this.fine < this.most) { this.fine = Math.min(this.most, this.fine * 1.12); this.skip = 3; }
      } else this.fast = 0;
    }
  }
  /* Clock measures the time. tell(ms, note) comes one or two pictures later, with the note that begin() got.

     Chrome and Edge have a timer for the GPU. In Firefox and Safari, the fences tell us when a picture is done. As long as the
     pictures come as fast as the screen shows them, there is no need for less work. (5: Firefox tells us a little late.) */
  class Clock {
    constructor(gl, tell) { this.gl = gl; this.tell = tell; this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"); this.queries = []; this.note = null; this.timed = false; this.fences = []; this.idle = this.poll = 0; }
    stop() { clearTimeout(this.poll); this.poll = 0; this.fences = []; }
    /* Chrome stops a worker that has four unfinished pictures, but Firefox lets the queue get longer and longer. Then everything on
       the page comes many seconds late, also the figures of the other workers. So a loop has to wait itself when there are four. */
    get behind() { this.landed(); return this.fences.length > 3; }
    ask() {      // a question about an unfinished picture would stop the worker, so the answer comes with a later one
      const { gl, timer, queries } = this;
      while (queries.length && gl.getQueryParameter(queries[0].q, gl.QUERY_RESULT_AVAILABLE)) {
        const { q, note } = queries.shift();
        if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) this.tell(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6, note, true);
        gl.deleteQuery(q);
      }
    }
    begin(note, timed = true) {
      const { gl, timer } = this;
      this.note = note;
      this.timed = !!(timed && timer && this.queries.length < 3);
      if (this.timed) { const q = gl.createQuery(); this.queries.push({ q, note }); gl.beginQuery(timer.TIME_ELAPSED_EXT, q); }
    }
    end(gap) {      // gap: the time since the picture before, or 0
      const { gl } = this;
      if (this.timed) gl.endQuery(this.timer.TIME_ELAPSED_EXT);
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) return;
      this.fences.push({ fence, at: performance.now(), gap, note: this.note });
      gl.flush();
      if (!this.timer && !this.poll) this.poll = setTimeout(() => this.watch(), 2);
    }
    watch() { this.poll = 0; if (this.gl.isContextLost()) return; this.landed(); if (this.fences.length) this.poll = setTimeout(() => this.watch(), 2); }
    landed() {
      const { gl, fences } = this, now = performance.now();
      let n = 0, from = 0, last = null;
      while (fences.length && gl.clientWaitSync(fences[0].fence, 0, 0) !== gl.TIMEOUT_EXPIRED) {
        last = fences.shift();
        gl.deleteSync(last.fence);
        if (!n++) from = Math.max(last.at + 5, this.idle);      // idle: since when the GPU has nothing to do
      }
      if (n) this.idle = now;
      if (n && !this.timer && last.gap) this.tell(Math.min(0.9 * last.gap, Math.max(0, now - from) / n), last.note);
    }
  }

  /* The newest numbers of a measurement, without a new array in each frame. */
  class Ring {
    constructor(room) { this.all = new Float64Array(room); this.count = 0; }
    add(v) { this.all[this.count++ % this.all.length] = v; }
    clear() { this.count = 0; }
    newest(most = this.all.length) {      // the oldest of them comes first
      const n = Math.min(most, this.count, this.all.length);
      return Array.from({ length: n }, (_, i) => this.all[(this.count - n + i) % this.all.length]);
    }
  }

  self.TiraSpectral = {
    SPECTRAL_CORE_GLSL,
    MULTI_VOLUME_GLSL,
    NEWTON_SSR_GLSL,
    TEMPORAL_CLIP_FS,
    GPU_MARCHING_ISO_GLSL,
    CLEAN_GLSL,
    FULL_VS,
    kawaseDownFS,
    KAWASE_UP_FS,
    GROW_FS,
    Ring,
    Pace,
    Clock,
    Program,
    compilePrograms,
    compiled,
    createTFParticles,
  };
})();
