/* ================= IMPORTS (Three.js r160) ================= */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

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
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Small 4x4 helper kept for the procedural geometry builders
const M4 = {
  n() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  _t: new Float32Array(16),
  mul(o, a, b) { const r = M4._t; for (let c = 0; c < 4; c++) for (let w = 0; w < 4; w++) r[c * 4 + w] = a[w] * b[c * 4] + a[4 + w] * b[c * 4 + 1] + a[8 + w] * b[c * 4 + 2] + a[12 + w] * b[c * 4 + 3]; o.set(r); return o; },
  trs(o, x, y, z, rx, ry, rz, s) {
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz); s = s || 1;
    o[0] = (cy * cz + sy * sx * sz) * s; o[1] = (cx * sz) * s; o[2] = (-sy * cz + cy * sx * sz) * s; o[3] = 0;
    o[4] = (-cy * sz + sy * sx * cz) * s; o[5] = (cx * cz) * s; o[6] = (sy * sz + cy * sx * cz) * s; o[7] = 0;
    o[8] = (sy * cx) * s; o[9] = (-sx) * s; o[10] = (cy * cx) * s; o[11] = 0; o[12] = x; o[13] = y; o[14] = z; o[15] = 1; return o;
  }
};
const TM = M4.n();

/* ================= PROCEDURAL GEOMETRY BUILDERS ================= */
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
function box(g, m, ox, oy, oz, w, h, d, c, e = 0, jit = .07) {
  const hx = w / 2, hy = h / 2, hz = d / 2;
  for (const f of BF) {
    const nx = f[0], ny = f[1], nz = f[2];
    if (NOBOT && ny < 0) continue;
    let ux, uy, uz, vx, vy, vz;
    if (nx) { ux = 0; uy = 1; uz = 0; vx = 0; vy = 0; vz = 1; } else if (ny) { ux = 1; uy = 0; uz = 0; vx = 0; vy = 0; vz = 1; } else { ux = 1; uy = 0; uz = 0; vx = 0; vy = 1; vz = 0; }
    const sh = (1 + (R() - .5) * jit);
    for (const q of QC) {
      const a = q[0], b = q[1], ly = ny + uy * a + vy * b;
      const ao = (ny === 0 && ly < 0) ? .72 : 1, k = sh * ao;
      gv(g, m, ox + (nx + ux * a + vx * b) * hx, oy + ly * hy, oz + (nz + uz * a + vz * b) * hz, nx, ny, nz, [c[0] * k, c[1] * k, c[2] * k], e);
    }
  }
}
function cyl(g, m, ox, oy, oz, r0, r1, h, seg, c, e = 0, caps = true) {
  const sl = (r0 - r1) / h;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * TAU, a1 = (i + 1) / seg * TAU, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const k = 1 + (R() - .5) * .05, cb = [c[0] * k * .8, c[1] * k * .8, c[2] * k * .8], ct = [c[0] * k, c[1] * k, c[2] * k];
    const p = [[c0 * r0, 0, s0 * r0, c0, s0, cb], [c1 * r0, 0, s1 * r0, c1, s1, cb], [c1 * r1, h, s1 * r1, c1, s1, ct], [c0 * r1, h, s0 * r1, c0, s0, ct]];
    for (const idx of [0, 1, 2, 0, 2, 3]) { const v = p[idx]; gv(g, m, ox + v[0], oy + v[1], oz + v[2], v[3], sl, v[4], v[5], e); }
    if (caps) {
      gv(g, m, ox, oy + h, oz, 0, 1, 0, c, e); gv(g, m, ox + c0 * r1, oy + h, oz + s0 * r1, 0, 1, 0, c, e); gv(g, m, ox + c1 * r1, oy + h, oz + s1 * r1, 0, 1, 0, c, e);
      const cd = shade(c, .6);
      gv(g, m, ox, oy, oz, 0, -1, 0, cd, e); gv(g, m, ox + c1 * r0, oy, oz + s1 * r0, 0, -1, 0, cd, e); gv(g, m, ox + c0 * r0, oy, oz + s0 * r0, 0, -1, 0, cd, e);
    }
  }
}
function sph(g, m, ox, oy, oz, rx, ry, rz, ws, hs, c, e = 0, jit = .04) {
  const P = (i, j) => { const th = j / hs * Math.PI, ph = i / ws * TAU; const sx = Math.sin(th) * Math.cos(ph), sy = Math.cos(th), sz = Math.sin(th) * Math.sin(ph); return [ox + sx * rx, oy + sy * ry, oz + sz * rz, sx / rx, sy / ry, sz / rz, sy]; };
  for (let j = 0; j < hs; j++) for (let i = 0; i < ws; i++) {
    const k = 1 + (R() - .5) * jit, q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
    for (const idx of [0, 1, 2, 0, 2, 3]) { const v = q[idx], l = Math.hypot(v[3], v[4], v[5]) || 1, ao = .82 + .18 * (v[6] * .5 + .5); gv(g, m, v[0], v[1], v[2], v[3] / l, v[4] / l, v[5] / l, [c[0] * k * ao, c[1] * k * ao, c[2] * k * ao], e); }
  }
}
function vquad(g, cx, cy, cz, w, h, nx, nz, c, e) { const hw = w / 2, hh = h / 2, tx = -nz, tz = nx; for (const q of QC) gv(g, null, cx + tx * q[0] * hw, cy + q[1] * hh, cz + tz * q[0] * hw, nx, 0, nz, c, e || 0); }
function gquad(g, x, y, z, w, d, c, e = 0, rot = 0) { M4.trs(TM, x, y, z, 0, rot, 0, 1); const hx = w / 2, hz = d / 2; for (const q of QC) gv(g, TM, q[0] * hx, 0, q[1] * hz, 0, 1, 0, c, e); }

