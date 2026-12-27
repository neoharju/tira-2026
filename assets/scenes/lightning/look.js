/* A storm over the sea. The bolts are drawn into a picture of their own, and the clouds, the rain and the water get their light from it. */
"use strict";
const EDGES = 40;
const BOLT_VS = `${HEAD}layout(location=0) in vec4 aLine; layout(location=1) in float aEdge; uniform vec2 uView; uniform float uBase[${EDGES}], uHit[${EDGES}], uFront, uFlash; out vec2 vP; flat out vec2 vA, vB; flat out float vBase, vHit; void main() {
  vA = aLine.xy * uView; vB = aLine.zw * uView; int e = int(aEdge + .5); vBase = uBase[e]; vHit = uHit[e]; float R = uView.y * .10; vec2 t = normalize(vB - vA + 1e-4), n = vec2(-t.y, t.x), q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vP = (q.x < 0. ? vA : vB) + t * q.x * R + n * q.y * R; vec2 c = vP / uView * 2. - 1.; gl_Position = vBase + vHit < .004 ? vec4(2., 2., 2., 1.) : vec4(c.x, -c.y, 0., 1.); }`;
const BOLT_FS = `${HEAD}in vec2 vP; flat in vec2 vA, vB; flat in float vBase, vHit; uniform vec2 uView; uniform vec3 uTone; uniform float uFront, uFlash; out vec4 o; void main() {
  vec2 d = vB - vA; float u = clamp(dot(vP - vA, d) / dot(d, d), 0., 1.); vec2 q = vA + d * u; float r = length(vP - q) / uView.y * 500., done = smoothstep(uFront + .012, uFront - .012, q.y / uView.y), power = max(vBase, vHit * done * uFlash);
  float core = exp(-r * r / (.9 + 2.4 * power)), halo = .085 / (1. + r * .55) + .020 * exp(-r * .07), fade = smoothstep(50., 25., r); vec3 c = (mix(uTone, vec3(1.), .30 + .55 * sat(power)) * core * 1.25 + uTone * halo * fade) * power; o = vec4(c, power * exp(-r * .06) * fade); }`;
/* The shape of the clouds. It's soft and moves slowly, so a small picture is enough, and the sky and its reflection take it from there */
const CLOUD_FS = `${HEAD}${DICE}in vec2 vUV; out vec4 o; uniform float uTime, uAsp;
float cloud(vec2 p, float t) { vec2 w = vec2(fbm(p * 1.1 + t), fbm(p * 1.1 + 7.3 - t)); return fbm(p * vec2(1., 1.7) + w * 1.35 + vec2(t * 1.5, 0.)); }
void main() { vec2 p = vec2(vUV.x * uAsp, (1. - vUV.y)) * 2.6; if (vUV.y < .38) { o = vec4(.5, .5, .5, 1.); return; } float t = uTime * .012; o = vec4(cloud(p, t), cloud(p + vec2(.10, -.13), t), fbm(vec2(p.x * 1.1 + 3., t * 2.)), 1.); }`;
const SKY_FS = `${HEAD}${DICE}in vec2 vUV; out vec4 o; uniform sampler2D uBolt, uWide, uCloud; uniform vec3 uPage, uTone; uniform vec2 uView; uniform float uTime, uSea, uRoot; uniform vec4 uRings[4];
vec3 sky(vec2 q, float asp) {                                                          /* q: x 0..1, y 0..1 from the top */
  vec3 s = textureLod(uCloud, vec2(q.x, 1. - q.y), 0.).rgb; float n = s.x, n2 = s.y, low = .285 + .13 * (s.z - .5) + .05 * (n - .5), body = smoothstep(low + .07, low - .10, q.y + .10 * (n - .5)), thick = smoothstep(.30, .72, n) * body;
  vec3 back = mix(vec3(.0060, .0105, .0175), vec3(.0150, .0260, .0390), smoothstep(.35, .80, q.y)); vec3 wide = textureLod(uWide, vec2(q.x, 1. - q.y), 5.).rgb + .6 * textureLod(uWide, vec2(q.x, 1. - q.y), 6.5).rgb;
  float edge = clamp((n - n2) * 5. + .5, 0., 1.); vec3 c = mix(back + wide * .06, vec3(.010, .016, .024) * (.45 + 1.4 * edge) + wide * (.10 + .55 * (1. - thick)) * (.35 + edge), body);
  float inner = exp(-dot((q - vec2(.5, .07)) * vec2(1.5, 4.2), (q - vec2(.5, .07)) * vec2(1.5, 4.2)) * 3.); c += uTone * uRoot * inner * (.10 + .75 * (1. - thick) * (.4 + edge)) * body * .8;
  return c + textureLod(uBolt, vec2(q.x, 1. - q.y), 0.).rgb * mix(1., .12 + .88 * smoothstep(.75, .30, thick), body); }
void main() { float asp = uView.x / uView.y; vec2 q = vec2(vUV.x, 1. - vUV.y); vec3 c;
  if (q.y < uSea) { c = sky(q, asp); vec2 r = vec2(q.x * asp * 90. + q.y * 14., q.y * 3.2 - uTime * 1.3); vec2 id = floor(r); float h = hash1(vec2(id.x, floor(r.y + hash1(vec2(id.x)) * 9.))); float line = smoothstep(.5, .1, abs(fract(r.x) - .5)) * step(.86, h) * smoothstep(.26, .45, q.y); c += textureLod(uWide, vec2(q.x, 1. - q.y), 5.).rgb * line * .10 + vec3(.010, .016, .022) * line * .20; }
  else { float dep = (q.y - uSea) / (1. - uSea), z = 1. / (dep + .035); vec2 w = vec2((q.x - .5) * asp * z, z * 1.0); float a = noise(w * vec2(1.4, 5.) + uTime * vec2(.10, .55)) - .5, b = noise(w * vec2(3.6, 13.) - uTime * vec2(.2, .8)) - .5; vec2 s = vec2(a * 1. + b * .6, a * .6 + b * .9) * (.012 + .055 * dep);
    for (int i = 0; i < 4; i++) { vec4 R = uRings[i]; if (R.w < .01) continue; vec2 e = (q - R.xy) * vec2(asp, 4.6); float l = length(e), k = l - R.z; s += normalize(e + 1e-4) * sin(k * 110.) * exp(-k * k * 900.) * R.w * .02; }
    vec2 m = vec2(q.x + s.x / asp * 1.6, uSea - dep * (1. - uSea) * 2.4 - s.y * 1.8); vec3 up = sky(clamp(m, vec2(.002), vec2(.998)), asp); float fr = .10 + .62 * pow(1. - dep, 2.6); c = vec3(.0035, .0075, .0115) * (1. + 1.6 * a + b) + up * fr; c += textureLod(uWide, vec2(q.x, 1. - uSea + .01), 4.).rgb * .20 * exp(-dep * 7.) * (1. + 2. * a); }
  o = vec4(c, 1.); }`;
const DOT_VS = `${HEAD}uniform vec2 uView; uniform vec4 uAt; out vec2 vQ; void main() { vQ = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * 4.; vec2 p = (uAt.xy + vQ * uAt.z) / uView * 2. - 1.; gl_Position = vec4(p.x, -p.y, 0., 1.); }`;
const DOT_FS = `${HEAD}in vec2 vQ; uniform vec4 uAt; uniform vec3 uTint; out vec4 o; void main() { float r = length(vQ); o = vec4(uTint * uAt.w * (1.4 * exp(-r * r * 1.4) + .20 * exp(-r * 1.1)) * smoothstep(4., 2.4, r), 1.); }`;
