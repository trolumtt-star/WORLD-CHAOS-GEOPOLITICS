'use strict';
/* ================= MATH ================= */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = mulberry(7);
const rr = (a, b) => a + (b - a) * R();
const pick = a => a[Math.floor(R() * a.length)];
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const M4 = {
  n() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  _t: new Float32Array(16),
  persp(o, fov, a, n, f) { const t = 1 / Math.tan(fov / 2); o.fill(0); o[0] = t / a; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
  mul(o, a, b) {
    const r = M4._t;
    for (let c = 0; c < 4; c++) for (let w = 0; w < 4; w++)
      r[c * 4 + w] = a[w] * b[c * 4] + a[4 + w] * b[c * 4 + 1] + a[8 + w] * b[c * 4 + 2] + a[12 + w] * b[c * 4 + 3];
    o.set(r); return o;
  },
  trs(o, x, y, z, rx, ry, rz, s) {
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
    s = s || 1;
    o[0] = (cy * cz + sy * sx * sz) * s; o[1] = (cx * sz) * s; o[2] = (-sy * cz + cy * sx * sz) * s; o[3] = 0;
    o[4] = (-cy * sz + sy * sx * cz) * s; o[5] = (cx * cz) * s; o[6] = (sy * sz + cy * sx * cz) * s; o[7] = 0;
    o[8] = (sy * cx) * s; o[9] = (-sx) * s; o[10] = (cy * cx) * s; o[11] = 0;
    o[12] = x; o[13] = y; o[14] = z; o[15] = 1; return o;
  },
  inv(o, m) {
    const r00 = m[0], r10 = m[1], r20 = m[2], r01 = m[4], r11 = m[5], r21 = m[6], r02 = m[8], r12 = m[9], r22 = m[10], tx = m[12], ty = m[13], tz = m[14];
    o[0] = r00; o[1] = r01; o[2] = r02; o[3] = 0; o[4] = r10; o[5] = r11; o[6] = r12; o[7] = 0; o[8] = r20; o[9] = r21; o[10] = r22; o[11] = 0;
    o[12] = -(r00 * tx + r10 * ty + r20 * tz); o[13] = -(r01 * tx + r11 * ty + r21 * tz); o[14] = -(r02 * tx + r12 * ty + r22 * tz); o[15] = 1; return o;
  }
};
const TM = M4.n(); // scratch for builders

/* ================= GEOMETRY ================= */
class Geo { constructor() { this.a = []; } }
function gv(g, m, x, y, z, nx, ny, nz, c, e) {
  if (m) {
    const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14];
    const NX = m[0] * nx + m[4] * ny + m[8] * nz, NY = m[1] * nx + m[5] * ny + m[9] * nz, NZ = m[2] * nx + m[6] * ny + m[10] * nz;
    g.a.push(X, Y, Z, NX, NY, NZ, c[0], c[1], c[2], e);
  } else g.a.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], e);
}
let NOBOT = false;
const BF = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const QC = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
// box centered at ox,oy,oz (local to m)
function box(g, m, ox, oy, oz, w, h, d, c, e = 0, jit = .07) {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  for (const f of BF) {
    const nx = f[0], ny = f[1], nz = f[2];
    if (NOBOT && ny < 0) continue;
    let ux, uy, uz, vx, vy, vz;
    if (nx) { ux = 0; uy = 1; uz = 0; vx = 0; vy = 0; vz = 1; } else if (ny) { ux = 1; uy = 0; uz = 0; vx = 0; vy = 0; vz = 1; } else { ux = 1; uy = 0; uz = 0; vx = 0; vy = 1; vz = 0; }
    const sh = (ny > 0 ? 1.04 : ny < 0 ? .5 : .84) * (1 + (R() - .5) * jit);
    for (const q of QC) {
      const a = q[0], b = q[1];
      const ly = ny + uy * a + vy * b;
      const ao = (ny === 0 && ly < 0) ? .62 : 1;
      const k = sh * ao;
      gv(g, m, ox + (nx + ux * a + vx * b) * hx, oy + ly * hy, oz + (nz + uz * a + vz * b) * hz, nx, ny, nz, [c[0] * k, c[1] * k, c[2] * k], e);
    }
  }
}
// cylinder from y=oy to oy+h
function cyl(g, m, ox, oy, oz, r0, r1, h, seg, c, e = 0, caps = true) {
  const sl = (r0 - r1) / h;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * TAU, a1 = (i + 1) / seg * TAU;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const k = .86 + (R() - .5) * .06;
    const cb = [c[0] * k * .7, c[1] * k * .7, c[2] * k * .7], ct = [c[0] * k, c[1] * k, c[2] * k];
    const p = [[c0 * r0, 0, s0 * r0, c0, s0, cb], [c1 * r0, 0, s1 * r0, c1, s1, cb], [c1 * r1, h, s1 * r1, c1, s1, ct], [c0 * r1, h, s0 * r1, c0, s0, ct]];
    for (const idx of [0, 1, 2, 0, 2, 3]) { const v = p[idx]; gv(g, m, ox + v[0], oy + v[1], oz + v[2], v[3], sl, v[4], v[5], e); }
    if (caps) {
      gv(g, m, ox, oy + h, oz, 0, 1, 0, c, e); gv(g, m, ox + c0 * r1, oy + h, oz + s0 * r1, 0, 1, 0, c, e); gv(g, m, ox + c1 * r1, oy + h, oz + s1 * r1, 0, 1, 0, c, e);
      const cd = shade(c, .5);
      gv(g, m, ox, oy, oz, 0, -1, 0, cd, e); gv(g, m, ox + c1 * r0, oy, oz + s1 * r0, 0, -1, 0, cd, e); gv(g, m, ox + c0 * r0, oy, oz + s0 * r0, 0, -1, 0, cd, e);
    }
  }
}
function sph(g, m, ox, oy, oz, rx, ry, rz, ws, hs, c, e = 0, jit = .05) {
  const P = (i, j) => { const th = j / hs * Math.PI, ph = i / ws * TAU; const sx = Math.sin(th) * Math.cos(ph), sy = Math.cos(th), sz = Math.sin(th) * Math.sin(ph); return [ox + sx * rx, oy + sy * ry, oz + sz * rz, sx / rx, sy / ry, sz / rz, sy]; };
  for (let j = 0; j < hs; j++) for (let i = 0; i < ws; i++) {
    const k = 1 + (R() - .5) * jit;
    const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
    for (const idx of [0, 1, 2, 0, 2, 3]) { const v = q[idx]; const l = Math.hypot(v[3], v[4], v[5]) || 1; const ao = .75 + .25 * (v[6] * .5 + .5); gv(g, m, v[0], v[1], v[2], v[3] / l, v[4] / l, v[5] / l, [c[0] * k * ao, c[1] * k * ao, c[2] * k * ao], e); }
  }
}
// vertical quad facing (nx,nz) axis-aligned
function vquad(g, cx, cy, cz, w, h, nx, nz, c, e) {
  const hw = w / 2, hh = h / 2, tx = -nz, tz = nx;
  for (const q of QC) gv(g, null, cx + tx * q[0] * hw, cy + q[1] * hh, cz + tz * q[0] * hw, nx, 0, nz, c, e || 0);
}
// split a big geometry into spatial chunks for culling
function chunkify(g, size, x0, z0) {
  const a = g.a, buckets = new Map(), always = [];
  for (let i = 0; i < a.length; i += 30) {
    let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
    for (let k = 0; k < 3; k++) { const x = a[i + k * 10], z = a[i + k * 10 + 2]; if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (z < mnz) mnz = z; if (z > mxz) mxz = z; }
    let arr;
    if (mxx - mnx > size * .9 || mxz - mnz > size * .9) arr = always;
    else { const key = Math.floor(((mnx + mxx) / 2 - x0) / size) * 1000 + Math.floor(((mnz + mxz) / 2 - z0) / size); arr = buckets.get(key); if (!arr) { arr = []; buckets.set(key, arr); } }
    for (let k = 0; k < 30; k++) arr.push(a[i + k]);
  }
  const chunks = [];
  for (const [key, arr] of buckets) { const ix = Math.floor(key / 1000), iz = key - ix * 1000; chunks.push({ x: x0 + (ix + .5) * size, z: z0 + (iz + .5) * size, mesh: mk({ a: arr }) }); }
  return { always: mk({ a: always }), chunks, size };
}
// thin quad on ground (y up)
function gquad(g, x, y, z, w, d, c, e = 0, rot = 0) {
  M4.trs(TM, x, y, z, 0, rot, 0, 1);
  const hx = w / 2, hz = d / 2;
  for (const q of QC) gv(g, TM, q[0] * hx, 0, q[1] * hz, 0, 1, 0, c, e);
}