// Geo (flat array) -> THREE.BufferGeometry. Colours are authored in sRGB, converted to linear.
const LIN = v => Math.pow(Math.max(0, v), 2.2);
function fixWinding(a) {
  // make every triangle counter-clockwise when seen from the side its normal points to (so back-face culling works)
  for (let i = 0; i + 29 < a.length; i += 30) {
    const ax = a[i], ay = a[i + 1], az = a[i + 2], bx = a[i + 10] - ax, by = a[i + 11] - ay, bz = a[i + 12] - az, cx = a[i + 20] - ax, cy = a[i + 21] - ay, cz = a[i + 22] - az;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    if (nx * a[i + 3] + ny * a[i + 4] + nz * a[i + 5] < 0) for (let k = 0; k < 10; k++) { const t = a[i + 10 + k]; a[i + 10 + k] = a[i + 20 + k]; a[i + 20 + k] = t; }
  }
}
function toGeometry(a) {
  fixWinding(a);
  const n = a.length / 10, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), emi = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 10;
    pos[i * 3] = a[o]; pos[i * 3 + 1] = a[o + 1]; pos[i * 3 + 2] = a[o + 2];
    const l = Math.hypot(a[o + 3], a[o + 4], a[o + 5]) || 1;
    nor[i * 3] = a[o + 3] / l; nor[i * 3 + 1] = a[o + 4] / l; nor[i * 3 + 2] = a[o + 5] / l;
    col[i * 3] = LIN(a[o + 6]); col[i * 3 + 1] = LIN(a[o + 7]); col[i * 3 + 2] = LIN(a[o + 8]); emi[i] = a[o + 9];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('emit', new THREE.BufferAttribute(emi, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
function mk(g) { return toGeometry(g.a); }
function mkf(fn) { const g = new Geo(); fn(g); return mk(g); }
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
  for (const arr of buckets.values()) chunks.push(toGeometry(arr));
  return { always: toGeometry(always), chunks };
}

/* ================= TEXTURES ================= */
function canvasTex(w, h, fn, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); fn(g, w, h);
  const t = new THREE.CanvasTexture(c); if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } t.anisotropy = 4; return t;
}
// tileable value-noise detail: R = large grain, G = fine grain, B = cracks/stains
function detailTexture() {
  const N = 256, rnd = mulberry(1337);
  const grid = (cells) => { const v = []; for (let i = 0; i < cells * cells; i++) v.push(rnd()); return (x, y) => { x = ((x % cells) + cells) % cells; y = ((y % cells) + cells) % cells; return v[y * cells + x]; }; };
  const octs = [4, 8, 16, 32, 64].map(grid);
  const vn = (f, cells, x, y) => { const fx = x * cells, fy = y * cells, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty); return lerp(lerp(f(ix, iy), f(ix + 1, iy), sx), lerp(f(ix, iy + 1), f(ix + 1, iy + 1), sx), sy); };
  return canvasTex(N, N, (g) => {
    const im = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      const big = vn(octs[0], 4, u, v) * .5 + vn(octs[1], 8, u, v) * .3 + vn(octs[2], 16, u, v) * .2;
      const fine = vn(octs[3], 32, u, v) * .5 + vn(octs[4], 64, u, v) * .5;
      const crack = Math.abs(vn(octs[2], 16, u * 1.3, v * 1.3) - .5) < .015 ? 0 : 1;
      const o = (y * N + x) * 4; im.data[o] = big * 255; im.data[o + 1] = fine * 255; im.data[o + 2] = crack * 255; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }, true);
}
let DETAIL = null;
function bloodTexture() {
  return canvasTex(256, 256, (g, w) => {
    g.clearRect(0, 0, w, w);
    const r = mulberry(77), cx = w / 2;
    for (let i = 0; i < 26; i++) { const a = r() * TAU, d = r() * w * .28, s = w * (.06 + r() * .16); const gr = g.createRadialGradient(cx + Math.cos(a) * d, cx + Math.sin(a) * d, 0, cx + Math.cos(a) * d, cx + Math.sin(a) * d, s); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.7, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx + Math.cos(a) * d, cx + Math.sin(a) * d, s, 0, TAU); g.fill(); }
    for (let i = 0; i < 40; i++) { const a = r() * TAU, d = w * (.25 + r() * .22), s = 1 + r() * 5; g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(cx + Math.cos(a) * d, cx + Math.sin(a) * d, s, 0, TAU); g.fill(); }
  });
}
function holeTexture() {
  return canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.25, 'rgba(10,8,6,.95)'); gr.addColorStop(.45, 'rgba(40,35,30,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
}

