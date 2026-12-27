/* Stones on black sand at night. A hot stone is a lamp: it shines on the sand and on its neighbours, and the cracks stay bright for the longest time. Every stone is a round body whose surface goes a
   little in and out, and a ray finds it with a few steps. */
"use strict";
const N_STONES = 7;
/* EXACT: the noise for shapes and their slopes. Colours take it from a table, which is much cheaper */
const EXACT = NOISE.replace(/hash1\(/g, "rough1(").replace(/vec2 hash2[^\n]*\n/, "").replace(/float noise\(/, "float exact(").replace(/float fbm[^\n]*/, "") + "\nfloat e3(vec3 p) { return (exact(p.xy + p.z * .31) + exact(p.yz * 1.03 + 11. + p.x * .27) + exact(p.zx * .97 + 23. + p.y * .33)) / 3.; }";
const COMMON = `
uniform vec4 uS[${N_STONES}]; uniform vec4 uH[${N_STONES}]; uniform vec3 uEye, uMoonDir, uMoon, uSky, uPage; uniform float uTime;
/* uS: place and size, uH: heat, a number of its own, how far it has turned, and the mark of the coldest one */
vec3 glow(float h) { return vec3(1.70 * pow(h, 1.25), .86 * pow(h, 2.7), .30 * pow(h, 5.2)) * h; }
float n3(vec3 p) { return (noise(p.xy + p.z * .31) + noise(p.yz * 1.03 + 11. + p.x * .27) + noise(p.zx * .97 + 23. + p.y * .33)) / 3.; }`;
const STONE_FS = `${HEAD}${GLOSS}${DICE}${EXACT}${COMMON}${DEPTH}in vec3 vRay; in vec2 vUV; out vec4 o;
vec3 own(vec3 q, float turn) { float c = cos(turn), s = sin(turn); return vec3(q.x * c - q.z * s, q.y, q.x * s + q.z * c); }
float bump(vec3 u, float id) { return (n3(u * 1.5 + id * 3.7) - .5) * .42 + (n3(u * 3.6 + id * 5.1) - .5) * .15; }
float body(vec3 p, vec4 s, float id, float turn) { vec3 u = own((p - s.xyz) / s.w, turn); return (length(u * vec3(1., 1.06, 1.18)) - 1. - bump(normalize(u), id)) * s.w * .72; }
float sharp(vec3 p, vec4 s, float id, float turn) { vec3 u = own((p - s.xyz) / s.w, turn), n = normalize(u); return (length(u * vec3(1., 1.06, 1.18)) - 1. - (e3(n * 1.5 + id * 3.7) - .5) * .42 - (e3(n * 3.6 + id * 5.1) - .5) * .15) * s.w * .72; }
vec3 lamps(vec3 p, vec3 N, int but) { vec3 c = vec3(0.); for (int i = 0; i < ${N_STONES}; i++) { if (i == but || uH[i].x < .02 || uS[i].w < .02) continue; vec3 q = uS[i].xyz - p; float d2 = dot(q, q), r = uS[i].w; vec3 L = q / sqrt(d2); c += glow(uH[i].x) * r * r * sat(dot(N, L) * .75 + .25) / (d2 + r * r * .15); } return c; }
void main() {
  vec3 d = normalize(vRay), c; float best = 1e5; int who = -1; vec3 P = vec3(0.);
  for (int i = 0; i < ${N_STONES}; i++) { vec4 s = uS[i]; if (s.w < .02) continue; vec3 q = uEye - s.xyz; float R = s.w * 1.26, b = dot(q, d), k = b * b - dot(q, q) + R * R; if (k < 0.) continue; float t = -b - sqrt(k), e = -b + sqrt(k); if (t > best) continue; for (int j = 0; j < 22; j++) { float h = body(uEye + d * t, s, uH[i].y, uH[i].z); if (h < .004) { if (t < best) { best = t; who = i; } break; } t += h; if (t > e) break; } }
  float tg = d.z < 0. ? -uEye.z / d.z : 1e5; vec3 L = uMoonDir;
  if (who >= 0 && best < tg) {
    vec4 s = uS[who]; float h = uH[who].x, id = uH[who].y, tu = uH[who].z; P = uEye + d * best; vec2 e = vec2(.012, 0.); float b0 = sharp(P, s, id, tu); vec3 N = normalize(vec3(sharp(P + e.xyy, s, id, tu), sharp(P + e.yxy, s, id, tu), sharp(P + e.yyx, s, id, tu)) - b0), u = normalize(own(P - s.xyz, tu));
    float g = n3(u * 9. + id), a = abs(n3(u * 2.3 + id * 7. + .25 * g) - .5), b = abs(n3(u * 4.9 + id * 3. - .2 * g) - .5), crack = max(smoothstep(.030, .002, a), .75 * smoothstep(.026, .002, b)); N = normalize(N + (vec3(n3(u * 14.), n3(u * 14. + 5.), n3(u * 14. + 9.)) - .5) * .55);
    float low = sat((P.z) / (s.w * .5)), nl = sat(dot(N, L)); vec3 base = mix(vec3(.028, .036, .046), vec3(.058, .070, .082), g) * (1. - .55 * crack);
    c = base * (uMoon * nl + uSky * (.55 + .45 * N.z)) * (.35 + .65 * low) + gloss(N, -d, L, .46, vec3(.05)) * uMoon * .8 + base * lamps(P, N, who) * 1.8;
    float skin = pow(h, 1.6), crust = smoothstep(.35, .75, n3(u * 2.0 + id * 9.)); c += glow(clamp(h * 1.05, 0., 1.)) * (crack * 2.6 + skin * (.30 + .75 * crust) * (.55 + .7 * g)) * (.8 + .2 * sin(uTime * 2.3 + id * 9. + u.x * 4.) * h);
    c += vec3(.30, .60, 1.) * uH[who].w * pow(1. - sat(dot(N, -d)), 2.2) * .9;
  } else if (tg < 1e4) {
    P = uEye + d * tg; float far = length(P.xy); vec2 q = P.xy; float wave = noise(q * vec2(.55, 1.5) + noise(q * .5) * 1.5), grain = noise(q * 24.) * .6 + hash1(floor(q * 95.)) * .4; vec2 e = vec2(.03, 0.); vec3 N = normalize(vec3((wave - noise((q + e.xy) * vec2(.55, 1.5) + noise((q + e.xy) * .5) * 1.5)) * 1.4 + (hash1(floor(q * 60.)) - .5) * .20, (wave - noise((q + e.yx) * vec2(.55, 1.5) + noise((q + e.yx) * .5) * 1.5)) * 1.4 + (hash1(floor(q * 60.) + 7.) - .5) * .20, .13));
    float ao = 1.; for (int i = 0; i < ${N_STONES}; i++) { vec4 s = uS[i]; if (s.w < .02) continue; float r = length(P.xy - s.xy) / s.w; ao *= 1. - .85 * exp(-pow(max(r - .62, 0.) / .36, 2.)) * smoothstep(1.3, .4, abs(s.z) / s.w - .2); }
    float sh = 1.; for (int i = 0; i < ${N_STONES}; i++) { vec4 s = uS[i]; if (s.w < .02) continue; vec3 w = P - s.xyz; float b = dot(w, L), k = dot(w, w) - b * b; if (b < 0.) sh *= smoothstep(.72, 1.12, sqrt(max(k, 0.)) / s.w); }
    vec3 base = vec3(.020, .027, .035) * (.55 + .9 * grain); c = base * (uMoon * sat(dot(N, L)) * sh + uSky) * ao + base * lamps(P, N, -1) * 2.6 * (.25 + .75 * ao); float spark = step(.9965, hash1(floor(q * 48.) + 3.)); c += spark * (uMoon * .05 + lamps(P, vec3(0., 0., 1.), -1) * .35) * ao; c = mix(c, uPage * .5, smoothstep(6., 13., far));
  } else c = uPage * .5;
  o = vec4(c, 1.); gl_FragDepth = best < tg || tg < 1e4 ? depthOf(P) : .9999;
}`;
/* Sparks: they fly up where a hot stone lands, and a few rise from every hot stone. aSeed: four random numbers */
const SPARK_VS = `${HEAD}${NOISE}${COMMON}uniform mat4 uVP; uniform vec4 uHit; uniform vec2 uView; layout(location=0) in vec4 aSeed; out vec2 vQ; flat out vec3 vC;
void main() {
  float n = float(gl_InstanceID), life; vec3 p; float bright;
  if (gl_InstanceID < 70) { float t = uHit.w; life = .5 + .9 * aSeed.z; float a = aSeed.x * 6.283, v = 1.4 + 2.6 * aSeed.y; p = vec3(uHit.xy + vec2(cos(a), sin(a)) * v * t * .75, .15 + (2.2 + 3. * aSeed.w) * t - 4.9 * t * t * .8); bright = step(0., t) * step(t, life) * (1. - t / life) * step(0., p.z) * uHit.z; }
  else { int i = gl_InstanceID % ${N_STONES}; vec4 s = uS[i]; float h = uH[i].x, T = 1.8 + 1.6 * aSeed.y, t = mod(uTime + aSeed.x * 9., T); p = s.xyz + vec3((aSeed.z - .5) * 1.2 * s.w + .25 * sin(uTime * 1.3 + aSeed.w * 9.) * t, (aSeed.w - .5) * s.w, s.w * .7 + t * (.5 + .5 * aSeed.z)); bright = smoothstep(.62, .95, h) * smoothstep(0., .2, t) * (1. - t / T) * .8; }
  vQ = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vC = vec3(1.6, .62, .15) * bright; vec4 c = uVP * vec4(p, 1.); float px = (1.1 + 1.6 * aSeed.w) * 2.2; c.xy += vQ * px / uView * 2. * c.w; gl_Position = bright < .01 ? vec4(2., 2., 2., 1.) : c;
}`;
const SPARK_FS = `${HEAD}in vec2 vQ; flat in vec3 vC; out vec4 o; void main() { float r = dot(vQ, vQ); o = vec4(vC * (exp(-r * 6.) * 2.2), 1.); }`;
/* A request is a small light with a number that comes down */
const WISP_VS = `${HEAD}uniform vec4 uAt; uniform vec2 uSize; out vec2 vQ; void main() { vQ = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * 3.; vec2 p = (uAt.xy + vQ * uAt.z) / uSize; gl_Position = vec4(p.x * 2. - 1., 1. - 2. * p.y, 0., 1.); }`;
const WISP_FS = `${HEAD}uniform vec4 uAt; uniform vec3 uTone; in vec2 vQ; out vec4 o; void main() { float r = length(vQ); o = vec4(uTone * uAt.w * (smoothstep(1.05, .9, r) * (.34 + .5 * r * r) + .16 * exp(-max(r - 1., 0.) * 2.4) * smoothstep(3., 1.6, r)), 1.); }`;