/* ================= GL ================= */
let gl, cvs;
const VS = `
attribute vec3 aP;attribute vec3 aN;attribute vec4 aC;
uniform mat4 uPV;uniform mat4 uM;uniform vec3 uTint;uniform float uEA;
varying vec3 vW;varying vec3 vN;varying vec3 vC;varying float vE;
void main(){vec4 w=uM*vec4(aP,1.);vW=w.xyz;vN=(uM*vec4(aN,0.)).xyz;vec3 c=aC.rgb*uTint;vC=c*c;vE=aC.a+uEA;gl_Position=uPV*w;}`;
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 uCam,uSunD,uSunC,uSky,uGnd,uFogC,uFlP,uFlD;uniform float uFog,uFlOn,uExp,uGrit,uHaze;
uniform vec3 uPLp[4];uniform vec3 uPLc[4];
varying vec3 vW;varying vec3 vN;varying vec3 vC;varying float vE;
float h3(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
float a=mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y);
float b=mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y);return mix(a,b,f.z);}
void main(){
vec3 n=normalize(vN);
float g=vn(vW*1.7)*.5+vn(vW*5.3)*.22+vn(vW*.31)*.45;
vec3 base=vC*mix(1.,.7+.48*g,uGrit);
vec3 L=mix(uGnd,uSky,n.y*.5+.5);
L+=uSunC*max(dot(n,-uSunD),0.);
vec3 d=vW-uFlP;float dl=length(d);vec3 dd=d/max(dl,.001);
float cone=smoothstep(.80,.97,dot(dd,uFlD));
L+=vec3(1.,.93,.8)*uFlOn*cone*(max(dot(n,-dd),0.)*.85+.15)*(3.2/(1.+.06*dl*dl));
for(int i=0;i<4;i++){vec3 q=uPLp[i]-vW;float ql=length(q);L+=uPLc[i]*max(dot(n,q/max(ql,.001)),0.)*(1./(1.+.35*ql*ql));}
vec3 col=base*L+base*vE*2.2+vC*vE*.6;
float fd=length(vW-uCam);float f=1.-exp(-uFog*uFog*fd*fd);
f=clamp(f+uHaze*smoothstep(0.,30.,fd)*.15,0.,1.);
col=mix(col,uFogC,f);
col=1.-exp(-col*uExp);
gl_FragColor=vec4(sqrt(col),1.);}`;
const PVS = `attribute vec3 aP;attribute vec4 aC;uniform mat4 uPV;uniform float uPS;uniform vec3 uCam;uniform float uFog;varying vec4 vC;varying float vF;
void main(){gl_Position=uPV*vec4(aP,1.);gl_PointSize=clamp(aC.w*uPS/gl_Position.w,1.,64.);float fd=length(aP-uCam);vF=exp(-uFog*uFog*fd*fd);vC=aC;}`;
const PFS = `precision mediump float;varying vec4 vC;varying float vF;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;gl_FragColor=vec4(vC.rgb,(1.-r)*vF);}`;
let PR, PP, U = {}, PU = {};
function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
function prog(v, f) { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; }
let PBUF, PARR;
function glInit(c) {
  cvs = c;
  gl = c.getContext('webgl', { antialias: true, powerPreference: 'high-performance' }) || c.getContext('experimental-webgl');
  if (!gl) throw new Error('WebGL yok');
  PR = prog(VS, FS); PP = prog(PVS, PFS);
  for (const n of ['aP', 'aN', 'aC']) U[n] = gl.getAttribLocation(PR, n);
  for (const n of ['uPV', 'uM', 'uTint', 'uEA', 'uCam', 'uSunD', 'uSunC', 'uSky', 'uGnd', 'uFogC', 'uFlP', 'uFlD', 'uFog', 'uFlOn', 'uExp', 'uGrit', 'uHaze', 'uPLp', 'uPLc']) U[n] = gl.getUniformLocation(PR, n);
  for (const n of ['aP', 'aC']) PU[n] = gl.getAttribLocation(PP, n);
  for (const n of ['uPV', 'uPS', 'uCam', 'uFog']) PU[n] = gl.getUniformLocation(PP, n);
  gl.enable(gl.DEPTH_TEST);
  PBUF = gl.createBuffer(); PARR = new Float32Array(3000 * 7);
  gl.bindBuffer(gl.ARRAY_BUFFER, PBUF); gl.bufferData(gl.ARRAY_BUFFER, PARR.byteLength, gl.DYNAMIC_DRAW);
}
function mk(g) {
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.a), gl.STATIC_DRAW);
  return { b, n: g.a.length / 10 };
}
function mkf(fn) { const g = new Geo(); fn(g); return mk(g); }
const ONE = [1, 1, 1];
let curBuf = null;
function draw(mesh, M, tint, ea) {
  if (!mesh || !mesh.n) return;
  gl.uniformMatrix4fv(U.uM, false, M);
  gl.uniform3fv(U.uTint, tint || ONE);
  gl.uniform1f(U.uEA, ea || 0);
  if (curBuf !== mesh.b) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
    gl.vertexAttribPointer(U.aP, 3, gl.FLOAT, false, 40, 0);
    gl.vertexAttribPointer(U.aN, 3, gl.FLOAT, false, 40, 12);
    gl.vertexAttribPointer(U.aC, 4, gl.FLOAT, false, 40, 24);
    curBuf = mesh.b;
  }
  gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
}
function beginMain(pv, env) {
  gl.useProgram(PR); curBuf = null;
  gl.enableVertexAttribArray(U.aP); gl.enableVertexAttribArray(U.aN); gl.enableVertexAttribArray(U.aC);
  gl.uniformMatrix4fv(U.uPV, false, pv);
  gl.uniform3fv(U.uCam, env.cam); gl.uniform3fv(U.uSunD, env.sunD); gl.uniform3fv(U.uSunC, env.sunC);
  gl.uniform3fv(U.uSky, env.sky); gl.uniform3fv(U.uGnd, env.gnd); gl.uniform3fv(U.uFogC, env.fogLin);
  gl.uniform1f(U.uFog, env.fog); gl.uniform1f(U.uExp, env.exp); gl.uniform1f(U.uGrit, env.grit); gl.uniform1f(U.uHaze, env.haze || 0);
  gl.uniform3fv(U.uFlP, env.flP); gl.uniform3fv(U.uFlD, env.flD); gl.uniform1f(U.uFlOn, env.flOn);
  gl.uniform3fv(U.uPLp, env.plp); gl.uniform3fv(U.uPLc, env.plc);
}
function drawPoints(pv, env, n, scale) {
  if (!n) return;
  gl.disableVertexAttribArray(U.aN);
  gl.useProgram(PP); curBuf = null;
  gl.uniformMatrix4fv(PU.uPV, false, pv); gl.uniform1f(PU.uPS, scale); gl.uniform3fv(PU.uCam, env.cam); gl.uniform1f(PU.uFog, env.fog);
  gl.bindBuffer(gl.ARRAY_BUFFER, PBUF); gl.bufferSubData(gl.ARRAY_BUFFER, 0, PARR.subarray(0, n * 7));
  gl.enableVertexAttribArray(PU.aP); gl.enableVertexAttribArray(PU.aC);
  gl.vertexAttribPointer(PU.aP, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(PU.aC, 4, gl.FLOAT, false, 28, 12);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  gl.drawArrays(gl.POINTS, 0, n);
  gl.depthMask(true); gl.disable(gl.BLEND);
}

/* ================= AUDIO ================= */
const AU = {
  on: false, vol: .9,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C();
    this.master = c.createGain(); this.master.gain.value = this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.nb = nb;
    const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 3.2); }
    this.rev = c.createConvolver(); this.rev.buffer = ir; this.revG = c.createGain(); this.revG.gain.value = .45;
    this.rev.connect(this.revG); this.revG.connect(this.master);
    this.on = true;
  },
  out(vol, pan, rev) {
    const c = this.ctx, g = c.createGain(); g.gain.value = vol;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan || 0, -1, 1); g.connect(p); p.connect(this.master); if (rev) { const s = c.createGain(); s.gain.value = rev; p.connect(s); s.connect(this.rev); } }
    else g.connect(this.master);
    return g;
  },
  noise(dur, vol, pan, f0, f1, q, type, rev, att, delay) {
    if (!this.on || vol < .003) return; const c = this.ctx, t = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); f.Q.value = q || 1;
    const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(1, t + (att || .003)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out(vol, pan, rev == null ? .3 : rev)); s.start(t, Math.random() * 1.5); s.stop(t + dur + .05);
  },
  tone(type, f0, f1, dur, vol, pan, rev, att, delay, vib) {
    if (!this.on || vol < .003) return; const c = this.ctx, t = c.currentTime + (delay || 0);
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vib[0]; lg.gain.value = vib[1]; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + .05); }
    const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(1, t + (att || .005)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(this.out(vol, pan, rev == null ? .3 : rev)); o.start(t); o.stop(t + dur + .05);
  },
  loop(kind) { // continuous sources: returns {g, f, o, stop}
    if (!this.on) return null; const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0; g.connect(this.master);
    const f = c.createBiquadFilter(); f.connect(g);
    let src;
    if (kind === 'engine') { src = c.createOscillator(); src.type = 'sawtooth'; src.frequency.value = 40; f.type = 'lowpass'; f.frequency.value = 500; }
    else { src = c.createBufferSource(); src.buffer = this.nb; src.loop = true; f.type = kind === 'static' ? 'bandpass' : 'lowpass'; f.frequency.value = kind === 'static' ? 1900 : 380; f.Q.value = kind === 'static' ? .6 : .7; }
    src.connect(f); src.start();
    return { g, f, o: src, stop() { try { src.stop(); } catch (e) { } g.disconnect(); } };
  },
  // ---- specific sfx
  step(v, surf) { this.noise(.08, .22 * v, (Math.random() - .5) * .2, surf ? 600 : 1400, 200, 1.2, 'lowpass', .08); },
  shot(kind, vol, pan) {
    vol = vol == null ? 1 : vol;
    if (kind === 'p') { this.noise(.3, .9 * vol, pan, 5000, 300, .8, 'lowpass', .7); this.tone('sine', 160, 40, .22, .9 * vol, pan, .2); }
    else if (kind === 's') { this.noise(.6, 1.2 * vol, pan, 3500, 120, .7, 'lowpass', .9); this.tone('sine', 100, 28, .45, 1.1 * vol, pan, .3); this.noise(.12, .4 * vol, pan, 900, 600, 4, 'bandpass', .1, .002, .45); this.noise(.1, .4 * vol, pan, 700, 500, 4, 'bandpass', .1, .002, .62); }
    else { this.noise(.2, .8 * vol, pan, 6000, 400, .8, 'lowpass', .6); this.tone('sine', 140, 45, .15, .8 * vol, pan, .2); }
  },
  click() { this.tone('square', 2200, 1800, .03, .15, 0, 0); },
  swing() { this.noise(.22, .3, 0, 300, 2500, 2, 'bandpass', .05, .08); },
  chop() { this.noise(.14, .6, 0, 1600, 500, 2, 'bandpass', .3); this.tone('triangle', 220, 110, .12, .4, 0, .2); },
  metal() { this.tone('triangle', 640, 600, .5, .25, 0, .4); this.tone('sine', 1290, 1250, .4, .12, 0, .4); this.noise(.05, .3, 0, 4000, 2000, 1, 'highpass', .2); },
  pickup() { this.tone('sine', 520, 880, .12, .18, 0, .1); this.noise(.06, .15, 0, 2000, 900, 1, 'bandpass', .05); },
  ui() { this.tone('sine', 880, 660, .08, .12, 0, 0); },
  hurt() { this.tone('sawtooth', 220, 70, .35, .35, 0, .2); this.noise(.2, .4, 0, 1000, 200, 1, 'lowpass', .1); },
  heart(v) { this.tone('sine', 62, 40, .14, .7 * v, 0, 0); this.tone('sine', 58, 38, .12, .5 * v, 0, 0, .005, .2); },
  geiger(v) { this.noise(.012, .35 * v, (Math.random() - .5) * .3, 5000, 4000, 1, 'highpass', 0, .001); },
  boom() {
    this.noise(7, 1.6, 0, 900, 25, .5, 'lowpass', 1, .04); this.tone('sine', 55, 18, 7, 1.4, 0, .6, .05);
    this.noise(4, 1, -.5, 400, 40, .5, 'lowpass', 1, .3, 1.4); this.noise(4, 1, .5, 300, 40, .5, 'lowpass', 1, .3, 2.2);
  },
  siren(dur) {
    if (!this.on) return; const c = this.ctx, t = c.currentTime;
    for (const [det, pan] of [[0, -.4], [7, .4]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
      const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.18, t + 1.5); g.gain.setValueAtTime(.18, t + dur - 2); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      for (let k = 0; k < dur; k += 4) { o.frequency.setValueAtTime(300 + det, t + k); o.frequency.linearRampToValueAtTime(700 + det, t + k + 2); o.frequency.linearRampToValueAtTime(300 + det, t + k + 4); }
      o.connect(f); f.connect(g); g.connect(this.out(1, pan, .9)); o.start(t); o.stop(t + dur);
    }
  },
  alarm() { for (let i = 0; i < 6; i++) { this.tone('square', 1050, 1050, .18, .14, 0, .1, .005, i * .3); this.tone('square', 700, 700, .14, .1, 0, .1, .005, i * .3 + .15); } },
  screech(v, pan) {
    this.tone('sawtooth', 1100, 380, 1.0, .45 * v, pan, .5, .01, 0, [23, 60]);
    this.tone('square', 1500, 620, .8, .2 * v, pan, .5, .01, .03, [31, 90]);
    this.noise(.9, .5 * v, pan, 3000, 1200, 2, 'bandpass', .5, .01);
  },
  growl(v, pan, p) { p = p || 1; this.tone('sawtooth', 85 * p, 55 * p, 1.1, .35 * v, pan, .3, .08, 0, [17, 12]); this.noise(1, .25 * v, pan, 420 * p, 250, 3, 'bandpass', .3, .1); },
  clicks(v, pan) { for (let i = 0; i < 5; i++) this.noise(.025, .35 * v, pan, 2600 + Math.random() * 800, 1800, 5, 'bandpass', .25, .001, i * (.05 + Math.random() * .04)); },
  roar(v) { this.tone('sawtooth', 120, 40, 3, .8 * v, 0, .9, .1, 0, [9, 25]); this.tone('sawtooth', 181, 60, 3, .5 * v, 0, .9, .1, .05, [13, 30]); this.noise(3, .8 * v, 0, 800, 100, 1, 'lowpass', .9, .1); },
  whisper(v) { this.noise(2.2, .2 * v, Math.random() - .5, 2500, 1500, 3, 'bandpass', .8, .6); },
  scratch(v) { for (let i = 0; i < 7; i++) this.noise(.12, .3 * v, -.2, 3000, 1200, 3, 'bandpass', .6, .01, i * .17 + Math.random() * .05); },
  bang(v) { this.noise(.35, .9 * v, 0, 600, 80, 1, 'lowpass', .8); this.tone('sine', 70, 40, .3, .8 * v, 0, .5); },
  speak(txt, o) {
    o = o || {};
    try {
      if (!SET.voice) return; const s = window.speechSynthesis; if (!s) return;
      s.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = 'tr-TR';
      const v = s.getVoices().find(v => /^tr/i.test(v.lang)); if (v) u.voice = v;
      u.rate = o.rate || .95; u.pitch = o.pitch || .85; u.volume = o.vol == null ? .9 : o.vol; s.speak(u);
    } catch (e) { }
  },
  hush() { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { } }
};