/* ================= MATERIALS ================= */
const MATS = {};
// World material: vertex colours + triplanar procedural grit, bump and emissive attribute
const WX_SNOW = { value: 0 }, WX_WET = { value: 0 };
function worldMat(opts) {
  opts = opts || {};
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: opts.rough == null ? .86 : opts.rough, metalness: opts.metal || 0 });
  m.userData.det = { value: opts.det == null ? 1 : opts.det }; if (opts.glow) m.userData.glow = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDet = { value: DETAIL }; sh.uniforms.uSnow = WX_SNOW; sh.uniforms.uWet = WX_WET; if (opts.glow) sh.uniforms.uGlow = m.userData.glow; sh.uniforms.uDetK = m.userData.det; sh.uniforms.uBump = { value: opts.bump == null ? .22 : opts.bump };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float emit;\nvarying float vEmit;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvEmit = emit;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDet;\nuniform float uSnow, uWet;\nuniform float uDetK;\nuniform float uBump;\nvarying float vEmit;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 bw = abs(normalize(vWNrm)); bw = pow(bw, vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 t1 = texture2D(uDet, vWPos.zy * .11).rgb * bw.x + texture2D(uDet, vWPos.xz * .11).rgb * bw.y + texture2D(uDet, vWPos.xy * .11).rgb * bw.z;
        vec3 t2 = texture2D(uDet, vWPos.zy * .53).rgb * bw.x + texture2D(uDet, vWPos.xz * .53).rgb * bw.y + texture2D(uDet, vWPos.xy * .53).rgb * bw.z;
        float detH = t1.r * .5 + t2.r * .35 + t2.g * .15;
        float stain = smoothstep(.6, .8, t1.r) * .3;
        diffuseColor.rgb *= mix(1.0, (.84 + .3 * detH) * (1.0 - stain) * mix(.78, 1.0, t1.b), uDetK);
        float upF = smoothstep(.45, .9, normalize(vWNrm).y);
        diffuseColor.rgb *= 1.0 - uWet * .38 * (.6 + .4 * upF);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .89, .94) * (.9 + .15 * t2.r), clamp(uSnow * upF * (1.15 - .4 * t1.g), 0.0, 1.0));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (t2.g - .5) * .25 * uDetK - stain * .45 * uDetK, .2, 1.0);\nroughnessFactor = mix(roughnessFactor, .14 + .2 * t2.g, uWet * (.4 + .6 * smoothstep(.45, .9, normalize(vWNrm).y)));\nroughnessFactor = mix(roughnessFactor, .75, uSnow * smoothstep(.45, .9, normalize(vWNrm).y));')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float hx = dFdx(detH), hy = dFdy(detH);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float dt = dot(dpx, r1);
          vec3 gr = sign(dt) * (hx * r1 + hy * r2) * uBump * uDetK; vec3 nn = abs(dt) * normal - gr; if (dot(nn, nn) > 1e-14 && abs(dt) > 1e-10) normal = normalize(nn); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vEmit * 1.5;' + (opts.glow ? '\ntotalEmissiveRadiance += (diffuseColor.rgb + vec3(.15, .12, .05)) * uGlow;' : ''));
    if (opts.glow) sh.fragmentShader = sh.fragmentShader.replace('uniform float uBump;', 'uniform float uBump;\nuniform float uGlow;');
  };
  m.customProgramCacheKey = () => 'world' + (opts.bump == null ? '' : opts.bump) + (opts.glow ? 'g' : '');
  return m;
}
function initMaterials() {
  DETAIL = detailTexture();
  MATS.world = worldMat();
  MATS.prop = worldMat({ rough: .7, det: .6 });
  MATS.metal = worldMat({ rough: .45, metal: .6, det: .7 });
  MATS.glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .05, metalness: .2 });
  MATS.gib = new THREE.MeshStandardMaterial({ color: 0x4a0808, roughness: .25, metalness: .05 });
  MATS.blood = new THREE.MeshStandardMaterial({ color: 0x3a0303, map: bloodTexture(), transparent: true, roughness: .12, metalness: .1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  MATS.gunMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .6 });
  MATS.burnt = worldMat({ det: 1 }); MATS.burnt.color.setRGB(.16, .14, .13);
  MATS.hole = new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}
