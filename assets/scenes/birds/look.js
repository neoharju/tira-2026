/* The shaders of one picture. It's made in three layers:
     ground   the land and the lakes, seen by the camera. It's kept as long as the camera stands still
     floor    the ground with everything that lies on it: the light of the routes, the lines of the single bird, the shadows, and the mirror images in the water
     birds    the birds themselves, with smooth edges */
"use strict";
/* The light falls off to all sides, and the land disappears in the dark without any edge. A slow cloud pattern makes this border uneven, so nobody sees the shape of the picture */
const POOL = `float pool(vec2 uv, float cloud) { vec2 q = abs(uv - vec2(.495, .505)) * 2.; float r = pow(pow(q.x * .955, 4.) + pow(q.y * 1.0, 3.4), 1. / 3.7); return 1. - smoothstep(.66, 1.02, r + (cloud - .5) * .26); }
`;
const GROUND_LOOK = `${HEAD}${ON_LAND}${POOL}in vec3 vRay; in vec2 vUV; out vec4 o; uniform vec3 uEye, uMoon, uPage, uSee; uniform float uLod; uniform sampler2D uLand, uShore, uSky;
/* The sky that the lakes show: nearly black above us, brighter to the moon, and with thin clouds */
vec3 night(vec3 d) { float side = sat(dot(normalize(d.xy), normalize(uMoon.xy)) * .5 + .5), a = textureLod(uSky, d.xy / (d.z + .15) * vec2(3.3, 5.2) + .1, 2.6).r, b = textureLod(uSky, d.xy / (d.z + .15) * vec2(7.1, 10.4) + .6, 2.).r, cloud = smoothstep(.36, .74, a * .70 + b * .30); return vec3(.0002, .0010, .0028) + vec3(.0200, .0390, .0640) * cloud * cloud * (.30 + .45 * cloud) * (.45 + .55 * side); }
void main() {
  /* The ray goes down into the land until it meets the ground. Then a line between the last two steps finds the place exactly */
  vec3 d = normalize(vRay); const float TOP = .50; vec3 a = uEye + d * ((TOP - uEye.z) / d.z), b = uEye + d * (-uEye.z / d.z), p = b; float last = TOP;
  for (int i = 1; i <= 18; i++) { vec3 q = mix(a, b, float(i) / 18.); float h = textureLod(uLand, landAt(q.xy), uLod).a; if (h >= q.z) { float over = h - q.z, k = last / max(last + over, 1e-4); p = mix(mix(a, b, float(i - 1) / 18.), q, k); break; } last = q.z - h; }
  vec2 uv = landAt(p.xy); vec3 c = textureLod(uLand, uv, uLod).rgb; float s = texture(uShore, uv).r, px = length(fwidth(p.xy)) * .7;
  if (s < .02) {
    /* Ice has grown from the shore into the lake: old ice with snow on it, then a thin, dark plate, and then open water */
    float n = texture(uSky, p.xy * .37).r - .5, m = texture(uSky, p.xy * 1.3 + .4).g - .5, old = .030 + .075 * sat(n * 1.6 + .30) + .03 * m, thin = old + .035 + .20 * sat(n + .10) + .05 * m;
    float water = 1. - smoothstep(-px, px, s + old), open = 1. - smoothstep(-px, px, s + thin);
    vec2 w = texture(uSky, p.xy * .33).ba * .9 + texture(uSky, p.yx * .81 + .3).ba * .35; vec3 N = normalize(vec3(w * .030 * open, 1.)), r = reflect(normalize(p - uSee), N); r.z = abs(r.z);
    /* the other shore stands on its head in the water */
    float wall = 0.; for (int i = 1; i <= 8; i++) { vec3 q = p + r * float(i) * .045; float h = textureLod(uLand, landAt(q.xy), uLod).a; wall = max(wall, smoothstep(0., .02, h - q.z)); }
    vec3 deep = vec3(.0003, .0009, .0022) + mix(night(r), vec3(.0004, .0012, .0026), wall * .85) * .75;
    vec2 e = vec2(.004, 0.), out_ = normalize(vec2(texture(uShore, uv + e.xy).r - texture(uShore, uv - e.xy).r, (texture(uShore, uv + e.yx * 2.).r - texture(uShore, uv - e.yx * 2.).r) * .94) + 1e-5);      // away from the lake. The bank on the other side of the moon is bright
    float bank = .30 + .95 * smoothstep(-.6, .9, -dot(out_, normalize(uMoon.xy))), rim = exp(-pow((s + old) / (.010 + px * .5), 2.)) * bank, lip = exp(-pow((s + thin) / (.006 + px * .4), 2.)); vec3 plate = deep * 1.25 + vec3(.0042, .0085, .0145) * (1. + 1.2 * m), ice = c * vec3(1.05, 1.22, 1.38) * (.80 + 1.0 * (m + .3)) + vec3(.004, .008, .013);
    c = mix(c, ice, 1. - smoothstep(-px, px, s)); c = mix(c, mix(plate, deep, open), water); c += vec3(.160, .245, .340) * rim + vec3(.020, .036, .054) * lip * water * bank;
  }
  o = vec4(mix(uPage, c, pool(vUV, texture(uSky, vUV * vec2(1.1, .6) + .2).r)), 1.);
}`;
/* The light of a route on the ground: a faint line from shore to shore, and small waves of light that glide along it. Each looks like the wake of a swimming bird: a bright
   tip in front, and two soft arms that open behind it and fade. So one still picture already shows the direction. The width of a wake on the screen is the share of the birds
   that fly there. We look at the land from the side, and that makes a stream from left to right thinner than one from top to bottom, so ROUTE_VS makes up for it */
