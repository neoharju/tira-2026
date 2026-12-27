/* What the workers of the large 3D figures share: the talk with the page, the loop, a lost context, small matrix functions,
   render targets, instance buffers, and the last passes of a picture (temporal filter, glow and tone mapping). The scene, its
   own passes and its own messages are in the worker of each figure.

   A worker loads spectral-lib.js and then this file with importScripts(). */
"use strict";

(() => {
  const { CLEAN_GLSL, TEMPORAL_CLIP_FS, FULL_VS, kawaseDownFS, KAWASE_UP_FS, Ring, compilePrograms, compiled } = self.TiraSpectral;

  /* ---------------------------------------------------------------- vectors and matrices
     A matrix is a Float32Array of 16 numbers, column by column, as in WebGL. Most functions can write into an old matrix `o`,
     so that a frame needs no new ones. `o` must not be one of the inputs. */
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  function matMul(a, b, o = new Float32Array(16)) {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  /* `nudge` moves the picture by a part of a pixel, each time to another place. The temporal filter puts these pictures together,
     and then the edges have no stairs. */
  const HALTON = [[0, -0.1667], [-0.25, 0.1667], [0.25, -0.3889], [-0.375, -0.0556], [0.125, 0.2778], [-0.125, -0.2778], [0.375, 0.0556], [-0.4375, 0.3889]];
  let nudge = [0, 0];
  function perspective(fov, aspect, near, far, o = new Float32Array(16)) {
    const f = 1 / Math.tan(fov * 0.5), nf = 1 / (near - far);
    o.fill(0);
    o[0] = f / aspect; o[5] = f; o[8] = nudge[0]; o[9] = nudge[1]; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
    return o;
  }
  function ortho(l, r, b, t, n, f, o = new Float32Array(16)) {
    o.fill(0);
    o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
    o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
    return o;
  }
  /* The matrix `m` of a camera, and its directions `right` and `up`, for pictures that always face it. */
  function lookAt(eye, target, up, o = new Float32Array(16)) {
    const f = norm(sub(target, eye)), s = norm(cross(f, up)), u = cross(s, f);
    o[0] = s[0]; o[1] = u[0]; o[2] = -f[0]; o[3] = 0;
    o[4] = s[1]; o[5] = u[1]; o[6] = -f[1]; o[7] = 0;
    o[8] = s[2]; o[9] = u[2]; o[10] = -f[2]; o[11] = 0;
    o[12] = -dot(s, eye); o[13] = -dot(u, eye); o[14] = dot(f, eye); o[15] = 1;
    return { m: o, right: s, up: u };
  }
  function invert4(m, o = new Float32Array(16)) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (Math.abs(det) < 1e-12) return o.fill(0);
    det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  }

  /* ---------------------------------------------------------------- textures and render targets */
  function createTexture(gl, w, h, internal, format, type, filter, data = null) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  /* A picture that a pass draws and a later pass reads. Its light has no upper end (half floats), except in a browser that can
     draw only into bytes. `second` adds a second texture that the same pass fills, for example with the depth and the normals. */
  function createTarget(gl, hdr, w, h, { depth = false, second = false, filter = gl.LINEAR } = {}) {
    w = Math.max(1, w); h = Math.max(1, h);
    const internal = hdr ? gl.RGBA16F : gl.RGBA8, type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const t = { fbo: gl.createFramebuffer(), tex: createTexture(gl, w, h, internal, gl.RGBA, type, filter), second: null, depth: null, w, h };
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (second) {
      t.second = createTexture(gl, w, h, internal, gl.RGBA, type, gl.NEAREST);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, t.second, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
    if (depth) {
      t.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depth);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }
  /* The distances from the light, for a sampler2DShadow. The size does not depend on the canvas. */
  function createShadowTarget(gl, size) {
    const t = { fbo: gl.createFramebuffer(), tex: createTexture(gl, size, size, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR), second: null, depth: null, w: size, h: size };
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  }
  function deleteTargets(gl, targets) {
    for (const t of targets) {
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
      if (t.second) gl.deleteTexture(t.second);
      if (t.depth) gl.deleteRenderbuffer(t.depth);
    }
  }
  /* Some browsers have the extension, but they cannot draw into such a texture. */
  function canDrawHalfFloat(gl) {
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return false;
    const t = createTarget(gl, true, 4, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    deleteTargets(gl, [t]);
    return ok;
  }

  /* ---------------------------------------------------------------- meshes
     The numbers of all copies of a mesh, `size` numbers for each. A frame begins with clear(), adds the copies with push(), and
     send() copies them to the GPU, but only if a number is new. The buffer in the GPU only grows, so it stays the same one. */
  class Instances {
    constructor(gl, size, room = 64) {
      this.gl = gl;
      this.size = size;
      this.buffer = gl.createBuffer();
      this.data = new Float32Array(size * room + 16);
      this.sent = new Float32Array(this.data.length);   // what the GPU has
      this.count = 0;                                   // copies
      this.sentCount = 0;
      this.room = 0;                                    // the size of the buffer in the GPU
    }
    clear() { this.count = 0; }
    /* The numbers of one copy, at most 16. They have names because a rest parameter would be a new array for each copy. What is
       after the last number gets the numbers of the next copy. */
    push(a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p) {
      const at = this.count++ * this.size;
      if (at + 16 > this.data.length) this.grow();
      const to = this.data;
      to[at] = a; to[at + 1] = b; to[at + 2] = c; to[at + 3] = d; to[at + 4] = e; to[at + 5] = f; to[at + 6] = g; to[at + 7] = h;
      to[at + 8] = i; to[at + 9] = j; to[at + 10] = k; to[at + 11] = l; to[at + 12] = m; to[at + 13] = n; to[at + 14] = o; to[at + 15] = p;
    }
    grow() {
      for (const name of ["data", "sent"]) { const old = this[name]; (this[name] = new Float32Array(old.length * 2)).set(old); }
    }
    /* Returns true if a number is new. */
    send() {
      const { gl, data, sent, count } = this, length = count * this.size;
      let changed = count !== this.sentCount;
      for (let i = 0; i < length; i++) if (sent[i] !== data[i]) { sent[i] = data[i]; changed = true; }
      this.sentCount = count;
      if (!changed || !length) return changed;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      if (length > this.room) { this.room = data.length; gl.bufferData(gl.ARRAY_BUFFER, this.room * 4, gl.DYNAMIC_DRAW); }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, length);
      return true;
    }
  }
  function createBuffer(gl, data, target = gl.ARRAY_BUFFER) {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }
  /* A vertex array. Each source is [buffer or Instances, the sizes of its attributes], and the attributes get the places 0, 1, 2
     and so on. */
  function createVertexArray(gl, sources, indices = null) {
    const vao = gl.createVertexArray();
    let place = 0;
    gl.bindVertexArray(vao);
    for (const [from, sizes] of sources) {
      const copies = from instanceof Instances, stride = 4 * sizes.reduce((a, b) => a + b);
      let at = 0;
      gl.bindBuffer(gl.ARRAY_BUFFER, copies ? from.buffer : from);
      for (const size of sizes) {
        gl.enableVertexAttribArray(place);
        gl.vertexAttribPointer(place, size, gl.FLOAT, false, stride, at);
        gl.vertexAttribDivisor(place, copies ? 1 : 0);
        at += 4 * size;
        place++;
      }
    }
    if (indices) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bindVertexArray(null);
    return vao;
  }

  /* ---------------------------------------------------------------- the last passes
     The look of a figure:

     levels     how many times the glow is made half as large
     knee       a light of `knee` times the threshold glows in full
     exposure   the light of the dark theme before the tone mapping
     shoulder   in the light theme, how much a light loses, and from which light on
     rim        the last pixels before the border of the picture, where the glow ends softly ("": it does not end)
     clean      no purple, and with "all" no brown either (see CLEAN_GLSL)
     dither     a little noise against visible steps in dark places

     All but the levels are GLSL, so a number needs its point. */
  const postShaders = ({ knee, exposure, shoulder, rim, clean, dither }) => ({
    temporal: [FULL_VS, TEMPORAL_CLIP_FS],
    down: [FULL_VS, kawaseDownFS(knee)],
    up: [FULL_VS, KAWASE_UP_FS],
    out: [FULL_VS, `#version 300 es
precision highp float;
uniform sampler2D uTex, uBloom; uniform float uBloomK, uDark; uniform vec2 uSize; in vec2 vUV; out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
${clean ? CLEAN_GLSL : ""}void main() {
  vec3 c = texture(uTex, vUV).rgb;
  if (uBloomK > 0.) {
    ${rim ? `vec2 rim = min(vUV, 1. - vUV) * uSize / ${rim};
    c += texture(uBloom, vUV).rgb * uBloomK * smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));` : "c += texture(uBloom, vUV).rgb * uBloomK;"}
  }
  c = uDark > .5 ? aces(c * ${exposure}) : clamp(c / (1. + ${shoulder[0]} * max(c - ${shoulder[1]}, 0.)), 0., 1.);
  c = srgb(${clean ? `clean(c, ${clean === "all" ? "1." : "0."})` : "c"});${dither ? "\n  c = clamp(c + (hash(gl_FragCoord.xy) - .5) / 360., 0., 1.);" : ""}
  o = vec4(c, 1.);
}`],
    /* Makes a picture larger with a cubic curve (Catmull-Rom), which stays sharper than a straight line. Between the pixels, the
       chip mixes two of them in one read, so five reads are enough for the sixteen pixels around a point (without the corners). */
    grow: [FULL_VS, `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; in vec2 vUV; out vec4 o;
void main() {
  vec2 p = vUV * uSize, m = floor(p - .5) + .5, f = p - m;
  vec2 a = f * (-.5 + f * (1. - .5 * f)), b = 1. + f * f * (-2.5 + 1.5 * f), c = f * (.5 + f * (2. - 1.5 * f)), d = f * f * (-.5 + .5 * f), bc = b + c;
  vec2 A = (m - 1.) / uSize, M = (m + c / bc) / uSize, D = (m + 2.) / uSize;
  float n = bc.x * a.y, w = a.x * bc.y, mid = bc.x * bc.y, e = d.x * bc.y, s = bc.x * d.y;
  vec3 t = texture(uTex, vec2(M.x, A.y)).rgb * n + texture(uTex, vec2(A.x, M.y)).rgb * w + texture(uTex, M).rgb * mid + texture(uTex, vec2(D.x, M.y)).rgb * e + texture(uTex, vec2(M.x, D.y)).rgb * s;
  o = vec4(t / (n + w + mid + e + s), 1.);
}`],
  });

  function createPost(gl, hdr, { temporal, down, up, out, grow }, levels) {
    const vao = gl.createVertexArray();      // no attributes: FULL_VS makes one triangle that covers everything
    let past = [], glow = [], used = levels, small = null, at = 0, valid = false, wants = false, mixes = false, count = 0, draws = 0;      // small: the finished picture, if the canvas has more pixels
    for (const [prog, names] of [[temporal, ["uCurr", "uHist"]], [down, ["uTex"]], [up, ["uTex"]], [out, ["uTex", "uBloom"]], [grow, ["uTex"]]]) {
      gl.useProgram(prog.p);
      names.forEach((name, unit) => gl.uniform1i(prog.u[name], unit));
      if (prog.u.uMaxUV) gl.uniform2f(prog.u.uMaxUV, 1, 1);
    }
    const begin = () => { gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.bindVertexArray(vao); };
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.tex); };
    const pass = (prog, to, from) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
      gl.viewport(0, 0, to.w, to.h);
      bind(0, from);
      gl.uniform2f(prog.u.uTexel, 1 / from.w, 1 / from.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draws++;
    };

    return {
      vao,
      get mixes() { return mixes; },      // did the last picture get a part of the ones before it?
      get young() { return wants && count < 20; },      // more pictures would still make it better, also in a figure without motion
      steady: false,      // nothing moves but light and water. Then the edges may take longer, and they don't flicker
      resize(W, H) {
        deleteTargets(gl, small ? [...past, ...glow, small] : [...past, ...glow]);
        small = W === gl.canvas.width && H === gl.canvas.height ? null : createTarget(gl, false, W, H);
        past = [createTarget(gl, hdr, W, H), createTarget(gl, hdr, W, H)];
        used = levels > 1 && W < 0.7 * gl.canvas.width ? levels - 1 : levels;      // a picture with half as many pixels in a row: the glow stays as wide as before
        glow = Array.from({ length: used }, (_, i) => createTarget(gl, hdr, W >> (i + 1), H >> (i + 1)));
        valid = false;
      },
      free() { deleteTargets(gl, small ? [...past, ...glow, small] : [...past, ...glow]); past = []; glow = []; small = null; valid = false; },
      /* The next picture has nothing in common with the ones before it. */
      forget() { valid = false; },
      /* Mixes a picture with the ones before it, against noise. `blend` is the part of the new picture. Returns the result. */
      accumulate(picture, blend) {
        begin();
        if (picture.depth) {      // nobody needs these depths any more, so the chip of a phone doesn't have to write them into its memory
          gl.bindFramebuffer(gl.FRAMEBUFFER, picture.fbo);
          gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
        }
        const to = past[at];
        gl.useProgram(temporal.p);
        wants = blend < 0.5;
        mixes = valid && wants;
        count = mixes ? count + 1 : 0;
        gl.uniform1f(temporal.u.uBlend, !valid ? 1 : mixes && this.steady ? 0.4 * blend : blend);
        gl.uniform1f(temporal.u.uGamma, mixes && this.steady ? 1.6 : 1.15);
        bind(1, past[1 - at]);
        pass(temporal, to, picture);
        valid = true;
        at = 1 - at;
        return to;
      },
      /* Draws a picture onto the canvas, and adds `glow` times the light above `threshold`, spread out. Returns the number of
         draw calls since the last picture. Bytes have no light above 1, so without half floats nothing glows. */
      present(picture, { glow: strength, threshold, dark }) {
        begin();
        if (!hdr) strength = 0;
        if (strength > 0) {
          gl.useProgram(down.p);
          for (let i = 0; i < used; i++) {
            gl.uniform1f(down.u.uThreshold, i === 0 ? threshold : 0);
            pass(down, glow[i], i === 0 ? picture : glow[i - 1]);
          }
          gl.useProgram(up.p);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE);
          for (let i = used - 1; i > 0; i--) pass(up, glow[i - 1], glow[i]);
          gl.disable(gl.BLEND);
        }
        const { width, height } = gl.canvas, all = draws + (small ? 2 : 1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, small ? small.fbo : null);
        gl.viewport(0, 0, picture.w, picture.h);
        gl.useProgram(out.p);
        bind(0, picture);
        bind(1, glow[0]);
        gl.uniform1f(out.u.uBloomK, (strength * levels) / used);
        gl.uniform1f(out.u.uDark, dark ? 1 : 0);
        gl.uniform2f(out.u.uSize, width, height);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (small) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.viewport(0, 0, width, height);
          gl.useProgram(grow.p);
          bind(0, small);
          gl.uniform2f(grow.u.uSize, small.w, small.h);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        draws = 0;
        return all;
      },
    };
  }

  /* ---------------------------------------------------------------- the stage
     The canvas of one figure, with its context, its loop and its messages.

     look            the last passes, see above
     smooth          false: no smooth edges. Thin and very bright lines (the rims of glass) would flicker with them.
     programs        { name: [vertex shader, fragment shader] }, then in stage.programs
     setup(gl)       builds the meshes and all else that does not depend on the size of the canvas
     targets(W, H)   makes the render targets for a picture of W times H pixels, then in stage.targets. The stage deletes the old ones.
                     On a slow chip, the picture has fewer pixels than the canvas (see "how fine a picture is"). A shader that has a
                     size in pixels of the canvas multiplies it with uFine.
     frame(dt)       draws one picture. It returns true as long as something moves. (Without `calm`, the loop never ends, because
                     water, sparks and light always move.)
     on              the messages of this figure, { type: function }. A function can also follow a message of the stage itself.
     ready()         false as long as the figure has nothing to draw

     After a lost context, all of its objects are gone. The stage then makes everything again in the same way as at the start, so
     a figure needs no code for this. But its own notes about what the GPU has must begin again in setup().

     The page sends init, size, calm, visible and stats to each stage. It gets drawn after the first picture, stats, and error if
     the figure has to go on without the GPU. */
  function createStage({ name, w, h, antialias = false, smooth = true, look, programs, setup, targets, frame, on = {}, ready = () => true }) {
    const stage = { canvas: null, gl: null, hdr: false, programs: null, targets: {}, post: null, w, h, dpr: 1, fine: 1, calm: false, time: 0, drawn: false, draws: 0, wake, share };
    const cpu = new Ring(180), gaps = new Ring(180);
    const pending = [];      // a fence for each picture that the GPU hasn't finished yet
    const waiting = [];      // messages that came before the figure was ready for them
    let made = false, open = false;      // made: setup() is done. open: all programs are done too
    let visible = true, fresh = true, gone = 0, raf = 0, last = 0, frames = 0, lastEnd = 0, now = [0, 0];      // now: the size of the picture

    const attempt = (f) => { try { f(); } catch (err) { self.postMessage({ type: "error", message: String((err && err.message) || err) }); } };
    const canDraw = () => visible && open && !stage.gl.isContextLost() && ready();

    function start() {
      const gl = stage.canvas.getContext("webgl2", { alpha: false, antialias, depth: false, stencil: false, powerPreference: "high-performance" });
      if (!gl) throw new Error(`no WebGL 2 in the ${name} worker`);
      stage.gl = gl;
      stage.hdr = canDrawHalfFloat(gl);
      stage.programs = compilePrograms(gl, { ...programs, ...postShaders(look) });
      made = open = false;
      prepare();
    }
    /* The browser compiles the programs in the background, and the rest of the page goes on meanwhile. Everything that asks for a
       program waits until then, also the messages of the page. setup() can start more programs (the particles). */
    function prepare() {
      const { gl } = stage;
      if (gl.isContextLost()) return;      // it starts again when it's back
      if (compiled() && !made) {
        made = true;
        stage.post = createPost(gl, stage.hdr, stage.programs, look.levels);
        stage.targets = {};
        pending.length = 0;
        timer = gl.getExtension("EXT_disjoint_timer_query_webgl2"); query = null; times = []; skip = 5;
        setup(gl);
        fresh = true;
        for (const m of waiting.splice(0)) attempt(() => take(m));
      }
      if (!compiled()) { setTimeout(() => attempt(prepare), 8); return; }
      open = true;
      wake();
    }
    /* Chrome stops a worker that has four unfinished pictures, but Firefox lets the queue get longer and longer. Then everything on
       the page comes many seconds late, also the figures of the other workers. So the loop itself waits when there are four. */
    function behind() { landed(); return pending.length > 3; }

    /* ---- how fine a picture is
       A chip that needs too long for a picture draws fewer pixels: `stage.fine` times as many in a row. The last pass makes the
       picture as large as the canvas again, and texts that are drawn after it stay sharp. In motion, the figure should have 60
       pictures in a second. In full screen, nothing else moves on the page, and at rest we want to see a sharp picture there, so
       it may take twice as long. Motion and rest have their own share, because the same figure needs much more time in motion. */
    const LEAST = 0.45, LIMIT = 15.8, paces = [{ fine: 1, most: 1, fast: 0 }, { fine: 1, most: 1, fast: 0 }];
    let timer = null, query = null, times = [], skip = 5, still = 0, rest = 0, full = false, poll = 0, idle = 0;      // idle: since when the GPU has nothing to do
    function measure(ms) {
      if (skip > 0) { skip--; return; }
      times.push(ms);
      const n = times.length, t = [...times].sort((a, b) => a - b)[n >> 1], limit = rest && full ? 2 * LIMIT : LIMIT, p = paces[rest];
      if (n < 24 && !(n > 7 && t > 2.4 * limit) && !(n > 15 && t > 1.4 * limit)) return;      // far too slow: we know it after a few pictures
      times = [];
      if (t > limit && p.fine > LEAST) {
        p.fine = Math.max(LEAST, p.fine * Math.max(0.55, Math.sqrt((0.88 * limit) / t))); p.fast = 0; skip = 3;
        if (t > 1.4 * limit) p.most = Math.min(1, p.fine * 1.1);
      } else if (t < 0.6 * limit && p.fine < 1) {
        if (++p.fast > 8) p.most = Math.min(1, p.most * 1.15);      // after a slow spell, the limit goes up again bit by bit
        if (p.fine < p.most) { p.fine = Math.min(p.most, p.fine * 1.12); skip = 3; }
      } else p.fast = 0;
    }
    /* Firefox and Safari have no timer for the GPU. There, the fences tell us when a picture is done. As long as the pictures come
       as fast as the screen shows them, there is no need for less work. (5: Firefox tells us a little late.) */
    function landed() {
      const { gl } = stage, at = performance.now();
      let n = 0, from = 0, gap = 0;
      while (pending.length && gl.clientWaitSync(pending[0].fence, 0, 0) !== gl.TIMEOUT_EXPIRED) {
        const p = pending.shift();
        gl.deleteSync(p.fence);
        if (!n++) from = Math.max(p.at + 5, idle);
        gap = p.gap;
      }
      if (n) idle = at;
      if (n && !timer && !stage.calm && gap) measure(Math.min(0.9 * gap, Math.max(0, at - from) / n));
    }
    function watch() { poll = 0; if (stage.gl.isContextLost()) return; landed(); if (pending.length && !timer) poll = setTimeout(watch, 2); }
    function ask() {      // a slow query would stop the worker, so the answer to one comes with a later picture
      const { gl } = stage;
      if (!query || !gl.getQueryParameter(query.q, gl.QUERY_RESULT_AVAILABLE)) return;
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT) && query.fine === stage.fine && query.rest === rest) measure(gl.getQueryParameter(query.q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(query.q);
      query = null;
    }
    function settle(moving, dt) {
      still = moving ? 0 : still + dt;
      const next = still > 2.5 ? 1 : 0;      // the pauses between the steps of a film are shorter
      if (next !== rest) { rest = next; times = []; skip = 3; }
    }

    /* Only a frame changes the size of the canvas, because a new size makes it empty. So the page never shows an empty one, and
       many sizes in a row cost only one set of targets. */
    function fit() {
      const { canvas, gl } = stage, W = Math.max(2, Math.round(stage.w * stage.dpr)), H = Math.max(2, Math.round(stage.h * stage.dpr));
      const fine = stage.calm ? 1 : paces[rest].fine, w = Math.max(2, Math.round(W * fine)), h = Math.max(2, Math.round(H * fine));
      if (!fresh && canvas.width === W && canvas.height === H && now[0] === w && now[1] === h) return;
      fresh = false;
      stage.fine = fine;
      now = [w, h];
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      deleteTargets(gl, Object.values(stage.targets));
      stage.targets = targets(w, h);
      stage.post.resize(w, h);
      share({ uFine: fine });
    }
    /* Uniforms keep their values. So a value that only changes with the theme goes to all programs once, and not in each frame. */
    function share(values) {
      const { gl } = stage;
      for (const { p, u } of Object.values(stage.programs)) {
        gl.useProgram(p);
        for (const [name, v] of Object.entries(values)) {
          if (!u[name]) continue;
          if (typeof v === "number") gl.uniform1f(u[name], v);
          else if (v.length === 16) gl.uniformMatrix4fv(u[name], false, v);
          else gl[`uniform${v.length}fv`](u[name], v);
        }
      }
    }
    function stop() { cancelAnimationFrame(raf); raf = 0; }
    /* Nobody has seen the figure for a while. Its last picture stays in the canvas, but the pictures in between go: about 20 MB for
       a figure. fit() makes them again. */
    function free() {
      if (!made || visible || stage.gl.isContextLost()) return;
      deleteTargets(stage.gl, Object.values(stage.targets));
      stage.targets = {};
      stage.post.free();
      fresh = true;
    }
    function wake() { if (!raf && canDraw()) { last = 0; raf = requestAnimationFrame(tick); } }
    function tick(ts) {
      raf = 0;
      if (!canDraw()) return;
      if (behind()) { raf = requestAnimationFrame(tick); return; }
      const { gl } = stage, begin = performance.now(), gap = last ? ts - last : 0, dt = last ? Math.min(0.05, gap / 1000) : 0.016;
      last = ts;
      stage.time += dt;
      ask();
      fit();
      const timed = timer && !query && !stage.calm && (frames % 3 === 0 || times.length < 9);
      if (timed) { query = { q: gl.createQuery(), fine: stage.fine, rest }; gl.beginQuery(timer.TIME_ELAPSED_EXT, query.q); }
      const [jx, jy] = smooth && stage.post.mixes ? HALTON[frames % 8] : [0, 0];
      nudge = [(2 * jx) / now[0], (2 * jy) / now[1]];
      const moving = frame(dt);
      if (timed) gl.endQuery(timer.TIME_ELAPSED_EXT);
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), end = performance.now();
      if (fence) { gl.flush(); pending.push({ fence, at: end, gap }); if (!timer && !poll) poll = setTimeout(watch, 2); }
      settle(moving, dt);
      stage.post.steady = smooth && still > 0.2;
      if (lastEnd) gaps.add(end - lastEnd);
      lastEnd = end;
      cpu.add(end - begin);
      frames++;
      if (!stage.drawn) { stage.drawn = true; self.postMessage({ type: "drawn" }); }
      if (moving || !stage.calm || stage.post.young) raf = requestAnimationFrame(tick);
    }

    const handlers = new Map(Object.entries(on).filter(([, fn]) => typeof fn === "function"));
    self.onmessage = ({ data: m }) => attempt(() => {
      if (!m || typeof m.type !== "string") return;
      if (!stage.gl && m.type !== "init") return;      // without a context, the page already knows that it has to go on alone
      if (stage.gl && !made) waiting.push(m); else take(m);
    });
    function take(m) {
      switch (m.type) {
        case "init":
          stage.canvas = m.canvas;
          m.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); stop(); });      // without this, the context never comes back
          m.canvas.addEventListener("webglcontextrestored", () => attempt(start));
          start();      // the first picture waits for the next message, which is about the size or the scene
          break;
        case "size":
          stage.w = Math.max(1, m.w); stage.h = Math.max(1, m.h); stage.dpr = Math.min(2, m.dpr || 1); full = !!m.full; times = []; wake();
          break;
        case "calm":
          stage.calm = !!m.on; wake();
          break;
        case "visible":
          visible = !!m.on;
          clearTimeout(gone);
          if (visible) wake(); else { stop(); lastEnd = 0; gone = setTimeout(() => attempt(free), 15000); }
          break;
        case "stats": {
          if (m.reset) { frames = 0; cpu.clear(); gaps.clear(); lastEnd = 0; }
          const sorted = gaps.newest().sort((a, b) => a - b), times = cpu.newest();
          self.postMessage({
            type: "stats", token: m.token, frames, drawCalls: stage.draws, hdr: stage.hdr, fine: stage.fine,
            avgCpu: times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0,
            p50Gap: sorted.length ? sorted[sorted.length >> 1] : 0,
            p95Gap: sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0,
            gaps: gaps.newest(60),
          });
          break;
        }
      }
      const handler = handlers.get(m.type);
      if (typeof handler === "function") handler(m);
    }
    return stage;
  }

  self.TiraStage = {
    clamp, sub, dot, cross, norm, matMul, perspective, ortho, lookAt, invert4,
    createTexture, createTarget, createShadowTarget, Instances, createBuffer, createVertexArray, createStage,
  };
})();
