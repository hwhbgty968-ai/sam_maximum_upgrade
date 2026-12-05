/* Ezer Arcade 3D pets: low-poly animals, drawn with a tiny WebGL renderer.
   EzerPets.KINDS                       list of animal ids
   EzerPets.sprite(kind, o)             a canvas picture of the animal (o: {size, yaw, phase, run}); null if WebGL is missing
   EzerPets.parts(kind, phase, run)     the animal as boxes [x,y,z,sx,sy,sz,'#rrggbb'] (about 1 unit tall, faces +x)
   EzerPets.verts(kind, phase, run)     the same as a flat Float32Array (pos3, normal3, colour3 per vertex)
   EzerPets.Renderer(canvas)            a small multi-object renderer used by the Lobby
   EzerPets.M                           a few matrix helpers */
(function () {
  if (window.EzerPets) return;
  var P = window.EzerPets = {};
  var hex = function (h) { var n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

  // ---------- the animals ----------
  var A = {
    dog:    { c: '#c98a4b', h: '#d9a066', s: '#ecd0a4', bl: .8, bh: .5, bw: .5, lh: .32, hs: .42, ears: 'drop', ec: '#7a4a22', tail: 'short', tc: '#c98a4b' },
    cat:    { c: '#e0a050', h: '#e0a050', s: '#f6dcb4', bl: .7, bh: .4, bw: .4, lh: .3, hs: .38, ears: 'point', ec: '#e0a050', tail: 'long', tc: '#e0a050', eye: '#6cd36c' },
    fox:    { c: '#e8782a', h: '#e8782a', s: '#fff1e0', bl: .8, bh: .42, bw: .42, lh: .34, hs: .38, ears: 'point', ec: '#2a1a12', tail: 'fluffy', tc: '#e8782a', tip: '#ffffff' },
    rabbit: { c: '#f4f1ec', h: '#f4f1ec', s: '#ffd6dc', bl: .6, bh: .45, bw: .42, lh: .24, hs: .36, ears: 'long', ec: '#f4f1ec', tail: 'puff', tc: '#ffffff' },
    monkey: { c: '#8a5a2b', h: '#8a5a2b', s: '#e8c39a', bl: .55, bh: .5, bw: .42, lh: .36, hs: .4, ears: 'round', ec: '#e8c39a', tail: 'long', tc: '#8a5a2b' },
    panda:  { c: '#f6f6f6', h: '#f6f6f6', s: '#f6f6f6', bl: .8, bh: .6, bw: .6, lh: .3, hs: .46, ears: 'round', ec: '#1a1a1a', tail: 'puff', tc: '#f6f6f6', legc: '#1a1a1a', patch: '#1a1a1a' },
    frog:   { c: '#4caf50', h: '#4caf50', s: '#a5e36a', bl: .5, bh: .38, bw: .5, lh: .16, hs: .42, ears: 'eyes', ec: '#4caf50', tail: 'none', tc: '#4caf50' },
    unicorn:{ c: '#f4f4ff', h: '#f4f4ff', s: '#ffd6ee', bl: .9, bh: .5, bw: .46, lh: .5, hs: .38, ears: 'point', ec: '#f4f4ff', tail: 'long', tc: '#ff7ac8', horn: '#ffd23f', mane: '#ff7ac8' },
    dino:   { c: '#5aa84a', h: '#5aa84a', s: '#d9f08a', bl: .85, bh: .55, bw: .46, lh: .34, hs: .5, ears: 'none', ec: '#5aa84a', tail: 'long', tc: '#5aa84a', spikes: '#e86b3a' },
    dragon: { c: '#d94a3a', h: '#d94a3a', s: '#f0b35a', bl: .85, bh: .5, bw: .46, lh: .3, hs: .44, ears: 'none', ec: '#d94a3a', tail: 'long', tc: '#d94a3a', wings: '#7a2a6a', horns: '#f4e2a0', spikes: '#f0b35a' },
    turtle: { c: '#6bbf59', h: '#6bbf59', s: '#d9e8a0', bl: .75, bh: .22, bw: .6, lh: .12, hs: .3, ears: 'none', ec: '#6bbf59', tail: 'short', tc: '#6bbf59', shell: '#3f8f46' },
    penguin:{ up: 1, c: '#22304a', b: '#ffffff', beak: '#ff9a1f', feet: '#ff9a1f', bh: .75, bw: .5, hs: .0 },
    owl:    { up: 1, c: '#9b6b3a', b: '#e8d0a8', beak: '#ffb12a', feet: '#ffb12a', bh: .8, bw: .55, tufts: 1, bigeyes: 1 },
    duck:   { up: 1, c: '#ffd23f', b: '#fff0a8', beak: '#ff8a1f', feet: '#ff8a1f', bh: .55, bw: .5, flat: 1 },
    robot:  { robot: 1, c: '#9aa6b8', d: '#5c6678', eye: '#32e6ff' },
    octopus:{ octo: 1, c: '#e0508a', d: '#b8306a' }
  };
  P.KINDS = ['dog', 'cat', 'fox', 'rabbit', 'monkey', 'panda', 'frog', 'unicorn', 'dino', 'dragon', 'turtle', 'penguin', 'owl', 'duck', 'robot', 'octopus'];

  // parts(kind, phase, run): faces +x, y up, feet on y=0
  P.parts = function (kind, phase, run) {
    var a = A[kind] || A.dog, out = [], ph = phase || 0, mv = run ? 1 : 0;
    function B(x, y, z, sx, sy, sz, c) { out.push([x, y, z, sx, sy, sz, c]); }
    var bob = mv ? Math.abs(Math.sin(ph)) * .05 : 0, EYE = '#101018';
    if (a.up) { // upright birds
      var bh = a.bh, bw = a.bw, y0 = .12 + bob;
      B(0, y0 + bh / 2, 0, bw * .8, bh, bw, a.c);
      B(bw * .26, y0 + bh * .42, 0, bw * .35, bh * .7, bw * .8, a.b);
      var hy = y0 + bh + .16;
      B(0.02, hy, 0, bw * .85, .34, bw * .95, a.c);
      B(bw * .3, hy - .02, 0, .08, .24, bw * .6, a.b);
      B(bw * .5, hy - .03, 0, a.flat ? .3 : .16, a.flat ? .07 : .09, a.flat ? .24 : .14, a.beak);
      B(bw * .45, hy + .06, -.12, .07, .1, .07, a.bigeyes ? '#ffe45a' : EYE); B(bw * .45, hy + .06, .12, .07, .1, .07, a.bigeyes ? '#ffe45a' : EYE);
      if (a.bigeyes) { B(bw * .5, hy + .06, -.12, .04, .05, .04, EYE); B(bw * .5, hy + .06, .12, .04, .05, .04, EYE) }
      if (a.tufts) { B(0, hy + .24, -.2, .08, .16, .08, a.c); B(0, hy + .24, .2, .08, .16, .08, a.c) }
      var s1 = mv ? Math.sin(ph) * .08 : 0;
      B(s1, .05, -.12, .22, .08, .12, a.feet); B(-s1, .05, .12, .22, .08, .12, a.feet);
      B(-.02, y0 + bh * .55, -bw * .55, .2, bh * .5, .08, a.c); B(-.02, y0 + bh * .55, bw * .55, .2, bh * .5, .08, a.c);
      return out;
    }
    if (a.robot) {
      B(0, .55 + bob, 0, .5, .5, .45, a.c); B(0, .55 + bob, 0, .52, .1, .47, a.d);
      B(.05, .98 + bob, 0, .4, .36, .4, a.c); B(.26, 1.0 + bob, -.1, .06, .1, .06, a.eye); B(.26, 1.0 + bob, .1, .06, .1, .06, a.eye);
      B(.22, .9 + bob, 0, .05, .05, .22, a.d); B(0, 1.25 + bob, 0, .04, .16, .04, a.d); B(0, 1.36 + bob, 0, .1, .1, .1, '#ff4a4a');
      var r1 = mv ? Math.sin(ph) * .1 : 0;
      B(r1, .15, -.12, .16, .3, .16, a.d); B(-r1, .15, .12, .16, .3, .16, a.d);
      B(-r1 * .6, .6 + bob, -.3, .12, .34, .12, a.d); B(r1 * .6, .6 + bob, .3, .12, .34, .12, a.d);
      return out;
    }
    if (a.octo) {
      B(0, .62 + bob, 0, .62, .6, .6, a.c); B(.18, .72 + bob, 0, .3, .3, .5, a.c);
      B(.3, .68 + bob, -.14, .08, .12, .08, '#ffffff'); B(.3, .68 + bob, .14, .08, .12, .08, '#ffffff'); B(.34, .68 + bob, -.14, .04, .07, .04, EYE); B(.34, .68 + bob, .14, .04, .07, .04, EYE);
      for (var i = 0; i < 6; i++) { var ang = i / 6 * 6.2832, w = Math.sin(ph + i) * (mv ? .12 : .04); B(Math.cos(ang) * .24 + w, .16, Math.sin(ang) * .24, .12, .3, .12, i % 2 ? a.c : a.d) }
      return out;
    }
    var bl = a.bl, bh = a.bh, bw = a.bw, lh = a.lh, hs = a.hs, ly = lh + bob;
    // legs
    var amp = mv ? .12 : 0, L = [[.32, -.28, 0], [.32, .28, Math.PI], [-.32, -.28, Math.PI], [-.32, .28, 0]];
    for (var k = 0; k < 4; k++) { var s = Math.sin(ph + L[k][2]) * amp, lift = mv ? Math.max(0, Math.cos(ph + L[k][2])) * .06 : 0; B(bl * L[k][0] + s, (lh - lift) / 2, bw * L[k][1], .14, Math.max(.05, lh - lift), .14, a.legc || a.c) }
    if (a.shell) { B(0, ly + bh * .4, 0, bl * .95, bh * 1.5, bw * .95, a.shell); B(0, ly + bh * 1.1, 0, bl * .6, .14, bw * .6, a.c) }
    B(0, ly + bh / 2, 0, bl, bh, bw, a.c);
    if (a.s !== a.c && !a.shell) B(.02, ly + bh * .18, 0, bl * .8, bh * .3, bw * .8, a.s);
    var hx = bl / 2 + hs * .28, hy = ly + bh * (a.shell ? .45 : .85);
    if (kind === 'dino' || kind === 'dragon' || kind === 'unicorn') { hx += hs * .25; hy += hs * .25 }
    B(hx, hy, 0, hs, hs, hs * .92, a.h);
    if (a.patch) { B(hx + hs * .46, hy + hs * .08, -hs * .24, hs * .1, hs * .2, hs * .2, a.patch); B(hx + hs * .46, hy + hs * .08, hs * .24, hs * .1, hs * .2, hs * .2, a.patch) }
    B(hx + hs * .5, hy - hs * .16, 0, hs * .36, hs * .36, hs * .6, a.s);
    B(hx + hs * .68, hy - hs * .02, 0, hs * .1, hs * .1, hs * .16, '#1a1a1a');
    B(hx + hs * .5, hy + hs * .12, -hs * .26, hs * .09, hs * .16, hs * .09, a.eye || EYE); B(hx + hs * .5, hy + hs * .12, hs * .26, hs * .09, hs * .16, hs * .09, a.eye || EYE);
    var ex = hx - hs * .1, ey = hy + hs * .5;
    if (a.ears === 'point') { B(ex, ey + hs * .12, -hs * .28, hs * .2, hs * .4, hs * .16, a.ec); B(ex, ey + hs * .12, hs * .28, hs * .2, hs * .4, hs * .16, a.ec) }
    else if (a.ears === 'drop') { B(ex, hy + hs * .1, -hs * .54, hs * .2, hs * .5, hs * .12, a.ec); B(ex, hy + hs * .1, hs * .54, hs * .2, hs * .5, hs * .12, a.ec) }
    else if (a.ears === 'long') { B(ex, ey + hs * .5, -hs * .22, hs * .16, hs * 1.0, hs * .14, a.ec); B(ex, ey + hs * .5, hs * .22, hs * .16, hs * 1.0, hs * .14, a.ec); B(ex + .02, ey + hs * .5, -hs * .22, hs * .08, hs * .8, hs * .15, '#ffb6c4'); B(ex + .02, ey + hs * .5, hs * .22, hs * .08, hs * .8, hs * .15, '#ffb6c4') }
    else if (a.ears === 'round') { B(ex, ey, -hs * .46, hs * .3, hs * .3, hs * .16, a.ec); B(ex, ey, hs * .46, hs * .3, hs * .3, hs * .16, a.ec) }
    else if (a.ears === 'eyes') { B(hx + hs * .15, ey + hs * .1, -hs * .28, hs * .28, hs * .26, hs * .28, a.c); B(hx + hs * .15, ey + hs * .1, hs * .28, hs * .28, hs * .26, hs * .28, a.c); B(hx + hs * .25, ey + hs * .12, -hs * .28, hs * .1, hs * .14, hs * .14, EYE); B(hx + hs * .25, ey + hs * .12, hs * .28, hs * .1, hs * .14, hs * .14, EYE) }
    if (a.horn) { B(hx + hs * .3, hy + hs * .75, 0, .06, hs * .6, .06, a.horn); B(hx - hs * .2, hy + hs * .2, 0, hs * .22, hs * .9, .06, a.mane) }
    if (a.horns) { B(ex, ey + hs * .1, -hs * .28, .06, hs * .5, .06, a.horns); B(ex, ey + hs * .1, hs * .28, .06, hs * .5, .06, a.horns) }
    if (a.spikes) for (var j = 0; j < 4; j++) B(bl * (.35 - j * .22), ly + bh + .05, 0, .1, .14 + (j % 2) * .04, .06, a.spikes);
    if (a.wings) { var fl = Math.sin(ph * 1.5) * (mv ? .25 : .08); B(-.05, ly + bh + .2 + fl, -bw * .75, .5, .06, .5, a.wings); B(-.05, ly + bh + .2 + fl, bw * .75, .5, .06, .5, a.wings) }
    var tx = -bl / 2, tw = Math.sin(ph * 1.2) * .08;
    if (a.tail === 'short') B(tx - .06, ly + bh * .9, tw * .5, .14, .16, .1, a.tc);
    else if (a.tail === 'puff') B(tx - .08, ly + bh * .6, 0, .16, .16, .16, a.tc);
    else if (a.tail === 'fluffy') { B(tx - .18, ly + bh * .7, tw, .4, .22, .22, a.tc); B(tx - .4, ly + bh * .7, tw, .16, .18, .18, a.tip || a.tc) }
    else if (a.tail === 'long') for (var q = 0; q < 5; q++) B(tx - .1 - q * .13, ly + bh * (.75 + (a.tc === '#e0a050' || a.tc === '#8a5a2b' ? q * .12 : 0)) - (kind === 'dino' || kind === 'dragon' ? q * .02 : 0), tw * (q + 1) * .4, .14 - q * .015, .14 - q * .015, .14 - q * .015, a.tc);
    return out;
  };

  // ---------- geometry ----------
  function boxVerts(parts, rot) {
    var v = [], F = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
    var cr = Math.cos(rot || 0), sr = Math.sin(rot || 0);
    parts.forEach(function (p) {
      var col = hex(p[6]), hx = p[3] / 2, hy = p[4] / 2, hz = p[5] / 2;
      F.forEach(function (n, fi) {
        var u, w;
        if (n[2]) { u = [1, 0, 0]; w = [0, 1, 0] } else if (n[0]) { u = [0, 0, 1]; w = [0, 1, 0] } else { u = [1, 0, 0]; w = [0, 0, 1] }
        var s = n[0] + n[1] + n[2], quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (uv) {
          return [p[0] + n[0] * hx + u[0] * uv[0] * hx + w[0] * uv[1] * hx * (w[0] ? 1 : 0), 0, 0];
        });
        var q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (uv) {
          var x = p[0] + (n[0] ? n[0] * hx : u[0] * uv[0] * hx + w[0] * uv[1] * hx), y = p[1] + (n[1] ? n[1] * hy : u[1] * uv[0] * hy + w[1] * uv[1] * hy), z = p[2] + (n[2] ? n[2] * hz : u[2] * uv[0] * hz + w[2] * uv[1] * hz);
          return [x, y, z];
        });
        var idx = [0, 1, 2, 0, 2, 3];
        idx.forEach(function (i) {
          var pt = q[i], x = pt[0] * cr + pt[2] * sr, z = -pt[0] * sr + pt[2] * cr, nx = n[0] * cr + n[2] * sr, nz = -n[0] * sr + n[2] * cr;
          v.push(x, pt[1], z, nx, n[1], nz, col[0], col[1], col[2]);
        });
      });
    });
    return new Float32Array(v);
  }
  P.boxVerts = boxVerts;
  P.verts = function (kind, phase, run, rot) { return boxVerts(P.parts(kind, phase, run), rot); };

  // ---------- matrices (column-major) ----------
  var M = P.M = {
    persp: function (f, a, n, fr) { var t = 1 / Math.tan(f / 2), m = new Float32Array(16); m[0] = t / a; m[5] = t; m[10] = (fr + n) / (n - fr); m[11] = -1; m[14] = 2 * fr * n / (n - fr); return m },
    look: function (e, c, u) { u = u || [0, 1, 0]; var zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      var xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]) },
    mul: function (a, b) { var o = new Float32Array(16); for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s } return o },
    T: function (x, y, z) { var m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; m[12] = x; m[13] = y; m[14] = z; return m },
    S: function (x, y, z) { var m = new Float32Array(16); m[0] = x; m[5] = y == null ? x : y; m[10] = z == null ? x : z; m[15] = 1; return m },
    RY: function (a) { var c = Math.cos(a), s = Math.sin(a), m = new Float32Array(16); m[0] = c; m[2] = -s; m[5] = 1; m[8] = s; m[10] = c; m[15] = 1; return m },
    RX: function (a) { var c = Math.cos(a), s = Math.sin(a), m = new Float32Array(16); m[0] = 1; m[5] = c; m[6] = s; m[9] = -s; m[10] = c; m[15] = 1; return m },
    ID: function () { var m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m }
  };

  // ---------- renderer ----------
  var VS = 'attribute vec3 p;attribute vec3 n;attribute vec3 c;uniform mat4 VP;uniform mat4 Mo;varying vec3 vn;varying vec3 vc;varying float vh;void main(){vec4 w=Mo*vec4(p,1.);gl_Position=VP*w;vn=normalize(mat3(Mo)*n);vc=c;vh=w.y;}';
  var FS = 'precision mediump float;varying vec3 vn;varying vec3 vc;varying float vh;uniform float em;void main(){vec3 L=normalize(vec3(.45,.85,.55));float d=max(dot(normalize(vn),L),0.);vec3 col=vc*(.5+.6*d)+vc*em;gl_FragColor=vec4(col,1.);}';
  P.Renderer = function (canvas, opts) {
    var gl; try { gl = canvas.getContext('webgl', Object.assign({ alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: !!(opts && opts.keep) }, opts || {})) || canvas.getContext('experimental-webgl') } catch (e) { return null }
    if (!gl) return null;
    function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o }
    var pr; try { pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null } catch (e) { return null }
    gl.useProgram(pr);
    var loc = { p: gl.getAttribLocation(pr, 'p'), n: gl.getAttribLocation(pr, 'n'), c: gl.getAttribLocation(pr, 'c'), VP: gl.getUniformLocation(pr, 'VP'), Mo: gl.getUniformLocation(pr, 'Mo'), em: gl.getUniformLocation(pr, 'em') };
    gl.enable(gl.DEPTH_TEST);
    var R = {
      gl: gl,
      mesh: function (f32, dyn) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, f32, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); return { b: b, n: f32.length / 9 } },
      free: function (m) { if (m && m.b) gl.deleteBuffer(m.b) },
      begin: function (VP, clear, w, h) { if (w) { canvas.width = w; canvas.height = h } gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(clear ? clear[0] : 0, clear ? clear[1] : 0, clear ? clear[2] : 0, clear ? clear[3] : 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(pr); gl.uniformMatrix4fv(loc.VP, false, VP) },
      draw: function (m, Mo, em) { if (!m || !m.n) return; gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.enableVertexAttribArray(loc.p); gl.enableVertexAttribArray(loc.n); gl.enableVertexAttribArray(loc.c); gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(loc.n, 3, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(loc.c, 3, gl.FLOAT, false, 36, 24); gl.uniformMatrix4fv(loc.Mo, false, Mo || M.ID()); gl.uniform1f(loc.em, em || 0); gl.drawArrays(gl.TRIANGLES, 0, m.n) }
    };
    return R;
  };

  // ---------- sprites ----------
  var SC = null, SR = null, cache = {};
  P.sprite = function (kind, o) {
    o = o || {}; var size = o.size || 96, yaw = o.yaw == null ? -.5 : o.yaw, run = !!o.run, fr = run ? ((Math.round((o.phase || 0) / 6.2832 * 8) % 8) + 8) % 8 : 0, key = [kind, size, yaw.toFixed(2), run ? fr : 'i'].join('|');
    if (cache[key]) return cache[key];
    try {
      if (!SC) { SC = document.createElement('canvas'); SR = P.Renderer(SC, { keep: true }); if (!SR) SR = false }
      if (!SR) return null;
      var f = SR.mesh(P.verts(kind, fr / 8 * 6.2832, run, yaw)), VP = M.mul(M.persp(.6, 1, .1, 20), M.look([0, .62, 3.3], [0, .55, 0]));
      SR.begin(VP, [0, 0, 0, 0], size, size); SR.draw(f, M.ID(), .05); SR.free(f);
      var c = document.createElement('canvas'); c.width = c.height = size; var g = c.getContext('2d'); g.drawImage(SC, 0, 0);
      return cache[key] = c;
    } catch (e) { return null }
  };
})();