const ROUTE_VS = `${HEAD}${ON_LAND}uniform mat4 uVP; uniform float uLow; uniform sampler2D uWays, uLand; uniform vec4 uPart[10]; out vec2 vAt; out vec2 vP; flat out int vWay;
vec4 way(int i) { return texelFetch(uWays, ivec2(i, gl_InstanceID), 0); }
void main() {
  vec4 a = way(0), b = way(1), m = way(2), part = uPart[gl_InstanceID]; float s = mix(part.x, part.y + .07 / m.y, float(gl_VertexID >> 1) / 48.), side = float(gl_VertexID & 1) * 2. - 1., q = 1. - s;
  vec2 p = a.xy * q * q * q + a.zw * 3. * q * q * s + b.xy * 3. * q * s * s + b.zw * s * s * s, t = normalize((a.zw - a.xy) * q * q + 2. * (b.xy - a.zw) * q * s + (b.zw - b.xy) * s * s), n = vec2(-t.y, t.x); float reach = .56;
  p += n * side * reach * sqrt(t.x * t.x + t.y * t.y * uLow * uLow) / uLow; vAt = vec2((s - part.x) * m.y, side * reach); vP = p; vWay = gl_InstanceID; gl_Position = uVP * vec4(p, textureLod(uLand, landAt(p), 5.).a, 1.);
}`;
const ROUTE_FS = `${HEAD}${ON_LAND}in vec2 vAt; in vec2 vP; flat in int vWay; out vec4 o; uniform vec4 uRoute[10], uMore[10], uPart[10]; uniform float uPhase, uDot; uniform sampler2D uLand; uniform vec3 uCur;
void main() {
  /* r: how far it's lit, how bright. m: half of its width, how much we look at it, whether it's open */
  vec4 r = uRoute[vWay], m = uMore[vWay]; float L = uPart[vWay].z, x = vAt.x, y = abs(vAt.y), w = m.x, lit = r.x * (L + .55), on = (1. - smoothstep(lit - .45, lit, x)) * smoothstep(-.02, .16, x) * (1. - smoothstep(L - .03, L + .05, x));
  float P = L / max(1., floor(L / .58 + .5)), dot_ = max(.020, uDot * 1.7), tip = 0., arms = 0., fill = 0.;
  for (int i = 0; i < 2; i++) {      // the wake whose tip is the next one ahead of this place, and the one after it
    float u = (1. - fract((x - uPhase) / P + float(vWay) * .37)) * P + float(i) * P, wing = w * (1. - exp(-u / (.090 + w * .62))), fade = exp(-u / (.17 + w * .55)) * smoothstep(0., .014, u), thick = max(.0070, uDot * .75) + min(u * .075, .05) * (.3 + 4. * w); float e = (y - wing) / thick;
    arms += exp(-e * e) * fade; fill += (1. - smoothstep(wing - thick, wing + thick, y)) * fade; tip += exp(-(u * u * 1.6 + y * y) / (dot_ * dot_));
  }
  float core = exp(-pow(y / max(.010, uDot * .8), 2.)), wide = exp(-pow(y / (w + .05), 2.)), ground = .62 + .50 * smoothstep(.004, .06, texture(uLand, landAt(vP)).g);
  vec3 tint = mix(vec3(.25, .52, .88), uCur * 1.25 + vec3(.06, .12, .16), m.y * .7), light = tint * (core * .085 + wide * .040) + mix(tint, vec3(.78, .92, 1.), .45) * (arms * .60 + fill * .30 + tip * .50);
  /* a closed route is only a thin line */
  vec3 c = light * on * ground * r.y * (1. + 1.0 * m.y) * m.z; c += mix(vec3(.076, .121, .176), tint * .6, m.y) * exp(-pow(y / max(.013, uDot * .9), 2.)) * on * (1. - m.z); o = vec4(c, 0.);
}`;
