// ---- 1_engine.js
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

// ---- 1a_icons.js
/* Simgeler: Tabler Icons (MIT, sifir/icons/TABLER-LICENSE.txt) */
const ICONS = {"focus-2":["M12 12m-.5 0a.5 .5 0 1 0 1 0a.5 .5 0 1 0 -1 0","M12 12m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0","M12 3l0 2","M3 12l2 0","M12 19l0 2","M19 12l2 0"],"message":["M8 9h8","M8 13h6","M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12z"],"crosshair":["M4 8v-2a2 2 0 0 1 2 -2h2","M4 16v2a2 2 0 0 0 2 2h2","M16 4h2a2 2 0 0 1 2 2v2","M16 20h2a2 2 0 0 0 2 -2v-2","M9 12l6 0","M12 9l0 6"],"target":["M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0","M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0","M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"],"hand-grab":["M8 11v-3.5a1.5 1.5 0 0 1 3 0v2.5","M11 9.5v-3a1.5 1.5 0 0 1 3 0v3.5","M14 7.5a1.5 1.5 0 0 1 3 0v2.5","M17 9.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7l-.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47"],"switch-horizontal":["M16 3l4 4l-4 4","M10 7l10 0","M8 13l-4 4l4 4","M4 17l9 0"],"reload":["M19.933 13.041a8 8 0 1 1 -9.925 -8.788c3.899 -1 7.935 1.007 9.425 4.747","M20 4v5h-5"],"arrow-big-down-lines":["M15 12h3.586a1 1 0 0 1 .707 1.707l-6.586 6.586a1 1 0 0 1 -1.414 0l-6.586 -6.586a1 1 0 0 1 .707 -1.707h3.586v-3h6v3","M15 3h-6","M15 6h-6"],"run":["M11.007 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M4 17l5 1l.75 -1.5","M15 21v-4l-4 -3l1 -6","M7 12v-3l5 -1l3 3l3 1"],"bulb":["M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7","M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3","M9.7 17l4.6 0"],"backpack":["M5 18v-6a6 6 0 0 1 6 -6h2a6 6 0 0 1 6 6v6a3 3 0 0 1 -3 3h-8a3 3 0 0 1 -3 -3","M10 6v-1a2 2 0 1 1 4 0v1","M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4","M11 10h2"],"map-2":["M12 18.5l-3 -1.5l-6 3v-13l6 -3l6 3l6 -3v7.5","M9 4v13","M15 7v5.5","M21.121 20.121a3 3 0 1 0 -4.242 0c.418 .419 1.125 1.045 2.121 1.879c1.051 -.89 1.759 -1.516 2.121 -1.879","M19 18v.01"],"hammer":["M11.414 10l-7.383 7.418a2.091 2.091 0 0 0 0 2.967a2.11 2.11 0 0 0 2.976 0l7.407 -7.385","M18.121 15.293l2.586 -2.586a1 1 0 0 0 0 -1.414l-7.586 -7.586a1 1 0 0 0 -1.414 0l-2.586 2.586a1 1 0 0 0 0 1.414l7.586 7.586a1 1 0 0 0 1.414 0"],"mask":["M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0","M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12"],"first-aid-kit":["M8 8v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2","M4 10a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -8","M10 14h4","M12 12v4"],"speakerphone":["M18 8a3 3 0 0 1 0 6","M10 8v11a1 1 0 0 1 -1 1h-1a1 1 0 0 1 -1 -1v-5","M12 8l4.524 -3.77a.9 .9 0 0 1 1.476 .692v12.156a.9 .9 0 0 1 -1.476 .692l-4.524 -3.77h-8a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h8"],"users-group":["M10 13a2 2 0 1 0 4 0a2 2 0 0 0 -4 0","M8 21v-1a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v1","M15 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0","M17 10h2a2 2 0 0 1 2 2v1","M5 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0","M3 13v-1a2 2 0 0 1 2 -2h2"],"microphone":["M9 5a3 3 0 0 1 3 -3a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3a3 3 0 0 1 -3 -3l0 -5","M5 10a7 7 0 0 0 14 0","M8 21l8 0","M12 17l0 4"],"settings":["M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065","M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"],"tools":["M3 21h4l13 -13a1.5 1.5 0 0 0 -4 -4l-13 13v4","M14.5 5.5l4 4","M12 8l-5 -5l-4 4l5 5","M7 8l-1.5 1.5","M16 12l5 5l-4 4l-5 -5","M16 17l-1.5 1.5"],"home":["M5 12l-2 0l9 -9l9 9l-2 0","M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7","M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6"],"shopping-cart":["M4 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M15 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M17 17h-11v-14h-2","M6 5l14 1l-1 7h-13"],"shield":["M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3"],"building-hospital":["M3 21l18 0","M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16","M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4","M10 9l4 0","M12 7l0 4"],"gas-station":["M14 11h1a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0v-7l-3 -3","M4 20v-14a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v14","M3 20l12 0","M18 7v1a1 1 0 0 0 1 1h1","M4 11l10 0"],"train":["M21 13c0 -3.87 -3.37 -7 -10 -7h-8","M3 15h16a2 2 0 0 0 2 -2","M3 6v5h17.5","M3 11v4","M8 11v-5","M13 11v-4.5","M3 19h18"],"helicopter":["M3 10l1 2h6","M12 9a2 2 0 0 0 -2 2v3c0 1.1 .9 2 2 2h7a2 2 0 0 0 2 -2c0 -3.31 -3.13 -5 -7 -5h-2","M13 9l0 -3","M5 6l15 0","M15 9.1v3.9h5.5","M15 19l0 -3","M19 19l-8 0"],"radioactive":["M13.5 14.6l3 5.19a9 9 0 0 0 4.5 -7.79h-6a3 3 0 0 1 -1.5 2.6","M13.5 9.4l3 -5.19a9 9 0 0 0 -9 0l3 5.19a3 3 0 0 1 3 0","M10.5 14.6l-3 5.19a9 9 0 0 1 -4.5 -7.79h6a3 3 0 0 0 1.5 2.6"],"tank":["M2 15a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3","M6 12l1 -5h5l3 5","M21 9l-7.8 0"],"tractor":["M3 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0","M7 15l0 .01","M17 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M10.5 17l6.5 0","M20 15.2v-4.2a1 1 0 0 0 -1 -1h-6l-2 -5h-6v6.5","M18 5h-1a1 1 0 0 0 -1 1v4"],"building-store":["M3 21l18 0","M3 7v1a3 3 0 0 0 6 0v-1m0 1a3 3 0 0 0 6 0v-1m0 1a3 3 0 0 0 6 0v-1h-18l2 -4h14l2 4","M5 21l0 -10.15","M19 21l0 -10.15","M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4"],"trees":["M16 5l3 3l-2 1l4 4l-3 1l4 4h-9","M15 21l0 -3","M8 13l-2 -2","M8 12l2 -2","M8 21v-13","M5.824 16a3 3 0 0 1 -2.743 -3.69a3 3 0 0 1 .304 -4.833a3 3 0 0 1 4.615 -3.707a3 3 0 0 1 4.614 3.707a3 3 0 0 1 .305 4.833a3 3 0 0 1 -2.919 3.695h-4l-.176 -.005"],"skull":["M12 4c4.418 0 8 3.358 8 7.5c0 1.901 -.755 3.637 -2 4.96l0 2.54a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-2.54c-1.245 -1.322 -2 -3.058 -2 -4.96c0 -4.142 3.582 -7.5 8 -7.5","M10 17v3","M14 17v3","M8 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0","M14 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"],"tent":["M11 14l4 6h6l-9 -16l-9 16h6l4 -6"],"building-church":["M3 21l18 0","M10 21v-4a2 2 0 0 1 4 0v4","M10 5l4 0","M12 3l0 5","M6 21v-7m-2 2l8 -8l8 8m-2 -2v7"],"car":["M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M5 17h-2v-6l2 -5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0h-6m-6 -6h15m-6 0v-5"],"user":["M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0","M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2"],"campfire":["M4 21l16 -4","M20 21l-16 -4","M12 15a4 4 0 0 0 4 -4c0 -3 -2 -3 -2 -8c-4 2 -6 5 -6 8a4 4 0 0 0 4 4"],"meat":["M13.62 8.382l1.966 -1.967a2 2 0 1 1 3.414 -1.415a2 2 0 1 1 -1.413 3.414l-1.82 1.821","M5.904 18.596c2.733 2.734 5.9 4 7.07 2.829c1.172 -1.172 -.094 -4.338 -2.828 -7.071c-2.733 -2.734 -5.9 -4 -7.07 -2.829c-1.172 1.172 .094 4.338 2.828 7.071","M7.5 16l1 1","M12.975 21.425c3.905 -3.906 4.855 -9.288 2.121 -12.021c-2.733 -2.734 -8.115 -1.784 -12.02 2.121"],"droplet":["M7.502 19.423c2.602 2.105 6.395 2.105 8.996 0c2.602 -2.105 3.262 -5.708 1.566 -8.546l-4.89 -7.26c-.42 -.625 -1.287 -.803 -1.936 -.397a1.376 1.376 0 0 0 -.41 .397l-4.893 7.26c-1.695 2.838 -1.035 6.441 1.567 8.546"],"axe":["M13 9l7.383 7.418c.823 .82 .823 2.148 0 2.967a2.11 2.11 0 0 1 -2.976 0l-7.407 -7.385","M6.66 15.66l-3.32 -3.32a1.25 1.25 0 0 1 .42 -2.044l3.24 -1.296l6 -6l3 3l-6 6l-1.296 3.24a1.25 1.25 0 0 1 -2.044 .42"],"sword":["M20 4v5l-9 7l-4 4l-3 -3l4 -4l7 -9l5 0","M6.5 11.5l6 6"],"battery-2":["M6 7h11a2 2 0 0 1 2 2v.5a.5 .5 0 0 0 .5 .5a.5 .5 0 0 1 .5 .5v3a.5 .5 0 0 1 -.5 .5a.5 .5 0 0 0 -.5 .5v.5a2 2 0 0 1 -2 2h-11a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2","M7 10l0 4","M10 10l0 4"],"filter":["M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227"],"wood":["M6 5.5a6 2.5 0 1 0 12 0a6 2.5 0 1 0 -12 0","M18 5.5v4.626a1.415 1.415 0 0 1 1.683 2.18l-.097 .108l-1.586 1.586v4c0 1.61 -2.54 2.925 -5.725 3l-.275 0c-3.314 0 -6 -1.343 -6 -3v-2l-1.586 -1.586a1.414 1.414 0 0 1 1.586 -2.287v-6.627","M10 12.5v1.5","M14 16v1"],"flame":["M12 10.941c2.333 -3.308 .167 -7.823 -1 -8.941c0 3.395 -2.235 5.299 -3.667 6.706c-1.43 1.408 -2.333 3.294 -2.333 5.588c0 3.704 3.134 6.706 7 6.706c3.866 0 7 -3.002 7 -6.706c0 -1.712 -1.232 -4.403 -2.333 -5.588c-2.084 3.353 -3.257 3.353 -4.667 2.235"],"barrier-block":["M4 8a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v7a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1l0 -7","M7 16v4","M7.5 16l9 -9","M13.5 16l6.5 -6.5","M4 13.5l6.5 -6.5","M17 16v4","M5 20h4","M15 20h4","M17 7v-2","M7 7v-2"],"wall":["M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12","M4 8h16","M20 12h-16","M4 16h16","M9 4v4","M14 8v4","M8 12v4","M16 12v4","M11 16v4"],"package":["M12 3l8 4.5l0 9l-8 4.5l-8 -4.5l0 -9l8 -4.5","M12 12l8 -4.5","M12 12l0 9","M12 12l-8 -4.5","M16 5.25l-8 4.5"],"player-pause":["M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12","M14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12"],"door-exit":["M13 12v.01","M3 21h18","M5 21v-16a2 2 0 0 1 2 -2h7.5m2.5 10.5v7.5","M14 7h7m-3 -3l3 3l-3 3"],"x":["M18 6l-12 12","M6 6l12 12"],"trash":["M4 7l16 0","M10 11l0 6","M14 11l0 6","M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12","M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3"],"trash-x":["M4 7h16","M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12","M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3","M10 12l4 4m0 -4l-4 4"],"hand-stop":["M8 13v-7.5a1.5 1.5 0 0 1 3 0v6.5","M11 5.5v-2a1.5 1.5 0 1 1 3 0v8.5","M14 5.5a1.5 1.5 0 0 1 3 0v6.5","M17 7.5a1.5 1.5 0 0 1 3 0v8.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7a69.74 69.74 0 0 1 -.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47"],"arrow-back-up":["M9 14l-4 -4l4 -4","M5 10h11a4 4 0 1 1 0 8h-1"],"arrow-up-bar":["M12 21l0 -18","M15 6l-3 -3l-3 3","M9 21l6 0"],"volume":["M15 8a5 5 0 0 1 0 8","M17.7 5a9 9 0 0 1 0 14","M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5"],"moon":["M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008"],"sun":["M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0","M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7"],"bone":["M15 3a3 3 0 0 1 3 3a3 3 0 1 1 -2.12 5.122l-4.758 4.758a3 3 0 1 1 -5.117 2.297l0 -.177l-.176 0a3 3 0 1 1 2.298 -5.115l4.758 -4.758a3 3 0 0 1 2.12 -5.122l-.005 -.005"],"tool":["M7 10h3v-3l-3.5 -3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1 -3 3l-6 -6a6 6 0 0 1 -8 -8l3.5 3.5"],"radio":["M14 3l-9.371 3.749a1 1 0 0 0 -.629 .928v11.323a1 1 0 0 0 1 1h14a1 1 0 0 0 1 -1v-11a1 1 0 0 0 -1 -1h-14.5","M4 12h16","M7 12v-2","M17 16v.01","M13 16v.01"],"antenna":["M20 4v8","M16 4.5v7","M12 5v16","M8 5.5v5","M4 6v4","M20 8h-16"],"device-cctv":["M3 4a1 1 0 0 1 1 -1h16a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1l0 -2","M8 14a4 4 0 1 0 8 0a4 4 0 1 0 -8 0","M19 7v7a7 7 0 0 1 -14 0v-7","M12 14l.01 0"],"eye":["M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0","M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6"],"flare":["M12 3l3 6l6 3l-6 3l-3 6l-3 -6l-6 -3l6 -3l3 -6"]};
const ic = (n, cls) => `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${(ICONS[n] || []).map(d => `<path d="${d}"/>`).join('')}</svg>`;
const ICP = {}; function icPaths(n) { return ICP[n] || (ICP[n] = (ICONS[n] || []).map(d => new Path2D(d))); }
function drawIcon(ctx, n, x, y, s, col, lw) { ctx.save(); ctx.translate(x - s / 2, y - s / 2); ctx.scale(s / 24, s / 24); ctx.strokeStyle = col || '#fff'; ctx.lineWidth = lw || 2; ctx.lineCap = ctx.lineJoin = 'round'; for (const p of icPaths(n)) ctx.stroke(p); ctx.restore(); }
function fillIcons(root) { for (const el of (root || document).querySelectorAll('[data-ic]')) { if (el.dataset.icd) continue; el.dataset.icd = 1; el.insertAdjacentHTML('afterbegin', ic(el.dataset.ic)); } }

// ---- 1b_audio.js
/* ================= AUDIO =================
   Sesler açılışta bir kez "çevrimdışı" (OfflineAudioContext) üretilip hazır kayda çevrilir.
   Oyun sırasında sadece kayıt çalınır: telefonda işlemci yetişemeyince oluşan cızırtı olmaz. */
const SR = 32000;
const AU = {
  on: false, vol: .9, buf: {}, active: 0, ready: false,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C({ latencyHint: 'playback' });
    this.master = c.createGain(); this.master.gain.value = SET.vol != null ? SET.vol : this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -10; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .005; comp.release.value = .2;
    this.master.connect(comp); comp.connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = (b + .02 * w) / 1.02; d[i] = w * .5 + b * 3; } this.nb = nb;
    this.on = true;
    this.bakeAll().then(() => this.loadFiles());
  },
  // ---------- real recorded sounds (CC0, see README credits) ----------
  // name: [files, keepSynth]  — recorded takes replace (or join) the synthesized ones
  FILES: {
    growl: [['groan0', 'groan1', 'groan2', 'groan3', 'groan4', 'growl0', 'growl1', 'growl2', 'growl3']],
    scream: [['scream0', 'alert0', 'alert1', 'alert2', 'scream0'], 1], screech: [['alert0', 'alert1', 'alert2', 'scream0'], 1],
    snarl: [['attack0', 'attack1', 'growl1', 'growl3']], mhit: [['mhit0', 'mhit1', 'mhit2']], die: [['zdie0', 'zdie1', 'edie0', 'edie1', 'edie2']],
    hurt: [['hurt0', 'hurt1']], heart: [['heart0']], shotP: [['shotP']], shotR: [['shotR']], shotS: [['shotS']],
    step: [['step0', 'step1', 'step2']], door: [['door0']], bang: [['slam0']], dry: [['dry0']], reload: [['rel0', 'rel1']], melee: [['melee0', 'melee1']], moans: [['moans']],
    help: [['help0', 'help1', 'help2', 'help3', 'help4', 'help5', 'help6', 'help7']], hm: [['hm0', 'hm1', 'hm2', 'hm3', 'hm4']], hw: [['hw0', 'hw1', 'hw2']]
  },
  // helicopter rotor loop, generated directly (blade slap + turbine whine)
  rotorBuf() {
    if (this.buf.rotor) return this.buf.rotor; const c = this.ctx, n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let lp = 0, lp2 = 0; const rate = 6, sr = c.sampleRate;
    for (let i = 0; i < n; i++) { const t = i / sr, ph = (t * rate) % 1, env = Math.exp(-ph * 9) * .9 + .1, w = Math.random() * 2 - 1; lp += (w - lp) * .06; lp2 += (lp - lp2) * .2; d[i] = lp2 * 6 * env + Math.sin(TAU * 140 * t) * .03 + Math.sin(TAU * 2600 * t) * .012; }
    const f = 1200; for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
    return this.buf.rotor = b;
  },
  heliTick(near) {
    if (!this.on) return;
    if (near > 0 && !this.rotorL) { this.rotorBuf(); this.rotorL = this.loopBuf('rotor', 0); }
    if (this.rotorL) this.rotorL.g.gain.setTargetAtTime(near, this.ctx.currentTime, .3);
  },
  heliFly() { this.heliFx = 6; },
  help() { this.play('help', .35 + Math.random() * .3, (Math.random() - .5) * 1.8, .95 + Math.random() * .1); },
  helpz(s, ch) { if (s[2] < 7 && Math.random() < .5) this.play('hw', Math.min(1.3, s[0] * 1.6 + .3), s[1]); else this.play('hm', Math.min(1.3, s[0] * (ch ? 1.5 : 1.1) + .1), s[1], .95 + Math.random() * .1); },
  async loadFiles() {
    const base = './assets/sfx/', cache = {};
    const get = n => cache[n] || (cache[n] = fetch(base + n + '.ogg').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(a => new Promise((ok, no) => this.ctx.decodeAudioData(a, ok, no))).catch(() => null));
    for (const [name, [files, keep]] of Object.entries(this.FILES)) {
      const bufs = (await Promise.all(files.map(get))).filter(Boolean); if (!bufs.length) continue;
      const old = this.buf[name]; this.buf[name] = keep && old ? bufs.concat(Array.isArray(old) ? old : [old]) : bufs;
    }
    this.real = true;
  },
  // ---------- music (streamed, so long tracks cost no memory) ----------
  MUS: { menu: ['m_menu', .5], explore: ['m_explore', .3], amb: ['m_amb', .45], chase: ['m_chase', .62], boss: ['m_boss', .6], safe: ['m_safe', .26], scramble: ['m_chase', .55] },
  mus: {}, musWant: null,
  music(k) { this.musWant = k; },
  musicTick(dt) {
    if (!this.on) return; const vol = (SET.mus != null ? SET.mus : .8) * (SET.vol != null ? SET.vol : .9);
    const want = this.musWant && this.MUS[this.musWant] ? this.MUS[this.musWant][0] : null;
    if (want && !this.mus[want]) { const a = new Audio('./assets/sfx/' + want + '.ogg'); a.loop = true; a.preload = 'auto'; a.volume = 0; this.mus[want] = { a, v: 0 }; }
    for (const [f, m] of Object.entries(this.mus)) {
      const tgt = f === want ? this.MUS[this.musWant][1] * vol : 0;
      m.v += (tgt - m.v) * Math.min(1, dt * (tgt > m.v ? .8 : 1.6)); if (Math.abs(m.v - tgt) < .003) m.v = tgt;
      try { m.a.volume = clamp(m.v, 0, 1); if (m.v > .001 && m.a.paused) m.a.play().catch(() => { }); else if (m.v <= .001 && !m.a.paused) m.a.pause(); } catch (e) { }
    }
  },
  // ---------- playback ----------
  play(name, vol, pan, rate, delay) {
    if (!this.on || !vol || vol < .004) return null; const b = this.buf[name]; if (!b) return null;
    const list = Array.isArray(b) ? b : [b], buf = list[Math.floor(Math.random() * list.length)];
    if (this.active > 26) return null;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate || (1 + (Math.random() - .5) * .08);
    const g = c.createGain(); g.gain.value = Math.min(1.6, vol);
    s.connect(g);
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(this.master); } else g.connect(this.master);
    this.active++; s.onended = () => { this.active--; try { g.disconnect(); } catch (e) { } };
    s.start(c.currentTime + (delay || 0)); return s;
  },
  loopBuf(name, vol) {
    if (!this.on || !this.buf[name]) return null; const c = this.ctx, s = c.createBufferSource(); s.buffer = this.buf[name]; s.loop = true;
    const g = c.createGain(); g.gain.value = vol || 0; s.connect(g); g.connect(this.master); s.start();
    return { g, s, stop() { try { s.stop(); } catch (e) { } g.disconnect(); } };
  },
  // ---------- offline synthesis ----------
  async bake(name, dur, fn, n) {
    const out = [];
    for (let k = 0; k < (n || 1); k++) {
      const oc = new OfflineAudioContext(1, Math.ceil(SR * dur), SR);
      fn(oc, oc.destination, k);
      try { out.push(await oc.startRendering()); } catch (e) { }
    }
    this.buf[name] = out.length === 1 ? out[0] : out;
  },
  async bakeAll() {
    const N = (oc, len) => { const b = oc.createBuffer(1, Math.ceil(SR * (len || 2)), SR), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = oc.createBufferSource(); s.buffer = b; return s; };
    const BROWN = (oc, len) => { const b = oc.createBuffer(1, Math.ceil(SR * (len || 2)), SR), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = (l + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } const s = oc.createBufferSource(); s.buffer = b; return s; };
    const F = (oc, type, f, q) => { const x = oc.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q || .7; return x; };
    const G = (oc, pts) => { const g = oc.createGain(); g.gain.setValueAtTime(pts[0][1], 0); for (let i = 1; i < pts.length; i++) g.gain[pts[i][2] === 'l' ? 'linearRampToValueAtTime' : 'exponentialRampToValueAtTime'](Math.max(.0001, pts[i][1]), pts[i][0]); return g; };
    const O = (oc, type, f0, f1, t1) => { const o = oc.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, 0); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t1); return o; };
    const SAT = (oc, k) => { const w = oc.createWaveShaper(), c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } w.curve = c; return w; };
    const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
    const echo = (oc, src, dest, times, gain, lp) => { for (let i = 0; i < times.length; i++) { const d = oc.createDelay(3); d.delayTime.value = times[i]; const g = oc.createGain(); g.gain.value = gain * Math.pow(.55, i); const f = F(oc, 'lowpass', lp || 1200); src.connect(d); chain(d, f, g, dest); } };
    const gun = (body0, body1, bodyT, crackF, tail, size) => (oc, dst) => {
      const mix = oc.createGain(); mix.gain.value = .9; const sat = SAT(oc, 2.2); chain(mix, sat, dst);
      const o = O(oc, 'sine', body0, body1, bodyT); chain(o, G(oc, [[0, 1], [.004, 1], [bodyT * 1.3, .001]]), mix); o.start(); o.stop(bodyT * 1.5);
      const n1 = N(oc, .1); chain(n1, F(oc, 'bandpass', crackF, .8), G(oc, [[0, 1.6], [.012, .001]]), mix); n1.start();
      const n2 = N(oc, .4); chain(n2, F(oc, 'lowpass', 2200 * size), G(oc, [[0, .9], [.09 * size, .001]]), mix); n2.start();
      const n3 = BROWN(oc, tail + .3); const tl = chain(n3, F(oc, 'lowpass', 700), G(oc, [[0, .0001], [.02, .5 * size, 'l'], [tail, .001]])); tl.connect(mix); echo(oc, tl, mix, [.19, .43, .8], .45, 600); n3.start();
    };
    const voice = (f0, f1, dur, formants, breath, vib, trem) => (oc, dst, k) => {
      const out = oc.createGain(); out.gain.value = .8; chain(out, SAT(oc, 1.6), dst);
      const kk = 1 + k * .13;
      const o = O(oc, 'sawtooth', f0 * kk, f1 * kk, dur); const v = oc.createOscillator(), vg = oc.createGain(); v.frequency.value = vib[0] + k; vg.gain.value = vib[1]; chain(v, vg); vg.connect(o.frequency);
      const env = G(oc, [[0, .0001], [dur * .15, 1, 'l'], [dur * .7, .7, 'l'], [dur, .0001]]);
      const t = oc.createGain(); t.gain.value = 1; if (trem) { const lfo = oc.createOscillator(), lg = oc.createGain(); lfo.frequency.value = trem; lg.gain.value = .5; chain(lfo, lg); lg.connect(t.gain); lfo.start(); lfo.stop(dur); }
      o.connect(env); env.connect(t);
      for (const [ff, q, gg] of formants) { const bp = F(oc, 'bandpass', ff * (1 + k * .05), q), g = oc.createGain(); g.gain.value = gg; chain(t, bp, g, out); }
      const n = N(oc, dur); chain(n, F(oc, 'bandpass', 1500, .8), G(oc, [[0, .0001], [dur * .2, breath, 'l'], [dur, .0001]]), out);
      o.start(); o.stop(dur); v.start(); v.stop(dur); n.start();
    };
    const T = [];
    T.push(this.bake('shotP', 1.6, gun(190, 48, .16, 2600, 1.1, 1)));
    T.push(this.bake('shotS', 2.2, gun(130, 36, .26, 1800, 1.6, 1.4)));
    T.push(this.bake('shotR', 1.4, gun(170, 52, .12, 3200, .9, 1.1)));
    T.push(this.bake('step', .22, (oc, dst, k) => {
      const o = O(oc, 'sine', 95 + k * 8, 50, .06); chain(o, G(oc, [[0, .0001], [.004, .9, 'l'], [.08, .001]]), dst); o.start(); o.stop(.1);
      const n = N(oc, .3); chain(n, F(oc, 'lowpass', 520 + k * 90), G(oc, [[0, .0001], [.006, .55, 'l'], [.12, .001]]), dst); n.start();
      const n2 = N(oc, .3); chain(n2, F(oc, 'bandpass', 2400 + k * 300, 3), G(oc, [[0, .0001], [.02, .07 + k * .02, 'l'], [.16, .001]]), dst); n2.start();
    }, 4));
    T.push(this.bake('stepIn', .2, (oc, dst, k) => {
      const o = O(oc, 'sine', 120 + k * 10, 70, .05); chain(o, G(oc, [[0, .0001], [.003, .8, 'l'], [.06, .001]]), dst); o.start(); o.stop(.08);
      const n = N(oc, .2); chain(n, F(oc, 'bandpass', 900 + k * 200, 1.2), G(oc, [[0, .0001], [.004, .35, 'l'], [.07, .001]]), dst); n.start();
    }, 3));
    T.push(this.bake('chop', .5, (oc, dst) => {
      const o = O(oc, 'triangle', 210, 120, .15); chain(o, G(oc, [[0, .9], [.18, .001]]), dst); o.start(); o.stop(.2);
      const n = N(oc, .3); chain(n, F(oc, 'bandpass', 1100, 1.5), G(oc, [[0, 1], [.1, .001]]), dst); n.start();
    }));
    T.push(this.bake('metal', 1.2, (oc, dst, k) => { for (const [f, g, d] of [[520, .35, 1], [1290, .2, .7], [2130, .12, .45], [3400, .06, .3]]) { const o = O(oc, 'sine', f * (1 + k * .07)); chain(o, G(oc, [[0, g], [d, .001]]), dst); o.start(); o.stop(d); } const n = N(oc, .1); chain(n, F(oc, 'highpass', 3000), G(oc, [[0, .25], [.03, .001]]), dst); n.start(); }, 2));
    T.push(this.bake('tink', .5, (oc, dst, k) => { for (const [f, g, d] of [[3100, .3, .25], [4700, .2, .18], [6900, .1, .12]]) { const o = O(oc, 'sine', f * (1 + k * .09)); chain(o, G(oc, [[0, g], [d, .001]]), dst); o.start(); o.stop(d); } }, 3));
    T.push(this.bake('pickup', .4, (oc, dst) => { const n = N(oc, .4); chain(n, F(oc, 'bandpass', 1600, 1), G(oc, [[0, .0001], [.08, .5, 'l'], [.3, .001]]), dst); n.start(); const o = O(oc, 'sine', 880, 1320, .06); chain(o, G(oc, [[0, .0001], [.01, .12, 'l'], [.12, .001]]), dst); o.start(); o.stop(.15); }));
    T.push(this.bake('ui', .12, (oc, dst) => { const o = O(oc, 'sine', 1200, 900, .05); chain(o, G(oc, [[0, .25], [.08, .001]]), dst); o.start(); o.stop(.1); }));
    T.push(this.bake('click', .06, (oc, dst) => { const n = N(oc, .06); chain(n, F(oc, 'bandpass', 3200, 2), G(oc, [[0, .8], [.025, .001]]), dst); n.start(); }));
    T.push(this.bake('swing', .35, (oc, dst) => { const n = N(oc, .4); const f = F(oc, 'bandpass', 400, 1.5); f.frequency.exponentialRampToValueAtTime(1800, .2); chain(n, f, G(oc, [[0, .0001], [.12, .6, 'l'], [.3, .001]]), dst); n.start(); }));
    T.push(this.bake('hurt', .5, voice(170, 95, .4, [[700, 3, 1], [1150, 4, .6]], .2, [30, 6], 0), 2));
    T.push(this.bake('heart', .5, (oc, dst) => { for (const [t, g] of [[0, 1], [.19, .7]]) { const o = oc.createOscillator(); o.frequency.setValueAtTime(58, t); o.frequency.exponentialRampToValueAtTime(36, t + .13); const gg = oc.createGain(); gg.gain.setValueAtTime(.0001, t); gg.gain.linearRampToValueAtTime(g, t + .01); gg.gain.exponentialRampToValueAtTime(.001, t + .15); chain(o, gg, dst); o.start(t); o.stop(t + .2); } }));
    T.push(this.bake('geiger', .03, (oc, dst) => { const n = N(oc, .03); chain(n, F(oc, 'highpass', 2500), G(oc, [[0, .6], [.006, .001]]), dst); n.start(); }));
    T.push(this.bake('growl', 1.4, voice(78, 58, 1.3, [[480, 4, 1], [880, 5, .6], [2400, 6, .2]], .35, [7, 9], 14), 3));
    T.push(this.bake('screech', 1.2, voice(780, 380, 1.1, [[2300, 3, 1], [3200, 4, .6], [900, 3, .3]], .5, [24, 70], 0), 2));
    T.push(this.bake('roar', 3.2, voice(62, 38, 3.1, [[420, 3, 1], [760, 4, .7], [2000, 5, .25]], .6, [5, 12], 9)));
    T.push(this.bake('clicks', .7, (oc, dst, k) => { for (let i = 0; i < 6; i++) { const t = i * (.06 + Math.random() * .05); const n = N(oc, .05); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.7, t + .002); g.gain.exponentialRampToValueAtTime(.001, t + .025); chain(n, F(oc, 'bandpass', 1700 + k * 500 + Math.random() * 400, 6), g, dst); n.start(); } }, 3));
    T.push(this.bake('whisper', 2.4, (oc, dst) => { const n = N(oc, 2.4); const g = oc.createGain(); g.gain.value = 0; for (let t = 0; t < 2.2; t += .18 + Math.random() * .12) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.35 + Math.random() * .3, t + .05); g.gain.linearRampToValueAtTime(.02, t + .15); } chain(n, F(oc, 'bandpass', 2600, 2.5), g, dst); n.start(); }));
    T.push(this.bake('scratch', 1.6, (oc, dst) => { for (let i = 0; i < 6; i++) { const t = i * .24 + Math.random() * .05; const n = N(oc, .3); const f = F(oc, 'bandpass', 2600, 3); f.frequency.setValueAtTime(2000, t); f.frequency.linearRampToValueAtTime(3400, t + .18); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.4, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .2); chain(n, f, g, dst); n.start(); } }));
    T.push(this.bake('bang', .9, (oc, dst) => { const o = O(oc, 'sine', 80, 38, .3); chain(o, G(oc, [[0, 1], [.5, .001]]), dst); o.start(); o.stop(.6); const n = BROWN(oc, .9); chain(n, F(oc, 'lowpass', 500), G(oc, [[0, .7], [.7, .001]]), dst); n.start(); }));
    T.push(this.bake('thud', .7, (oc, dst) => { const o = O(oc, 'sine', 70, 35, .2); chain(o, G(oc, [[0, 1], [.35, .001]]), dst); o.start(); o.stop(.4); const n = N(oc, .4); chain(n, F(oc, 'lowpass', 300), G(oc, [[0, .6], [.3, .001]]), dst); n.start(); }));
    T.push(this.bake('splat', .4, (oc, dst, k) => { const n = N(oc, .4); chain(n, F(oc, 'bandpass', 420 + k * 120, 1.8), G(oc, [[0, 1.2], [.18, .001]]), dst); n.start(); const n2 = N(oc, .2); chain(n2, F(oc, 'highpass', 2000), G(oc, [[0, .2], [.05, .001]]), dst); n2.start(); }, 2));
    T.push(this.bake('boom', 9, (oc, dst) => { const o = O(oc, 'sine', 50, 18, 7); chain(o, G(oc, [[0, .0001], [.08, 1.2, 'l'], [8.5, .001]]), dst); o.start(); o.stop(9); const n = BROWN(oc, 9); const f = F(oc, 'lowpass', 900); f.frequency.exponentialRampToValueAtTime(60, 8); chain(n, f, G(oc, [[0, .0001], [.05, 1.4, 'l'], [8.8, .001]]), SAT(oc, 2), dst); n.start(); }));
    T.push(this.bake('wind', 8, (oc, dst) => { const n = BROWN(oc, 8); const f = F(oc, 'lowpass', 320); const l = oc.createOscillator(), lg = oc.createGain(); l.frequency.value = .25; lg.gain.value = 120; chain(l, lg); lg.connect(f.frequency); l.start(); chain(n, f, G(oc, [[0, .0001], [.6, 1, 'l'], [7.4, 1, 'l'], [8, .0001, 'l']]), dst); n.start(); }));
    T.push(this.bake('static', 4, (oc, dst) => { const n = N(oc, 4); chain(n, F(oc, 'bandpass', 1700, .9), F(oc, 'lowpass', 3500), G(oc, [[0, .0001], [.2, .45, 'l'], [3.8, .45, 'l'], [4, .0001, 'l']]), dst); n.start(); }));
    T.push(this.bake('door', 1.3, (oc, dst) => { const o = O(oc, 'sawtooth', 70, 110, 1); const f = F(oc, 'bandpass', 900, 8); chain(o, f, G(oc, [[0, .0001], [.1, .25, 'l'], [.9, .2, 'l'], [1.1, .001]]), dst); o.start(); o.stop(1.2); const o2 = O(oc, 'sine', 60, 40, .2); const g2 = G(oc, [[0, .0001], [1.05, .0001], [1.06, .9, 'l'], [1.3, .001]]); chain(o2, g2, dst); o2.start(); o2.stop(1.3); }));
    // --- horror pack: human-like screams, snarls, panting, chase music
    const scream = (dur, f0, fpk, f1, rough) => (oc, dst, k) => {
      const out = oc.createGain(); out.gain.value = .9; chain(out, SAT(oc, 3.2 + k), dst);
      const kk = 1 + k * .09, o = oc.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * kk, 0); o.frequency.linearRampToValueAtTime(fpk * kk, dur * .25); o.frequency.linearRampToValueAtTime(fpk * .92 * kk, dur * .6); o.frequency.exponentialRampToValueAtTime(f1 * kk, dur);
      const v = oc.createOscillator(), vg = oc.createGain(); v.frequency.value = rough + k * 4; vg.gain.value = fpk * .06; chain(v, vg); vg.connect(o.frequency);
      const o2 = oc.createOscillator(); o2.type = 'square'; o2.frequency.setValueAtTime(f0 * kk * 1.503, 0); o2.frequency.linearRampToValueAtTime(fpk * kk * 1.49, dur * .25); o2.frequency.exponentialRampToValueAtTime(f1 * kk * 1.5, dur); vg.connect(o2.frequency);
      const env = G(oc, [[0, .0001], [.06, 1, 'l'], [dur * .65, .85, 'l'], [dur, .0001]]);
      const g2 = oc.createGain(); g2.gain.value = .25; o.connect(env); o2.connect(g2); g2.connect(env);
      for (const [ff, q, gg] of [[850, 4, 1], [1250, 5, .8], [2650, 6, .45], [3600, 7, .2]]) { const bp = F(oc, 'bandpass', ff * (1 + k * .07), q), g = oc.createGain(); g.gain.value = gg; chain(env, bp, g, out); }
      const n = N(oc, dur); chain(n, F(oc, 'bandpass', 2200, 1.2), G(oc, [[0, .0001], [.05, .7, 'l'], [dur, .0001]]), out);
      o.start(); o.stop(dur); o2.start(); o2.stop(dur); v.start(); v.stop(dur); n.start();
    };
    T.push(this.bake('scream', 1.6, scream(1.5, 520, 980, 420, 31), 3));
    T.push(this.bake('shriek', 1.1, scream(1, 900, 1500, 700, 47), 2));
    T.push(this.bake('snarl', .8, voice(110, 70, .7, [[520, 3, 1], [1100, 4, .7], [2600, 5, .3]], .8, [19, 14], 26), 3));
    T.push(this.bake('pant', 1.2, (oc, dst, k) => { for (let i = 0; i < 4; i++) { const t = i * .28; const n = N(oc, .3); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.6, t + .05); g.gain.exponentialRampToValueAtTime(.001, t + .22); chain(n, F(oc, 'bandpass', i % 2 ? 1100 + k * 200 : 700 + k * 150, 2.5), g, dst); n.start(); } }, 2));
    T.push(this.bake('distant', 3.2, (oc, dst, k) => { const tmp = oc.createGain(); tmp.gain.value = .5; const lp = F(oc, 'lowpass', 1300); chain(tmp, lp, dst); echo(oc, lp, dst, [.4, .9, 1.5], .5, 800); scream(1.6, 480 + k * 60, 900, 380, 27)(oc, tmp, k); }, 3));
    T.push(this.bake('stinger', 2.6, (oc, dst) => {
      const out = oc.createGain(); out.gain.value = .7; chain(out, SAT(oc, 2.5), dst);
      for (const f of [196, 207.6, 277, 293.7, 415, 440, 554, 587]) { const o = O(oc, 'sawtooth', f, f * .97, 2.4); chain(o, F(oc, 'lowpass', 2600), G(oc, [[0, .0001], [.015, .18, 'l'], [2.4, .0001]]), out); o.start(); o.stop(2.5); }
      const b = O(oc, 'sine', 70, 28, 1.6); chain(b, G(oc, [[0, 1.4], [1.8, .001]]), out); b.start(); b.stop(2);
      const n = N(oc, 1); chain(n, F(oc, 'highpass', 1500), G(oc, [[0, 1], [.35, .001]]), out); n.start();
    }));
    T.push(this.bake('chaseLoop', 8, (oc, dst) => {
      const out = oc.createGain(); out.gain.value = .8; chain(out, SAT(oc, 1.6), dst);
      for (const f of [55, 58.3]) { const o = O(oc, 'sawtooth', f); chain(o, F(oc, 'lowpass', 260), G(oc, [[0, .25], [8, .25, 'l']]), out); o.start(); o.stop(8); }
      for (let t = 0; t < 8; t += .5) { const acc = (t * 2) % 4 === 0 || (t * 2) % 4 === 3; const o = oc.createOscillator(); o.frequency.setValueAtTime(acc ? 72 : 58, t); o.frequency.exponentialRampToValueAtTime(36, t + .25); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(acc ? 1.1 : .7, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + .3); chain(o, g, out); o.start(t); o.stop(t + .35); }
      for (let t = .25; t < 8; t += 1) { const n = N(oc, .2); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.18, t + .003); g.gain.exponentialRampToValueAtTime(.001, t + .08); chain(n, F(oc, 'highpass', 5000), g, out); n.start(); }
      for (const f of [880, 932, 1047]) { const o = O(oc, 'sawtooth', f); const g = oc.createGain(); g.gain.setValueAtTime(.0001, 0); g.gain.linearRampToValueAtTime(.05, 4); g.gain.linearRampToValueAtTime(.0001, 8); const l = oc.createOscillator(), lg = oc.createGain(); l.frequency.value = 5.5; lg.gain.value = 6; chain(l, lg); lg.connect(o.frequency); chain(o, F(oc, 'lowpass', 2200), g, out); o.start(); o.stop(8); l.start(); l.stop(8); }
    }));
    await Promise.all(T);
    this.ready = true;
    if (this.wantWind && P.zone === 'out') this.ambience('out');
  },
  ambience(zone) {
    this.wantWind = true;
    if (!this.ready) return;
    if (!this.windL) this.windL = this.loopBuf('wind', 0);
    if (this.windL) this.windL.g.gain.setTargetAtTime(zone === 'out' ? .32 : zone === 'menu' ? .25 : .03, this.ctx.currentTime, .8);
  },
  // ---------- realtime (light) helpers kept for a few effects ----------
  noise(dur, vol, pan, f0, f1, q, type, rev, att, delay) {
    if (!this.on || vol < .003) return; const c = this.ctx, t = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); f.Q.value = q || 1;
    const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || .005)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + .05);
  },
  tone(type, f0, f1, dur, vol, pan, rev, att, delay) {
    if (!this.on || vol < .003) return; const c = this.ctx, t = c.currentTime + (delay || 0);
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || .01)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + .05);
  },
  loop(kind) {
    if (!this.on) return null;
    if (kind === 'static') { const l = this.loopBuf('static', 0); return l ? { g: l.g, stop: l.stop } : null; }
    const c = this.ctx, g = c.createGain(); g.gain.value = 0; g.connect(this.master);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.connect(g);
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40; o.connect(f); o.start();
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 20; const g2 = c.createGain(); g2.gain.value = .3; o2.connect(g2); g2.connect(f); o2.start();
    return { g, f, o, stop() { try { o.stop(); o2.stop(); } catch (e) { } g.disconnect(); } };
  },
  // ---------- game-facing API ----------
  step(v, surf) { this.play(surf ? 'step' : 'stepIn', .55 * v, (Math.random() - .5) * .15); },
  shot(kind, vol, pan) { this.play(kind === 'p' ? 'shotP' : kind === 's' ? 'shotS' : 'shotR', .95 * (vol == null ? 1 : vol), pan); },
  click() { this.play('click', .5); }, swing() { this.play('swing', .6); }, chop() { this.play('chop', .8); }, metal() { this.play('metal', .5); },
  tink(v, p) { this.play('tink', .25 * (v == null ? 1 : v), p, 1 + Math.random() * .2); }, pickup() { this.play('pickup', .7); }, ui() { this.play('ui', .4); },
  hurt() { this.play('hurt', .8); }, die(v, pan) { this.play('die', .95 * v, pan); }, mhit(v, pan) { this.play('mhit', .7 * v, pan); }, dry() { this.play(this.buf.dry ? 'dry' : 'click', .6); }, reload() { this.play('reload', .55); }, moan(v, pan) { const b = this.buf.moans; if (!b || !this.on || this.active > 24) return; const c = this.ctx, s = c.createBufferSource(); s.buffer = b[0]; s.playbackRate.value = .85 + Math.random() * .25; const g = c.createGain(), t = c.currentTime, d = 2.5 + Math.random() * 2; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Math.min(1.2, .8 * v), t + .3); g.gain.setValueAtTime(Math.min(1.2, .8 * v), t + d - .4); g.gain.linearRampToValueAtTime(0, t + d); s.connect(g); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan || 0, -1, 1); g.connect(p); p.connect(this.master); } else g.connect(this.master); this.active++; s.onended = () => { this.active--; }; s.start(t, Math.random() * (b[0].duration - d - .2), d); }, heart(v) { this.play('heart', .9 * v); }, geiger(v) { this.play('geiger', .5 * v, (Math.random() - .5) * .3); },
  boom() { this.play('boom', 1.3, 0, 1); }, bang(v) { this.play('bang', .9 * (v == null ? 1 : v)); }, thud(v, p) { this.play('thud', .8 * v, p); }, splat(v, p) { this.play('splat', .7 * v, p); }, door() { this.play('door', .8); },
  screech(v, pan) { this.play('screech', .75 * v, pan); }, growl(v, pan, p) { this.play('growl', .8 * v, pan, (p || 1) * (.95 + Math.random() * .1)); },
  clicks(v, pan) { this.play('clicks', .8 * v, pan); },
  scream(v, pan) { this.play(Math.random() < .35 ? 'shriek' : 'scream', 1.05 * v, pan); }, snarl(v, pan) { this.play('snarl', .9 * v, pan); }, pant(v) { this.play('pant', .45 * v); },
  distant() { this.play('distant', .55, (Math.random() - .5) * 1.6); }, stinger() { this.play('stinger', 1, 0, 1); },
  chase(on) { if (!this.ready) return; if (!this.chaseL) this.chaseL = this.loopBuf('chaseLoop', 0); if (this.chaseL) this.chaseL.g.gain.setTargetAtTime(on ? (this.real ? .22 : .55) : 0, this.ctx.currentTime, on ? .3 : 1.4); }, roar(v) { this.play('roar', 1.1 * v, 0, .95 + Math.random() * .1); }, whisper(v) { this.play('whisper', .5 * v, Math.random() - .5); }, scratch(v) { this.play('scratch', .8 * v, -.2); },
  siren(dur) {
    if (!this.on) return; const c = this.ctx, t = c.currentTime;
    for (const [det, pan] of [[0, -.4], [6, .4]]) {
      const o = c.createOscillator(); o.type = 'triangle'; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1600;
      const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.16, t + 1.5); g.gain.setValueAtTime(.16, t + dur - 2); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      for (let k = 0; k < dur; k += 4) { o.frequency.setValueAtTime(300 + det, t + k); o.frequency.linearRampToValueAtTime(680 + det, t + k + 2); o.frequency.linearRampToValueAtTime(300 + det, t + k + 4); }
      const p = c.createStereoPanner ? c.createStereoPanner() : null; o.connect(f); f.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(this.master); } else g.connect(this.master); o.start(t); o.stop(t + dur);
    }
  },
  alarm() { for (let i = 0; i < 6; i++) { this.tone('square', 1050, 1050, .16, .1, 0, 0, .005, i * .3); this.tone('square', 700, 700, .12, .08, 0, 0, .005, i * .3 + .15); } },
  speak(txt, o) {
    o = o || {};
    try { if (!SET.voice) return; const s = window.speechSynthesis; if (!s) return; s.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = 'tr-TR'; const v = s.getVoices().find(v => /^tr/i.test(v.lang)); if (v) u.voice = v; u.rate = o.rate || .95; u.pitch = o.pitch || .85; u.volume = o.vol == null ? .9 : o.vol; s.speak(u); } catch (e) { }
  },
  hush() { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { } }
};

// ---- 2_world.js
/* ================= WORLD DATA ================= */
let COL = [], GRID = new Map(), STAMP = 0;
const GS = 8;
const gk = (ix, iz) => (ix + 1000) * 4000 + (iz + 1000);
function colAdd(x0, z0, x1, z1, y1, extra) {
  if (x0 > x1) { const t = x0; x0 = x1; x1 = t; } if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
  const c = Object.assign({ x0, z0, x1, z1, y1: y1 || 3, _s: 0 }, extra || {});
  COL.push(c);
  for (let ix = Math.floor(x0 / GS); ix <= Math.floor(x1 / GS); ix++) for (let iz = Math.floor(z0 / GS); iz <= Math.floor(z1 / GS); iz++) {
    const k = gk(ix, iz); let a = GRID.get(k); if (!a) { a = []; GRID.set(k, a); } a.push(c);
  }
  return c;
}
function colQuery(x0, z0, x1, z1, out) {
  STAMP++; out.length = 0;
  for (let ix = Math.floor(x0 / GS); ix <= Math.floor(x1 / GS); ix++) for (let iz = Math.floor(z0 / GS); iz <= Math.floor(z1 / GS); iz++) {
    const a = GRID.get(gk(ix, iz)); if (!a) continue;
    for (const c of a) if (c._s !== STAMP && !c.dead) { c._s = STAMP; out.push(c); }
  }
  return out;
}
const QB = [];
let CX = 0, CZ = 0, CHIT = null;
function collide(x, z, r, y) {
  CHIT = null;
  colQuery(x - r, z - r, x + r, z + r, QB);
  for (let it = 0; it < 2; it++) for (const c of QB) {
    if (y > 0 && c.y1 < y + .25) continue;
    const nx = clamp(x, c.x0, c.x1), nz = clamp(z, c.z0, c.z1);
    const dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      CHIT = c;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); x = nx + dx / d * r; z = nz + dz / d * r; }
      else { const l = x - c.x0, rt = c.x1 - x, b = z - c.z0, f = c.z1 - z, m = Math.min(l, rt, b, f); if (m === l) x = c.x0 - r; else if (m === rt) x = c.x1 + r; else if (m === b) z = c.z0 - r; else z = c.z1 + r; }
    }
  }
  CX = x; CZ = z; return CHIT;
}
function blocked(x, z, r) { colQuery(x - r, z - r, x + r, z + r, QB); for (const c of QB) if (x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) return c; return null; }
function rayCol(ox, oy, oz, dx, dy, dz, maxT) {
  const ex = ox + dx * maxT, ez = oz + dz * maxT;
  colQuery(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), QB);
  let best = maxT, bc = null;
  for (const c of QB) {
    let t0 = 0, t1 = best;
    const sl = (o, d, a, b) => { if (Math.abs(d) < 1e-9) return o >= a && o <= b; let ta = (a - o) / d, tb = (b - o) / d; if (ta > tb) { const t = ta; ta = tb; tb = t; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); return t0 <= t1; };
    if (sl(ox, dx, c.x0, c.x1) && sl(oz, dz, c.z0, c.z1) && sl(oy, dy, c.y0 || 0, c.y1)) { if (t0 < best) { best = t0; bc = c; } }
  }
  CHIT = bc; return best;
}

let INT = [], PROPS = [], LIGHTS = [], TREES = [], SCRAPS = [], LOOTS = [], RAD = [], FIRES = [], NPCS = [], WRECK_LOOT = [];
const BATCH = {};
const C = hex;
const CHAR = [.07, .065, .06];
const burnt = (c, k) => mix3(c, CHAR, k == null ? .55 : k);

function wall(g, x0, z0, x1, z1, h, c, ru, th, coll, y0) {
  th = th || .2; y0 = y0 || 0;
  const horiz = Math.abs(z1 - z0) < 1e-3, len = horiz ? x1 - x0 : z1 - z0;
  if (coll !== false) { if (horiz) colAdd(x0, z0 - th / 2, x1, z0 + th / 2, y0 + h); else colAdd(x0 - th / 2, z0, x0 + th / 2, z1, y0 + h); }
  if (!ru) { if (horiz) box(g, null, (x0 + x1) / 2, y0 + h / 2, z0, len, h, th, c); else box(g, null, x0, y0 + h / 2, (z0 + z1) / 2, th, h, len, c); return; }
  const n = Math.max(1, Math.round(len / .9)), sl = len / n;
  for (let i = 0; i < n; i++) {
    const hh = h * (R() < .3 ? rr(.45, .75) : rr(.85, 1)); const cc = burnt(c, R() * .5);
    const cx = horiz ? x0 + sl * (i + .5) : x0, cz = horiz ? z0 : z0 + sl * (i + .5);
    if (horiz) box(g, null, cx, y0 + hh / 2, cz, sl + .03, hh, th, cc); else box(g, null, cx, y0 + hh / 2, cz, th, hh, sl + .03, cc);
  }
}
function addInt(o) { INT.push(Object.assign({ r: 1.8, hold: 0, zone: 'out', y: 1 }, o)); return o; }
function addLight(x, y, z, c, fl, zone, extra) { const l = Object.assign({ x, y, z, c, fl: fl || 0, zone: zone || 'out', on: true }, extra || {}); LIGHTS.push(l); return l; }

/* ---------- reusable prop meshes ---------- */
const MESH = {};
function buildPropMeshes() {
  MESH.can = mkf(g => { cyl(g, null, 0, 0, 0, .045, .045, .11, 10, C('#b8483a')); cyl(g, null, 0, .02, 0, .046, .046, .06, 10, C('#e8d9b0')); });
  MESH.bottle = mkf(g => { cyl(g, null, 0, 0, 0, .04, .04, .22, 8, C('#7fb7d8')); cyl(g, null, 0, .22, 0, .04, .015, .05, 8, C('#7fb7d8')); cyl(g, null, 0, .27, 0, .016, .016, .02, 6, C('#2a5fa8')); });
  MESH.jug = mkf(g => { box(g, null, 0, .2, 0, .26, .4, .18, C('#5b8fc4')); cyl(g, null, 0, .4, 0, .04, .04, .05, 6, C('#ddd')); });
  MESH.bread = mkf(g => { sph(g, null, 0, .05, 0, .14, .06, .07, 8, 5, C('#c8955a')); });
  MESH.medkit = mkf(g => { box(g, null, 0, .09, 0, .32, .18, .2, C('#e9e6e0')); box(g, null, 0, .09, .101, .14, .04, .005, C('#d22'), .4); box(g, null, 0, .09, .101, .04, .14, .005, C('#d22'), .4); });
  MESH.shells = mkf(g => { box(g, null, 0, .05, 0, .16, .1, .1, C('#2d5a2d')); box(g, null, 0, .101, 0, .12, .002, .07, C('#d9b13a')); });
  MESH.flash = mkf(g => { M4.trs(TM, 0, .03, 0, Math.PI / 2, 0, 0, 1); cyl(g, TM, 0, -.1, 0, .022, .022, .16, 8, C('#222')); cyl(g, TM, 0, .06, 0, .022, .035, .05, 8, C('#333')); });
  MESH.radio = mkf(g => { box(g, null, 0, .12, 0, .36, .22, .14, C('#3a2e22')); box(g, null, -.07, .12, .071, .14, .14, .005, C('#111')); box(g, null, .1, .15, .071, .1, .04, .005, C('#e8a33a'), 1.2); cyl(g, null, .14, .23, 0, .005, .005, .3, 4, C('#999')); });
  MESH.mask = mkf(g => { sph(g, null, 0, .12, 0, .1, .12, .08, 8, 6, C('#2b2f2a')); M4.trs(TM, 0, .07, .07, Math.PI / 2.4, 0, 0, 1); cyl(g, TM, 0, 0, 0, .05, .05, .07, 8, C('#4a5240')); sph(g, null, -.04, .15, .065, .03, .025, .01, 6, 4, C('#6d8a8a'), .2); sph(g, null, .04, .15, .065, .03, .025, .01, 6, 4, C('#6d8a8a'), .2); });
  MESH.batt = mkf(g => { for (let i = 0; i < 3; i++) cyl(g, null, -.03 + i * .03, 0, 0, .013, .013, .06, 6, C('#c9a227')); });
  MESH.axe = mkf(g => { M4.trs(TM, 0, .03, 0, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -.35, 0, .018, .018, .7, 6, C('#7a5432')); box(g, TM, .05, .3, 0, .12, .1, .02, C('#8d9091')); });
  MESH.crate = mkf(g => { box(g, null, 0, .18, 0, .5, .36, .36, C('#8a6a3e')); box(g, null, 0, .37, 0, .52, .02, .1, C('#5a4426')); });
  MESH.cards = mkf(g => { box(g, null, 0, .01, 0, .09, .02, .06, C('#b03030')); });
  MESH.note = mkf(g => { box(g, null, 0, .003, 0, .21, .006, .29, C('#e8e2cf'), .25); });
  MESH.cash = mkf(g => { box(g, null, 0, .02, 0, .15, .04, .07, C('#4d8a4b')); });
  MESH.shotgunW = mkf(g => { M4.trs(TM, 0, .04, 0, 0, Math.PI / 2, 0, 1); box(g, TM, 0, 0, -.1, .05, .06, .75, C('#2a2a2a')); box(g, TM, 0, -.02, .35, .05, .1, .3, C('#6b4423')); });
  MESH.pistolW = mkf(g => { box(g, null, 0, .02, 0, .16, .04, .03, C('#222')); });
  // loot containers
  MESH.cab = mkf(g => { box(g, null, 0, .6, 0, .9, 1.2, .5, C('#6c5a48')); box(g, null, 0, .6, .26, .02, 1.1, .01, C('#222')); });
  MESH.locker = mkf(g => { box(g, null, 0, .95, 0, .6, 1.9, .5, C('#4c5a63')); for (let i = 0; i < 3; i++) box(g, null, 0, 1.6 - i * .05, .26, .4, .015, .01, C('#222')); });
  MESH.fridge = mkf(g => { box(g, null, 0, .9, 0, .75, 1.8, .7, C('#c9c6bf')); box(g, null, .3, 1.1, .36, .03, .4, .03, C('#888')); });
  MESH.body = mkf(g => { box(g, null, 0, .12, 0, .5, .22, 1.6, C('#3b3631')); sph(g, null, 0, .12, -.95, .12, .1, .13, 6, 4, C('#5a4a40')); box(g, null, .1, .03, .3, .9, .02, 1.1, C('#3a0d0a'), 0, .2); });
  MESH.bag = mkf(g => { sph(g, null, 0, .2, 0, .3, .22, .22, 7, 5, C('#4e5a3a')); });
  // trees (dead)
  MESH.trees = [0, 1, 2].map(v => mkf(g => {
    const h = 5 + v * 1.5, tc = C('#2c241d');
    cyl(g, null, 0, 0, 0, .32, .12, h, 7, tc);
    for (let i = 0; i < 6 + v * 2; i++) {
      const y = h * rr(.35, .95), a = R() * TAU, l = rr(1, 2.4);
      M4.trs(TM, 0, y, 0, rr(.6, 1.2), a, 0, 1); cyl(g, TM, 0, 0, 0, .09, .02, l, 5, tc);
    }
  }));
  MESH.treeAlive = mkf(g => { cyl(g, null, 0, 0, 0, .25, .18, 3, 7, C('#4a3826')); sph(g, null, 0, 4, 0, 2, 1.8, 2, 8, 6, C('#3e6b2f')); sph(g, null, .8, 3.3, .5, 1.3, 1.2, 1.3, 7, 5, C('#4a7a35')); });
  MESH.stump = mkf(g => { cyl(g, null, 0, 0, 0, .34, .3, .4, 7, C('#2c241d')); cyl(g, null, 0, .4, 0, .29, .29, .01, 7, C('#9b7b52')); });
  MESH.scrap = [0, 1].map(v => mkf(g => {
    for (let i = 0; i < 9; i++) { M4.trs(TM, rr(-.8, .8), rr(.1, .5), rr(-.8, .8), rr(-.6, .6), R() * TAU, rr(-.6, .6), 1); box(g, TM, 0, 0, 0, rr(.3, 1.3), rr(.04, .3), rr(.2, .7), pick([C('#6b6f72'), C('#7a4b2e'), C('#555'), C('#8a8f93'), C('#5a3a28')])); }
    cyl(g, null, rr(-.5, .5), 0, rr(-.5, .5), .3, .3, .9, 8, C('#5e4030'));
  }));
  MESH.barrelFire = mkf(g => { cyl(g, null, 0, 0, 0, .3, .3, .9, 10, C('#4a3020')); cyl(g, null, 0, .85, 0, .26, .1, .3, 8, C('#ff7a20'), 3); });
  MESH.wallWood = mkf(g => { for (let i = 0; i < 5; i++) box(g, null, 0, .25 + i * .48, 0, 2, .44, .14, mix3(C('#7a5a38'), C('#5b4229'), R())); box(g, null, -.8, 1.2, .09, .12, 2.4, .05, C('#4a3520')); box(g, null, .8, 1.2, .09, .12, 2.4, .05, C('#4a3520')); });
  MESH.wallMetal = mkf(g => { for (let i = 0; i < 3; i++) box(g, null, -.67 + i * .67, 1.2, 0, .66, 2.4, .1, mix3(C('#6e7478'), C('#7a5038'), R() * .6)); box(g, null, 0, .4, .07, 2, .1, .04, C('#3a3a3a')); box(g, null, 0, 2, .07, 2, .1, .04, C('#3a3a3a')); });
  MESH.barricade = mkf(g => { for (let i = 0; i < 2; i++) { M4.trs(TM, 0, .55, 0, 0, 0, (i ? 1 : -1) * .6, 1); box(g, TM, 0, 0, 0, 1.9, .12, .12, C('#5f6365')); } box(g, null, 0, .25, 0, 2, .5, .3, C('#6b5a3a')); for (let i = 0; i < 4; i++) cyl(g, null, -.75 + i * .5, 0, 0, .05, .02, 1.2, 4, C('#777')); });
  MESH.lamp = mkf(g => { cyl(g, null, 0, 0, 0, .25, .2, .5, 8, C('#3a3a3a')); cyl(g, null, 0, .5, 0, .08, .08, .15, 6, C('#ffcf7a'), 3); });
}

/* ---------- HOUSE ---------- */
function buildHouse(g, ru) {
  const wc = ru ? C('#6b655d') : C('#ddd3c2'), ext = ru ? C('#4a4540') : C('#cdbda4');
  const k = c => ru ? burnt(c, .5) : c;
  // floors
  box(g, null, -4.5, .05, 0, 7, .1, 12, k(C('#8a6440')));
  box(g, null, 0, .05, 0, 2, .1, 12, k(C('#7d5a3a')));
  box(g, null, 4.5, .05, 3, 7, .1, 6, k(C('#c9c3b5')));
  box(g, null, 4.5, .05, -3, 7, .1, 6, k(C('#9fb3b8')));
  box(g, null, 11, .05, 0, 6, .1, 12, k(C('#77746f')));
  // tile grid kitchen
  for (let x = 1.5; x < 8; x += .6) box(g, null, x, .102, 3, .02, .005, 6, k(C('#a8a294')));
  const H = 3;
  // exterior
  wall(g, -8, 6, -.75, 6, H, ext, ru); wall(g, .75, 6, 8, 6, H, ext, ru);
  wall(g, -8, -6, -1, -6, H, ext, ru); wall(g, 1, -6, 8, -6, H, ext, ru);
  wall(g, -8, -6, -8, 6, H, ext, ru);
  wall(g, 8, -6, 8, 1.5, H, ext, ru); wall(g, 8, 3, 8, 6, H, ext, ru);
  // garage
  wall(g, 8, -6, 14, -6, H, ext, ru); wall(g, 14, -6, 14, 6, H, ext, ru);
  if (!ru) { colAdd(8, 5.9, 14, 6.1, 3); box(g, null, 11, 1.4, 6, 5.8, 2.8, .12, C('#9aa0a3')); for (let y = .3; y < 2.8; y += .35) box(g, null, 11, y, 6.07, 5.8, .03, .02, C('#777')); }
  else { M4.trs(TM, 11, .3, 8.5, -.15, .3, .05, 1); box(g, TM, 0, 0, 0, 5.6, .1, 2.6, burnt(C('#9aa0a3'), .4)); }
  // front door
  if (!ru) { colAdd(-.75, 5.9, .75, 6.1, 3); box(g, null, 0, 1.1, 6, 1.5, 2.2, .1, C('#5a3a22')); box(g, null, .5, 1.05, 5.93, .05, .05, .05, C('#d8b04a'), .5); box(g, null, 0, 2.6, 6, 1.5, .8, .2, ext); }
  else { M4.trs(TM, .5, .06, 7.6, -Math.PI / 2, .4, 0, 1); box(g, TM, 0, 0, 0, 1.5, 2.2, .1, burnt(C('#5a3a22'), .6)); box(g, null, 0, 2.7, 6, 1.5, .6, .2, ext); }
  // interior walls
  for (const x of [-1, 1]) { wall(g, x, -6, x, -3.4, H, wc, ru, .14); wall(g, x, -2, x, 2, H, wc, ru, .14); wall(g, x, 3.4, x, 6, H, wc, ru, .14); }
  wall(g, -8, 0, -1, 0, H, wc, ru, .14); wall(g, 1, 0, 8, 0, H, wc, ru, .14);
  // headers above doors
  for (const x of [-1, 1]) for (const z of [-2.7, 2.7]) box(g, null, x, 2.6, z, .14, .8, 1.4, wc);
  box(g, null, 8, 2.6, 2.25, .2, .8, 1.5, ext);
  // windows
  const wglass = ru ? C('#111214') : C('#bfe3ff'), we = ru ? 0 : 1.6;
  const win = (x, z, alongX) => {
    const fr = ru ? C('#222') : C('#efe9dc');
    if (alongX) { box(g, null, x, 1.6, z, 1.5, 1.2, .26, fr); box(g, null, x, 1.6, z, 1.3, 1.0, .28, wglass, we); box(g, null, x, 1.6, z, .05, 1.0, .3, fr); }
    else { box(g, null, x, 1.6, z, .26, 1.2, 1.5, fr); box(g, null, x, 1.6, z, .28, 1.0, 1.3, wglass, we); box(g, null, x, 1.6, z, .3, 1.0, .05, fr); }
  };
  win(-5.5, 6, 1); win(-3, 6, 1); win(4.5, 6, 1); win(-5, -6, 1); win(5, -6, 1); win(-8, 3, 0); win(-8, -3, 0); win(14, 0, 0);
  // ceiling
  if (!ru) {
    box(g, null, 3, 3.05, 0, 22, .1, 12.2, C('#efebe3'));
    for (const [x, z] of [[-4.5, 3], [4.5, 3], [-4.5, -3], [4.5, -3], [0, 0], [11, 0]]) box(g, null, x, 2.98, z, .6, .04, .6, C('#fff6dc'), 3);
  } else {
    for (let i = 0; i < 10; i++) { M4.trs(TM, rr(-7, 13), rr(2.6, 3.1), rr(-5, 5), rr(-.4, .4), R() * 3, rr(-.4, .4), 1); box(g, TM, 0, 0, 0, rr(1.5, 3.5), .12, rr(1, 3), C('#3c3834')); }
    for (let i = 0; i < 40; i++) { M4.trs(TM, rr(-7.5, 13.5), .1, rr(-5.5, 5.5), rr(-.5, .5), R() * 3, rr(-.5, .5), 1); box(g, TM, 0, 0, 0, rr(.1, .7), rr(.05, .25), rr(.1, .6), pick([C('#4a4540'), C('#5d544a'), C('#2c2925'), C('#6b655d')])); }
    for (let i = 0; i < 25; i++) gquad(g, rr(-7.5, 13.5), .105, rr(-5.5, 5.5), rr(.5, 2), rr(.5, 2), C('#8a8682'), 0, R() * 3);
  }
  // FURNITURE
  // living: sofa facing west, TV on west wall
  box(g, null, -3.6, .25, 2.8, .9, .5, 2.4, k(C('#5b6e7a'))); box(g, null, -3.2, .7, 2.8, .25, .5, 2.4, k(C('#4e606b')));
  box(g, null, -3.6, .45, 1.5, .9, .3, .2, k(C('#4e606b'))); box(g, null, -3.6, .45, 4.1, .9, .3, .2, k(C('#4e606b')));
  colAdd(-4.1, 1.4, -3.05, 4.2, .9);
  box(g, null, -5.3, .22, 2.8, 1, .44, 1.6, k(C('#6a4a30'))); colAdd(-5.8, 2, -4.8, 3.6, .5);
  box(g, null, -7.7, .3, 2.8, .5, .6, 2, k(C('#3a2c22'))); colAdd(-8, 1.8, -7.4, 3.8, .6);
  box(g, null, -7.75, 1.25, 2.8, .1, .75, 1.35, C('#111'));
  if (!ru) box(g, null, -7.69, 1.25, 2.8, .02, .65, 1.25, C('#c83030'), 2.2);
  box(g, null, -3, 1, 5.75, 2.2, 2, .4, k(C('#5a4030'))); colAdd(-4.1, 5.5, -1.9, 6, 2);
  for (let i = 0; i < 4; i++) box(g, null, -3, .4 + i * .5, 5.75, 2.1, .04, .38, k(C('#6a4a36')));
  for (let i = 0; i < 12; i++) box(g, null, -3.9 + i * .16, .65 + (i % 3) * .5, 5.7, .1, .3, .22, k(pick([C('#7a2b2b'), C('#2b4a7a'), C('#c9a23a'), C('#3a6b3a')])));
  gquad(g, -5, .11, 2.8, 3, 2.4, k(C('#7a3a2a')));
  // kitchen
  box(g, null, 4.7, .45, 5.65, 5.6, .9, .6, k(C('#e3ddd0'))); box(g, null, 4.7, .92, 5.65, 5.7, .05, .65, k(C('#3a3a3a'))); colAdd(1.9, 5.3, 7.5, 6, .95);
  box(g, null, 4.7, 2.1, 5.8, 5.6, .7, .35, k(C('#e3ddd0')));
  box(g, null, 7.45, .95, .55, .8, 1.9, .8, k(C('#d2d0cb'))); colAdd(7.05, .15, 7.9, .95, 1.9);
  box(g, null, 4.3, .74, 2.5, 1.6, .06, 1, k(C('#8a6a48'))); for (const [x, z] of [[3.6, 2.1], [5, 2.1], [3.6, 2.9], [5, 2.9]]) box(g, null, x, .37, z, .06, .74, .06, k(C('#6a4a30')));
  colAdd(3.5, 2, 5.1, 3, .8);
  for (const [x, z] of [[3.8, 1.6], [4.8, 1.6], [3.8, 3.4], [4.8, 3.4]]) { box(g, null, x, .45, z, .42, .05, .42, k(C('#6a4a30'))); box(g, null, x, .7, z + (z < 2.5 ? -.2 : .2), .42, .5, .04, k(C('#6a4a30'))); }
  // bedroom
  box(g, null, -6, .3, -4, 2, .45, 2.4, k(C('#6a4a36'))); box(g, null, -6, .55, -4, 1.9, .14, 2.3, k(C('#d8d2c4'))); box(g, null, -6, .75, -5.1, 2, .8, .1, k(C('#5a3a26')));
  colAdd(-7, -5.2, -5, -2.8, .8);
  box(g, null, -2.3, .38, -5.5, 1.4, .05, .7, k(C('#7a5a3a'))); for (const [x, z] of [[-2.9, -5.8], [-1.7, -5.8], [-2.9, -5.2], [-1.7, -5.2]]) box(g, null, x, .19, z, .05, .38, .05, k(C('#5a3a26')));
  box(g, null, -2.3, .4, -5.5, 1.4, .05, .7, k(C('#7a5a3a')));
  box(g, null, -2.3, .75, -5.5, 1.4, .04, .7, k(C('#7a5a3a'))); colAdd(-3, -5.9, -1.6, -5.1, .8);
  box(g, null, -7.6, 1.1, -1.2, .7, 2.2, 1.6, k(C('#5a3a26'))); colAdd(-8, -2, -7.2, -.4, 2.2);
  // bathroom
  box(g, null, 6.8, .3, -4.6, 1.6, .6, 2.4, k(C('#f0f0ee'))); box(g, null, 6.8, .58, -4.6, 1.3, .02, 2.1, k(C('#6c8a94'))); colAdd(6, -5.9, 7.7, -3.4, .6);
  box(g, null, 2.2, .45, -5.6, .9, .9, .5, k(C('#ececec'))); box(g, null, 2.2, .91, -5.6, .6, .02, .35, k(C('#bcd'))); colAdd(1.75, -5.9, 2.65, -5.35, .9);
  box(g, null, 2.2, 1.6, -5.95, .7, .8, .04, ru ? C('#222') : C('#cfe3ea'), ru ? 0 : .5);
  box(g, null, 4.2, .25, -5.6, .4, .5, .6, k(C('#f4f4f4')));
  box(g, null, 7.7, 1.2, -1, .5, .5, .9, k(C('#e8e8e8')));
  // garage
  box(g, null, 13.4, .45, 2, .9, .9, 3, k(C('#6b5a48'))); box(g, null, 13.4, .93, 2, 1, .06, 3.1, k(C('#4a3a2a'))); colAdd(12.9, .5, 14, 3.5, .95);
  box(g, null, 13.6, 1, -4, .7, 2, 2.6, k(C('#566068'))); for (let i = 0; i < 4; i++) box(g, null, 13.55, .3 + i * .5, -4, .65, .04, 2.5, k(C('#3a3a3a'))); colAdd(13.2, -5.3, 14, -2.7, 2);
  for (let i = 0; i < 6; i++) box(g, null, rr(9, 12.5), .35, -5.5, .5, .7, .5, k(C('#5a6a7a')));
  colAdd(8.7, -5.9, 12.8, -5.1, .7);
  // basement/bunker door frame (the door itself is an animated object)
  box(g, null, 0, 2.38, -5.95, 1.5, .14, .2, C('#3a3f42')); for (const s of [-1, 1]) box(g, null, s * .7, 1.15, -5.95, .1, 2.3, .2, C('#3a3f42'));
  box(g, null, 0, 2.55, -5.85, .3, .08, .06, C('#ff3a2a'), 3);
  colAdd(-1, -6.1, 1, -5.8, 3);
  if (!ru) { addLight(-4.5, 2.7, 3, [1.1, .95, .75], .02, 'house'); addLight(4.5, 2.7, 3, [1.1, .95, .75], .02, 'house'); addLight(-4.5, 2.7, -3, [1, .9, .7], .02, 'house'); addLight(11, 2.7, 0, [.9, .9, .9], .05, 'house'); addLight(0, 2.7, -3, [1, .85, .7], .03, 'house'); }
}

/* ---------- BUNKER (x=500) ---------- */
function buildBunker(g) {
  const ox = 500, cc = C('#7d7a72'), cd = C('#5b5953');
  box(g, null, ox, -.05, 0, 13, .1, 11, C('#5f5c55'));
  for (let x = -6; x <= 6; x += 1.5) box(g, null, ox + x, .002, 0, .02, .01, 10, C('#4a4842'));
  box(g, null, ox, 2.65, 0, 13, .1, 11, cd);
  wall(g, ox - 6, -5, ox + 6, -5, 2.6, cc, false, .3); wall(g, ox - 6, 5, ox + 6, 5, 2.6, cc, false, .3);
  wall(g, ox - 6, -5, ox - 6, 5, 2.6, cc, false, .3); wall(g, ox + 6, -5, ox + 6, 5, 2.6, cc, false, .3);
  for (let x = -5; x <= 5; x += 2.5) box(g, null, ox + x, 2.45, 0, .3, .3, 10, cd);
  M4.trs(TM, ox, 2.3, -4.6, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -6, 0, .08, .08, 12, 8, C('#4e5d63'));
  M4.trs(TM, ox, 2.1, -4.6, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -6, 0, .05, .05, 12, 8, C('#8a4a2a'));
  // door
  for (const s of [-1, 1]) box(g, null, ox - 5.85, 1.15, s * .72, .2, 2.3, .1, C('#3a3f42'));
  box(g, null, ox - 5.8, 2.35, 0, .05, .1, .3, C('#3aff6a'), 3);
  // cots
  for (const [x, z] of [[-3.5, -4], [-1, -4], [1.5, -4], [-3.5, 4], [-1, 4], [1.5, 4]]) {
    box(g, null, ox + x, .35, z, 2, .1, .8, C('#4e5a3a')); for (const dx of [-.9, .9]) for (const dz of [-.35, .35]) box(g, null, ox + x + dx, .17, z + dz, .05, .35, .05, C('#333'));
    box(g, null, ox + x - .75, .45, z, .4, .1, .6, C('#ccc6b5')); colAdd(ox + x - 1, z - .4, ox + x + 1, z + .4, .4);
  }
  // table
  box(g, null, ox, .75, 0, 1.6, .06, 1, C('#5a4a3a')); for (const [dx, dz] of [[-.7, -.4], [.7, -.4], [-.7, .4], [.7, .4]]) box(g, null, ox + dx, .37, dz, .06, .74, .06, C('#3a2e22'));
  colAdd(ox - .8, -.5, ox + .8, .5, .8);
  // shelves
  box(g, null, ox + 5.6, 1.1, 0, .6, 2.2, 5, C('#4a4f52')); for (let i = 0; i < 4; i++) box(g, null, ox + 5.5, .3 + i * .55, 0, .65, .04, 4.9, C('#2e3133'));
  colAdd(ox + 5.2, -2.5, ox + 6, 2.5, 2.2);
  // water barrels & generator
  for (const z of [-3.5, -2.8]) cyl(g, null, ox + 5.4, 0, z + 6.5, .3, .3, .9, 10, C('#2d5ea8'));
  box(g, null, ox + 4.2, .4, -4.2, 1.2, .8, .8, C('#a8832a')); colAdd(ox + 3.6, -4.6, ox + 4.8, -3.8, .8);
  // lamp
  cyl(g, null, ox, 2.1, 0, .01, .01, .5, 3, C('#222')); sph(g, null, ox, 2.05, 0, .08, .1, .08, 6, 5, C('#ffd27a'), 4);
  sph(g, null, ox - 4.5, 2.4, 0, .06, .08, .06, 6, 5, C('#ffd27a'), 3);
  addLight(ox, 1.9, 0, [1.2, .85, .5], .15, 'bunker'); addLight(ox - 4.5, 2.2, 0, [.8, .6, .35], .1, 'bunker');
  // posters/scratches
  box(g, null, ox + 1, 1.5, 4.84, .6, .8, .02, C('#c9b78a'), .1);
  for (let i = 0; i < 8; i++) box(g, null, ox - 2 + i * .12, 1.4, -4.84, .02, .3, .01, C('#222'));
}

/* ---------- MARKET (x=-500): old underground lab ---------- */
function buildMarket(g) {
  const ox = -500, tile = C('#a9b3aa'), dark = C('#3e4440');
  box(g, null, ox, -.05, 0, 42, .1, 26, C('#4b4f4c'));
  for (let x = -20; x <= 20; x += 2) box(g, null, ox + x, .002, 0, .03, .01, 24, C('#3a3e3b'));
  box(g, null, ox, 6.05, 0, 42, .1, 26, dark);
  wall(g, ox - 20, -12, ox + 20, -12, 6, tile, false, .4); wall(g, ox - 20, 12, ox + 20, 12, 6, tile, false, .4);
  wall(g, ox - 20, -12, ox - 20, 12, 6, tile, false, .4); wall(g, ox + 20, -12, ox + 20, -2, 6, tile, false, .4); wall(g, ox + 20, 2, ox + 20, 12, 6, tile, false, .4);
  for (let x = -19; x < 20; x += 1) box(g, null, ox + x, 1.2, -11.78, .95, .05, .02, C('#6a8a7a'));
  // stairs exit
  for (let i = 0; i < 8; i++) box(g, null, ox + 20.5 + i * .5, .2 + i * .4, 0, .5, .4, 3.8, C('#55595a'));
  box(g, null, ox + 19.8, 4.8, 0, .2, .5, 3, C('#2e9e4a'), 2.5);
  // pillars
  for (let x = -14; x <= 14; x += 7) for (const z of [-5, 5]) { box(g, null, ox + x, 3, z, .8, 6, .8, C('#8d948e')); colAdd(ox + x - .4, z - .4, ox + x + .4, z + .4, 6); }
  // lamps
  for (let x = -14; x <= 14; x += 7) { cyl(g, null, ox + x, 4.6, 0, .01, .01, 1.4, 3, C('#222')); box(g, null, ox + x, 4.55, 0, 1.6, .1, .3, C('#fff2c8'), 3); }
  addLight(ox - 10, 4.2, -6, [1.3, 1, .7], .05, 'market'); addLight(ox + 6, 4.2, -6, [1.2, .95, .7], .08, 'market'); addLight(ox - 3, 4.2, 6, [1, .9, .8], .05, 'market'); addLight(ox + 14, 3, 0, [.5, 1, .6], .03, 'market');
  // stalls
  const stall = (x, z, c) => { box(g, null, ox + x, .5, z, 4, 1, 1.2, C('#5a4632')); box(g, null, ox + x, 1.02, z, 4.1, .05, 1.3, c); colAdd(ox + x - 2, z - .6, ox + x + 2, z + .6, 1); for (let i = 0; i < 6; i++) box(g, null, ox + x - 1.6 + i * .6, 1.15, z + rr(-.3, .3), .4, .2, .25, pick([C('#2a2a2a'), C('#3a5a3a'), C('#6b4423'), C('#9a9a9a')])); box(g, null, ox + x, 2.6, z - 1.5, 4.2, .08, 2.4, c); for (const dx of [-2, 2]) box(g, null, ox + x + dx, 1.3, z - 2.6, .08, 2.6, .08, C('#333')); };
  stall(0, -8, C('#7a2b2b')); stall(10, -8, C('#2b5a7a')); stall(-10, -8, C('#3a5a2a'));
  // racks with guns
  for (let i = 0; i < 7; i++) { M4.trs(TM, ox - 2.6 + i * .8, 1.9, -11.6, 0, 0, Math.PI / 2 - .1, 1); box(g, TM, 0, 0, 0, 1.1, .08, .05, C('#222')); }
  // sandbags & barrels
  for (let i = 0; i < 10; i++) sph(g, null, ox + 13 + (i % 5) * .7, .2 + Math.floor(i / 5) * .35, 9.5, .38, .2, .25, 6, 4, C('#8a7a58'));
  colAdd(ox + 12.5, 9.1, ox + 16.6, 9.9, 1);
  cyl(g, null, ox - 5, 0, 3, .3, .3, .9, 10, C('#4a3020')); cyl(g, null, ox - 5, .85, 3, .26, .1, .3, 8, C('#ff7a20'), 3); colAdd(ox - 5.3, 2.7, ox - 4.7, 3.3, 1);
  addLight(ox - 5, 1.4, 3, [1.4, .7, .25], .4, 'market'); FIRES.push({ x: ox - 5, y: 1.1, z: 3, zone: 'market' });
  // back room (lab office)
  wall(g, ox - 14, 4, ox - 14, 8.5, 3.5, tile, false, .2); wall(g, ox - 14, 10.5, ox - 14, 12, 3.5, tile, false, .2); wall(g, ox - 20, 4, ox - 14, 4, 3.5, tile, false, .2);
  box(g, null, ox - 17.5, .4, 9, 1.8, .8, .9, C('#5a5a52')); colAdd(ox - 18.4, 8.55, ox - 16.6, 9.45, .8);
  for (let i = 0; i < 4; i++) box(g, null, ox - 19.6, .9, 5 + i * 1.6, .5, 1.8, 1.2, C('#4c5a63'));
  box(g, null, ox - 17, 2.5, 11.85, 2.4, 1.2, .04, C('#e8eee8'), .15);
  for (let i = 0; i < 5; i++) box(g, null, ox - 18 + i * .5, 2.6 + rr(-.3, .3), 11.82, .3, .02, .01, C('#a33'), .5);
  addLight(ox - 17, 3, 8, [.6, 1, .7], .3, 'market');
  // armored truck display base
  box(g, null, ox + 13, .05, 6, 6, .1, 4, C('#3a3a2a'));
}

/* ---------- TOWN (post) ---------- */
const ROADS_Z = [22, -80, 115, -270, 300], ROADS_X = [-48, 48, 140, -230, 330];
// world bounds: interiors live at x=+500 (bunker) and x=-500 (market), keep clear of them
const WX0 = -420, WX1 = 470;
const LANDMARKS = [
  { id: 'home', name: 'Sığınak (Evin)', x: 3, z: 0, r: 22 },
  { id: 'super', name: 'Süpermarket', x: 75, z: 45, r: 24 },
  { id: 'police', name: 'Polis Merkezi', x: -80, z: -40, r: 18 },
  { id: 'hosp', name: 'Devlet Hastanesi', x: 95, z: -40, r: 22 },
  { id: 'gas', name: 'Benzinlik', x: -20, z: 45, r: 16 },
  { id: 'metro', name: 'Eski Metro / Laboratuvar Pazarı', x: -85, z: 50, r: 12 },
  { id: 'stad', name: 'Stadyum (Tahliye)', x: 10, z: -165, r: 60 },
  { id: 'reactor', name: 'Reaktör Krateri', x: 200, z: 60, r: 50 },
  { id: 'base', name: 'Askeri Üs', x: -320, z: -330, r: 48, ic: 'tank' },
  { id: 'mall', name: 'Yıkık AVM', x: 260, z: 230, r: 34, ic: 'building-store' },
  { id: 'farm', name: 'Çiftlik', x: -330, z: 230, r: 44, ic: 'tractor' },
  { id: 'forest', name: 'Kara Orman', x: 395, z: -320, r: 65, ic: 'trees' },
  { id: 'nest', name: 'Devlerin Yuvası', x: 410, z: 90, r: 38, ic: 'skull' },
  { id: 'camp', name: 'Terk Edilmiş Kamp', x: -360, z: -40, r: 26, ic: 'tent' },
  { id: 'church', name: 'Kilise (İmdat sesleri)', x: 150, z: 410, r: 26, ic: 'building-church' },
];
function nearLandmark(x, z, pad) { for (const l of LANDMARKS) if (dist2(x, z, l.x, l.z) < (l.r + pad) ** 2) return l; return null; }
function onRoad(x, z, pad) { for (const rz of ROADS_Z) if (Math.abs(z - rz) < 4.5 + pad) return true; for (const rx of ROADS_X) if (Math.abs(x - rx) < 4.5 + pad) return true; return false; }

const BDOORS = [];
function shell(g, x, z, w, d, h, door, c, ru) { // door side: 'n','s','e','w' ; gap 4m
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, gw = 2.2;
  if (door) BDOORS.push(door === 'n' ? [x, z0, 0, -1] : door === 's' ? [x, z1, 0, 1] : door === 'w' ? [x0, z, -1, 0] : [x1, z, 1, 0]);
  const side = (s, a0, a1, b) => {
    if (door === s) { if (s === 'n' || s === 's') { wall(g, a0, b, x - gw, b, h, c, ru, .3); wall(g, x + gw, b, a1, b, h, c, ru, .3); box(g, null, x, h - .5, b, gw * 2, 1, .3, c); } else { wall(g, b, a0, b, z - gw, h, c, ru, .3); wall(g, b, z + gw, b, a1, h, c, ru, .3); box(g, null, b, h - .5, z, .3, 1, gw * 2, c); } }
    else if (s === 'n' || s === 's') wall(g, a0, b, a1, b, h, c, ru, .3); else wall(g, b, a0, b, a1, h, c, ru, .3);
  };
  side('n', x0, x1, z0); side('s', x0, x1, z1); side('w', z0, z1, x0); side('e', z0, z1, x1);
  box(g, null, x, .04, z, w, .08, d, C('#5a5853'));
  for (let i = 0; i < 6; i++) { M4.trs(TM, x + rr(-w / 2.5, w / 2.5), h - .1, z + rr(-d / 2.5, d / 2.5), rr(-.3, .3), R() * 3, rr(-.3, .3), 1); box(g, TM, 0, 0, 0, rr(2, 5), .25, rr(2, 4), burnt(c, .4)); }
}
function building(g, x, z, kind, rot) {
  const ru = true;
  let w, d, fl;
  if (kind === 'apt') { w = rr(12, 16); d = rr(10, 14); fl = Math.floor(rr(3, 7)); }
  else if (kind === 'shop') { w = rr(10, 14); d = rr(8, 11); fl = 1; }
  else { w = rr(7, 10); d = rr(7, 9); fl = R() < .5 ? 1 : 2; }
  const fh = 3, H = fl * fh;
  const pal = kind === 'apt' ? [C('#9a8f80'), C('#857a6c'), C('#a39a8c'), C('#7b6f62')] : [C('#b8a58a'), C('#9d8a72'), C('#a08c7a'), C('#8a7b6a'), C('#c2b49c')];
  const c = burnt(pick(pal), rr(.15, .5));
  if (R() < .12) { // collapsed
    for (let i = 0; i < 26; i++) { M4.trs(TM, x + rr(-w / 2, w / 2), rr(0, 2.5), z + rr(-d / 2, d / 2), rr(-.8, .8), R() * 3, rr(-.8, .8), 1); box(g, TM, 0, 0, 0, rr(1, 4), rr(.3, 1.5), rr(1, 3), burnt(c, R() * .5)); }
    colAdd(x - w / 3, z - d / 3, x + w / 3, z + d / 3, 2.5); return;
  }
  colAdd(x - w / 2, z - d / 2, x + w / 2, z + d / 2, H);
  // body with jagged top
  const cols = Math.max(2, Math.round(w / 4)), rows = Math.max(2, Math.round(d / 4));
  box(g, null, x, H * .45, z, w, H * .9, d, c);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    if (R() < .25) continue; const hh = H * rr(.05, .14);
    box(g, null, x - w / 2 + (i + .5) * w / cols, H * .9 + hh / 2, z - d / 2 + (j + .5) * d / rows, w / cols + .02, hh, d / rows + .02, burnt(c, R() * .4));
  }
  // window bands
  const wc = C('#0d0e10');
  for (let f = 0; f < fl; f++) {
    const y = f * fh + 1.6;
    const nw = Math.max(1, Math.floor(w / 2.6)), nd = Math.max(1, Math.floor(d / 2.6));
    for (let i = 0; i < nw; i++) { const xx = x - w / 2 + (i + .5) * w / nw; for (const s of [-1, 1]) { const lit = R() < .05; vquad(g, xx, y, z + s * (d / 2 + .03), 1.1, 1.3, 0, s, lit ? C('#ff8a3a') : wc, lit ? .8 : 0); } }
    for (let i = 0; i < nd; i++) { const zz = z - d / 2 + (i + .5) * d / nd; for (const s of [-1, 1]) vquad(g, x + s * (w / 2 + .03), y, zz, 1.1, 1.3, s, 0, wc); }
    if (f > 0) { for (const s of [-1, 1]) { vquad(g, x, f * fh, z + s * (d / 2 + .06), w + .2, .14, 0, s, shade(c, .75)); vquad(g, x + s * (w / 2 + .06), f * fh, z, d + .2, .14, s, 0, shade(c, .75)); } }
  }
  if (kind === 'house' && R() < .7) { // broken pitched roof
    const rc = burnt(C('#6b3a2a'), .4);
    for (const s of [-1, 1]) { if (R() < .3) continue; M4.trs(TM, x, H + 1, z + s * d / 4, s * .55, 0, 0, 1); box(g, TM, 0, 0, 0, w + .4, .15, d / 2 + .6, rc); }
  }
  if (kind === 'shop') { box(g, null, x, H - .3, z + d / 2 + .5, w * .8, .6, .1, pick([C('#8a2a2a'), C('#2a5a8a'), C('#8a7a2a')]), R() < .3 ? .5 : 0); }
  // rubble
  for (let i = 0; i < 8; i++) { M4.trs(TM, x + rr(-w / 2 - 2, w / 2 + 2), .15, z + (R() < .5 ? -1 : 1) * (d / 2 + rr(.5, 2.5)), rr(-.5, .5), R() * 3, rr(-.5, .5), 1); box(g, TM, 0, 0, 0, rr(.2, 1.2), rr(.1, .5), rr(.2, 1), burnt(c, R() * .6)); }
}
function car(g, x, z, rot, burn, col) {
  M4.trs(TM, x, 0, z, 0, rot, 0, 1);
  const bc = burn ? burnt(col, .75) : col;
  box(g, TM, 0, .65, 0, 1.8, .6, 4.2, bc); box(g, TM, 0, 1.2, .2, 1.6, .55, 2.1, bc);
  box(g, TM, 0, 1.2, -.86, 1.5, .45, .06, C('#0c0d0e')); box(g, TM, 0, 1.2, 1.26, 1.5, .45, .06, C('#0c0d0e'));
  for (const [dx, dz] of [[-.9, -1.3], [.9, -1.3], [-.9, 1.3], [.9, 1.3]]) { const M = M4.mul(M4.n(), TM, M4.trs(M4.n(), dx, .35, dz, 0, 0, Math.PI / 2, 1)); cyl(g, M, 0, -.12, 0, .35, .35, .24, 8, C('#151515')); }
  const ext = Math.abs(Math.sin(rot)) * 2.1 + Math.abs(Math.cos(rot)) * .9, exz = Math.abs(Math.cos(rot)) * 2.1 + Math.abs(Math.sin(rot)) * .9;
  colAdd(x - ext, z - exz, x + ext, z + exz, 1.5);
}
function buildOutskirts(g) {
  // hiding spots: dumpsters by the roads + every wardrobe/locker
  for (let i = 0; i < 70; i++) {
    const onX = R() < .5, rd = onX ? pick(ROADS_X) : pick(ROADS_Z), side = R() < .5 ? -1 : 1, t = rr(WX0 + 30, WX1 - 30);
    const x = onX ? rd + side * 7.2 : t, z = onX ? t : rd + side * 7.2; if (nearLandmark(x, z, 6) || blocked(x, z, 1.4)) continue;
    // keep clear of walls so a dumpster never plugs a doorway or an alley
    { const near = []; colQuery(x - 2.8, z - 2.8, x + 2.8, z + 2.8, near); if (near.some(c => !c.dead && c.y1 > 1.3)) continue; }
    const yaw = onX ? side * Math.PI / 2 : (side > 0 ? 0 : Math.PI), rot = onX ? Math.PI / 2 : 0;
    M4.trs(TM, x, 0, z, 0, rot, 0, 1); box(g, TM, 0, .6, 0, 1.9, 1.2, 1.1, pick([C('#2f4a33'), C('#3a3f46'), C('#5a3a22')])); box(g, TM, 0, 1.24, -.05, 1.95, .08, 1.2, C('#2a2a28')); box(g, TM, -.95, .3, 0, .05, .2, .9, C('#222'));
    colAdd(x - (onX ? .55 : .95), z - (onX ? .95 : .55), x + (onX ? .55 : .95), z + (onX ? .95 : .55), 1.25);
    HIDES.push({ x, z, yaw, k: 'dumpster' });
  }
  for (const L of LOOTS) if (L.kind === 'cab' || L.kind === 'locker') HIDES.push({ x: L.x, z: L.z, yaw: (L.rot || 0) + Math.PI, k: L.kind });
  const L = id => LANDMARKS.find(l => l.id === id), lt = (x, z, kind, table, rot) => LOOTS.push({ id: 'lt' + LOOTS.length, x, y: 0, z, kind, table, rot });
  // --- military base: fence, barracks, tanks, ammo lockers
  { const { x, z } = L('base'), olive = C('#4e5236'), concrete = C('#8a8a80');
    for (let i = -40; i <= 40; i += 4) for (const [fx, fz, rot] of [[x + i, z - 42, 0], [x + i, z + 42, 0], [x - 42, z + i, 1], [x + 42, z + i, 1]]) { if (fz === z + 42 && Math.abs(i) < 7) continue; if (R() < .15) continue; M4.trs(TM, fx, 1.3, fz, rr(-.1, .1), rot ? Math.PI / 2 : 0, rr(-.15, .15), 1); box(g, TM, 0, 0, 0, 3.9, 2.6, .06, C('#6a6a62')); colAdd(fx - (rot ? .1 : 2), fz - (rot ? 2 : .1), fx + (rot ? .1 : 2), fz + (rot ? 2 : .1), 2.6); }
    shell(g, x - 20, z - 18, 24, 12, 4, 's', concrete, true); shell(g, x + 20, z - 18, 24, 12, 4, 's', concrete, true); shell(g, x, z + 18, 30, 14, 5, 'n', olive, true);
    for (let i = 0; i < 5; i++) { lt(x - 30 + i * 4, z - 22, 'locker', 'base', 0); lt(x + 10 + i * 4, z - 22, 'locker', 'base', 0); }
    for (let i = 0; i < 6; i++) lt(x - 12 + i * 5, z + 22, 'crate', 'base', 0);
    for (const [tx, tz, a] of [[x - 22, z + 2, .3], [x + 24, z + 4, -.5], [x + 2, z - 4, 1.4]]) { M4.trs(TM, tx, 0, tz, 0, a, 0, 1); box(g, TM, 0, .9, 0, 3.6, 1.4, 7, burnt(olive, .3)); box(g, TM, 0, 2, -.4, 2.6, 1, 3, burnt(olive, .4)); box(g, TM, 0, 2.1, 2.6, .3, .3, 4.5, burnt(C('#3a3c2a'), .4)); box(g, TM, -1.9, .5, 0, .4, 1, 7.2, C('#222')); box(g, TM, 1.9, .5, 0, .4, 1, 7.2, C('#222')); colAdd(tx - 3, tz - 3.5, tx + 3, tz + 3.5, 2.6); }
    for (let i = 0; i < 30; i++) { const a = R() * TAU, r = rr(8, 36); M4.trs(TM, x + Math.cos(a) * r, .4, z + Math.sin(a) * r, 0, R() * 3, 0, 1); box(g, TM, 0, 0, 0, 1.2, .8, .9, C('#8a7a50')); }
    addLight(x, 4, z, [1.4, .3, .2], .5, 'out'); }
  // --- mall
  { const { x, z } = L('mall'); shell(g, x, z, 48, 30, 8, 'n', C('#a8a8a0'), true);
    box(g, null, x, 8.8, z - 15.2, 24, 2, .4, C('#2a6ab0'), .5);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) { const sx = x - 15 + k * 10, sz = z - 6 + r * 5; box(g, null, sx, .9, sz, 7, 1.8, .9, C('#6c7a80')); colAdd(sx - 3.5, sz - .45, sx + 3.5, sz + .45, 1.8); if (R() < .7) lt(sx + rr(-2, 2), sz + 1.2, 'shelf', 'super'); }
    for (let i = 0; i < 4; i++) lt(x - 20 + i * 2.5, z + 13, 'fridge', 'super', Math.PI); }
  // --- farm: barn, fields, silo, well
  { const { x, z } = L('farm'); shell(g, x + 10, z - 10, 20, 14, 6, 'w', C('#7a3a2a'), true);
    cyl(g, null, x - 18, 0, z - 20, 4, 4, 14, 16, C('#9a9a92')); colAdd(x - 22, z - 24, x - 14, z - 16, 14);
    for (let r = 0; r < 10; r++) box(g, null, x + 2, .12, z + 8 + r * 2.4, 36, .22, .9, C('#4a3e22'));
    for (let i = 0; i < 40; i++) { M4.trs(TM, x + rr(-16, 20), .45, z + rr(8, 32), rr(-.4, .4), R() * 3, rr(-.4, .4), 1); box(g, TM, 0, 0, 0, .1, .9, .1, C('#6a6a2a')); }
    cyl(g, null, x - 6, 0, z - 2, 1.2, 1.2, .9, 12, C('#6a6460')); colAdd(x - 7.2, z - 3.2, x - 4.8, z - .8, 1);
    for (let i = 0; i < 6; i++) lt(x + 4 + (i % 3) * 5, z - 14 + Math.floor(i / 3) * 6, i % 2 ? 'fridge' : 'crate', 'farm');
    lt(x - 6, z + 1.5, 'bag', 'farm'); for (let i = 0; i < 8; i++) TREES.push({ id: 'tr' + TREES.length, x: x - 34 + rr(-4, 4), z: z - 30 + i * 8, v: Math.floor(R() * 3), hp: 3 }); }
  // --- black forest
  { const { x, z, r } = L('forest'); for (let i = 0; i < 70; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r; const tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d; if (tx > WX1 - 6 || tz < WX0 + 6) continue; TREES.push({ id: 'tr' + TREES.length, x: tx, z: tz, v: Math.floor(R() * 3), hp: 3 }); }
    for (let i = 0; i < 8; i++) lt(x + rr(-40, 30), z + rr(-30, 40), pick(['body', 'bag']), 'camp'); }
  // --- giants' nest: bones, flesh mounds, glowing sacs, rich loot
  { const { x, z } = L('nest'); cyl(g, null, x, .02, z, 30, 30, .04, 24, C('#2a1e1a'), 0, true);
    for (let i = 0; i < 50; i++) { const a = R() * TAU, r = rr(4, 32); M4.trs(TM, x + Math.cos(a) * r, rr(0, .6), z + Math.sin(a) * r, rr(-1, 1), R() * 3, rr(-1, 1), 1); box(g, TM, 0, 0, 0, rr(.1, .25), rr(.1, .2), rr(.8, 2.2), C('#d8d0b8')); }
    for (let i = 0; i < 14; i++) { const a = R() * TAU, r = rr(6, 26); const mx = x + Math.cos(a) * r, mz = z + Math.sin(a) * r, s = rr(1.5, 3.5); sph(g, null, mx, s * .3, mz, s, s * .5, s, 8, 5, C('#5a3a32')); colAdd(mx - s * .7, mz - s * .7, mx + s * .7, mz + s * .7, s * .6); }
    for (let i = 0; i < 9; i++) { const a = R() * TAU, r = rr(3, 20); sph(g, null, x + Math.cos(a) * r, .6, z + Math.sin(a) * r, .7, .9, .7, 8, 6, C('#9aff5a'), 2.2); }
    addLight(x, 2, z, [.5, 1.3, .3], .4, 'out');
    for (let i = 0; i < 6; i++) lt(x + rr(-14, 14), z + rr(-14, 14), pick(['body', 'bag', 'crate']), 'nest');
    RAD.push({ x, z, r: 30, k: 1.2 }); }
  // --- abandoned camp
  { const { x, z } = L('camp'); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, tx = x + Math.cos(a) * 12, tz = z + Math.sin(a) * 12; M4.trs(TM, tx, 0, tz, 0, -a, 0, 1); box(g, TM, 0, .9, 0, 3, 1.8, 3.6, pick([C('#4a5a3a'), C('#6a5a3a'), C('#3a4a5a')])); colAdd(tx - 1.6, tz - 1.6, tx + 1.6, tz + 1.6, 1.8); lt(tx - Math.cos(a) * 2.6, tz - Math.sin(a) * 2.6, i % 3 ? 'bag' : 'body', 'camp'); }
    FIRES.push({ x, y: .5, z, zone: 'out' }); addLight(x, 1.2, z, [1.6, .7, .25], .5, 'out'); cyl(g, null, x, 0, z, 1.2, 1.2, .3, 10, C('#2a2622')); colAdd(x - 1, z - 1, x + 1, z + 1, .4); }
  // --- church (the cries come from here)
  { const { x, z } = L('church'); shell(g, x, z, 14, 26, 9, 's', C('#b0a898'), true);
    box(g, null, x, 13, z - 12, 5, 8, 5, burnt(C('#a09888'), .3)); colAdd(x - 2.5, z - 14.5, x + 2.5, z - 9.5, 17); box(g, null, x, 18, z - 12, .4, 3, .4, C('#3a3a3a')); box(g, null, x, 18.6, z - 12, 1.8, .4, .4, C('#3a3a3a'));
    for (let r = 0; r < 6; r++) for (const sx of [-3.5, 3.5]) { box(g, null, x + sx, .5, z - 6 + r * 3, 4.5, 1, .5, C('#5a3e2a')); colAdd(x + sx - 2.25, z - 6.25 + r * 3, x + sx + 2.25, z - 5.75 + r * 3, 1); }
    for (let i = 0; i < 4; i++) lt(x + rr(-5, 5), z + rr(-10, 10), pick(['body', 'bag', 'cab']), 'home');
    addLight(x, 3, z, [1.3, .9, .5], .5, 'out'); }
}
function buildTown(g) {
  R = mulberry(4242); NOBOT = true;
  // ground
  const S0 = WX0, S1 = WX1, N = 76, cs = (S1 - S0) / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = S0 + (i + .5) * cs, z = S0 + (j + .5) * cs;
    let c = mix3(C('#57524b'), C('#6d665c'), R());
    if (dist2(x, z, 200, 60) < 60 * 60) c = mix3(c, C('#2d2f26'), .6);
    if (dist2(x, z, -330, 230) < 50 * 50 || dist2(x, z, 395, -320) < 75 * 75) c = mix3(c, C('#3d3a26'), .55);
    if (R() < .15) c = mix3(c, C('#3e3a33'), .6);
    gquad(g, x, 0, z, cs + .01, cs + .01, c);
  }
  // ash drifts
  for (let i = 0; i < 700; i++) { const x = rr(S0, S1), z = rr(S0, S1); gquad(g, x, .015, z, rr(1, 5), rr(1, 5), mix3(C('#8d8880'), C('#a29d95'), R()), 0, R() * 3); }
  // roads
  const asph = C('#2c2c2e'), line = C('#c8b450'), curb = C('#76726b');
  for (const z of ROADS_Z) { box(g, null, (WX0 + WX1) / 2, .03, z, WX1 - WX0, .05, 9, asph); for (let x = WX0 + 2; x < WX1 - 2; x += 6) box(g, null, x, .06, z, 3, .01, .15, line, .05); box(g, null, (WX0 + WX1) / 2, .08, z - 5.2, WX1 - WX0, .16, 1.4, curb); box(g, null, (WX0 + WX1) / 2, .08, z + 5.2, WX1 - WX0, .16, 1.4, curb); }
  for (const x of ROADS_X) { box(g, null, x, .035, (WX0 + WX1) / 2, 9, .05, WX1 - WX0, asph); for (let z = WX0 + 2; z < WX1 - 2; z += 6) box(g, null, x, .065, z, .15, .01, 3, line, .05); box(g, null, x - 5.2, .085, (WX0 + WX1) / 2, 1.4, .16, WX1 - WX0, curb); box(g, null, x + 5.2, .085, (WX0 + WX1) / 2, 1.4, .16, WX1 - WX0, curb); }
  // cracks / craters on road
  for (let i = 0; i < 200; i++) { const onX = R() < .5; const x = onX ? pick(ROADS_X) + rr(-4, 4) : rr(WX0 + 10, WX1 - 10), z = onX ? rr(WX0 + 10, WX1 - 10) : pick(ROADS_Z) + rr(-4, 4); gquad(g, x, .07, z, rr(.1, .3), rr(1, 4), C('#141414'), 0, R() * 3); }
  // our yard: broken fence & house
  for (let x = -16; x <= 16; x += 2) for (const z of [-14, 16]) if (R() < .6 && !(z === 16 && Math.abs(x) < 3)) { M4.trs(TM, x, .6, z, rr(-.2, .2), 0, rr(-.3, .3), 1); box(g, TM, 0, 0, 0, 1.9, 1.2, .08, burnt(C('#8a7a5a'), .5)); }
  for (let z = -14; z <= 16; z += 2) for (const x of [-16, 16]) if (R() < .6) { M4.trs(TM, x, .6, z, 0, 0, rr(-.3, .3), 1); box(g, TM, 0, 0, 0, .08, 1.2, 1.9, burnt(C('#8a7a5a'), .5)); }
  buildHouse(g, true);
  // chests and cupboards inside our own (ruined) house
  for (const [x, z, k, rot] of [[6.6, 4.7, 'cab', Math.PI], [-6.6, 5.2, 'cab', Math.PI], [-3.2, -1, 'crate', 0], [-7.2, -4.6, 'crate', .3], [4.6, -.9, 'cab', Math.PI], [9.6, 3.8, 'crate', 0], [12.6, -2.2, 'crate', 1], [10.4, -3.6, 'locker', 0]]) LOOTS.push({ id: 'hl' + LOOTS.length, x, y: 0, z, kind: k, table: 'home', rot });
  // buildings
  const BL = [];
  for (let x = WX0 + 22; x <= WX1 - 22; x += 24) for (let z = WX0 + 22; z <= WX1 - 22; z += 24) {
    const jx = x + rr(-3, 3), jz = z + rr(-3, 3);
    if (onRoad(jx, jz, 9)) continue; if (nearLandmark(jx, jz, 10)) continue; if (Math.abs(jx) < 26 && jz > -24 && jz < 22) continue;
    const d0 = Math.hypot(jx, jz), outer = Math.max(Math.abs(jx - 40), Math.abs(jz - 40)) > 300;
    if (R() < (d0 < 60 ? .55 : outer ? .38 : .75)) { building(g, jx, jz, outer ? pick(['house', 'house', 'shop']) : d0 > 140 && R() < .5 ? 'apt' : pick(['house', 'house', 'shop', 'apt']), 0); BL.push([jx, jz]); }
    else {
      // empty lot: trees, scrap, loot
      if (R() < .7) TREES.push({ id: 'tr' + TREES.length, x: jx + rr(-4, 4), z: jz + rr(-4, 4), v: Math.floor(R() * 3), hp: 3 });
      if (R() < .6) SCRAPS.push({ id: 'sc' + SCRAPS.length, x: jx + rr(-5, 5), z: jz + rr(-5, 5), v: Math.floor(R() * 2), left: 3 });
      if (R() < .5) LOOTS.push({ id: 'lt' + LOOTS.length, x: jx + rr(-5, 5), y: 0, z: jz + rr(-5, 5), kind: pick(['crate', 'body', 'bag', 'cab']), table: 'street' });
    }
  }
  // loot near buildings (door-side cabinets/fridges)
  for (const [bx, bz] of BL) for (let q = 0; q < (R() < .4 ? 2 : 1); q++) if (R() < .7) LOOTS.push({ id: 'lt' + LOOTS.length, x: bx + rr(-4, 4), y: 0, z: bz + (R() < .5 ? -1 : 1) * rr(7.5, 9), kind: pick(['cab', 'fridge', 'crate', 'body']), table: 'home' });
  // yard trees near home
  for (const [x, z] of [[-12, -10], [12, 12], [-12, 12]]) TREES.push({ id: 'tr' + TREES.length, x, z, v: 2, hp: 3 });
  SCRAPS.push({ id: 'sc' + SCRAPS.length, x: -10, z: 9, v: 0, left: 4 }, { id: 'sc' + SCRAPS.length + 1, x: 18, z: -6, v: 1, left: 4 });
  // wreck cars
  const carCols = [C('#7a2a22'), C('#2a3f6a'), C('#bdbdb5'), C('#3a3a3a'), C('#6a6a2a'), C('#2a5a4a')];
  for (let i = 0; i < 110; i++) {
    const onX = R() < .5, x = onX ? pick(ROADS_X) + rr(-3, 3) : rr(WX0 + 20, WX1 - 20), z = onX ? rr(WX0 + 20, WX1 - 20) : pick(ROADS_Z) + rr(-3, 3);
    if (dist2(x, z, 6, 22) < 100 || nearLandmark(x, z, -8) && nearLandmark(x, z, -8).id === 'stad') continue;
    const rot = (onX ? 0 : Math.PI / 2) + rr(-.5, .5) + (R() < .5 ? Math.PI : 0), burn = R() < .55;
    car(g, x, z, rot, burn, pick(carCols));
    if (R() < .35) LOOTS.push({ id: 'lt' + LOOTS.length, x: x + Math.cos(rot) * 1.6, y: 0, z: z - Math.sin(rot) * 1.6, kind: 'trunk', table: 'car' });
    if (burn && R() < .25) { addLight(x, 1.8, z, [1.6, .7, .2], .5, 'out'); FIRES.push({ x, y: 1.4, z, zone: 'out' }); box(g, null, x, 1.5, z, 1.2, .3, 1.5, C('#ff6a1a'), 3); }
  }
  // street lamps / poles
  for (const z of ROADS_Z) for (let x = WX0 + 20; x < WX1 - 10; x += 30) { const xx = x + rr(-2, 2), zz = z + 6.3; if (nearLandmark(xx, zz, 0)) continue; M4.trs(TM, xx, 0, zz, rr(-.25, .25), 0, rr(-.25, .25), 1); cyl(g, TM, 0, 0, 0, .1, .07, 7, 6, C('#3a3d40')); box(g, TM, .6, 7, 0, 1.4, .1, .2, C('#3a3d40')); }
  // fire barrels
  for (let i = 0; i < 30; i++) { const x = rr(WX0 + 40, WX1 - 40), z = rr(WX0 + 40, WX1 - 40); if (blocked(x, z, 1)) continue; FIRES.push({ x, y: 1.1, z, zone: 'out', mesh: 1 }); addLight(x, 1.6, z, [1.5, .7, .25], .5, 'out'); colAdd(x - .3, z - .3, x + .3, z + .3, 1); }
  // ---- LANDMARKS ----
  // supermarket
  shell(g, 75, 45, 30, 20, 5, 'n', C('#b0aaa0'), true);
  box(g, null, 75, 5.6, 34.6, 16, 1.4, .3, C('#c43a2a'), .7);
  for (let i = 0; i < 4; i++) { const sx = 66 + i * 6; box(g, null, sx, .9, 47, 1, 1.8, 12, C('#6c7a80')); colAdd(sx - .5, 41, sx + .5, 53, 1.8); for (let k = 0; k < 3; k++) LOOTS.push({ id: 'lt' + LOOTS.length, x: sx + .9, y: 0, z: 43 + k * 4, kind: 'shelf', table: 'super' }); }
  box(g, null, 82, .5, 39, 6, 1, 1.2, C('#5a5a5a')); colAdd(79, 38.4, 85, 39.6, 1);
  // police
  shell(g, -80, -40, 20, 16, 4.5, 'e', C('#8a9298'), true);
  box(g, null, -69.8, 3.6, -40, .3, .5, 10, C('#2a4a9a'), .6);
  for (let i = 0; i < 5; i++) LOOTS.push({ id: 'lt' + LOOTS.length, x: -89, y: 0, z: -46 + i * 2.4, kind: 'locker', table: 'police', rot: Math.PI / 2 });
  car(g, -64, -30, .3, false, C('#e8e8e8')); box(g, null, -64, 1.55, -30, .9, .12, .3, C('#2a4aff'), 2);
  // hospital
  shell(g, 95, -40, 26, 18, 6, 'w', C('#d7d7cf'), true);
  box(g, null, 81.8, 6.6, -40, .3, 1.2, 1.2, C('#ff2a2a'), 1.4); box(g, null, 81.8, 6.6, -40, .32, .4, 3, C('#ff2a2a'), 1.4); box(g, null, 81.8, 6.6, -40, .32, 3, .4, C('#ff2a2a'), 1.4);
  for (let i = 0; i < 6; i++) { box(g, null, 90 + (i % 3) * 5, .4, -46 + Math.floor(i / 3) * 12, 2, .6, 1, C('#cfd6d6')); colAdd(89 + (i % 3) * 5, -46.5 + Math.floor(i / 3) * 12, 91 + (i % 3) * 5, -45.5 + Math.floor(i / 3) * 12, .7); }
  for (let i = 0; i < 5; i++) LOOTS.push({ id: 'lt' + LOOTS.length, x: 105 + rr(-1, 1), y: 0, z: -46 + i * 3, kind: 'cab', table: 'hosp', rot: -Math.PI / 2 });
  // gas station
  for (const [dx, dz] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) { cyl(g, null, -20 + dx, 0, 45 + dz, .25, .25, 4.5, 8, C('#cfcfc8')); colAdd(-20 + dx - .25, 45 + dz - .25, -20 + dx + .25, 45 + dz + .25, 4.5); }
  M4.trs(TM, -20, 4.8, 45, .05, 0, -.04, 1); box(g, TM, 0, 0, 0, 16, .5, 12, C('#c9c3b5')); box(g, TM, 0, -.1, 6.05, 16, .3, .1, C('#2a7a3a'), .4);
  for (const dx of [-3, 3]) { box(g, null, -20 + dx, .8, 45, .8, 1.6, .5, C('#8a2a2a')); colAdd(-20 + dx - .4, 44.75, -20 + dx + .4, 45.25, 1.6); }
  shell(g, -20, 58, 10, 7, 3.5, 'n', C('#bdb6a6'), true);
  for (let i = 0; i < 3; i++) LOOTS.push({ id: 'lt' + LOOTS.length, x: -23 + i * 3, y: 0, z: 60.5, kind: 'shelf', table: 'gas' });
  // metro entrance
  box(g, null, -85, 1.6, 47, 7, 3.2, .3, C('#7a7a72')); box(g, null, -88.4, 1.6, 50, .3, 3.2, 6, C('#7a7a72')); box(g, null, -81.6, 1.6, 50, .3, 3.2, 6, C('#7a7a72'));
  colAdd(-88.6, 46.8, -81.4, 47.2, 3.2); colAdd(-88.6, 47, -88.2, 53, 3.2); colAdd(-81.8, 47, -81.4, 53, 3.2);
  box(g, null, -85, 3.4, 50, 7.4, .2, 6.6, C('#55554f'));
  for (let i = 0; i < 6; i++) box(g, null, -85, -.1 - i * .25, 49 + i * .6, 6.4, .3, .6, C('#3a3a38'));
  box(g, null, -85, .02, 51, 6.4, .02, 3.5, C('#050505'));
  box(g, null, -85, 3.9, 46.8, 3, .8, .2, C('#d9c22a'), 1.2);
  addLight(-85, 2.8, 51, [.4, .9, .5], .2, 'out', { metro: 1 });
  // stadium
  const sx = 10, sz = -165;
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * TAU; if (Math.abs(a - Math.PI / 2) < .2) continue;
    const ex = Math.cos(a), ez = Math.sin(a);
    for (let t = 0; t < 4; t++) { const rx = 52 + t * 3, rz = 36 + t * 3; M4.trs(TM, sx + ex * rx, 0, sz + ez * rz, 0, -a + Math.PI / 2, 0, 1); box(g, TM, 0, 1 + t * 1.6, 0, 7.5, 2 + t * 3.2, 3, burnt(C('#9a9890'), .2 + R() * .3)); }
    const cx = sx + ex * 58, cz = sz + ez * 42; colAdd(cx - 4, cz - 4, cx + 4, cz + 4, 10);
  }
  box(g, null, sx, .03, sz, 90, .04, 60, C('#3d4a2e'));
  for (let x = -40; x <= 40; x += 20) box(g, null, sx + x, .06, sz, .2, .01, 58, C('#9a9a8a'));
  cyl(g, null, sx, .02, sz, 9, 9, .06, 24, C('#2a2a2a'), 0, true);
  box(g, null, sx - 2, .1, sz, .8, .02, 6, C('#eeeeee'), 1.5); box(g, null, sx + 2, .1, sz, .8, .02, 6, C('#eeeeee'), 1.5); box(g, null, sx, .1, sz, 4, .02, .8, C('#eeeeee'), 1.5);
  for (const [dx, dz] of [[-45, -32], [45, -32], [-45, 32], [45, 32]]) { cyl(g, null, sx + dx, 0, sz + dz, .5, .4, 26, 6, C('#5a5a5a')); box(g, null, sx + dx, 26, sz + dz, 4, 2, .6, C('#ffffff'), R() < .5 ? 1 : 0); }
  addLight(sx, 6, sz, [.4, .5, .6], 0, 'out', { stad: 1 });
  // reactor
  const rx = 200, rz = 60;
  cyl(g, null, rx + 25, 0, rz + 25, 18, 11, 30, 20, C('#8d8a82'), 0, false);
  for (let i = 0; i < 12; i++) { const a = R() * TAU; M4.trs(TM, rx + 25 + Math.cos(a) * 11, 30 + rr(-3, 1), rz + 25 + Math.sin(a) * 11, rr(-.4, .4), a, rr(-.4, .4), 1); box(g, TM, 0, 0, 0, rr(3, 6), rr(1, 4), 1, C('#7a776f')); }
  colAdd(rx + 10, rz + 10, rx + 40, rz + 40, 30);
  box(g, null, rx - 20, 6, rz + 30, 20, 12, 16, burnt(C('#9a9a92'), .5)); colAdd(rx - 30, rz + 22, rx - 10, rz + 38, 12);
  for (let i = 0; i < 60; i++) { const a = R() * TAU, r = rr(24, 34); M4.trs(TM, rx + Math.cos(a) * r, rr(0, 1.5), rz + Math.sin(a) * r, rr(-.6, .6), R() * 3, rr(-.6, .6), 1); box(g, TM, 0, 0, 0, rr(1, 4), rr(.5, 2.5), rr(1, 3), pick([C('#3a3833'), C('#4a463e'), C('#2a2824')])); }
  cyl(g, null, rx, .01, rz, 24, 24, .03, 28, C('#1c1e18'), 0, true);
  for (let i = 0; i < 9; i++) { const a = R() * TAU, r = rr(4, 20); cyl(g, null, rx + Math.cos(a) * r, .05, rz + Math.sin(a) * r, rr(1.5, 3.5), rr(1.5, 3.5), .02, 12, C('#5aff3a'), 2.5, true); }
  addLight(rx, 2, rz, [.4, 1.4, .3], .3, 'out'); addLight(rx + 10, 2, rz - 8, [.3, 1.2, .3], .3, 'out');
  RAD.push({ x: rx, z: rz, r: 48, k: 5 });
  for (let i = 0; i < 10; i++) { const x = rr(WX0 + 50, WX1 - 50), z = rr(WX0 + 50, WX1 - 50); if (nearLandmark(x, z, 5) || onRoad(x, z, 0)) continue; RAD.push({ x, z, r: 10, k: 1.6 }); for (let k = 0; k < 3; k++) cyl(g, null, x + rr(-4, 4), .05, z + rr(-4, 4), rr(.8, 2), rr(.8, 2), .02, 10, C('#6aff3a'), 2, true); addLight(x, 1, z, [.2, .8, .2], .3, 'out'); }
  // NOTES
  LOOTS.push({ id: 'note1', x: -85, y: 0, z: -44, kind: 'note', table: 'note', note: 1 });
  LOOTS.push({ id: 'note2', x: 102, y: 0, z: -33, kind: 'note', table: 'note', note: 2 });
  // map boundary
  NOBOT = false;
  NOBOT = true; buildOutskirts(g); NOBOT = false;
  colAdd(WX0 - 2, WX0 - 2, WX0 + 2, WX1 + 2, 20); colAdd(WX1 - 2, WX0 - 2, WX1 + 2, WX1 + 2, 20); colAdd(WX0 - 2, WX0 - 2, WX1 + 2, WX0 + 2, 20); colAdd(WX0 - 2, WX1 - 2, WX1 + 2, WX1 + 2, 20);
  R = mulberry(Date.now() & 0xffff);
}

// ---- 3_actors.js
/* ================= SKINNED CHARACTERS (glTF + skeletal animation) ================= */
const MODELS = {};
async function loadModels(prog) {
  const L = new GLTFLoader(), done = {};
  const load1 = (u, k) => new Promise((res, rej) => L.load(u, res, ev => { done[k] = ev.total ? ev.loaded / ev.total : .5; prog && prog((done.s || 0) * .4 + (done.m || 0) * .6); }, rej));
  const load = (u, k) => load1(u, k).catch(() => load1(u.replace('.glb', '.gltf.json'), k));
  const [S, M] = await Promise.all([load('assets/Soldier.glb', 's'), load('assets/Michelle.glb', 'm')]);
  const restOf = gl => { const m = {}; gl.scene.traverse(o => { if (o.isBone) m[o.name] = o.quaternion.clone(); }); return m; };
  const RS = restOf(S), RM = restOf(M);
  const get = n => S.animations.find(a => a.name === n);
  const clean = c => new THREE.AnimationClip(c.name, c.duration, c.tracks.filter(t => t.name.endsWith('.quaternion') || t.name === 'mixamorigHips.position'));
  const retarget = c => {
    const tracks = [], q = new THREE.Quaternion();
    for (const t of c.tracks) {
      const [bone, prop] = t.name.split('.'); if (prop !== 'quaternion' || !RS[bone] || !RM[bone]) continue;
      const inv = RS[bone].clone().invert(), dr = RM[bone], v = t.values.slice();
      for (let i = 0; i < v.length; i += 4) { q.set(v[i], v[i + 1], v[i + 2], v[i + 3]).premultiply(inv).premultiply(dr); v[i] = q.x; v[i + 1] = q.y; v[i + 2] = q.z; v[i + 3] = q.w; }
      tracks.push(new THREE.QuaternionKeyframeTrack(t.name, t.times, v));
    }
    return new THREE.AnimationClip(c.name, c.duration, tracks);
  };
  const prep = (scene) => { scene.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); } }); };
  prep(S.scene); prep(M.scene);
  MODELS.soldier = { scene: S.scene, yawFix: 0, clips: { idle: clean(get('Idle')), walk: clean(get('Walk')), run: clean(get('Run')) }, walkSpd: 1.45, runSpd: 4.4 };
  MODELS.michelle = { scene: M.scene, yawFix: Math.PI, clips: { idle: retarget(get('Idle')), walk: retarget(get('Walk')), run: retarget(get('Run')) }, walkSpd: 1.35, runSpd: 4.2 };
  // extra bodies (optional: the game still runs if they fail to load)
  try {
    const X = await load('assets/Xbot.glb', 'x'); prep(X.scene);
    const RX = restOf(X); const retX = c => { const tracks = [], q = new THREE.Quaternion(); for (const t of c.tracks) { const [bone, prop] = t.name.split('.'); if (prop !== 'quaternion' || !RS[bone] || !RX[bone]) continue; const inv = RS[bone].clone().invert(), dr = RX[bone], v = t.values.slice(); for (let i = 0; i < v.length; i += 4) { q.set(v[i], v[i + 1], v[i + 2], v[i + 3]).premultiply(inv).premultiply(dr); v[i] = q.x; v[i + 1] = q.y; v[i + 2] = q.z; v[i + 3] = q.w; } tracks.push(new THREE.QuaternionKeyframeTrack(t.name, t.times, v)); } return new THREE.AnimationClip(c.name, c.duration, tracks); };
    MODELS.xbot = { scene: X.scene, yawFix: Math.PI, clips: { idle: retX(get('Idle')), walk: retX(get('Walk')), run: retX(get('Run')) }, walkSpd: 1.4, runSpd: 4.3 };
  } catch (e) { MODELS.xbot = MODELS.soldier; }
  // normal people (real faces, skin, clothes): a man and a woman with the same skeleton
  const rpm = async (url, key, walkSpd) => {
    const H = await load(url, key); prep(H.scene);
    H.scene.traverse(o => { if (o.isMesh) { if (/Glasses/.test(o.name)) o.visible = false; if (o.geometry.morphAttributes) { o.geometry.morphAttributes = {}; o.morphTargetInfluences = undefined; o.morphTargetDictionary = undefined; } } });
    // retarget through world space. The human stands in an A-pose and faces the other way, so first
    // bend a copy of it into the soldier's T-pose (same bone directions), then copy each bone's world swing.
    const Rpi = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    const SB = {}; S.scene.traverse(o => { if (o.isBone) SB[o.name] = o; }); S.scene.updateMatrixWorld(true);
    const TP = SkeletonUtils.clone(H.scene), TB = {}; TP.traverse(o => { if (o.isBone) TB[o.name] = o; });
    const pa = new THREE.Vector3(), pb = new THREE.Vector3(), da = new THREE.Vector3(), db = new THREE.Vector3(), qs = new THREE.Quaternion();
    TP.traverse(o => {
      if (!o.isBone || o.name === 'Hips') return; const sb = SB['mixamorig' + o.name]; if (!sb) return;
      const kid = o.children.find(k => k.isBone && SB['mixamorig' + k.name]); if (!kid) return; const skid = SB['mixamorig' + kid.name];
      sb.getWorldPosition(pa); skid.getWorldPosition(pb); da.subVectors(pb, pa); if (da.lengthSq() < 1e-10) return; da.normalize().applyQuaternion(Rpi);
      TP.updateMatrixWorld(true); o.getWorldPosition(pa); kid.getWorldPosition(pb); db.subVectors(pb, pa); if (db.lengthSq() < 1e-10) return; db.normalize();
      qs.setFromUnitVectors(db, da); worldRot(o, qs);
    });
    TP.updateMatrixWorld(true);
    const WS = {}, WH = {}, RHT = {};
    for (const k in SB) WS[k] = SB[k].parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(Rpi);
    for (const k in TB) { WH[k] = TB[k].parent.getWorldQuaternion(new THREE.Quaternion()); RHT[k] = TB[k].quaternion.clone(); }
    const retH = c => { const tracks = [], q = new THREE.Quaternion(); for (const t of c.tracks) { const [bone, prop] = t.name.split('.'), hb = bone.replace('mixamorig', ''); if (prop !== 'quaternion' || !RS[bone] || !RHT[hb] || !WS[bone] || !WH[hb]) continue;
      // q_t = A * q_s * Rs^-1 * A^-1 * Rt, A = Wt(parent)^-1 * Ws(parent): same world-space swing as the source
      const A = WH[hb].clone().invert().multiply(WS[bone]), pre = A, post = RS[bone].clone().invert().multiply(A.clone().invert()).multiply(RHT[hb]), v = t.values.slice();
      for (let i = 0; i < v.length; i += 4) { q.set(v[i], v[i + 1], v[i + 2], v[i + 3]).premultiply(pre).multiply(post); v[i] = q.x; v[i + 1] = q.y; v[i + 2] = q.z; v[i + 3] = q.w; } tracks.push(new THREE.QuaternionKeyframeTrack(hb + '.quaternion', t.times, v)); } return new THREE.AnimationClip(c.name, c.duration, tracks); };
    return { scene: H.scene, yawFix: Math.PI, clips: { idle: retH(get('Idle')), walk: retH(get('Walk')), run: retH(get('Run')) }, walkSpd, runSpd: walkSpd * 3.05, human: 1 };
  };
  try { MODELS.human = await rpm('assets/Human.glb', 'h', 1.4); } catch (e) { console.warn('human model', e); MODELS.human = null; }
  try { MODELS.woman = await rpm('assets/Woman.glb', 'w', 1.35); } catch (e) { console.warn('woman model', e); MODELS.woman = null; }
  try {
    const F = await load('assets/Fox.glb', 'f'); const bb = new THREE.Box3().setFromObject(F.scene), h = bb.max.y - bb.min.y || 1;
    F.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.material = o.material.clone(); o.material.color.setHex(0x3a2a22); } });
    MODELS.dog = { scene: F.scene, k: .62 / h, clips: { idle: F.animations.find(a => /survey/i.test(a.name)), walk: F.animations.find(a => /walk/i.test(a.name)), run: F.animations.find(a => /run/i.test(a.name)) } };
  } catch (e) { MODELS.dog = null; }
}

// descriptors (kept small so the network layer can reference them by index)
const RIG = {};
function buildRigs() {
  const HM = MODELS.human ? 'human' : 'soldier', WM = MODELS.woman ? 'woman' : 'michelle';
  RIG.friends = [
    { name: 'Kerem', model: HM, cloth: 0xffffff }, { name: 'Selin', model: WM, cloth: 0xb04a4a },
    { name: 'Burak', model: HM, cloth: 0x8d9a74 }, { name: 'Deniz', model: WM, cloth: 0x4a6a9a }, { name: 'Mert', model: HM, cloth: 0x7c7c88 }];
  RIG.players = [{ model: HM, cloth: 0xd8c08a }, { model: WM, cloth: 0xc06060 }, { model: HM, cloth: 0x7aa8b8 }, { model: WM, cloth: 0x60a070 }, { model: HM, cloth: 0xc08a7a }, { model: HM, cloth: 0x9a9ae8 }, { model: WM, cloth: 0xa070c0 }, { model: HM, cloth: 0x6a6a6a }, { model: WM, cloth: 0x50a0a0 }, { model: HM, cloth: 0xc0a050 }];
  RIG.soldier = { name: 'Asker', model: HM, cloth: 0x5a6848, gun: 'rifle' };
  RIG.trader = { model: HM, cloth: 0xa07a56 }; RIG.doctor = { model: WM, cloth: 0xe8e8e8 };
  RIG.man = { model: HM }; RIG.woman = { model: WM };
  if (MODELS.human) { RIG.stalkerH = { model: 'human', mut: 'stalker' }; RIG.crawlerH = { model: 'human', mut: 'crawler' }; RIG.screamerH = { model: 'human', mut: 'screamer' }; RIG.jumperH = { model: 'human', mut: 'jumper' }; }
  if (MODELS.woman) { RIG.crawlerW = { model: 'woman', mut: 'crawler' }; RIG.stalkerW = { model: 'woman', mut: 'stalker' }; RIG.jumperW = { model: 'woman', mut: 'jumper' }; RIG.helperW = { model: 'woman', mut: 'stalker', scale: 1.02 }; }
  // light versions for the weakest setting: one low-poly body (2 draw calls) for every zombie
  RIG.jumper = { model: 'soldier', mut: 'jumper' }; RIG.crawlerS = { model: 'soldier', mut: 'crawler' }; RIG.helperS = { model: 'soldier', mut: 'stalker' }; RIG.jumperS = RIG.jumper;
  RIG.stalker = { model: 'soldier', mut: 'stalker' }; RIG.crawler = { model: 'michelle', mut: 'crawler' };
  RIG.screamer = { model: 'soldier', mut: 'screamer' }; RIG.brute = { model: 'soldier', mut: 'brute', scale: 2.3 }; RIG.butcher = { model: 'soldier', mut: 'brute', scale: 1.45, butcher: 1 }; RIG.pz = { model: 'soldier', mut: 'stalker', scale: 1.02 }; RIG.pzT = { model: 'soldier', mut: 'brute', scale: 1.5 }; RIG.stalkerX = { model: 'xbot', mut: 'stalker' }; RIG.crawlerX = { model: 'xbot', mut: 'crawler' }; RIG.helper = { model: 'michelle', mut: 'stalker', scale: 1.04 }; RIG.child = { model: 'michelle', tint: 0xffe0d0, scale: .66 }; RIG.boss = { model: 'soldier', mut: 'boss', scale: 3.4 };
}

/* ---------- mutant skin shader ---------- */
const MUT_GLSL = `
float mh3(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
float mnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
float a=mix(mix(mh3(i),mh3(i+vec3(1,0,0)),f.x),mix(mh3(i+vec3(0,1,0)),mh3(i+vec3(1,1,0)),f.x),f.y);
float b=mix(mix(mh3(i+vec3(0,0,1)),mh3(i+vec3(1,0,1)),f.x),mix(mh3(i+vec3(0,1,1)),mh3(i+vec3(1,1,1)),f.x),f.y);return mix(a,b,f.z);}`;
function mutantMat(src, kind, ns) {
  const m = src.clone();
  m.userData.blood = { value: .15 };
  const tone = kind === 'boss' ? [.46, .43, .38] : kind === 'brute' ? [.55, .49, .44] : kind === 'crawler' ? [.62, .6, .55] : [.66, .63, .58];
  m.onBeforeCompile = sh => {
    sh.uniforms.uBlood = m.userData.blood; sh.uniforms.uNS = { value: ns }; sh.uniforms.uTone = { value: new THREE.Vector3(...tone) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP;\nuniform float uBlood;\nuniform float uNS;\nuniform vec3 uTone;\n' + MUT_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 mp = vBP * uNS;
        float n1 = mnoise(mp * 3.0), n2 = mnoise(mp * 11.0 + 3.1), n3 = mnoise(mp * 1.7 + 7.0), n4 = mnoise(mp * 5.3 + 11.0);
        float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
        vec3 skin = mix(uTone, uTone * vec3(.85, .95, .82), n1) * (.45 + lum * 1.1);
        float vein = 1.0 - smoothstep(.0, .05, abs(n2 - .5));
        skin = mix(skin, vec3(.25, .09, .14), vein * .6);
        skin = mix(skin, vec3(.2, .15, .1), smoothstep(.56, .78, n3) * .55);
        float bl = smoothstep(.66 - uBlood * .45, .74 - uBlood * .45, n4);
        skin = mix(skin, vec3(.22, .01, .01), bl * .95);
        diffuseColor.rgb = skin;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor, .45, 1.0), .18, bl);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = 0.0;');
  };
  m.customProgramCacheKey = () => 'mut' + m.type;
  return m;
}

/* ---------- bone helpers ---------- */
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vc = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function worldRot(bone, qw) { bone.parent.getWorldQuaternion(_q2); _q3.copy(_q2).invert().multiply(qw).multiply(_q2); bone.quaternion.premultiply(_q3); bone.updateMatrixWorld(true); }
function rotBone(bone, axis, ang) { if (!bone || !ang) return; _q1.setFromAxisAngle(axis, ang); worldRot(bone, _q1); }
function pointBone(bone, child, dir, w) {
  if (!bone || !child || w <= 0) return;
  bone.getWorldPosition(_va); child.getWorldPosition(_vb); _vb.sub(_va); const l = _vb.length(); if (l < 1e-5) return; _vb.divideScalar(l);
  _q1.setFromUnitVectors(_vb, dir); if (w < 1) _q1.slerp(_qi.identity(), 1 - w); worldRot(bone, _q1);
}

class Char {
  constructor(desc) {
    const M = MODELS[desc.model];
    this.desc = desc; this.mut = desc.mut || null;
    this.root = new THREE.Group(); this.root.rotation.order = 'YXZ';
    this.model = SkeletonUtils.clone(M.scene); this.model.rotation.y = M.yawFix;
    this.root.add(this.model); this.sc = desc.scale || 1; this.root.scale.setScalar(this.sc);
    this.mats = []; this.B = {};
    this.model.traverse(o => {
      if (o.isBone) this.B[o.name.replace('mixamorig', '')] = o;
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        const mn = (o.material && o.material.name) || '';
        if (M.human) {
          if (/Headwear/.test(mn) && !desc.hat && (!desc.mut || Math.random() < .55)) o.visible = false;
          if (/Teeth/.test(mn)) o.visible = false; // never seen, costs a draw call per person
          if (/Eye/.test(mn)) { o.material = this.mut ? new THREE.MeshStandardMaterial({ color: 0xd8dcd6, roughness: .15, emissive: 0x30352f }) : o.material.clone(); }
          else if (this.mut && /Skin|Body/.test(mn)) { const bb = o.geometry.boundingBox, h = bb ? bb.max.y - bb.min.y : 1.8; o.material = mutantMat(o.material, this.mut, 1.8 / Math.max(.5, h)); this.mats.push(o.material); }
          else if (this.mut) { o.material = o.material.clone(); o.material.color.multiplyScalar(/Teeth/.test(mn) ? .55 : .42); o.material.color.r *= 1.15; o.material.roughness = 1; }
          else { o.material = o.material.clone(); if (desc.cloth != null && /Outfit_Top|Outfit_Bottom/.test(mn)) o.material.color.setHex(desc.cloth); }
        } else if (this.mut) {
          if (/visor/i.test(o.name)) { o.material = new THREE.MeshStandardMaterial({ color: 0x0b0a0a, roughness: .25, metalness: .4 }); }
          else { const bb = o.geometry.boundingBox, h = bb ? bb.max.y - bb.min.y : 1.8; o.material = mutantMat(o.material, this.mut, 1.8 / Math.max(.5, h)); this.mats.push(o.material); }
        } else { o.material = o.material.clone(); if (desc.tint != null) o.material.color.setHex(desc.tint); }
      }
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    this.A = {}; for (const k of ['idle', 'walk', 'run']) { const a = this.mixer.clipAction(M.clips[k]); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); a.time = Math.random() * M.clips[k].duration; this.A[k] = a; }
    this.walkSpd = M.walkSpd; this.runSpd = M.runSpd;
    const B = this.B;
    if (this.mut === 'stalker') { for (const s of ['Left', 'Right']) { B[s + 'Arm'].scale.y = 1.2; B[s + 'ForeArm'].scale.y = 1.15; } B.Neck.scale.y = 1.4; B.Spine2.scale.x = .88; }
    if (this.mut === 'jumper') { for (const s of ['Left', 'Right']) { B[s + 'Arm'].scale.y = 1.18; B[s + 'ForeArm'].scale.y = 1.22; B[s + 'UpLeg'].scale.y = 1.08; B[s + 'Leg'].scale.y = 1.12; } B.Neck.scale.y = 1.5; B.Spine2.scale.x = .85; B.Head.scale.set(.92, 1.05, .95); }
    if (this.mut === 'crawler') { for (const s of ['Left', 'Right']) { B[s + 'Arm'].scale.y = 1.25; B[s + 'ForeArm'].scale.y = 1.2; } B.Neck.scale.y = 1.3; }
    if (this.mut === 'screamer') { B.Head.scale.setScalar(1.3); B.Spine1.scale.set(1.25, 1, 1.25); }
    if (this.mut === 'brute') { B.Spine2.scale.set(1.3, 1.05, 1.35); for (const s of ['Left', 'Right']) { B[s + 'Arm'].scale.set(1.3, 1.1, 1.3); B[s + 'ForeArm'].scale.set(1.2, 1.15, 1.2); } B.Head.scale.setScalar(.8); }
    if (desc.butcher) { B.Spine.scale.set(1.35, 1, 1.5); B.Spine1.scale.set(1.15, 1, 1.25); B.Head.scale.setScalar(1.12); const cl = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x8a8580, metalness: .8, roughness: .35 }); const blade = new THREE.Mesh(new THREE.BoxGeometry(2, 24, 14), mat); blade.position.set(0, 18, 4); const hdl = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 12, 8), new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: .9 })); hdl.position.set(0, 4, 0); cl.add(blade, hdl); B.RightHand.add(cl); }
    if (this.mut === 'boss') {
      B.Spine.scale.y = 1.15; B.Head.scale.setScalar(.85); for (const s of ['Left', 'Right']) { B[s + 'Arm'].scale.set(1.15, 1.3, 1.15); B[s + 'ForeArm'].scale.y = 1.25; }
      this.sacs = [];
      const sacMat = new THREE.MeshStandardMaterial({ color: 0x5aff3a, emissive: 0x3aff1a, emissiveIntensity: 2.4, roughness: .3 });
      for (const [x, y, z] of [[0, 18, 14], [-13, 12, -16], [13, 12, -16]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), sacMat.clone()); s.position.set(x, y, z); B.Spine2.add(s); this.sacs.push(s); }
    }
    this.gun = null; this.t = Math.random() * 100; this.deadT = -1; this.lastUse = 0;
    scene.add(this.root);
  }
  setGun(kind) {
    if (this.gunKind === kind) return; this.gunKind = kind;
    if (this.gun) { this.root.parent.remove(this.gun); this.gun = null; }
    if (kind && GUN3[kind]) { this.gun = new THREE.Mesh(GUN3[kind], MATS.gunMetal); this.gun.castShadow = true; scene.add(this.gun); }
  }
  dispose() { scene.remove(this.root); if (this.gun) scene.remove(this.gun); for (const m of this.mats) m.dispose(); }
  // s: {x,z,yaw,spd,crouch,aim,pitch,atk,dead,stun,blood,twitch}
  update(dt, s) {
    this.t += dt; const r = this.root, B = this.B, sc = this.sc;
    r.visible = true; this.lastUse = T;
    r.position.set(s.x, s.y || 0, s.z); r.rotation.set(0, s.yaw, 0);
    if (s.dead != null && s.dead >= 0 && RAGDOLL_ON()) { if (this.gun) this.gun.visible = false; this.ragdoll(dt, s); return; }
    if (s.dead != null && s.dead >= 0) {
      if (this.deadT < 0) { this.deadT = 0; this.fallDir = Math.random() < .55 ? 1 : -1; this.fallSide = (Math.random() - .5) * .6; }
      this.deadT += dt; const k = smooth(0, .7, this.deadT);
      if (this.deadT < .8) this.mixer.update(dt * .5);
      r.rotation.x = this.fallDir * 1.48 * k; r.rotation.z = this.fallSide * k; r.position.y = (s.y || 0) + .14 * sc * k;
      if (this.gun) this.gun.visible = false;
      return;
    }
    this.deadT = -1; if (this.rd) this.ragdollReset();
    // far away: animate a few times a second instead of every frame (big saving on weak phones)
    if (s.lod) { this.lodA = (this.lodA || 0) + dt; if (this.lodA < s.lod) { r.updateMatrixWorld(); return; } dt = this.lodA; this.lodA = 0; }
    // locomotion weights
    const sp = (s.spd || 0) / sc, wRun = smooth(2.6, 4.2, sp), wWalk = smooth(.15, 1.2, sp) * (1 - wRun), wIdle = Math.max(0, 1 - wRun - wWalk);
    const slow = this.mut === 'brute' || this.mut === 'boss' ? .75 : 1;
    this.A.idle.setEffectiveWeight(wIdle); this.A.walk.setEffectiveWeight(wWalk); this.A.run.setEffectiveWeight(wRun);
    this.A.walk.timeScale = clamp(sp / this.walkSpd, .5, 1.8) * slow; this.A.run.timeScale = clamp(sp / this.runSpd, .7, 1.5) * slow;
    this.A.idle.timeScale = this.mut ? 1.6 : 1;
    this.mixer.update(dt);
    this.model.position.y = 0;
    r.updateMatrixWorld(true);
    const yaw = s.yaw, right = _vc.set(Math.cos(yaw), 0, -Math.sin(yaw)).clone(), fwd = V3(-Math.sin(yaw), 0, -Math.cos(yaw)), up = V3(0, 1, 0);
    const t = this.t;
    if (this.mut === 'crawler') this.poseCrawl(s, right, fwd, up);
    else if (this.mut && this.mut !== 'jumper') {
      const hunch = this.mut === 'stalker' ? .55 : this.mut === 'boss' ? .4 : this.mut === 'brute' ? .35 : .3;
      rotBone(B.Spine, right, -hunch * .5); rotBone(B.Spine1, right, -hunch * .4); rotBone(B.Spine2, right, -hunch * .3); rotBone(B.Neck, right, hunch * .7);
      const reach = s.atk != null ? 0 : (s.spd > 2 ? .55 : .2);
      if (reach > 0) for (const sd of ['Left', 'Right']) { const d = fwd.clone().multiplyScalar(1).add(up.clone().multiplyScalar(-.25 + Math.sin(t * 7 + (sd === 'Left' ? 0 : 2)) * .1)).normalize(); pointBone(B[sd + 'Arm'], B[sd + 'ForeArm'], d, reach); }
    }
    if (s.atk != null) { // monster attack: raise and slash
      const a = s.atk; const d = fwd.clone().multiplyScalar(.7).add(up.clone().multiplyScalar(1.3 - a * 2.4)).normalize();
      for (const sd of ['Left', 'Right']) { pointBone(B[sd + 'Arm'], B[sd + 'ForeArm'], d, .95); pointBone(B[sd + 'ForeArm'], B[sd + 'Hand'], d, .8); }
      rotBone(B.Spine1, right, -(1 - a) * .3);
    }
    if (s.crouch && !this.mut) {
      this.model.position.y = -.33 / 1;
      const dThigh = fwd.clone().multiplyScalar(.85).add(up.clone().multiplyScalar(-.55)).normalize(), dShin = fwd.clone().multiplyScalar(-.35).add(up.clone().multiplyScalar(-.94)).normalize();
      for (const sd of ['Left', 'Right']) { pointBone(B[sd + 'UpLeg'], B[sd + 'Leg'], dThigh, .8); pointBone(B[sd + 'Leg'], B[sd + 'Foot'], dShin, .8); }
      rotBone(B.Spine, right, -.25);
    }
    if (s.aim) {
      const p = s.pitch || 0, aim = fwd.clone().multiplyScalar(Math.cos(p)).add(up.clone().multiplyScalar(Math.sin(p))).normalize();
      const rd = aim.clone().add(right.clone().multiplyScalar(.12)).add(up.clone().multiplyScalar(-.18)).normalize(), ld = aim.clone().add(right.clone().multiplyScalar(.55)).add(up.clone().multiplyScalar(-.25)).normalize();
      pointBone(B.RightArm, B.RightForeArm, rd, .9); pointBone(B.RightForeArm, B.RightHand, aim, .9);
      pointBone(B.LeftArm, B.LeftForeArm, ld, .85); pointBone(B.LeftForeArm, B.LeftHand, aim.clone().add(right.clone().multiplyScalar(.4)).normalize(), .85);
    }
    if (!this.mut && s.pitch) { rotBone(B.Spine2, right, s.pitch * .35); rotBone(B.Neck, right, s.pitch * .45); }
    if (s.stun > 0) rotBone(B.Spine1, right, s.stun * 2.2);
    if (s.limp) { rotBone(B.Hips, fwd, Math.sin(t * 5) * .12); rotBone(B.LeftUpLeg, right, -.25 + Math.sin(t * 5) * .2); }
    if (s.hit && s.hit.t > T - .25) { const k = 1 - (T - s.hit.t) / .25, b = B[s.hit.bone]; if (b) rotBone(b, right, -k * .7); }
    if (this.mut && B.Head) { // twitchy head
      const tw = Math.sin(t * 13.1) * Math.sin(t * 3.7) * .18 + (Math.sin(t * 1.3) > .96 ? .5 : 0);
      rotBone(B.Head, fwd, tw); rotBone(B.Head, up, Math.sin(t * 2.3) * (s.sniff ? .7 : .15));
      if (s.sniff) rotBone(B.Neck, right, -.35);
    }
    if (this.mats.length && s.blood != null) for (const m of this.mats) m.userData.blood.value = s.blood;
    if (this.mut === 'jumper' && !s.pose && s.dead == null) poseJumper(this, s, right, fwd, up);
    if (s.pose) s.pose(this, s, right, fwd, up);
    if (this.sacs && s.sacs) this.sacs.forEach((o, i) => { o.visible = s.sacs[i] > 0; o.scale.setScalar(1 + Math.sin(t * 6 + i) * .12); o.material.emissiveIntensity = 1.8 + Math.sin(t * 5 + i) * .8; });
    if (this.gun) {
      const show = !!s.aim; this.gun.visible = show;
      if (show) { B.RightHand.getWorldPosition(_va); this.gun.position.copy(_va); this.gun.rotation.set(s.pitch || 0, s.yaw, 0, 'YXZ'); }
    }
  }
  poseCrawl(s, right, fwd, up) {
    // hunched, almost on all fours: deep forward bend, arms clawing the ground
    const B = this.B, t = this.t, ph = (s.ph || t * 2), mv = clamp((s.spd || 0) / 3, .2, 1);
    this.model.position.y = -.32;
    rotBone(B.Spine, right, -.75); rotBone(B.Spine1, right, -.45); rotBone(B.Spine2, right, -.25);
    rotBone(B.Neck, right, .9); rotBone(B.Head, right, .45);
    for (const [sd, o] of [['Left', 0], ['Right', Math.PI]]) {
      const c = Math.sin(ph * 1.3 + o) * .5 * mv;
      pointBone(B[sd + 'Arm'], B[sd + 'ForeArm'], up.clone().multiplyScalar(-.8).add(fwd.clone().multiplyScalar(.45 + c)).add(right.clone().multiplyScalar(sd === 'Left' ? -.3 : .3)).normalize(), .95);
      pointBone(B[sd + 'ForeArm'], B[sd + 'Hand'], up.clone().multiplyScalar(-.9).add(fwd.clone().multiplyScalar(.35 + c * .4)).normalize(), .9);
      pointBone(B[sd + 'UpLeg'], B[sd + 'Leg'], up.clone().multiplyScalar(-.55).add(fwd.clone().multiplyScalar(.75 - c * .6)).add(right.clone().multiplyScalar(sd === 'Left' ? -.2 : .2)).normalize(), .85);
      pointBone(B[sd + 'Leg'], B[sd + 'Foot'], up.clone().multiplyScalar(-.85).add(fwd.clone().multiplyScalar(-.5)).normalize(), .85);
    }
  }
  bonePos(name, out) { const b = this.B[name]; return b ? b.getWorldPosition(out || new THREE.Vector3()) : null; }
}
const CHARS = new Map();
function charFor(ent, desc) { let c = ent._ch; if (!c || c.desc !== desc) { if (c) c.dispose(); c = new Char(desc); ent._ch = c; CHARS.set(ent, c); } return c; }
function sweepChars() { for (const [e, c] of CHARS) { if (c.lastUse !== T) { c.root.visible = false; if (c.gun) c.gun.visible = false; if (T - c.lastUse > 20) { c.dispose(); CHARS.delete(e); e._ch = null; } } } }

/* ================= GUN MESHES (3rd person, built from primitives) ================= */
const GUN3 = {};
function mergeGeos(list) {
  // list of [geometry, matrix]; merge into one non-indexed geometry with normals
  let n = 0; const parts = list.map(([g, m]) => { const q = g.index ? g.toNonIndexed() : g; q.applyMatrix4(m); n += q.attributes.position.count; return q; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  parts.forEach((q, i) => { pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3); const c = list[i][2] || [1, 1, 1]; for (let k = 0; k < q.attributes.position.count; k++) col.set(c, (o + k) * 3); o += q.attributes.position.count; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere(); return g;
}
const MX = (x, y, z, rx, ry, rz, sx, sy, sz) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), V3(sx || 1, sy || 1, sz || 1));
function buildGuns() {
  const BX = (w, h, d) => new THREE.BoxGeometry(w, h, d), CY = (r, l, s) => new THREE.CylinderGeometry(r, r, l, s || 10).rotateX(Math.PI / 2);
  const dk = [.08, .08, .085], wd = [.32, .17, .08];
  GUN3.pistol = mergeGeos([[BX(.03, .035, .18), MX(0, .02, -.06), dk], [BX(.028, .1, .04), MX(0, -.03, .01, .25), dk]]);
  GUN3.rifle = mergeGeos([[BX(.045, .07, .32), MX(0, 0, -.12), dk], [CY(.011, .4), MX(0, .015, -.45), dk], [BX(.05, .055, .2), MX(0, 0, -.32), wd], [BX(.035, .14, .05), MX(0, -.09, -.1, -.3), [.35, .16, .06]], [BX(.04, .08, .25), MX(0, -.02, .14), wd]]);
  GUN3.shotgun = mergeGeos([[BX(.05, .065, .22), MX(0, 0, -.08), dk], [CY(.012, .6), MX(0, .015, -.45), dk], [CY(.022, .18), MX(0, -.015, -.38), wd], [BX(.045, .09, .3), MX(0, -.03, .16), wd]]);
  GUN3.spear = mergeGeos([[CY(.014, 1.6), MX(0, 0, -.3), wd], [BX(.03, .03, .14), MX(0, 0, -1.15), [.4, .38, .35]]]);
  GUN3.bow = mergeGeos([[BX(.02, .9, .03), MX(0, 0, 0), wd]]);
  GUN3.axe = mergeGeos([[CY(.016, .7), MX(0, 0, -.2), wd], [BX(.02, .14, .1), MX(0, .04, -.55), [.6, .62, .64]]]);
}

// ---- 3b_vm.js
/* ================= FIRST-PERSON VIEWMODEL ================= */
const VMW = {}; // weapon groups
let vmScene, vmCam, vmRoot, vmHemi, vmKey, vmFlash, vmMuzzleL, vmMuzzle;
function buildViewmodel() {
  vmScene = new THREE.Scene();
  vmCam = new THREE.PerspectiveCamera(58, 1, .01, 10);
  vmHemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1); vmScene.add(vmHemi);
  vmKey = new THREE.DirectionalLight(0xffffff, 1); vmKey.position.set(.6, 1, .4); vmScene.add(vmKey);
  vmFlash = new THREE.PointLight(0xfff2dd, 0, 2.5, 2); vmFlash.position.set(-.2, -.1, -.6); vmScene.add(vmFlash);
  vmMuzzleL = new THREE.PointLight(0xffb060, 0, 3, 2); vmScene.add(vmMuzzleL);
  vmRoot = new THREE.Group(); vmScene.add(vmRoot);
  const M = {
    cloth: new THREE.MeshStandardMaterial({ color: 0x2f3329, roughness: .95 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: .72 }),
    knuck: new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: .6 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: .34, metalness: .85 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xa8acb0, roughness: .28, metalness: 1 }),
    poly: new THREE.MeshStandardMaterial({ color: 0x23231f, roughness: .62 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6b4126, roughness: .55 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: .3, metalness: 1 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xfff2d0, emissiveIntensity: 3 }),
    bandage: new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: .9 }),
    red: new THREE.MeshStandardMaterial({ color: 0xb02020, roughness: .6 })
  };
  VMW.M = M;
  const RB = (w, h, d, r, m) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r || .004), m);
  const CYL = (r0, r1, l, m, s) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, l, s || 14), m); c.rotation.x = Math.PI / 2; return c; };
  const at = (o, x, y, z, rx, ry, rz) => { o.position.set(x, y, z); if (rx != null) o.rotation.set(rx, ry || 0, rz || 0); return o; };
  // gloved hand in a grip pose; returns Group whose origin is the palm
  const hand = (side, curl) => {
    const g = new THREE.Group(), s = side === 'L' ? -1 : 1;
    g.add(at(RB(.075, .028, .085, .012, M.glove), 0, 0, 0));
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Group(); f.position.set(s * (-.027 + i * .018), .0, -.045);
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(.0085, .028, 4, 8), M.glove); a.rotation.x = Math.PI / 2 + curl * .7; a.position.set(0, -.008 * curl, -.016); f.add(a);
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(.008, .022, 4, 8), M.knuck); b.position.set(0, -.028 * curl, -.03 + .01 * curl); b.rotation.x = Math.PI / 2 + curl * 1.5; f.add(b);
      g.add(f);
    }
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(.01, .03, 4, 8), M.glove); th.position.set(s * .042, .01, -.02); th.rotation.set(Math.PI / 2, 0, s * .7); g.add(th);
    return g;
  };
  const arm = (side, hx, hy, hz, ex, ey, ez, curl) => {
    const g = new THREE.Group();
    const h = hand(side, curl); h.position.set(hx, hy, hz); g.add(h); g.userData.hand = h;
    const dx = hx - ex, dy = hy - ey, dz = hz - ez, L = Math.hypot(dx, dy, dz);
    const sl = new THREE.Mesh(new THREE.CapsuleGeometry(.045, L, 6, 12), M.cloth);
    sl.position.set((hx + ex) / 2, (hy + ey) / 2, (hz + ez) / 2); sl.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(dx, dy, dz).normalize()); g.add(sl);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.04, .044, .03, 14), M.knuck); cuff.position.set(hx - dx / L * .06, hy - dy / L * .06, hz - dz / L * .06); cuff.quaternion.copy(sl.quaternion); g.add(cuff);
    return g;
  };
  // --- fists
  const fist = new THREE.Group();
  fist.add(arm('R', .19, -.24, -.42, .3, -.5, -.05, 1)); fist.add(arm('L', -.19, -.24, -.42, -.3, -.5, -.05, 1));
  VMW.fist = fist;
  // --- axe
  const axe = new THREE.Group();
  const ax = new THREE.Group(); ax.position.set(.22, -.27, -.42); ax.rotation.set(.35, 0, .12); axe.add(ax);
  ax.add(at(new THREE.Mesh(new THREE.CylinderGeometry(.015, .018, .72, 12), M.wood), 0, .2, 0));
  const blade = new THREE.Shape(); blade.moveTo(0, 0); blade.lineTo(.11, -.03); blade.quadraticCurveTo(.15, .05, .11, .13); blade.lineTo(0, .09); blade.lineTo(-.03, .07); blade.lineTo(-.03, .02); blade.lineTo(0, 0);
  const bg = new THREE.ExtrudeGeometry(blade, { depth: .016, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 2 }); bg.translate(0, 0, -.008);
  ax.add(at(new THREE.Mesh(bg, M.steel), .012, .48, 0, 0, Math.PI / 2, 0));
  ax.add(arm('R', 0, 0, 0, .1, -.22, .38, 1)); VMW.axePivot = ax;
  VMW.axe = axe;
  // --- spear (stone or bone tip, thrust)
  const spr = new THREE.Group(), sp = new THREE.Group(); sp.position.set(.2, -.25, -.3); sp.rotation.set(-.08, .05, .06); spr.add(sp);
  sp.add(at(CYL(.012, .014, 1.6, M.wood, 8), 0, 0, -.35));
  const tipM = new THREE.MeshStandardMaterial({ color: 0x5a5650, roughness: .8 }); VMW.spearTip = tipM;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(.028, .16, 5), tipM); tip.rotation.x = -Math.PI / 2; tip.position.set(0, 0, -1.22); sp.add(tip);
  sp.add(at(CYL(.017, .017, .06, M.bandage, 8), 0, 0, -1.11));
  sp.add(arm('R', 0, -.01, .15, .12, -.25, .45, 1)); sp.add(arm('L', -.05, -.01, -.25, -.3, -.3, .1, 1));
  VMW.spear = spr; VMW.spearPivot = sp;
  // --- bow (left hand holds it, right hand draws)
  const bw = new THREE.Group(), bp = new THREE.Group(); bp.position.set(-.08, -.16, -.45); bp.rotation.set(0, 0, .25); bw.add(bp);
  const limb = new THREE.Mesh(new THREE.TorusGeometry(.42, .012, 6, 24, Math.PI * .75), M.wood); limb.rotation.set(0, Math.PI / 2, Math.PI / 2 + Math.PI * .125); limb.position.z = .3; bp.add(limb);
  const strM = new THREE.LineBasicMaterial({ color: 0xd8d0c0 }), strG = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, .39, .14), new THREE.Vector3(0, 0, .14), new THREE.Vector3(0, -.39, .14)]);
  const str = new THREE.Line(strG, strM); bp.add(str); VMW.bowStr = strG;
  const arrow = new THREE.Group(); arrow.add(at(CYL(.005, .005, .7, M.wood, 5), 0, 0, -.2)); const ah = new THREE.Mesh(new THREE.ConeGeometry(.012, .05, 4), tipM); ah.rotation.x = -Math.PI / 2; ah.position.z = -.57; arrow.add(ah); bp.add(arrow); VMW.arrow = arrow;
  bp.add(arm('L', 0, 0, -.02, -.25, -.3, .3, 1)); const rh = arm('R', .02, 0, .16, .3, -.32, .4, .9); bp.add(rh); VMW.bowHand = rh;
  VMW.bow = bw;
  // --- pistol
  const pis = new THREE.Group(), pg = new THREE.Group(); pg.position.set(.15, -.16, -.44); pis.add(pg);
  pg.add(at(RB(.032, .034, .19, .005, M.metal), 0, .03, -.05));
  for (let i = 0; i < 6; i++) pg.add(at(new THREE.Mesh(new THREE.BoxGeometry(.034, .02, .003), M.poly), 0, .035, .02 + i * .006));
  pg.add(at(RB(.029, .022, .16, .004, M.poly), 0, .004, -.04));
  pg.add(at(RB(.028, .1, .042, .008, M.poly), 0, -.045, .03, .22));
  pg.add(at(CYL(.006, .006, .01, M.steel), 0, .03, -.145));
  pg.add(at(new THREE.Mesh(new THREE.BoxGeometry(.004, .008, .006), M.steel), 0, .05, -.13));
  pg.add(at(new THREE.Mesh(new THREE.TorusGeometry(.016, .003, 6, 12, Math.PI), M.poly), 0, -.008, -.005, 0, Math.PI / 2, Math.PI));
  const pmag = at(RB(.022, .09, .03, .003, M.metal), 0, -.06, .03, .22); pg.add(pmag); VMW.pmag = pmag;
  pis.add(arm('R', .15, -.21, -.41, .3, -.46, -.05, 1)); pis.add(arm('L', .115, -.22, -.42, -.15, -.48, -.08, .8));
  VMW.pistol = pis; VMW.pistolBody = pg;
  // --- shotgun
  const sg = new THREE.Group(), sgg = new THREE.Group(); sgg.position.set(.14, -.17, -.48); sg.add(sgg);
  sgg.add(at(RB(.048, .062, .22, .006, M.metal), 0, 0, 0));
  sgg.add(at(CYL(.012, .012, .62, M.metal), 0, .018, -.42));
  sgg.add(at(CYL(.011, .011, .5, M.metal), 0, -.014, -.37));
  const pump = new THREE.Group(); pump.position.set(0, -.014, -.33); sgg.add(pump);
  for (let i = 0; i < 7; i++) pump.add(at(CYL(.024, .024, .022, M.wood, 16), 0, 0, -.03 + i * .023));
  sgg.add(at(RB(.045, .085, .26, .01, M.wood), 0, -.035, .22, -.12));
  sgg.add(at(RB(.035, .08, .05, .008, M.wood), 0, -.065, .07, -.35));
  sgg.add(at(new THREE.Mesh(new THREE.SphereGeometry(.005, 8, 6), M.brass), 0, .032, -.72));
  const sgL = arm('L', 0, -.05, -.33, -.25, -.33, -.05, .9); sgg.add(sgL); VMW.pump = pump; VMW.pumpArm = sgL;
  sg.add(arm('R', .145, -.215, -.4, .3, -.46, .02, 1));
  VMW.shotgun = sg; VMW.shotgunBody = sgg;
  // --- rifle (AK pattern)
  const rf = new THREE.Group(), rg = new THREE.Group(); rg.position.set(.13, -.16, -.46); rf.add(rg);
  rg.add(at(RB(.044, .065, .3, .005, M.metal), 0, 0, -.02));
  rg.add(at(RB(.04, .02, .26, .006, M.metal), 0, .04, -.02));
  rg.add(at(CYL(.01, .01, .45, M.metal), 0, .01, -.5));
  rg.add(at(CYL(.008, .008, .22, M.metal), 0, .038, -.3));
  rg.add(at(RB(.05, .05, .2, .01, M.wood), 0, -.003, -.28));
  rg.add(at(RB(.034, .03, .2, .008, M.wood), 0, .034, -.27));
  rg.add(at(new THREE.Mesh(new THREE.BoxGeometry(.006, .03, .006), M.metal), 0, .04, -.68));
  const rmag = new THREE.Group(); rmag.position.set(0, -.04, -.08); rg.add(rmag); VMW.rmag = rmag;
  for (let i = 0; i < 5; i++) rmag.add(at(new THREE.Mesh(new THREE.BoxGeometry(.03, .04, .055), M.poly), 0, -i * .032, -i * .012, -i * .12));
  rg.add(at(RB(.035, .09, .045, .008, M.poly), 0, -.07, .09, -.35));
  rg.add(at(RB(.04, .07, .22, .01, M.wood), 0, -.02, .26, -.08));
  rf.add(arm('R', .14, -.215, -.37, .3, -.46, .04, 1)); const rL = arm('L', .12, -.205, -.73, -.14, -.45, -.3, .85); rf.add(rL); VMW.rifleL = rL;
  VMW.rifle = rf; VMW.rifleBody = rg;
  // --- flashlight (left hand)
  const fl = new THREE.Group(); const flb = new THREE.Group(); flb.position.set(-.21, -.23, -.46); fl.add(flb);
  flb.add(at(CYL(.019, .019, .15, M.metal), 0, 0, 0)); flb.add(at(CYL(.03, .02, .05, M.metal), 0, 0, -.095)); flb.add(at(CYL(.027, .027, .004, M.lens), 0, 0, -.12));
  fl.add(arm('L', -.21, -.25, -.45, -.33, -.48, -.08, 1)); VMW.flash = fl;
  // --- heal props
  const bnd = new THREE.Group(); bnd.add(at(CYL(.035, .035, .06, M.bandage, 18), 0, 0, 0, 0, 0, Math.PI / 2)); const crossA = new THREE.Mesh(new THREE.BoxGeometry(.01, .03, .004), M.red); crossA.position.set(0, 0, .032); bnd.add(crossA);
  const healArm = arm('L', 0, 0, 0, -.18, -.25, .3, .7); bnd.add(healArm); VMW.heal = bnd;
  // --- reach arm (pickup)
  VMW.reach = arm('R', 0, 0, 0, .12, -.25, .38, .3);
  // muzzle flash sprite
  const mf = canvasTex(64, 64, g => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(.25, 'rgba(255,190,80,.9)'); gr.addColorStop(1, 'rgba(255,120,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 6; i++) { g.save(); g.translate(32, 32); g.rotate(i / 6 * TAU); g.fillStyle = 'rgba(255,220,150,.8)'; g.fillRect(0, -2, 32, 4); g.restore(); } });
  vmMuzzle = new THREE.Sprite(new THREE.SpriteMaterial({ map: mf, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); vmMuzzle.scale.setScalar(.18); vmMuzzle.visible = false; vmScene.add(vmMuzzle);
  for (const k of ['fist', 'axe', 'spear', 'bow', 'pistol', 'shotgun', 'rifle', 'flash', 'heal', 'reach']) { VMW[k].visible = false; vmRoot.add(VMW[k]); }
}
const VMS = { act: null, actT: 0, actD: 1, switchT: 0, last: 'fist' };
function vmAction(kind, dur) { VMS.act = kind; VMS.actT = 0; VMS.actD = dur; }
const MUZZLE_Z = { pistol: [.15, -.13, -.62], shotgun: [.14, -.15, -1.12], rifle: [.13, -.15, -1.0] };
function updateViewmodel(dt, show) {
  vmRoot.visible = show; vmMuzzle.visible = false; vmMuzzleL.intensity = 0;
  if (!show) return;
  const wk = BUILD.on ? 'fist' : (VMAP[P.w] || P.w);
  if (wk !== VMS.last) { VMS.switchT = .35; VMS.last = wk; }
  VMS.switchT = Math.max(0, VMS.switchT - dt);
  if (VMS.act) { VMS.actT += dt; if (VMS.actT >= VMS.actD) VMS.act = null; }
  for (const k of WLIST) if (VMW[k]) VMW[k].visible = k === wk;
  const sp = Math.min(1, Math.hypot(P.vx || 0, P.vz || 0) / 3);
  let x = Math.sin(P.bob) * .012 * sp, y = -Math.abs(Math.cos(P.bob)) * .012 * sp + Math.sin(T * 1.6) * .002, z = P.recoil * .06;
  let rx = P.recoil * .12, ry = 0, rz = 0;
  // sway from look
  VMS.swx = lerp(VMS.swx || 0, clamp(-(VMS.lmx || 0) * .0008, -.06, .06), Math.min(1, dt * 8)); VMS.swy = lerp(VMS.swy || 0, clamp((VMS.lmy || 0) * .0008, -.05, .05), Math.min(1, dt * 8)); VMS.lmx = 0; VMS.lmy = 0;
  x += VMS.swx; y += VMS.swy; ry += VMS.swx * 1.5;
  if (P.sprint) { y -= .06; rz = .3; rx -= .25; x += .03; }
  if (P.crouch) { y -= .01; rz += .05; }
  if (VMS.switchT > 0) { const k = Math.sin(VMS.switchT / .35 * Math.PI); y -= k * .25; rx -= k * .6; }
  const W = WEAP[wk];
  // reload choreography
  let relK = 0;
  if (P.rel > 0 && !W.melee) {
    relK = clamp(1 - P.rel / W.rel, 0, 1);
    const k = Math.sin(relK * Math.PI); rx -= k * .35; rz -= k * .45; y -= k * .06; x -= k * .03;
    if (wk === 'rifle') { const m = smooth(.1, .35, relK) - smooth(.55, .8, relK); VMW.rmag.position.set(0, -.04 - m * .25, -.08 + m * .05); VMW.rmag.rotation.x = m * .6; VMW.rifleL.position.set(0, -m * .1, m * .35); }
    if (wk === 'pistol') { const m = smooth(.1, .3, relK) - smooth(.5, .75, relK); VMW.pmag.position.set(0, -.06 - m * .22, .03); }
    if (wk === 'shotgun') { const m = Math.abs(Math.sin(relK * Math.PI * 3)); VMW.pumpArm.position.set(0, -m * .05, m * .12); }
  } else { VMW.rmag.position.set(0, -.04, -.08); VMW.rmag.rotation.x = 0; VMW.rifleL.position.set(0, 0, 0); VMW.pmag.position.set(0, -.06, .03); VMW.pumpArm.position.set(0, 0, 0); }
  // pump-action after shot
  if (wk === 'shotgun') { const k = P.cd > 0 && P.cd < .6 ? Math.sin(clamp((.6 - P.cd) / .45, 0, 1) * Math.PI) : 0; VMW.pump.position.z = -.33 + k * .09; VMW.pumpArm.position.z += k * .09; if (k > .95 && !VMS.pumped) { VMS.pumped = 1; AU.click(); ejectShell('s'); } if (k < .1) VMS.pumped = 0; }
  // melee
  if (wk === 'axe') { const k = P.swing > 0 ? Math.sin((1 - P.swing) * Math.PI) : 0; VMW.axePivot.rotation.set(.35 - k * 1.6, k * .3, .12 + k * .4); VMW.axePivot.position.set(.22 - k * .08, -.27 + k * .08, -.42 - k * .12); }
  if (wk === 'spear') { const k = P.swing > 0 ? Math.sin((1 - P.swing) * Math.PI) : 0; VMW.spearPivot.position.set(.2 - k * .1, -.25 + k * .06, -.3 - k * .45); VMW.spearTip.color.setHex(S.flags.t_spear ? 0xd8ccb0 : 0x5a5650); }
  if (wk === 'bow') { const W = WEAP.bow, loaded = S.inv.mag[P.w] > 0 || P.rel > 0, pull = P.cd > 0 ? 0 : loaded ? .12 : 0, p = VMW.bowStr.attributes.position; p.setZ(1, .14 + pull); p.needsUpdate = true; VMW.arrow.visible = loaded && P.cd <= 0; VMW.arrow.position.z = pull; VMW.bowHand.position.z = pull; }
  if (wk === 'fist') { const k = P.swing > 0 ? Math.sin((1 - P.swing) * Math.PI) : 0; VMW.fist.children[0].position.set(-k * .08, k * .05, -k * .28); }
  // actions: pickup / heal
  VMW.reach.visible = false; VMW.heal.visible = false;
  if (VMS.act) {
    const k = Math.sin(VMS.actT / VMS.actD * Math.PI);
    if (VMS.act === 'pickup') { y -= k * .18; rx -= k * .5; VMW.reach.visible = true; VMW.reach.position.set(.12, -.32 + k * .12, -.3 - k * .25); VMW.reach.rotation.set(-k * .6, 0, 0); }
    if (VMS.act === 'heal') { y -= k * .3; rx -= k * .8; VMW.heal.visible = true; VMW.heal.position.set(-.05 + k * .05, -.32 + k * .14, -.38); VMW.heal.rotation.set(k * .4, T * 6 * k, 0); }
  }
  vmRoot.position.set(x, y, z); vmRoot.rotation.set(rx, ry, rz);
  VMW.flash.visible = P.flOn && (wk === 'fist' || wk === 'axe' || wk === 'pistol') && !VMS.act;
  if (P.muzzle > 0 && !W.melee) { const m = MUZZLE_Z[wk]; vmMuzzle.visible = true; vmMuzzle.position.set(m[0] + x, m[1] + y, m[2] + z); vmMuzzle.material.rotation = Math.random() * 3; vmMuzzle.scale.setScalar(.14 + Math.random() * .1); vmMuzzleL.position.copy(vmMuzzle.position); vmMuzzleL.intensity = 6; }
  vmFlash.intensity = P.flOn ? 1.5 : 0;
}

// ---- 3c_ragdoll.js
/* ================= RAGDOLL + GORE =================
   A small verlet ragdoll driving the Mixamo skeleton: bodies fall the way the bullet pushed them,
   fold over obstacles, slump down walls and settle on the ground. Heads and arms can be blown off. */
const RAGDOLL_ON = () => Q().rag !== 0;
// particle chain: [name, bone, radius]
const RD_P = ['Hips', 'Spine2', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
const RD_IX = Object.fromEntries(RD_P.map((n, i) => [n, i]));
const RD_C = [['Hips', 'Spine2'], ['Spine2', 'Head'], ['Spine2', 'LeftArm'], ['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand'], ['Spine2', 'RightArm'], ['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand'],
  ['Hips', 'LeftUpLeg'], ['LeftUpLeg', 'LeftLeg'], ['LeftLeg', 'LeftFoot'], ['Hips', 'RightUpLeg'], ['RightUpLeg', 'RightLeg'], ['RightLeg', 'RightFoot'],
  // stiffeners keep the torso and pelvis from collapsing like a rope
  ['LeftArm', 'RightArm', 1], ['LeftUpLeg', 'RightUpLeg', 1], ['Hips', 'LeftArm', 1], ['Hips', 'RightArm', 1], ['Spine2', 'LeftUpLeg', 1], ['Spine2', 'RightUpLeg', 1], ['Head', 'LeftArm', 1], ['Head', 'RightArm', 1]];
// joints that must not fold flatter than this fraction of their straight length (knees/elbows/neck)
const RD_MIN = [['LeftUpLeg', 'LeftFoot', .55], ['RightUpLeg', 'RightFoot', .55], ['LeftArm', 'LeftHand', .35], ['RightArm', 'RightHand', .35], ['Hips', 'Head', .75]];
let RD_ACTIVE = 0;
const _rv = new THREE.Vector3(), _rw = new THREE.Vector3();
Char.prototype.ragdollReset = function () { this.rd = null; this.deadT = -1; for (const k of ['Head', 'LeftForeArm', 'RightForeArm']) if (this.B[k] && this.B[k].userData.cut) { this.B[k].scale.copy(this.B[k].userData.s0); this.B[k].userData.cut = 0; } this.root.rotation.set(0, this.root.rotation.y, 0); };
Char.prototype.ragdollInit = function (s) {
  const B = this.B, sc = this.sc;
  this.mixer.update(0); this.root.updateMatrixWorld(true);
  const P_ = [], imp = s.imp || [0, 0, 0], hitI = s.hitBone != null ? RD_IX[s.hitBone] : -1;
  for (const n of RD_P) {
    const b = B[n]; const p = b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(this.root.position.x, 1, this.root.position.z);
    if (n === 'Head') p.y += .1 * sc;
    const v = new THREE.Vector3(imp[0], imp[1], imp[2]).multiplyScalar(.55 + Math.random() * .2);
    v.y += Math.random() * .6;
    P_.push({ p, o: p.clone().sub(v.clone().multiplyScalar(1 / 120)), r: (n === 'Head' ? .12 : n.includes('Up') || n === 'Hips' || n === 'Spine2' ? .14 : .07) * sc });
  }
  // the hit part takes the bulk of the impulse
  if (hitI >= 0) { const q = P_[hitI]; q.o.sub(new THREE.Vector3(imp[0], imp[1] * .5, imp[2]).multiplyScalar(1.6 / 120)); }
  // a brute stumbles forward on its knees: give legs a tiny backwards kick so they buckle
  for (const n of ['LeftLeg', 'RightLeg']) { const q = P_[RD_IX[n]]; q.o.x += (Math.random() - .5) * .02; q.o.z += (Math.random() - .5) * .02; }
  const C = RD_C.map(([a, b, st]) => [RD_IX[a], RD_IX[b], P_[RD_IX[a]].p.distanceTo(P_[RD_IX[b]].p), st ? .35 : 1]);
  const MIN = RD_MIN.map(([a, b, k]) => [RD_IX[a], RD_IX[b], P_[RD_IX[a]].p.distanceTo(P_[RD_IX[b]].p) * k]);
  // remember the pose at death: every frame the skeleton is rebuilt from this, so rounding errors can never pile up
  const q0 = []; this.model.traverse(o => { if (o.isBone) q0.push([o, o.quaternion.clone()]); });
  this.rd = { P: P_, C, MIN, t: 0, sleep: 0, still: 0, q0 };
  // gore: blow off the head / an arm on big hits
  if (s.gore) this.dismember(s.gore);
};
Char.prototype.dismember = function (part) {
  const b = this.B[part]; if (!b || b.userData.cut) return;
  b.userData.s0 = b.scale.clone(); b.userData.cut = 1; b.scale.setScalar(.001);
  const p = (b.parent || b).getWorldPosition(new THREE.Vector3());
  GORE.push({ ch: this, bone: b.parent, t: 0, part });
  // chunks fly off
  for (let i = 0; i < (part === 'Head' ? 6 : 3); i++) physSpawn(CHUNKGEO_G(), MATS.gib, p.x, p.y, p.z, rr(-3, 3), rr(1.5, 5), rr(-3, 3), { spin: 1, life: 40, blood: 1 });
  blood(p.x, p.y, p.z, part === 'Head' ? 34 : 18); AU.splat(1, 0); AU.play('splat', 1, 0, .7);
};
Char.prototype.ragdoll = function (dt, s) {
  if (!this.rd) { if (RD_ACTIVE > 14) { this.rd = { frozen: true }; } else this.ragdollInit(s); }
  const rd = this.rd; if (rd.frozen) return;
  rd.t += dt; if (rd.sleep) return;
  const B = this.B, P_ = rd.P, sub = 2, h = Math.min(dt, 1 / 30) / sub;
  RD_ACTIVE++;
  for (let it = 0; it < sub; it++) {
    for (const q of P_) {
      let vx = (q.p.x - q.o.x) * .985, vy = (q.p.y - q.o.y) * .985, vz = (q.p.z - q.o.z) * .985; const vl = Math.hypot(vx, vy, vz); if (vl > .12) { const k = .12 / vl; vx *= k; vy *= k; vz *= k; }
      q.o.copy(q.p); q.p.x += vx; q.p.y += vy - 9.8 * h * h; q.p.z += vz;
    }
    for (let k = 0; k < 6; k++) {
      for (const [a, b, L, st] of rd.C) { const A_ = P_[a].p, B_ = P_[b].p; _rv.subVectors(B_, A_); const d = _rv.length() || 1e-4, diff = (d - L) / d * .5 * st; _rv.multiplyScalar(diff); A_.add(_rv); B_.sub(_rv); }
      for (const [a, b, L] of rd.MIN) { const A_ = P_[a].p, B_ = P_[b].p; _rv.subVectors(B_, A_); const d = _rv.length() || 1e-4; if (d < L) { _rv.multiplyScalar((d - L) / d * .5); A_.add(_rv); B_.sub(_rv); } }
      for (const q of P_) {
        if (q.p.y < q.r) { q.p.y = q.r; const fx = q.p.x - q.o.x, fz = q.p.z - q.o.z; q.o.x = q.p.x - fx * .55; q.o.z = q.p.z - fz * .55; } // ground friction
        if (q.p.y < 3) {
          collide(q.p.x, q.p.z, q.r, q.p.y - q.r);
          // only small corrections: a part that ended up deep inside a wall is left alone instead of being shot out of it
          if (CHIT) { const ex = CX - q.p.x, ez = CZ - q.p.z; if (ex * ex + ez * ez < .09) { q.p.x = CX; q.p.z = CZ; q.o.x += ex; q.o.z += ez; } }
        }
      }
    }
  }
  // safety net: if anything went wrong (NaN, a limb flung away), freeze the body where it was last valid
  { const h = P_[0].p; let bad = !isFinite(h.x + h.y + h.z) || Math.hypot(h.x - this.root.position.x, h.z - this.root.position.z) > 4 * this.sc;
    if (!bad) for (const [a, b, L] of rd.C) { const d = P_[a].p.distanceTo(P_[b].p); if (!isFinite(d) || d > L * 1.8 + .05) { bad = true; break; } }
    if (bad) { if (rd.good) for (let i = 0; i < P_.length; i++) { P_[i].p.copy(rd.good[i]); P_[i].o.copy(rd.good[i]); } rd.sleep = 1; if (!rd.good) { this.rd = { frozen: true }; return; } }
    else { if (!rd.good) rd.good = P_.map(q => q.p.clone()); else for (let i = 0; i < P_.length; i++) rd.good[i].copy(P_[i].p); } }
  // drive the skeleton from the particles
  for (const [b, q] of rd.q0) b.quaternion.copy(q);
  const hips = P_[0].p, par = B.Hips.parent;
  par.updateMatrixWorld(true); _rw.copy(hips); par.worldToLocal(_rw); B.Hips.position.copy(_rw); B.Hips.updateMatrixWorld(true);
  const pt = (bone, child, from, to) => { if (!bone || !child) return; _rv.subVectors(P_[RD_IX[to]].p, P_[RD_IX[from]].p).normalize(); pointBone(bone, child, _rv, 1); };
  pt(B.Hips, B.Spine, 'Hips', 'Spine2'); pt(B.Spine, B.Spine1, 'Hips', 'Spine2'); pt(B.Spine1, B.Spine2, 'Hips', 'Spine2'); pt(B.Spine2, B.Neck, 'Spine2', 'Head'); pt(B.Neck, B.Head, 'Spine2', 'Head');
  for (const sd of ['Left', 'Right']) {
    pt(B[sd + 'Shoulder'], B[sd + 'Arm'], 'Spine2', sd + 'Arm'); pt(B[sd + 'Arm'], B[sd + 'ForeArm'], sd + 'Arm', sd + 'ForeArm'); pt(B[sd + 'ForeArm'], B[sd + 'Hand'], sd + 'ForeArm', sd + 'Hand');
    pt(B[sd + 'UpLeg'], B[sd + 'Leg'], sd + 'UpLeg', sd + 'Leg'); pt(B[sd + 'Leg'], B[sd + 'Foot'], sd + 'Leg', sd + 'Foot');
  }
  // settle: stop simulating when nothing moves any more
  let mv = 0; for (const q of P_) mv = Math.max(mv, q.p.distanceToSquared(q.o)); rd.still = mv < 1e-6 ? rd.still + dt : 0;
  if (rd.still > .6 || rd.t > 8) rd.sleep = 1;
  // a corpse slowly bleeds out into a growing pool
  if (!rd.pool && rd.t > .8) { rd.pool = 1; const s0 = this.sc; bloodPool(hips.x, hips.z, (.9 + Math.random() * .5) * s0, .12); }
};
// spurting stumps
const GORE = [];
function updateGore(dt) {
  for (let i = GORE.length - 1; i >= 0; i--) {
    const g = GORE[i]; g.t += dt; if (g.t > 4 || !g.ch.root.visible) { GORE.splice(i, 1); continue; }
    if (Math.random() < dt * 30 * (1 - g.t / 4)) { const p = g.bone.getWorldPosition(_rv); part(p.x, p.y + .05, p.z, rr(-.6, .6), rr(1.5, 3.2) * (1 - g.t / 5), rr(-.6, .6), rr(.6, 1.1), [rr(.2, .32), .005, .005], rr(2, 4), 9.8); const q = PARTS[PARTS.length - 1]; if (q) q.bl = 1; }
  }
}
let _gibGeo = null;
function CHUNKGEO_G() { return _gibGeo || (_gibGeo = new THREE.DodecahedronGeometry(.07, 0).scale(1, .7, 1.3)); }
// which bone did a hit land on (for reactions and gore)
function hitBone(m, hy) {
  const c = m._ch; if (!c || !c.root.visible) return 'Spine1';
  const head = c.bonePos('Head', _rv).y, hips = c.bonePos('Hips', _rw).y;
  if (hy > head - .12 * m.sc) return 'Head';
  if (hy < hips - .1 * m.sc) return Math.random() < .5 ? 'LeftUpLeg' : 'RightUpLeg';
  if (hy > hips + (head - hips) * .55 && Math.random() < .35) return Math.random() < .5 ? 'LeftArm' : 'RightArm';
  return 'Spine1';
}

// ---- 4_game.js
/* ================= SETTINGS ================= */
const IS_TOUCH = (window.matchMedia && matchMedia('(pointer:coarse)').matches) || ('ontouchstart' in window);
const SET = { q: IS_TOUCH ? 1 : 2, team: 4, voice: true, mic: false, sens: 1, vol: .9, mus: .8 };
try { Object.assign(SET, JSON.parse(localStorage.getItem('sn_set') || '{}')); } catch (e) { }
const saveSet = () => { try { localStorage.setItem('sn_set', JSON.stringify(SET)); } catch (e) { } };
const QUALS = [
  { name: 'Düşük', scale: .7, mon: 11, ash: 120, dpr: 1, grit: 0, fogk: 1.15, shadow: 0, post: 0, bloom: 0, msaa: 0, rag: 1, shafts: 0, ao: 0, gore: 1 },
  { name: 'Orta', scale: .85, mon: 16, ash: 260, dpr: 1.25, grit: 1, fogk: 1.05, shadow: 1, post: 1, bloom: 0, msaa: 0, rag: 1, shafts: 1, ao: 0, gore: 1 },
  { name: 'Yüksek', scale: 1, mon: 22, ash: 420, dpr: 1.5, grit: 1, fogk: 1, shadow: 2, post: 1, bloom: 0, msaa: 0, rag: 1, shafts: 1, ao: 0, gore: 1 },
  { name: 'Ultra', scale: 1, mon: 28, ash: 650, dpr: 2, grit: 1, fogk: .92, shadow: 2, post: 1, bloom: 1, msaa: 4, rag: 1, shafts: 1, ao: 1, gore: 1 },
  // for weak or hot phones: half resolution, short view distance, nothing extra
  { name: 'Aşırı düşük', scale: .45, mon: 6, ash: 0, dpr: 1, grit: 0, fogk: 1.5, shadow: 0, post: 0, bloom: 0, msaa: 0, rag: 0, shafts: 0, ao: 0, gore: 1, far: 120, cd: 55, lite: 1 }];
const PRESET_ORDER = [4, 0, 1, 2, 3];
// Oyuncunun tek tek değiştirebildiği grafik ayarları (hazır ayar seçince hepsi o ayara göre dolar)
const GFX_KEYS = ['scale', 'shadow', 'post', 'bloom', 'grit', 'ash', 'fogk', 'dpr', 'rag', 'shafts', 'ao', 'gore'];
function applyPreset(i) { SET.q = i; for (const k of GFX_KEYS) SET['g_' + k] = QUALS[i][k]; SET.custom = false; }
if (SET['g_scale'] == null) applyPreset(SET.q);
if (SET.fov == null) SET.fov = IS_TOUCH ? 78 : 72;
if (SET.fps == null) SET.fps = false;
// frame limit and the heat guard: on phones by default (less heat, longer battery, steadier frames)
if (SET.cap == null) SET.cap = IS_TOUCH ? 30 : 0;
if (SET.cool == null) SET.cool = IS_TOUCH;
if (SET.aim == null) SET.aim = IS_TOUCH ? 'manual' : 'off';
const ADAPT = { k: 1, lo: 0, hi: 0 };
const Q = () => { const b = QUALS[SET.q] || QUALS[1], o = { name: SET.custom ? 'Özel' : b.name, mon: b.mon, msaa: b.msaa, far: b.far || 450, cd: b.cd || 130, lite: !!b.lite }; for (const k of GFX_KEYS) o[k] = SET['g_' + k] != null ? SET['g_' + k] : b[k]; o.msaa = o.bloom && o.post ? b.msaa : 0; return o; };
const gfxSig = () => GFX_KEYS.map(k => SET['g_' + k]).join('|');
const $ = id => document.getElementById(id);

/* ================= STATE ================= */
let T = 0, DT = 0;
const P = {};
let S = null;
let ALLY = [], MONS = [], CARS = [], STRUCTS = [], PARTS = [], HELI = null, BOSS = null;
const INP = { k: {}, fire: false, firePressed: false, use: false, mx: 0, my: 0, jx: 0, jy: 0, lookDrag: false };
const NAMES_DEAD = [];
function resetPlayer() {
  Object.assign(P, { zmb: 0, zdead: 0, down: false, hidden: null, traitor: null, exiled: 0, san: 100, cold: 100, breath: 100, nv: false }); try { document.body.classList.remove('zmb', 'nv'); } catch (e) { }
  Object.assign(P, { vx: 0, vz: 0, radLvl: 0, x: -2.2, z: 1.6, yaw: Math.PI / 2, pitch: -.05, hp: 100, st: 100, crouch: false, sprint: false, zone: 'house', w: 'fist', cd: 0, rel: 0, bob: 0, stepT: 0, flOn: false, batt: 100, maskOn: false, filterT: 0, rad: 0, noise: 0, lastNoiseT: -9, car: null, eye: 1.65, swing: 0, recoil: 0, hurtT: 0, alive: true, muzzle: 0, lookYaw: 0, holdT: 0, holdId: null, shake: 0, kickT: 0 });
}
function newState() {
  return {
    phase: 'menu', ui: null, day: 1, clock: 7, morale: 70, kills: 0,
    inv: { w: { fist: 1, axe: 0, spear: 0, bow: 0, club: 0, tbow: 0, bola: 0, pistol: 0, shotgun: 0, rifle: 0 }, mag: { pistol: 0, shotgun: 0, rifle: 0, bow: 0, tbow: 0, bola: 0 }, ammo: { p: 0, s: 0, r: 0, a: 0, t: 0, b: 0 }, hide: 0, bone: 0, berry: 0, narko: 0, seed: 0, saddle: 0, food: 0, water: 0, med: 0, filters: 0, batt: 0, wood: 0, metal: 0, cloth: 0, chem: 0, meat: 0, dirty: 0, flares: 0, walkie: 0, nvg: 0, cash: 0, mask: 0, radio: 0, flash: 0, cards: 0, notes: [] },
    team: [], structs: [], looted: {}, cut: {}, scrap: {}, flags: {}, heard: {}, cars: null, taken: {}
  };
}

/* ================= DEFINITIONS ================= */
const WEAP = {
  fist: { name: 'Yumruk', melee: 1, dmg: 14, range: 1.9, rate: .45, noise: 3 },
  axe: { name: 'Balta', melee: 1, dmg: 48, range: 2.4, rate: .7, noise: 5 },
  spear: { name: 'Taş mızrak', melee: 1, dmg: 55, range: 3.4, rate: .85, noise: 4 },
  bow: { name: 'Yay', dmg: 50, range: 70, rate: 1.05, mag: 1, ammo: 'a', noise: 4, spread: .006, rel: .55, kick: .01 },
  pistol: { name: 'Tabanca', dmg: 34, range: 70, rate: .2, mag: 12, ammo: 'p', noise: 32, spread: .012, rel: 1.3, kick: .025 },
  shotgun: { name: 'Av Tüfeği', dmg: 15, pellets: 8, range: 28, rate: .85, mag: 6, ammo: 's', noise: 44, spread: .065, rel: 2.2, kick: .07 },
  rifle: { name: 'Piyade Tüfeği', dmg: 30, range: 90, rate: .1, auto: 1, mag: 30, ammo: 'r', noise: 46, spread: .018, rel: 2, kick: .018 }
};
const WLIST = ['fist', 'axe', 'spear', 'bow', 'pistol', 'shotgun', 'rifle'];
const MDEF = {
  stalker: { hp: 160, walk: 1.1, run: 5.0, dmg: 22, reach: 1.9, hear: 1, sc: 1 },
  crawler: { hp: 75, walk: 1.5, run: 6.4, dmg: 14, reach: 1.5, hear: 1.2, sc: 1 },
  brute: { hp: 480, walk: .8, run: 3.4, dmg: 40, reach: 2.9, hear: .9, sc: 2.3 },
  screamer: { hp: 95, walk: .9, run: 4.3, dmg: 12, reach: 1.6, hear: 1.4, sc: 1 },
  helper: { hp: 150, walk: .75, run: 4.7, dmg: 24, reach: 1.8, hear: 1.15, sc: 1.04 },
  butcher: { hp: 1100, walk: 1.15, run: 3.6, dmg: 55, reach: 2.3, hear: 1.3, sc: 1.45 },
  boss: { hp: 9999, walk: 2.2, run: 5.6, dmg: 42, reach: 5, hear: 2.2, sc: 3.4 },
  jumper: { hp: 120, walk: 1.2, run: 5.4, dmg: 26, reach: 1.8, hear: 1.25, sc: 1 }
};
const ITEMS = {
  can: { name: 'Konserve', mesh: 'can', give: i => i.food += 2 },
  bread: { name: 'Ekmek', mesh: 'bread', give: i => i.food += 1 },
  bottle: { name: 'Su şişesi', mesh: 'bottle', give: i => i.water += 2 },
  jug: { name: 'Su bidonu', mesh: 'jug', give: i => i.water += 4 },
  medkit: { name: 'İlk yardım çantası', mesh: 'medkit', give: i => i.med += 1 },
  shotgun: { name: 'Av tüfeği', mesh: 'shotgunW', give: i => { i.w.shotgun = 1; i.mag.shotgun = 4; } },
  shells: { name: 'Fişek kutusu', mesh: 'shells', give: i => i.ammo.s += 8 },
  flash: { name: 'El feneri', mesh: 'flash', give: i => i.flash = 1 },
  radio: { name: 'Pilli radyo', mesh: 'radio', give: i => i.radio = 1 },
  mask: { name: 'Gaz maskesi', mesh: 'mask', give: i => { i.mask = 1; i.filters += 2; } },
  batt: { name: 'Piller', mesh: 'batt', give: i => i.batt += 3 },
  axe: { name: 'Balta', mesh: 'axe', give: i => i.w.axe = 1 },
  crate: { name: 'Konserve kolisi', mesh: 'crate', give: i => i.food += 4 },
  cards: { name: 'Kart destesi', mesh: 'cards', give: i => i.cards = 1 },
};
const HOUSE_ITEMS = [
  ['can', 2.5, .97, 5.5], ['can', 3.3, .97, 5.6], ['can', 6.9, .97, 5.5], ['can', 4.3, .78, 2.3], ['bread', 3.8, .78, 2.8], ['bottle', 4.7, .78, 2.75],
  ['jug', 6.5, .1, .5], ['bottle', 5.3, .97, 5.55], ['medkit', 2.2, .92, -5.55], ['medkit', 7.7, 1.46, -1], ['shotgun', -6, .63, -4],
  ['shells', -2.1, .78, -5.5], ['flash', -2.6, .78, -5.45], ['radio', -3.6, 1.42, 5.68], ['mask', 13.55, 1.32, -4.5], ['batt', 13.55, .82, -3.5],
  ['axe', 13.4, .97, 1.5], ['crate', 10, .72, -5.5], ['jug', 9.2, .72, -5.4], ['cards', -5.1, .45, 2.9], ['bottle', -7.6, .62, 2.3]
];
// chests/cupboards to empty during the 60-second scramble
const HOUSE_CH = [{ id: 'hc0', x: -7.1, z: 4.6, kind: 'crate', rot: .2 }, { id: 'hc1', x: -7.2, z: -4.4, kind: 'crate', rot: -.3 }, { id: 'hc2', x: 9.4, z: 4.2, kind: 'crate', rot: 0 }, { id: 'hc3', x: 12.9, z: -1.6, kind: 'cab', rot: -Math.PI / 2 }, { id: 'hc4', x: 1.4, z: -4.9, kind: 'cab', rot: 0 }];
const BROAD = {
  3: { who: 'Afet ve Acil Durum Yayını', l: ['Bu bir acil durum yayınıdır.', 'Şehrimize nükleer saldırı gerçekleştirilmiştir.', 'Sığınaklarınızdan en az kırk sekiz saat çıkmayın.', 'Suyunuzu ve yiyeceğinizi paylaştırın. Yardım yolda.'] },
  4: { who: 'Parazit', l: ['...cızzzt...', '...kuzey bölgesi... temas yok...', '...cızzzzzt...'], stat: 1 },
  5: { who: 'Afet ve Acil Durum Yayını', l: ['Radyasyon seviyeleri düşmeye başladı.', 'Yüzeye çıkmak zorundaysanız mutlaka gaz maskesi takın.', 'Dikkat: bazı bölgelerde saldırgan bireyler bildirildi. Yaklaşmayın.'] },
  6: { who: 'Afet ve Acil Durum Yayını', l: ['Etkilenen bireyler görme yetisini tamamen kaybetmiştir.', 'Ancak işitme duyuları olağanüstü gelişmiştir.', 'Sessiz kalın. Koşmayın. Konuşmayın.', 'Tekrar ediyorum: SESSİZ KALIN.'] },
  7: { who: '??? Bilinmeyen frekans', l: ['...duyuyor musunuz...', '...Ana... Ana uyanıyor...', '...reaktörün oradan bağırıyor... hepsi ona gidiyor...'], creepy: 1 },
  8: { who: 'Rıza, Karaborsa', l: ['Hayatta kalanlar, dinleyin.', 'Eski metro istasyonunun altındaki laboratuvarda bir pazar kurduk.', 'Silah, mermi, ilaç... Parası olan asker de kiralar, zırhlı araç da alır.', 'Kapıya üç kez vurun. Sessizce.'], unlock: 'market' },
  9: { who: 'Afet ve Acil Durum Yayını', l: ['Günlük duyuru: yağmur suyunu içmeyin.', 'Şişmiş konserve kutularını atın.', 'Kızılay su dağıtımı... iptal edilmiştir.'] },
  10: { who: 'Afet ve Acil Durum Yayını', l: ['UYARI: Bu gece büyük sürü hareketleri bekleniyor.', 'Sığınağınızın girişini barikatlarla güçlendirin.', 'Işık onları çekmez. Ses çeker. Unutmayın.'], warn: 'siege' },
  11: { who: 'Kuzey Tahliye Komutanlığı', l: ['Burası Kuzey Tahliye Komutanlığı.', 'Son tahliye 100. GÜNDE eski stadyumdan yapılacak.', 'Reaktör bölgesindeki büyük yaratık hava sahasını kapatıyor. Ona Ana diyoruz.', 'Ana ölürse helikopter daha erken iner. Ölmezse yüzüncü güne kadar dayanın.'], unlock: 'boss' },
  12: { who: 'Askeri kanal (parazitli)', l: ['...tahliye listesi... sadece temiz olanlar...', '...laboratuvara transfer... denek sayısı yetersiz...', '...bu kayıt silinsin...'], creepy: 1 },
  13: { who: 'Hayatta kalan (Ahmet, kilise)', l: ['Geceleri kilisenin oradan yardım çığlıkları geliyor.', 'Gitme. Onlar insan değil. Bizi taklit ediyorlar.', '"Yardım et" diye bağıranlara yaklaşma.'], creepy: 1 },
  25: { who: 'Kuzey Tahliye Komutanlığı', l: ['Tahliyeye 75 gün. Kuzeydeki askeri üs düştü.', 'Üsteki silah dolapları hâlâ dolu olabilir. Ama devler orada yuva yaptı.'] },
  40: { who: '??? Bilinmeyen frekans', l: ['...geceleri daha hızlılar...', '...ama karanlıkta düşürdükleri de daha çok...', '...gece avla, gündüz saklan...'], creepy: 1 },
  50: { who: 'Kuzey Tahliye Komutanlığı', l: ['Yarı yoldasınız. Tahliyeye 50 gün.', 'Yakıt, ilaç ve mermi üretmeyi öğrenin. Kimse size getirmeyecek.'] },
  75: { who: 'Kuzey Tahliye Komutanlığı', l: ['Tahliyeye 25 gün. Devler çoğalıyor.', 'Doğudaki ormanın ötesinde yuvaları var. Sakın gece yaklaşmayın.'] },
  90: { who: 'Kuzey Tahliye Komutanlığı', l: ['On gün kaldı. Stadyuma giden yolu temizleyin.', 'Bu gece de sürü geliyor. Barikatlarınızı güçlendirin.'], warn: 'siege' },
  95: { who: 'Kuzey Tahliye Komutanlığı', l: ['Beş gün. Helikopter 100. günün sabahı stadyuma inecek.', 'Gün batımına kadar bekleyecek. Sonra kalkacak. Bir daha gelmeyecek.'] },
  99: { who: 'Kuzey Tahliye Komutanlığı', l: ['Yarın. Yarın sabah. Stadyum, kuzey.', 'Hayatta olan herkes gelsin. Tekrar ediyorum: YARIN.'] },
  100: { who: 'Kuzey Tahliye Komutanlığı', l: ['Helikopter iniyor. Stadyumdayız.', 'Gün batımında kalkıyoruz. Çabuk olun!'] },
};
for (let d = 20; d < 100; d += 10) if (!BROAD[d]) BROAD[d] = { who: 'Afet ve Acil Durum Yayını', l: ['UYARI: Bu gece yine büyük sürü hareketi bekleniyor.', 'Sayıları her seferinde artıyor. Devler de aralarında.', 'Barikatlarınızı güçlendirin. Ses çıkarmayın.'], warn: 'siege' };
const FILLER = ['Kayıp ilanı: yedi yaşında bir kız çocuğu, kırmızı montlu. Gören...', 'Hava durumu: kül yağışı devam edecek. Görüş mesafesi elli metre.', 'Eczanelerin yağmalandığı bildiriliyor.', 'Bir dinleyici: annem hâlâ dışarıda. Duyan varsa lütfen...', 'Elektrik şebekesi devre dışı. Tekrar ediyorum, devre dışı.', 'Kilisenin oradan geceleri imdat sesleri geliyor. Gitmeyin.', 'Çiftlikte hâlâ yiyecek olabilir. Batıda, şehrin dışında.', 'AVM yıkıldı ama alt kat raflar dolu diyorlar.'];
const siegeDue = () => S.day % 10 === 0 && S.day < 100 && !S.flags['sg' + S.day];
const NOTES = {
  1: { t: 'Polis olay raporu #44', b: 'Şehir laboratuvarındaki "SESSİZLİK" projesinin personeli, saldırıdan üç gün önce karantinaya alındı. Bir laborant gözlerini kaybettiğini, ama "duvarların arkasındaki kalp atışlarını duyabildiğini" söyledi. Rapor üst makam tarafından GİZLİ olarak işaretlendi.' },
  2: { t: 'Hasta dosyası: Sıfır Numaralı Hasta', b: 'Ayla K., 34, laboratuvar araştırmacısı. Hamile. Gözlerde hızlı dejenerasyon, işitme eşiği normalin kırk katı. Hasta sürekli "çocuğum onları çağırıyor" diye tekrarlıyor. Reaktör bölgesindeki tesise sevk edildi. Not: bu kadın Ana olarak bilinen şeyin ta kendisi.' },
  3: { t: 'Laboratuvar dosyası: TEMİZLİK PROTOKOLÜ', b: 'Bomba bir saldırı değildi. Salgını gömmek için atılan bir "temizlik" operasyonuydu. Tahliye edilen sağ kalanlar güvenli bölgeye değil, aşı denemeleri için kuzey laboratuvarına götürülecek. Pilotlara gerçeği söylemeyin.' }
};
const ENDINGS = {
  d_eaten: { t: 'AV', d: 1, x: 'Kretase seni yuttu. 68 milyon yıl sonra bir jeolog, garip bir fosil bulacak.' },
  d_starve: { t: 'KITLIK', d: 1, x: 'Ormanda her şey yenebilirdi. Sen de.' },
  d_stay: { t: 'GEÇMİŞTE KALANLAR', d: 1, x: 'Portal kapandı. Dr. Elif bir daha açmayı denedi, tekrar tekrar. Sinyal hiç gelmedi.' },
  d_home: { t: 'EVE DÖNÜŞ', x: 'Portaldan düştüğünüzde laboratuvarın beyaz ışığı gözlerinizi yaktı. Elif ağlıyordu. Kaan sizi saydı: herkes buradaydı. 68 milyon yıl ötede, bir T-rex boş kampı kokluyor.' },
  d_alone: { t: 'TEK DÖNEN', x: 'Laboratuvarın soğuk zemininde tek başına uyandın. Kaan arkandaki portala baktı, sonra sana. Kimse bir şey sormadı.' },
  kul: { t: 'KÜL', d: 1, x: 'Sığınağa yetişemedin. Gökyüzü beyaza döndü, sonra hiçbir şey kalmadı.' },
  aclik: { t: 'AÇLIK', d: 1, x: 'Konserveler bitti, su bitti. Sığınağın kapısı bir daha hiç açılmadı.' },
  olum: { t: 'SESSİZLİK', d: 1, x: 'Karanlıkta bir nefes. Sonra çığlık. Onlar seni duydu.' },
  terk: { t: 'TERK EDİLMİŞ', d: 0, x: 'Pervane sesi kuzeye doğru uzaklaştı. Ana hâlâ bağırıyor. Bu şehir artık onun.' },
  tahliye: { t: 'TAHLİYE', d: 0, x: 'Helikopter külün üstüne yükseldi. Arkadaşlarının yüzünde haftalardır ilk kez bir gülümseme var. Pilotun telsizinden kısık bir ses geliyor: "Denekler alındı, laboratuvara dönüyoruz." Kimse duymadı. Sen hariç.' },
  yalniz: { t: 'YALNIZ KURTULAN', d: 0, x: 'Helikopterde yanındaki koltuklar boş. Hepsini o sığınaktan çıkardın ama hiçbirini geri getiremedin.' },
  gercek: { t: 'GERÇEK', d: 0, x: 'Dosyaları pilotun önüne attın. Okudukça yüzü değişti. Telsizi kapattı ve rotayı güneye çevirdi. O gece, tüm frekanslarda senin sesin yankılandı: "Bomba bir saldırı değildi." Gerçek artık herkesin.' },
  sehir: { t: 'YENİ ŞEHİR', d: 0, x: 'Helikopteri gönderdin. Kurduğun duvarların ardında ateş yanıyor, radyoda artık senin frekansın çalıyor: "Hayatta kalanlar, buraya gelin. Burası güvenli." Her gün birileri geliyor.' },
  isik: { t: 'SON IŞIK', d: 0, x: 'Kalmayı seçtin ama kalacak bir yerin yok. Fenerinin pili bitene kadar yürüdün. Sonra yalnızca karanlık ve kalp atışların kaldı.' },
  kral: { t: 'YERALTI KRALI', d: 0, x: 'Rıza anahtarları masaya bıraktı. Artık silahlar, askerler ve tüm şehrin ekmeği senin elinde. Ana öldü; yeni hükümdar sensin.' },
};
let FOUND = {}; try { FOUND = JSON.parse(localStorage.getItem('sn_end') || '{}'); } catch (e) { }

/* ================= HELPERS ================= */
const fmtClock = h => { h = ((h % 24) + 24) % 24; return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0'); };
const fwd = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
const aliveAllies = () => ALLY.filter(a => a.alive);
const friendsAlive = () => ALLY.filter(a => a.alive && !a.sold).length;
function toast(t, d) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; $('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), (d || 4) * 1000); setTimeout(() => el.remove(), (d || 4) * 1000 + 600);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
}
const SUBQ = []; let subCur = null, subT = 0;
function say(who, txt, d, cls) { SUBQ.push({ who, txt, d: d || Math.max(2.4, txt.length * .065), cls }); }
function sayNow(who, txt, d, cls) { SUBQ.length = 0; subCur = null; say(who, txt, d, cls); }
function locBig(t) { const el = $('locBig'); el.textContent = t; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
function shake(v) { P.shake = Math.max(P.shake, v); }
function spat(x, z) { // gain & pan for a world sound
  const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz);
  const cy = Math.cos(P.yaw + (P.car ? P.car.yaw + P.lookYaw - P.yaw : 0)), sy = Math.sin(P.yaw);
  const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const pan = d > .1 ? (dx * rx + dz * rz) / d : 0;
  return [clamp(1 / (1 + d * d * .012), 0, 1), pan * .85, d];
}
function part(x, y, z, vx, vy, vz, life, c, s, grav, add, grow, a) { if (PARTS.length > 1400) PARTS.shift(); PARTS.push({ x, y, z, vx, vy, vz, l: life, m: life, c, s, g: grav == null ? 9 : grav, add, grow, a }); }
function blood(x, y, z, n) {
  for (let i = 0; i < n; i++) { part(x, y, z, rr(-2.2, 2.2), rr(-.5, 3), rr(-2.2, 2.2), rr(.5, 1.1), [rr(.18, .32), .005, .005], rr(1.5, 4), 9.8); PARTS[PARTS.length - 1].bl = 1; }
  for (let i = 0; i < 3; i++) part(x, y, z, rr(-.5, .5), rr(-.2, .4), rr(-.5, .5), rr(.4, .8), [.22, .01, .01], rr(12, 22), .3, false, true, .55);
}
function sparks(x, y, z, n) { for (let i = 0; i < n; i++) part(x, y, z, rr(-3.5, 3.5), rr(0, 3.5), rr(-3.5, 3.5), rr(.12, .35), [1, .7, .3], rr(1, 2.2), 7, true); }
function dust(x, y, z, n, c) { for (let i = 0; i < n; i++) part(x + rr(-.3, .3), y, z + rr(-.3, .3), rr(-.8, .8), rr(.2, 1.2), rr(-.8, .8), rr(.8, 1.8), c || [.42, .4, .36], rr(15, 35), .6, false, true, .5); }

/* ================= WORLD SETUP ================= */
let ASH = [];
function buildAll() {
  buildPropMeshes(); buildRigs();
  const gT = new Geo(); buildTown(gT); BATCH.town = chunkify(gT, 50, -270, -270); gT.a = null;
  const n0 = COL.length; const gH = new Geo(); R = mulberry(99); buildHouse(gH, false); BATCH.house = mk(gH);
  for (let i = n0; i < COL.length; i++) COL[i].pre = 1;
  const gB = new Geo(); buildBunker(gB); BATCH.bunker = mk(gB);
  const gM = new Geo(); buildMarket(gM); BATCH.market = mk(gM);
  R = mulberry(Date.now() & 0xfffff);
  setupInts();
}
function setPre(on) { for (const c of COL) if (c.pre) c.dead = !on; }

function setupInts() {
  INT = [];
  // house pickups
  PROPS = HOUSE_ITEMS.map((h, i) => ({ id: 'hp' + i, k: h[0], x: h[1], y: h[2], z: h[3], rot: R() * 3, zone: 'house' }));
  for (const p of PROPS) addInt({
    id: p.id, zone: 'house', x: p.x, y: p.y, z: p.z, r: 1.7, hold: .35, label: () => ITEMS[p.k].name + ' al',
    cond: () => !S.taken[p.id], fn: () => { vmAction('pickup', .45); takeProp(p, true); }
  });
  for (const c of HOUSE_CH) addInt({ id: c.id, zone: 'house', x: c.x, z: c.z, r: 1.8, hold: .7, label: () => c.kind === 'cab' ? 'Dolabı boşalt' : 'Sandığı boşalt', cond: () => !S.taken[c.id], fn: () => { S.taken[c.id] = 1; vmAction('pickup', .5); AU.pickup(); AU.play('thud', .4); const g = lootTable('hc'); toast(g.length ? '+ ' + g.join(', ') : 'Boş çıktı...', 2.5); } });
  addInt({ id: 'hdoor', zone: 'house', x: 0, z: -5.4, r: 2, label: () => 'SIĞINAĞA İN', fn: () => enterBunker() });
  addInt({ id: 'hfront', zone: 'house', x: 0, z: 5.5, r: 1.6, label: () => 'Kapı kilitli. Vakit yok, sığınağa in!', fn: () => { } });
  // bunker
  addInt({ id: 'bdoor', zone: 'bunker', x: 494.6, z: 0, r: 2, label: bunkerDoorLabel, fn: bunkerDoor });
  addInt({ id: 'radio', zone: 'bunker', x: 500, z: 0, r: 1.9, label: () => S.radioOn ? 'Radyo çalıyor...' : (BROAD[S.day] && !S.heard[S.day] ? 'RADYOYU DİNLE (yeni yayın)' : 'Radyoyu dinle'), cond: () => S.phase === 'day', fn: playRadio });
  for (const [x, z] of [[-3.5, -4], [-1, -4], [1.5, -4]]) addInt({ id: 'cot' + x, zone: 'bunker', x: 500 + x, z: z, r: 1.6, label: () => 'Uyu, günü bitir', cond: () => S.phase === 'day', fn: openSummary });
  addInt({ id: 'shelf', zone: 'bunker', x: 505, z: 0, r: 1.8, label: () => `Erzak: ${S.inv.food} yiyecek · ${S.inv.water} su · ${S.inv.med} ilaç`, fn: () => { } });
  // town house door (post)
  addInt({ id: 'odoor', zone: 'out', x: 0, z: -5.2, r: 2, label: () => 'Sığınağa in', cond: () => S.phase === 'day' && !P.car, fn: () => toBunker() });
  // market
  addInt({ id: 'metro', zone: 'out', x: -85, z: 51, r: 2.6, label: () => S.flags.market ? 'Laboratuvar pazarına in' : 'Demir kapı kilitli... İçeriden sesler geliyor', fn: () => { if (S.flags.market) toMarket(); else AU.bang(.5); } });
  addInt({ id: 'mexit', zone: 'market', x: -481, z: 0, r: 2.4, label: () => 'Yüzeye çık', fn: () => fromMarket() });
  addInt({ id: 'vote', zone: 'bunker', x: 500, z: 1.6, r: 1.6, cond: () => !!S.flags.traitor, label: () => 'Oylama: hain kim?', fn: votePanel });
  addInt({ id: 'board', zone: 'bunker', x: 497.4, z: -4.2, r: 1.8, label: () => 'Görev panosu' + (S.flags.q ? ' (aktif görev)' : ''), fn: questBoard });
  addInt({ id: 'upg', zone: 'bunker', x: 503.4, z: 3.6, r: 1.9, label: () => 'Sığınağı geliştir', fn: upgradePanel });
  addInt({ id: 'cctv', zone: 'bunker', x: 503.4, z: -4.2, r: 1.6, cond: () => !!S.flags.up_cam, label: () => 'Güvenlik kamerasını izle', fn: () => cctvToggle(true) });
  addInt({ id: 'riza', zone: 'market', x: -500, z: -6.9, r: 2, label: () => 'Rıza: silah, mermi, hurda alım', fn: () => openShop('riza') });
  addInt({ id: 'doc', zone: 'market', x: -490, z: -6.9, r: 2, label: () => 'Doktor Nermin: ilaç ve erzak', fn: () => openShop('doc') });
  addInt({ id: 'cmd', zone: 'market', x: -510, z: -6.9, r: 2, label: () => 'Komutan Yaşar: asker ve araç', fn: () => openShop('cmd') });
  addInt({ id: 'note3', zone: 'market', x: -517.5, z: 8.2, r: 1.8, label: () => 'Masadaki gizli dosya', cond: () => !S.inv.notes.includes(3), fn: () => readNote(3) });
  // loots
  for (const L of LOOTS) addInt({
    id: L.id, zone: 'out', x: L.x, z: L.z, r: 2, hold: L.kind === 'note' ? .2 : .9,
    label: () => L.kind === 'note' ? 'Belgeyi oku' : ({ crate: 'Sandığı ara', body: 'Cesedi ara', bag: 'Çantayı ara', cab: 'Dolabı ara', fridge: 'Buzdolabını ara', trunk: 'Bagajı ara', shelf: 'Rafları ara', locker: 'Dolabı zorla aç' })[L.kind],
    cond: () => !S.looted[L.id] && !P.car, fn: () => loot(L)
  });
  for (const t of TREES) addInt({ id: t.id, zone: 'out', x: t.x, z: t.z, r: 2.2, hold: 0, label: () => S.inv.w.axe ? 'Ağacı kes (baltayla vur)' : 'Ağaç (kesmek için balta lazım)', cond: () => !S.cut[t.id] && !P.car, fn: () => { } });
  for (const s of SCRAPS) addInt({ id: s.id, zone: 'out', x: s.x, z: s.z, r: 2.2, hold: 1.4, label: () => `Hurda metal topla (${S.scrap[s.id] == null ? s.left : S.scrap[s.id]})`, cond: () => (S.scrap[s.id] == null ? s.left : S.scrap[s.id]) > 0 && !P.car, fn: () => gatherScrap(s) });
  addInt({ id: 'heli', zone: 'out', x: 10, z: -165, r: 7, label: () => 'HELİKOPTER: Kararını ver', cond: () => (S.flags.bossDead || S.day >= 100) && !!HELI && !S.flags.heliGone, fn: openFinal });
  addInt({ id: 'car', zone: 'out', x: 0, z: 0, r: 3, dyn: 1, label: () => 'Araca bin', cond: () => false, fn: () => { } });
}
let PROMPT_P = null;
function flyToCam(m) {
  if (!m || !m.parent) return; const c = m.clone(); c.material = m.material; m.parent.add(c); const t0 = T, p0 = c.position.clone();
  const step = () => { const k = (T - t0) / .3; if (k >= 1 || !c.parent) { c.parent && c.parent.remove(c); return; } c.position.lerpVectors(p0, _flyTarget.set(P.x, P.eye - .2, P.z), k * k); c.scale.setScalar(1.45 * (1 - k * .8)); requestAnimationFrame(step); }; step();
}
const _flyTarget = new THREE.Vector3();
function takeProp(p, quiet) {
  if (S.taken[p.id]) return; S.taken[p.id] = 1; ITEMS[p.k].give(S.inv); AU.pickup(); flyToCam(p.mesh);
  if (!quiet || p.k) toast('+ ' + ITEMS[p.k].name);
}
function lootTable(t) {
  const L = [];
  const r = () => R();
  const add = (cond, fn, txt) => { if (cond) { fn(S.inv); L.push(txt); } };
  const cash = Math.floor(rr(5, 30) * (t === 'police' || t === 'hosp' ? 2 : 1)); add(r() < .7, i => i.cash += cash, `${cash}₺`);
  if (t === 'super' || t === 'gas' || t === 'home') { const f = 1 + Math.floor(r() * 3); add(r() < .85, i => i.food += f, `${f} yiyecek`); add(r() < .6, i => i.water += 2, '2 su'); }
  if (t === 'street' || t === 'car') { add(r() < .4, i => i.food += 1, '1 yiyecek'); add(r() < .35, i => i.water += 1, '1 su'); add(r() < .3, i => i.metal += 2, '2 metal'); add(r() < .25, i => i.batt += 1, '1 pil'); add(r() < .2, i => i.ammo.p += 6, '6 mermi'); add(r() < .12, i => i.ammo.s += 4, '4 fişek'); add(r() < .15, i => i.filters += 1, 'filtre'); }
  if (t === 'police') { if (!S.inv.w.pistol) add(true, i => { i.w.pistol = 1; i.mag.pistol = 12; }, 'TABANCA'); add(true, i => i.ammo.p += 12, '12 mermi'); add(r() < .4, i => i.ammo.s += 6, '6 fişek'); add(r() < .25, i => i.ammo.r += 15, '15 tüfek mermisi'); add(r() < .2 && !S.inv.w.rifle, i => { i.w.rifle = 1; i.mag.rifle = 10; }, 'PİYADE TÜFEĞİ'); }
  if (t === 'hosp') { add(r() < .8, i => i.med += 1, 'ilk yardım'); add(r() < .4, i => i.filters += 1, 'filtre'); add(r() < .3, i => i.water += 2, '2 su'); }
  if (t !== 'note') {
    add(r() < ({ home: .35, super: .3, farm: .5, camp: .3 }[t] || .12), i => i.dirty += 1 + (r() * 2 | 0), 'kirli su');
    add(r() < ({ home: .3, super: .35, farm: .65, camp: .3, hc: .4 }[t] || .06), i => i.meat += 1 + (r() * 2 | 0), 'çiğ et');
    add(r() < ({ home: .35, hosp: .55, camp: .45, street: .2, car: .2, hc: .35 }[t] || .12), i => i.cloth += 1 + (r() * 2 | 0), 'kumaş');
    add(r() < ({ hosp: .5, gas: .6, police: .35, base: .6, nest: .5, super: .2 }[t] || .08), i => i.chem += 1 + (r() * 2 | 0), 'kimyasal');
  }
  if (t === 'base') { add(true, i => i.ammo.r += 10 + (r() * 15 | 0), 'tüfek mermisi'); add(r() < .5, i => i.ammo.s += 6, '6 fişek'); add(r() < .3, i => i.filters += 2, '2 filtre'); add(r() < .25 && !S.inv.w.rifle, i => { i.w.rifle = 1; i.mag.rifle = 10; }, 'PİYADE TÜFEĞİ'); add(r() < .25 && !S.inv.w.shotgun, i => { i.w.shotgun = 1; i.mag.shotgun = 6; }, 'POMPALI TÜFEK'); add(r() < .5, i => i.metal += 4, '4 metal'); }
  if (t === 'base') { add(r() < .2 && !S.inv.nvg, i => i.nvg = 1, 'GECE GÖRÜŞ GÖZLÜĞÜ'); add(r() < .3, i => i.flares += 2, '2 işaret fişeği'); }
  if (t === 'police') add(r() < .25 && !S.inv.walkie, i => i.walkie = 1, 'TELSİZ');
  if (t === 'camp') add(r() < .4, i => i.flares += 1 + (r() * 2 | 0), 'işaret fişeği');
  if (t === 'nest') { add(true, i => i.cash += 60 + (r() * 120 | 0), 'yuva hazinesi'); add(r() < .6, i => i.ammo.r += 20, '20 tüfek mermisi'); add(r() < .5, i => i.med += 2, '2 ilk yardım'); add(r() < .3 && !S.inv.w.rifle, i => { i.w.rifle = 1; i.mag.rifle = 10; }, 'PİYADE TÜFEĞİ'); }
  if (t === 'farm') { add(true, i => i.food += 1 + (r() * 3 | 0), 'yiyecek'); add(r() < .6, i => i.water += 2, '2 su'); add(r() < .4, i => i.wood += 3, '3 odun'); }
  if (t === 'camp') { add(r() < .5, i => i.batt += 2, '2 pil'); add(r() < .4, i => i.ammo.p += 10, '10 mermi'); add(r() < .3, i => i.med += 1, 'ilk yardım'); add(r() < .3, i => i.filters += 1, 'filtre'); }
  if (t === 'hc') { add(true, i => i.food += 1 + (r() * 2 | 0), 'yiyecek'); add(r() < .7, i => i.water += 1, 'su'); add(r() < .35, i => i.med += 1, 'ilk yardım'); add(r() < .3, i => i.batt += 1, 'pil'); add(r() < .25, i => i.ammo.s += 4, '4 fişek'); add(r() < .2, i => i.wood += 3, '3 odun'); }
  if (t === 'gas') { add(r() < .5, i => i.batt += 2, '2 pil'); }
  if (t === 'home') { add(r() < .3, i => i.med += 1, 'ilk yardım'); add(r() < .25, i => i.batt += 1, 'pil'); add(r() < .2 && !S.inv.mask, i => { i.mask = 1; i.filters += 1; }, 'GAZ MASKESİ'); if (!S.inv.flash) add(r() < .3, i => i.flash = 1, 'EL FENERİ'); }
  return L;
}
function loot(L) {
  if (L.kind === 'note') { S.looted[L.id] = 1; readNote(L.note); return; }
  S.looted[L.id] = 1; vmAction('pickup', .5); const got = lootTable(L.table); noise(P.x, P.z, L.kind === 'locker' ? 14 : 4, P);
  AU.pickup(); if (L.kind === 'locker') AU.metal();
  toast(got.length ? 'Buldun: ' + got.join(', ') : 'Boş... Başkası gelmiş.', 3);
}
function gatherScrap(s) {
  const left = S.scrap[s.id] == null ? s.left : S.scrap[s.id];
  if (left <= 0) return; S.scrap[s.id] = left - 1; S.inv.metal += 2; AU.metal(); vmAction('pickup', .5); noise(P.x, P.z, 11, P); toast('+2 metal (' + S.inv.metal + ')', 2);
}

/* ================= ZONE TRANSITIONS ================= */
let fadeT = 0;
function fade(cb, txt) {
  const f = $('fade'); f.style.transition = 'opacity .45s'; f.style.opacity = 1; f.textContent = txt || '';
  setTimeout(() => { cb && cb(); setTimeout(() => { f.style.opacity = 0; }, txt ? 1600 : 120); }, 480);
}
function placeAllies(pts) { if (isClient()) { for (const a of ALLY) if (a && a.alive) a.zone = P.zone; return; } let i = 0; for (const a of ALLY) if (a.alive) { const p = pts[i++ % pts.length]; a.x = p[0]; a.z = p[1]; a.yaw = p[2] || 0; a.zone = P.zone; a.path = null; } }
function enterBunker() {
  if (S.phase !== 'scramble') return;
  openDoor('house'); AU.bang(.4); P.zone = 'bunker'; P.x = 497; P.z = 1.2; P.yaw = -Math.PI / 2; P.pitch = 0;
  toast('Sığınaktasın. Diğerlerini bekle... ya da kapıyı kapat.', 4);
}
function bunkerDoorLabel() {
  if (S.phase === 'scramble') return S.count > 3 ? 'Kapıyı ŞİMDİ kapat (dışarıdakiler ölür)' : 'Kapı kapanıyor...';
  if (S.day < 5) return 'Kapı: dışarısı hâlâ çok radyoaktif';
  return 'DIŞARI ÇIK (' + fmtClock(S.clock) + ')';
}
function bunkerDoor() {
  if (S.phase === 'scramble') { if (S.count > 3) { if (isClient()) { csend({ t: 'act', a: 'shut' }); return; } S.count = .01; btoast((MYNAME || 'Biri') + ' kapıyı kilitledi.', 3); } return; }
  if (S.day < 5) { AU.geiger(1); toast('Dozimetre deli gibi tıkırdıyor. Radyoyu dinle, bekle.', 3); return; }
  if (S.phase !== 'day') return;
  if (!S.flags.exitCine && !P.zmb) { if (isClient()) hostDo('exitcine'); else if (!CS.on) cineStart('exit'); return; }
  if (P.zmb) { toast('Kapı kilitli. İçeriden taze et kokusu geliyor...', 2); return; }
  if (P.zone === 'out' && P.exiled && S.day < P.exiled) { toast('Ekip seni içeri almıyor. ' + (P.exiled - S.day) + ' gün daha.', 2.5); return; }
  openDoor('bunker');
  fade(() => {
    openDoor('out');
    P.zone = 'out'; P.x = 0; P.z = -4.6; P.yaw = Math.PI; P.pitch = 0;
    placeAllies([[-.6, -5.2], [.6, -5.2], [0, -5.6], [-.8, -4.4], [.8, -4.4]]);
    AU.bang(.6);
    if (!S.flags.firstOut) firstOut();
    locBig('YÜZEY · ' + fmtClock(S.clock));
  });
}
function toBunker() {
  openDoor('out');
  fade(() => {
    openDoor('bunker');
    P.zone = 'bunker'; P.x = 495.6; P.z = 0; P.yaw = -Math.PI / 2; P.pitch = 0; P.flOn = P.flOn && false; P.maskOn = false;
    for (const a of ALLY) if (a.alive) a.zone = 'bunker';
    placeAllies([[496, -3.2, Math.PI], [498.5, -3.2, Math.PI], [501, 3.2, 0], [496, 3.2, 0], [498.5, 3.2, 0]]);
    if (!isClient() && !humansOut().length) MONS = MONS.filter(m => m.type === 'boss');
    stopEngine();
  });
}
function toMarket() {
  fade(() => {
    P.zone = 'market'; P.x = -482; P.z = 0; P.yaw = Math.PI / 2; P.pitch = 0;
    placeAllies([[-483, -2], [-483, 2], [-484, 0], [-484.5, -3], [-484.5, 3]]);
    if (!S.flags.marketSeen) { S.flags.marketSeen = 1; say('Rıza', 'Üç kez vurdunuz, hoş geldiniz. Burada para konuşur, kardeşim.', 4); }
    locBig('LABORATUVAR PAZARI');
  });
}
function fromMarket() {
  fade(() => { P.zone = 'out'; P.x = -85; P.z = 55; P.yaw = Math.PI; P.pitch = 0; placeAllies([[-86, 57], [-84, 57], [-85, 58.5], [-87, 58], [-83, 58]]); });
}

/* ================= GAME FLOW ================= */
function startNewGame() {
  AU.init(); AU.hush();
  S = newState(); resetPlayer(); setPre(true);
  ALLY = []; MONS = []; PARTS = []; BOSS = null; HELI = null; NET.stid = 0; NET.base = null; MID = 0;
  for (const st of STRUCTS) if (st.col) st.col.dead = true; STRUCTS = [];
  for (const l of LIGHTS) if (l.st) l.on = false;
  CARS = [mkCar('pickup', 11, 0, Math.PI)]; resetWorldObjs(); DOG = null; CAMPF.length = 0; FLARES.length = 0; STRANGERS.length = 0; applyGameOpts();
  const n = isMP() ? (isClient() ? 0 : clamp(NET.ai, 0, 5)) : clamp(SET.team - 1, 1, 5);
  const s0 = isMP() ? RP.size + 1 : 1;
  for (let i = 0; i < n; i++) { const s = SEATS[(s0 + i) % SEATS.length]; ALLY.push(mkAlly(i, false, s[0], s[1])); }
  if (isMP()) { const s0 = SEATS[NET.slot % SEATS.length]; P.x = s0[0]; P.z = s0[1]; for (const r of RP.values()) { const s = SEATS[r.slot % SEATS.length]; r.x = r.tx = s[0]; r.z = r.tz = s[1]; r.zone = 'house'; r.alive = true; } }
  closePanel();
  S.phase = 'intro'; S.cine = 0; S.cineStep = 0;
  $('menu').hidden = true; $('hud').hidden = false; setLetterbox(true);
  if (IS_TOUCH) $('touch').hidden = false;
  if (!isMP()) { P.x = SEATS[0][0]; P.z = SEATS[0][1]; } P.yaw = Math.PI / 2 + .15;
  $('fade').style.opacity = 0;
  HAKAN.on = false; if (CURTAINS) setCurtains(0);
  setModeNames(isDino());
  if (isDino()) { if (!isClient()) dinoNewGame(); return; }
  zombieWeapons();
  if (!isClient()) cineStart('intro');
}
function mkAlly(i, sold, x, z) {
  const rig = sold ? RIG.soldier : RIG.friends[i % 5];
  return { name: sold ? 'Asker ' + (['Yılmaz', 'Demir', 'Kaya', 'Çelik'][i % 4]) : rig.name, rig, sold, x, z, yaw: Math.PI / 2, hp: sold ? 160 : 100, maxhp: sold ? 160 : 100, alive: true, zone: P.zone || 'house', ph: R() * 6, cd: 0, lastNoiseT: -9, talkT: 3 + R() * 5, mode: 'follow', path: null, inside: false, task: [], spd: 0, stuck: 0, hurtT: 0 };
}
function mkCar(type, x, z, yaw) { return { type, x, z, yaw, spd: 0, hp: type === 'armored' ? 700 : 220, maxhp: type === 'armored' ? 700 : 220, dead: false, nT: 0 }; }
function setLetterbox(on) { $('lbTop').classList.toggle('on', on); $('lbBot').classList.toggle('on', on); $('hud').classList.toggle('cine', on); }

const CINE = [
  [.6, () => say('Kerem', 'Abi maç başlıyor, şunun sesini açsana.', 3)],
  [3.6, () => say('Selin', 'Bir dakika... Bu ne? Bütün kanallarda aynı şey var.', 3)],
  [6.4, () => { AU.alarm(); $('tvtxt').classList.add('on'); say('TELEFON', 'ACİL UYARI: Balistik füze tehdidi. Derhal sığınağa geçin. Bu bir tatbikat DEĞİLDİR.', 3.6, 'alert'); shake(.2); }],
  [10.2, () => { AU.siren(80); say('Burak', 'Aşağıdaki sığınağa! Ne bulursanız alın! YEMEK, SU, HER ŞEY!', 3); }],
  [12.6, () => { if (!isClient()) startScramble(); }],
];
function updateIntro(dt) {
  S.cine += dt;
  while (S.cineStep < CINE.length && S.cine >= CINE[S.cineStep][0]) CINE[S.cineStep++][1]();
  P.yaw = Math.PI / 2 + .15 - S.cine * .01; P.pitch = -.05 + Math.sin(S.cine * .4) * .02;
}
function skipIntro() { if (CS.on) { cineSkip(); return; } if (isClient()) { SUBQ.length = 0; subCur = null; return; } if (S && S.phase === 'intro') { while (S.cineStep < CINE.length) { const c = CINE[S.cineStep++]; if (S.cineStep >= 3) c[1](); } SUBQ.length = 0; subCur = null; } }
function startScramble() {
  if (S.phase !== 'intro') return;
  S.phase = 'scramble'; S.count = 60; S.ev = {}; setLetterbox(false); hev('scr'); $('tvtxt').classList.remove('on');
  $('count').hidden = false; $('br').style.visibility = 'hidden';
  // friends tasks
  const free = PROPS.slice().sort(() => R() - .5);
  ALLY.forEach((a, i) => { a.task = free.splice(0, 2 + (R() < .5 ? 1 : 0)).map(p => p.id); a.late = R() < .18; a.startDelay = rr(.5, 2.5); });
  toast('E basılı tut: eşyayı al · Hallway sonundaki SARI-SİYAH kapı: SIĞINAK', 6);
}
function updateScramble(dt) {
  S.count -= dt;
  const c = Math.max(0, S.count);
  $('count').textContent = c.toFixed(c < 10 ? 1 : 0);
  $('count').classList.toggle('red', c < 10);
  if (c < 40 && !S.ev.b1) { S.ev.b1 = 1; AU.noise(4, .7, .3, 300, 40, .5, 'lowpass', .9, .2); shake(.35); toast('Uzakta ilk patlama! Camlar titriyor.', 3); say('Deniz', 'Bu ne sesiydi?! ACELE EDİN!', 2); }
  if (c < 20 && !S.ev.b2) { S.ev.b2 = 1; S.flicker = 2; say('Selin', 'Işıklar gidiyor!', 2); }
  if (c < 10) { S.hbT = (S.hbT || 0) - dt; if (S.hbT <= 0) { S.hbT = .55; AU.heart(1); } }
  if (c <= 0 && !isClient()) blast();
}
function blast() {
  S.phase = 'blast'; S.bt = 0; $('count').hidden = true; $('br').style.visibility = ''; S.bdone = 0;
  AU.boom(); shake(2.5); hev('blast');
  const dead = [];
  if (!isClient()) for (const a of ALLY) if (!a.inside) { a.alive = false; dead.push(a.name); }
  S.blastDead = dead;
  if (P.zone === 'house' && isMP()) { $('flash').style.transition = 'none'; $('flash').style.opacity = 1; setTimeout(() => { $('flash').style.transition = 'opacity 3s'; $('flash').style.opacity = 0; }, 400); P.zone = 'bunker'; P.x = 497; P.z = 0; P.hp = 30; P.hurtT = 1; toast('Son anda biri seni kapıdan içeri çekti. Yanıklar içindesin.', 6); return; }
  if (P.zone === 'house') { $('flash').style.transition = 'none'; $('flash').style.opacity = 1; setTimeout(() => ending('kul'), 2600); return; }
  $('flash').style.transition = 'none'; $('flash').style.opacity = .35; setTimeout(() => { $('flash').style.transition = 'opacity 2s'; $('flash').style.opacity = 0; }, 60);
  for (let i = 0; i < 60; i++) dust(rr(495, 505), 2.5, rr(-4.5, 4.5), 1, [.5, .48, .44]);
  S.flicker = 5;
}
function updateBlast(dt) {
  S.bt += dt;
  if (P.zone === 'house') return;
  if (S.bt > 1.2 && S.bt < 4 && R() < .2) dust(rr(495, 505), 2.5, rr(-4.5, 4.5), 2);
  if (S.bt > 4.5 && !S.bdone && !isClient()) {
    S.bdone = 1;
    fade(() => {
      setPre(false); S.day = 3; startDay(true);
      if (S.blastDead.length) setTimeout(() => toast('Kapı kapandığında dışarıda kalanlar: ' + S.blastDead.join(', ') + '. Onları bir daha göremeyeceksin.', 7), 2400);
    }, 'İKİ GÜN SONRA');
  }
}
function startDay(first) {
  setPre(false); closePanel();
  for (const k of ['cloth', 'chem', 'meat', 'dirty', 'flares', 'walkie', 'nvg', 'fires']) if (S.inv[k] == null) S.inv[k] = 0;
  if (P.zmb && !S.flags.hc) { P.zmb = 0; P.zdead = 0; P.hp = 60; document.body.classList.remove('zmb'); setTimeout(() => toast('Ekip seni yakalayıp tedavi etti. Hâlâ titriyorsun ama insansın.', 6), 2500); }
  seasonDayStart(); dogSpawnHost();
  if (P.zmb) setTimeout(() => { if (P.zmb) becomeZombie(P.zmb === 2); }, 600);
  if (!isClient() && S.flags.up_med && S.day % 3 === 0) { S.inv.med++; setTimeout(() => toast('Revir 1 ilk yardım çantası hazırladı.', 3), 3000); }
  if (P.down) { P.down = false; P.hp = Math.max(P.hp, 35); }
  if (!P.alive) { P.alive = true; P.hp = Math.max(P.hp, 35); $('blood').style.opacity = 0; }
  if (isMP() && !isClient()) { hev('day', { first: !!first, txt: S.phase === 'blast' ? 'İKİ GÜN SONRA' : '' }); for (const r of RP.values()) { r.zone = 'bunker'; r.alive = true; } }
  S.phase = 'day'; P.zone = 'bunker'; P.x = 497.5; P.z = -2.6; P.yaw = -Math.PI / 2 - .4; P.pitch = 0; P.car = null; P.flOn = false; P.maskOn = false; P.st = 100;
  S.clock = 7; MONS = []; BOSS = null; S.radioOn = false; S.drops = [];
  for (const a of ALLY) a.zone = 'bunker';
  placeAllies([[496, -3.2, Math.PI], [501, 3.2, 0], [498.5, 3.2, 0], [496, 3.2, 0], [498.5, -3.2, Math.PI]]);
  if (isMP()) { const s0 = [[497.5, -2.6], [498.5, 2.4], [501, -2.4], [496, 2.4], [502, 2.4], [499, 0.8], [500.2, -.9], [503.5, -.6], [496.6, -.4], [501.6, 1.1]][NET.slot % 10]; P.x = s0[0]; P.z = s0[1]; }
  if (!isClient()) {
    if (S.day > 100) { ending('terk'); return; }
    if ((S.day >= 100 || S.flags.bossDead) && !HELI && !S.flags.heliGone) HELI = { t: 0 };
    checkpoint(); if (isMP() && NET.sock) NET.sock.emit('ck', CKPT); NET.dirty = true;
  }
  locBig('GÜN ' + S.day);
  if (S.flags.evlat && R() < .6) setTimeout(() => { say('??? Bilinmeyen frekans', pick(EVLAT_RADIO), 3.6, 'creepy'); AU.whisper && AU.whisper(1); }, 6000);
  if (BROAD[S.day]) setTimeout(() => toast('Radyodan cızırtı geliyor... Yeni bir yayın var.', 4), 1500);
  if (first) {
    setTimeout(() => (aliveAllies()[0] || !isMP()) && say(aliveAllies()[0] ? aliveAllies()[0].name : 'Sen', aliveAllies()[0] ? 'Hâlâ yaşıyoruz... değil mi?' : '(Sığınakta yalnızsın. Sadece jeneratörün uğultusu.)', 3.5), 1200);
    setTimeout(() => toast('Radyoyu dinle (masa). Günü bitirmek için yatağa yat.', 5), 3800);
  }
  if (S.day === 5) setTimeout(() => toast('Kapı artık açılabilir. Maske tak (G), erzak bul. Gece daha tehlikeli ama daha kârlı.', 6), 2500);
  if (S.day === 100) setTimeout(() => { btoast('100. GÜN · TAHLİYE: Helikopter stadyuma indi! Gün batımında kalkacak.', 8); AU.heliFly && AU.heliFly(); }, 2200);
  else if (S.day >= 90) setTimeout(() => toast('Tahliyeye ' + (100 - S.day) + ' gün kaldı.', 4), 2200);
  if (S.pendingEvent) { const e = S.pendingEvent; S.pendingEvent = null; if (e === 'scratch') setTimeout(() => AU.scratch(1), 900); }
}
function objective() {
  if (!S) return '';
  if (isDino()) { if (PORTAL.on) return 'PORTAL AÇIK! KAMPA KOŞ, PORTALA GİR!'; const o = []; if (!S.inv.w.axe) o.push('Taş balta yap (Üretim: odun + taş + lif)'); else if (!S.inv.w.spear && !S.inv.w.bow) o.push('Mızrak ya da yay yap'); if (S.clock >= 18) o.push('Kampa dön: ateşi yak, çadırda uyu'); if (S.inv.food < 3) o.push('Yiyecek bul: meyve, yumurta, av'); if (S.inv.water < 3) o.push('Nehirden su al, kaynat'); return (o[0] || 'Hayatta kal. Portala ' + (100 - S.day) + ' gün') + ''; }
  if (S.phase === 'scramble') return P.zone === 'house' ? 'Yemek, su ve malzeme topla. Koridor sonundaki sığınağa in!' : 'Ekibini bekle... ya da kapıyı kapat.';
  if (S.phase === 'siege') return 'Sürüye karşı dayan: ' + Math.ceil(S.siege.t) + ' sn';
  if (S.phase !== 'day') return '';
  const o = [];
  if (P.zmb) o.unshift(P.zdead ? 'Yeniden doğuyorsun...' : 'ZOMBİSİN: eski ekibini avla (sol tık: pençe)');
  if (P.traitor) o.unshift('GİZLİ: sen enfektesin (J: hain menüsü)' + (S.day >= P.traitor.turn ? ' · dönüşebilirsin' : ''));
  if (P.exiled && S.day < P.exiled) o.unshift('Sığınaktan atıldın: ' + (P.exiled - S.day) + ' gün');
  if (S.flags.q) o.push('GÖREV: ' + questName(S.flags.q) + (S.flags.q.have && (S.flags.q.k === 'fetch' || S.flags.q.k === 'child') ? ' → sığınağa götür' : ''));
  if (S.flags.bossDead || S.day >= 100) o.push(S.flags.heliGone ? 'Helikopter gitti...' : 'Stadyuma git, helikopter seni bekliyor (kuzey)' + (S.day >= 100 && !S.flags.bossDead ? ' · gün batımına kadar' : ''));
  else if (S.day >= 5) o.push('Tahliye: ' + (100 - S.day) + ' gün');
  else if (S.flags.boss) o.push('Reaktör kraterine git ve ANA\'yı öldür. Sırtındaki ve göğsündeki yeşil keselere ateş et');
  if (S.day < 5) o.push('Radyoyu dinle. Yatağa yatıp günü bitir');
  else {
    if (S.inv.food < aliveAllies().length + 1) o.push('Yiyecek bul (' + S.inv.food + '/' + (aliveAllies().length + 1) + ')');
    if (S.flags.market && !S.flags.marketSeen) o.push('Eski metroyu bul: laboratuvar pazarı (M: harita)');
    if (siegeDue()) o.push('BU GECE SÜRÜ GELİYOR: sığınağın çevresine barikat kur (B)');
    if (P.zone === 'out' && S.clock > 19.5) o.push('GECE: daha hızlılar ama iki kat ganimet. Sabaha karşı dön');
  }
  return o.join(' · ');
}

/* ================= RADIO ================= */
let staticLoop = null;
function playRadio() {
  if (isClient()) { if (!S.radioOn) csend({ t: 'act', a: 'radio' }); return; }
  if (S.radioOn) return;
  if (S.flags.radioBroken === S.day) { toast('Radyo bozuk. Kablolar koparılmış... Biri bunu bilerek yaptı.', 3); AU.play('static', .4); return; }
  let b = BROAD[S.day];
  if (!b || S.heard[S.day]) { if (R() < .35 || !b) b = { who: 'Afet ve Acil Durum Yayını', l: [pick(FILLER)] }; }
  if (!b) return;
  const lines = b.l.map(l => S.inv.radio ? l : l.replace(/[a-zçğıöşü]/g, ch => R() < .25 ? '·' : ch));
  hev('radio', { b: { who: b.who, creepy: b.creepy, stat: b.stat }, lines });
  radioRun(b, lines);
}
function radioRun(b, lines) {
  if (S.radioOn) return;
  S.radioOn = true; AU.init();
  staticLoop = AU.loop('static'); if (staticLoop) staticLoop.g.gain.value = b.stat ? .12 : .05;
  if (!S.inv.radio) say('', '(Radyon yok. Selin\'in telefonundaki cızırtılı FM\'den dinliyorsunuz.)', 3);
  let t = 0;
  lines.forEach((l, i) => {
    const d = Math.max(3, l.length * .075);
    setTimeout(() => { say(b.who, l, d - .2, b.creepy ? 'creepy' : 'radio'); AU.speak(l.replace(/\.\.\./g, ', '), b.creepy ? { pitch: .3, rate: .7 } : { pitch: .8, rate: .95 }); if (b.creepy) AU.whisper(1); }, t * 1000);
    t += d;
  });
  setTimeout(() => {
    S.radioOn = false; if (staticLoop) { staticLoop.stop(); staticLoop = null; }
    if (!isClient() && BROAD[S.day] && !S.heard[S.day]) { NET.dirty = true;
      S.heard[S.day] = 1; const u = BROAD[S.day].unlock;
      if (u === 'market') { S.flags.market = 1; btoast('Haritaya eklendi: LABORATUVAR PAZARI (eski metro)', 5); }
      if (u === 'boss') { S.flags.boss = 1; btoast('Haritaya eklendi: REAKTÖR KRATERİ, ANA', 5); }
      if (BROAD[S.day].warn) btoast('BU GECE SÜRÜ GELİYOR. Dışarıda sığınak girişine barikat kur (B tuşu).', 6);
    }
  }, t * 1000 + 300);
}

/* ================= DAY END ================= */
function aliveCount() { return 1 + aliveAllies().length + RP.size; }
function openSummary() {
  if (S.phase !== 'day') return;
  if (isClient()) { csend({ t: 'act', a: 'sleep' }); toast('Günü kurucu bitirir. Ona haber verildi.', 3); return; }
  if (siegeDue()) {
    panel(`<h2>Gece çöküyor</h2><p>Radyo uyarmıştı: sürü bu gece geliyor. Dışarıda sabaha kadar dayanmanız gerek. Kurduğun barikatlar, kiraladığın askerler, mermilerin... Hepsi bu gece için.</p>
    <p class="dim">Barikat: ${STRUCTS.length} parça · Ekip: ${aliveCount()} kişi · Mermi: ${S.inv.ammo.p}/${S.inv.ammo.s}/${S.inv.ammo.r}</p>
    <div class="row"><button data-a="siege">Nöbete çık</button><button class="ghost" data-a="close">Biraz daha hazırlan</button></div>`); return;
  }
  const n = aliveCount();
  const team = [`<li><b>Sen</b><span>${Math.round(P.hp)} can</span></li>`].concat(ALLY.map(a => `<li class="${a.alive ? '' : 'dead'}"><b>${a.name}</b><span>${a.alive ? Math.round(a.hp) + ' can' : 'öldü'}</span></li>`)).join('');
  panel(`<h2>Gün ${S.day} bitiyor</h2>
  <div class="cols"><div><h3>Erzak</h3><p class="big">${S.inv.food} <small>yiyecek</small> · ${S.inv.water} <small>su</small></p><p class="dim">${n} kişi · İlaç: ${S.inv.med} · Moral: ${Math.round(S.morale)}</p></div><div><h3>Ekip</h3><ul class="team">${team}</ul></div></div>
  <h3>Bu gece nasıl paylaştırılacak?</h3>
  <div class="row"><button data-a="sleep" data-v="full">Tam öğün <small>−${n} yiyecek, −${n} su</small></button><button data-a="sleep" data-v="half">Yarım öğün <small>−${Math.ceil(n / 2)} / −${Math.ceil(n / 2)}</small></button><button data-a="sleep" data-v="none">Aç yat <small>stok korunur</small></button></div>
  <div class="row"><button class="ghost" data-a="close">Vazgeç</button></div>`);
}
function sleep(mode) {
  const n = aliveCount();
  const mul = (S.flags.r_half ? 1.5 : 1), wmul = mul * (SEASON().k === 'summer' ? 1.5 : 1);
  const need = Math.ceil((mode === 'full' ? n : mode === 'half' ? Math.ceil(n / 2) : 0) * mul), needW = Math.ceil((mode === 'full' ? n : mode === 'half' ? Math.ceil(n / 2) : 0) * wmul);
  const f = Math.min(S.inv.food, need), w = Math.min(S.inv.water, needW);
  S.inv.food -= f; S.inv.water -= w;
  const fs = f / (n * mul), ws = w / (n * wmul);
  const dh = -38 * (1 - fs) - 48 * (1 - ws) + 18;
  const log = [];
  if (fs < 1 || ws < 1) log.push(fs + ws < .6 ? 'Midenizdeki kramplar uyutmadı. Herkes zayıfladı.' : 'Porsiyonlar küçüktü ama idare ettiniz.');
  else log.push('Karnınız doydu, biraz da olsa dinlendiniz.');
  P.hp = clamp(P.hp + dh, isMP() ? 5 : 0, 100);
  for (const a of ALLY) if (a.alive) { a.hp = clamp(a.hp + dh, 0, a.maxhp); }
  S.morale = clamp(S.morale + (fs + ws - 1.2) * 15, 0, 100);
  // events
  const ev = R();
  const al = aliveAllies().filter(a => !a.sold);
  if (ev < .22) { S.pendingEvent = 'scratch'; S.morale -= 8; log.push('Gece boyunca kapıda tırnak sesleri. Kimse gözünü kırpmadı.'); }
  else if (ev < .38 && S.inv.food > 0) { S.inv.food -= 1; log.push('Fareler erzağa girmiş. 1 yiyecek kaybettiniz.'); }
  else if (ev < .55 && al.length) { const a = pick(al); if (S.inv.med > 0) { S.inv.med--; log.push(a.name + ' ateşlendi. Bir ilk yardım çantası harcadınız.'); } else { a.hp -= 30; log.push(a.name + ' yüksek ateşle kıvrandı. İlaç yoktu.'); } }
  else if (ev < .7 && S.inv.cards) { S.morale += 10; log.push('Kart oynadınız. Birkaç saatliğine dünyanın bittiğini unuttunuz.'); }
  else if (al.length) { log.push(pick(al).name + ' eski günlerden bahsetti. Biraz güldünüz.'); S.morale += 4; }
  // auto heal
  for (const a of ALLY) if (a.alive && a.hp < 35 && S.inv.med > 0) { S.inv.med--; a.hp += 45; log.push(a.name + ' için ilk yardım çantası kullanıldı.'); }
  if (P.hp < 30 && S.inv.med > 0) { S.inv.med--; P.hp += 45; log.push('Kendi yaralarını sardın.'); }
  for (const a of ALLY) if (a.alive && a.hp <= 0) { a.alive = false; log.push('✝ ' + a.name + ' sabahı göremedi.'); S.morale -= 15; }
  P.rad = Math.max(0, P.rad - 45);
  if (S.flags.up_bed) P.hp = Math.min(100, P.hp + 20);
  P.san = Math.min(100, (P.san || 100) + 40); P.cold = 100;
  if (S.flags.doorOpen === S.day) { P.hp = Math.max(5, P.hp - 30); S.morale = Math.max(0, S.morale - 15); S.inv.food = Math.max(0, S.inv.food - 2); btoast('Gece biri kapıyı açık bırakmış! Zombiler girdi, zor kovaladınız. Herkes yaralı.', 7); }
  if (S.flags.nevD === S.day && S.flags.nev === 'knock' && !S.flags.up_door) { P.hp = Math.max(5, P.hp - 10); S.morale = Math.max(0, S.morale - 8); }
  if (P.hp <= 0) { closePanel(); ending('aclik'); return; }
  S.day++;
  hev('night', { log, dh });
  panel(`<h2>Gece</h2>${log.map(l => `<p>${l}</p>`).join('')}<div class="row"><button data-a="wake">Uyan · Gün ${S.day}</button></div>`);
}
function wake() { closePanel(); fade(() => startDay(false)); }

/* ================= SIEGE ================= */
function startSiege(fromNet) {
  closePanel();
  if (!fromNet) hev('siege');
  fade(() => {
    S.phase = 'siege'; S.siege = { t: 150, wave: 0, next: 4 }; S.clock = 22.5;
    P.zone = 'out'; P.x = isMP() ? -4 + NET.slot * 1.6 : 0; P.z = 9; P.yaw = Math.PI; P.car = null;
    placeAllies([[-2, 10], [2, 10], [0, 11.5], [-3, 8], [3, 8]]);
    if (!isClient()) MONS = [];
    locBig('KUŞATMA GECESİ');
    for (const [x, z] of [[-6, 14], [6, 14], [0, 18]]) { if (!LIGHTS.some(l => l.siege && l.x === x)) { addLight(x, 1.6, z, [1.5, .7, .25], .5, 'out', { siege: 1 }); FIRES.push({ x, y: 1.1, z, zone: 'out', mesh: 1 }); } }
    if (S.inv.flash && !P.flOn) toast('Karanlık! F: el feneri', 3);
    say(aliveAllies()[0] ? aliveAllies()[0].name : 'Sen', 'Geliyorlar... Herkes yerine!', 3);
  }, 'GECE 22:30');
}
function updateSiege(dt) {
  const s = S.siege; if (!s) return; s.t -= dt; s.next -= dt;
  S.clock = 22.5 + (150 - s.t) / 150 * 6;
  if (isClient()) return;
  if (s.next <= 0 && s.wave < 4) {
    s.wave++; s.next = 32; const a0 = R() * TAU;
    const n = 4 + s.wave * 2 + Math.min(10, Math.floor(S.day / 10) * 2) - (S.flags.up_door ? 2 : 0);
    for (let i = 0; i < n; i++) { const a = a0 + rr(-.7, .7), d = rr(48, 60); const m = spawnMon((i === 0 && s.wave >= 3) || (i % 7 === 3 && S.day >= 30) ? 'brute' : i % 4 === 0 ? 'crawler' : i % 5 === 1 ? 'screamer' : 'stalker', Math.sin(a) * d, Math.cos(a) * d); if (m) { m.state = 'invest'; m.tx = rr(-4, 4); m.tz = rr(-2, 8); } }
    AU.roar(.4); btoast('Dalga ' + s.wave + ' / 4', 2);
  }
  if (R() < dt * .3) noise(rr(-3, 3), rr(-4, 4), 60, null);
  if (s.t <= 0) {
    S.flags.siegeDone = 1; S.flags['sg' + S.day] = 1; S.phase = 'day';
    for (const m of MONS) m.flee = 1;
    toast('ŞAFAK SÖKTÜ. Dayanabildin! +150₺ (Rıza ödül koymuştu)', 6); S.inv.cash += 150; hev('siegeEnd');
    setTimeout(() => { toBunker(); setTimeout(openSummary, 700); }, 3000);
  }
}

/* ================= ENDINGS ================= */
function openFinal() {
  if (isClient()) { csend({ t: 'act', a: 'final' }); toast('Son kararı kurucu verecek. Ona haber verildi.', 4); return; }
  const nf = friendsAlive(), notes = S.inv.notes.length;
  panel(`<h2>Stadyum, son helikopter</h2><p>Pervaneler külü savuruyor. Bir asker sana el sallıyor: "Çabuk! Silahları bırakın, binin!"</p>
  <p class="dim">Hayatta kalan arkadaşlar: ${nf} · Bulunan gizli dosyalar: ${notes}/3 · İnşa edilen yapılar: ${STRUCTS.length}</p>
  <div class="col">
  <button data-a="end" data-v="board">Helikoptere bin</button>
  ${notes >= 3 ? '<button data-a="end" data-v="truth">Dosyaları pilotun önüne at</button>' : ''}
  <button data-a="end" data-v="stay">Kal ve şehri yeniden kur</button>
  <button class="ghost" data-a="close">Biraz bekle</button></div>`);
}
function finalChoice(v) {
  closePanel();
  if (v === 'board') ending(friendsAlive() ? 'tahliye' : 'yalniz');
  else if (v === 'truth') ending('gercek');
  else ending(STRUCTS.length >= 8 && aliveAllies().length ? 'sehir' : 'isik');
}
function ending(k) {
  if (isDino()) k = ({ olum: 'd_eaten', aclik: 'd_starve', terk: 'd_stay' })[k] || k;
  const e = ENDINGS[k]; if (S.phase !== 'ending') { try { recordRun(k); } catch (er) { } if (k === 'tahliye' || k === 'yalniz') unlock('tahliye'); if (e.d && S.flags.hc) hardcoreWipe(); }
  S.phase = 'ending'; if (!isClient()) hev('end', { end: k }); FOUND[k] = 1; try { localStorage.setItem('sn_end', JSON.stringify(FOUND)); } catch (er) { }
  stopEngine(); AU.hush(); if (staticLoop) { staticLoop.stop(); staticLoop = null; }
  const nf = Object.keys(FOUND).length;
  try { document.exitPointerLock && document.exitPointerLock(); } catch (er) { }
  panel(`<div class="end ${e.d ? 'death' : ''}"><p class="kick">${e.d ? 'ÖLDÜN' : 'SON'}</p><h1>${e.t}</h1><p class="lead">${e.x}</p>
  ${e.d && S.flags.hc ? '<p class="creepy">HARDCORE: kayıt silindi. Her şey en baştan.</p>' : ''}<p class="dim">Gün ${S.day} · ${isDino() ? "Avlanan dinozor" : "Öldürülen mutant"}: ${S.kills} · Hayatta kalan arkadaş: ${friendsAlive()} · Bulunan sonlar: ${nf}/${Object.keys(ENDINGS).length}</p>
  <div class="row">${isMP() ? (NET.host ? (e.d ? '<button data-a="load">Son günden devam (herkes)</button>' : '') + '<button data-a="lobby">Lobiye dön</button>' : '<button data-a="lobby">Lobiye dön</button>') : (k === 'kul' ? '<button data-a="new">Tekrar dene</button>' : e.d ? '<button data-a="load">Son günden devam</button>' : '') + `<button class="${e.d ? 'ghost' : ''}" data-a="new">Yeni oyun</button>`}<button class="ghost" data-a="menu">Ana menü</button></div></div>`, 'endp');
}

/* ================= SAVE ================= */
let CKPT = null;
function snapshot() {
  return JSON.stringify({
    S: Object.assign({}, S, { ui: null, cine: 0, siege: null, radioOn: false }),
    P: { hp: P.hp, rad: P.rad, batt: P.batt, filterT: P.filterT, w: P.w },
    A: ALLY.map(a => ({ name: a.name, sold: a.sold, hp: a.hp, alive: a.alive, i: RIG.friends.indexOf(a.rig) })),
    ST: STRUCTS.map(s => ({ type: s.type, x: s.x, z: s.z, rot: s.rot, hp: s.hp })), DT: isDino() ? arkSnap() : [],
    CA: CARS.map(c => ({ type: c.type, x: c.x, z: c.z, yaw: c.yaw, hp: c.hp, dead: c.dead }))
  });
}
function checkpoint() { CKPT = snapshot(); try { localStorage.setItem('sn_save', CKPT); } catch (e) { } }
function loadSnap(js) {
  const d = JSON.parse(js); AU.init();
  S = d.S; resetPlayer(); Object.assign(P, d.P); setPre(false);
  ALLY = d.A.map((a, i) => { const o = mkAlly(a.i >= 0 ? a.i : i, a.sold, 497, 0); o.name = a.name; o.hp = a.hp; o.alive = a.alive; return o; });
  for (const st of STRUCTS) if (st.col) st.col.dead = true; STRUCTS = [];
  for (const l of LIGHTS) if (l.st) l.on = false;
  NET.stid = 0; for (const s of d.ST) placeStruct(s.type, s.x, s.z, s.rot, s.hp);
  resetWorldObjs();
  CARS = d.CA.map(c => Object.assign(mkCar(c.type, c.x, c.z, c.yaw), { hp: c.hp, dead: c.dead }));
  MONS = []; PARTS = []; BOSS = null; NET.base = null; if (isClient()) ALLY = [];
  if (isMP() && !isClient()) for (const r of RP.values()) { r.alive = true; r.zone = 'bunker'; }
  $('menu').hidden = true; $('hud').hidden = false; $('count').hidden = true; setLetterbox(false); closePanel();
  if (IS_TOUCH) $('touch').hidden = false;
  if (S.flags && S.flags.dino) { dinoLoad(d); return; }
  startDay(false);
}

/* ================= PANEL / UI ================= */
function panel(html, cls) {
  const p = $('panel'); p.className = cls || ''; p.innerHTML = '<div class="pin">' + html + '</div>'; p.hidden = false; S && (S.ui = 'panel');
  try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
}
function closePanel() { $('panel').hidden = true; if (S) S.ui = null; }
function readNote(n) {
  if (!S.inv.notes.includes(n)) S.inv.notes.push(n); AU.pickup();
  const N = NOTES[n];
  panel(`<div class="note"><p class="kick">GİZLİ BELGE ${S.inv.notes.length}/3</p><h2>${N.t}</h2><p>${N.b}</p></div><div class="row"><button data-a="close">Kapat</button></div>`);
}
const SHOP = {
  riza: { name: 'Rıza', sub: 'Silah, mermi, hurda', items: [
    { n: 'Tabanca (9mm)', p: 120, c: () => !S.inv.w.pistol, g: i => { i.w.pistol = 1; i.mag.pistol = 12; } },
    { n: 'Pompalı av tüfeği', p: 220, c: () => !S.inv.w.shotgun, g: i => { i.w.shotgun = 1; i.mag.shotgun = 6; } },
    { n: 'Piyade tüfeği (otomatik)', p: 420, c: () => !S.inv.w.rifle, g: i => { i.w.rifle = 1; i.mag.rifle = 30; } },
    { n: '9mm mermi ×12', p: 25, g: i => i.ammo.p += 12 }, { n: 'Fişek ×6', p: 30, g: i => i.ammo.s += 6 }, { n: 'Tüfek mermisi ×30', p: 60, g: i => i.ammo.r += 30 },
    { n: 'Hurda metal sat (−5)', p: -30, c: () => S.inv.metal >= 5, g: i => i.metal -= 5 }, { n: 'Odun sat (−5)', p: -15, c: () => S.inv.wood >= 5, g: i => i.wood -= 5 },
    { n: 'PAZARI DEVRAL', p: 1500, h: 1, c: () => S.flags.bossDead, g: () => setTimeout(() => ending('kral'), 200) }] },
  doc: { name: 'Doktor Nermin', sub: 'İlaç ve erzak', items: [
    { n: 'İlk yardım çantası', p: 50, g: i => i.med++ }, { n: 'Maske filtresi', p: 30, g: i => i.filters++ }, { n: 'Gaz maskesi', p: 80, c: () => !S.inv.mask, g: i => { i.mask = 1; i.filters++; } },
    { n: 'Konserve ×2', p: 25, g: i => i.food += 2 }, { n: 'Su ×2', p: 20, g: i => i.water += 2 }, { n: 'Pil ×2', p: 15, g: i => i.batt += 2 }, { n: 'El feneri', p: 40, c: () => !S.inv.flash, g: i => i.flash = 1 },
    { n: 'Kart destesi (moral)', p: 20, c: () => !S.inv.cards, g: i => i.cards = 1 }] },
  cmd: { name: 'Komutan Yaşar', sub: 'Asker ve araç', items: [
    { n: 'Asker kirala (tüfekli, zırhlı)', p: 350, h: 1, c: () => ALLY.filter(a => a.sold && a.alive).length < 3, g: () => { const a = mkAlly(ALLY.filter(x => x.sold).length, true, -484, rr(-2, 2)); a.zone = 'market'; ALLY.push(a); say(a.name, 'Emrindeyim. Sessiz ol, ben de sessiz olayım.', 3); } },
    { n: 'Zırhlı araç (metro çıkışında)', p: 900, h: 1, c: () => !CARS.some(c => c.type === 'armored' && !c.dead), g: () => { CARS.push(mkCar('armored', -78, 60, Math.PI / 2)); toast('Zırhlı araç metro çıkışında seni bekliyor.', 4); } },
    { n: 'Yaralı askerleri tedavi et', p: 60, h: 1, c: () => ALLY.some(a => a.sold && a.alive && a.hp < a.maxhp), g: () => ALLY.forEach(a => { if (a.sold && a.alive) a.hp = a.maxhp; }) }] }
};
let shopWho = null;
function openShop(w) {
  shopWho = w; const sh = SHOP[w];
  const rows = sh.items.filter(it => !it.c || it.c()).map((it, i) => { const idx = sh.items.indexOf(it); const can = it.p <= S.inv.cash; return `<button class="item" data-a="buy" data-v="${idx}" ${can ? '' : 'disabled'}><span>${it.n}</span><b>${it.p < 0 ? '+' + (-it.p) : it.p}₺</b></button>`; }).join('');
  panel(`<h2>${sh.name}</h2><p class="dim">${sh.sub} · Paran: <b>${S.inv.cash}₺</b> · Metal ${S.inv.metal} · Odun ${S.inv.wood}</p><div class="shop">${rows}</div><div class="row"><button class="ghost" data-a="close">Kapat</button></div>`);
}
function buy(i) {
  const it = SHOP[shopWho].items[i]; if (!it || it.p > S.inv.cash) return; if (it.c && !it.c()) return;
  S.inv.cash -= it.p; AU.ui(); AU.pickup();
  if (it.h && isClient()) { csend({ t: 'act', a: 'buy', who: shopWho, i }); toast('Satın alındı', 2); } else { it.g(S.inv); NET.dirty = true; }
  openShop(shopWho);
}
const ACT = {
  dsleep: () => dinoSleep(), ddex: () => dexPanel(),
  order: v => teamOrder(v),
  close: closePanel, sleep: v => sleep(v), wake, siege: startSiege, end: v => finalChoice(v), buy: v => buy(+v),
  new: () => { closePanel(); startNewGame(); }, menu: () => { closePanel(); if (isMP() || NET.code) mpLeave(); toMenu(); },
  mpcreate: mpCreate, mpjoin: () => mpJoin(), mpjoinc: v => mpJoin(v), mprefresh: () => mpRefresh(), mpdel: v => mpDelete(v), mpstart: mpStart, mpleave: mpLeave, lobby: () => { closePanel(); toMenu(); if (NET.host && NET.sock) NET.sock.emit('unstart'); NET.on = false; mpPanel(); },
  'ai+': () => NET.sock && NET.sock.emit('ai', NET.ai + 1), 'ai-': () => NET.sock && NET.sock.emit('ai', NET.ai - 1),
  mpcopy: () => { try { navigator.clipboard.writeText(NET.code); toast('Kod kopyalandı: ' + NET.code, 2); } catch (e) { toast('Kod: ' + NET.code, 3); } },
  load: () => { if (isClient()) return; const s = CKPT || (() => { try { return localStorage.getItem('sn_save'); } catch (e) { return null; } })(); if (s) loadSnap(s); else startNewGame(); },
  resume: () => { closePanel(); },
  settings: () => settingsPanel('pause'), rulesok: () => { closePanel(); mpPanel(); }, ngopt: v => ngOpt(v), ngstart: () => { closePanel(); startNewGame(); }, sab: v => sabotage(v), vote: v => { closePanel(); if (String(v).startsWith('ai')) aiVote(+String(v).slice(2)); else hostDo('vote', { v }); }, trmenu: () => traitorPanel(), photo: () => photoToggle(true), phf: () => photoCycle(), phshot: () => photoCapture(), phexit: () => photoToggle(false), rules: () => { $('panel').dataset.lobby = '1'; newGamePanel(true); }, craft: v => craftDo(v), sgr: v => strangerGive(v), qacc: v => { hostDo('qacc', { i: +v }); setTimeout(questBoard, 300); }, qdrop: () => { hostDo('qdrop'); closePanel(); }, upg: v => upgradeBuy(v), iuse: v => invUse(v), equip: v => { selectWeapon(v); invPanel(); }, rnote: v => readNote(+v), opt: v => setOpt(v), micT: () => { toggleMic().then(() => settingsPanel()); },
  setBack: () => { if (setFrom === 'pause') { closePanel(); pauseMenu(); } else closePanel(); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; AU.init(); AU.ui(); const f = ACT[b.dataset.a]; if (f) f(b.dataset.v); });
/* ---------- inventory ---------- */
function invPanel() {
  if (!S || S.phase === 'menu' || S.phase === 'ending' || S.phase === 'intro') return;
  const i = S.inv, W = (k, extra) => { const w = WEAP[k], own = i.w[k]; return `<div class="ic ${own ? '' : 'off'} ${P.w === k ? 'sel' : ''}"><b>${w.name}</b><span>${own ? (w.melee ? (k === 'axe' ? 'Ağaç keser' : 'Her zaman') : `${i.mag[k]} / ${i.ammo[w.ammo]} mermi`) : 'Yok'}</span>${own && P.w !== k ? `<button data-a="equip" data-v="${k}">Kuşan</button>` : own ? '<em>Elinde</em>' : ''}</div>`; };
  const C = (name, n, sub, act, lab) => `<div class="ic ${n ? '' : 'off'}"><b>${name}</b><span>${typeof n === 'number' ? '×' + n : n}${sub ? ' · ' + sub : ''}</span>${act && n ? `<button data-a="iuse" data-v="${act}">${lab}</button>` : ''}</div>`;
  panel(`<h2>Envanter <small class="dim">· ${i.cash}₺</small></h2>
  <h3>Silahlar</h3><div class="igrid">${WLIST.filter(k => !['spear', 'bow', 'club', 'tbow', 'bola'].includes(k) || isDino()).map(k => W(k)).join('')}</div>
  <h3>Hayatta kalma <small class="dim">(yiyecek ve su ekibin ortak deposu)</small></h3><div class="igrid">
  ${C('Yiyecek', i.food, '+15 can', 'eat', 'Ye')}${C('Su', i.water, '+kondisyon', 'drink', 'İç')}${C('İlk yardım', i.med, '+50 can', 'med', 'Kullan')}
  ${C('Gaz maskesi', i.mask ? (P.maskOn ? 'takılı' : 'çantada') : 0, i.filters + ' filtre', i.mask ? 'mask' : null, P.maskOn ? 'Çıkar' : 'Tak')}
  ${C('El feneri', i.flash ? '%' + Math.ceil(P.batt) : 0, i.batt + ' yedek pil', i.flash ? 'flash' : null, P.flOn ? 'Kapat' : 'Aç')}
  ${C('Radyo', i.radio ? 'var' : 0, 'sığınakta dinlenir')}${C('Telsiz', i.walkie ? 'var' : 0, 'Y basılı: konuş')}${C('Gece görüş', i.nvg ? 'var' : 0, 'N tuşu', i.nvg ? 'nv' : null, P.nv ? 'Kapat' : 'Aç')}${C('İşaret fişeği', i.flares, 'X: at', 'flare', 'At')}${C('Kamp ateşi', i.fires || 0, 'ısınma', 'fire', 'Yak')}${C('Kart destesi', i.cards ? 'var' : 0, 'moral')}</div>
  <h3>Malzeme <small class="dim">(K: üretim)</small></h3><div class="igrid">${C('Odun', i.wood, 'inşa / üretim')}${C('Hurda metal', i.metal, 'inşa / üretim')}${C('Kumaş', i.cloth, 'sargı, filtre')}${C('Kimyasal', i.chem, 'mermi, ilaç')}${C('Çiğ et', i.meat, 'pişirince yiyecek')}${C('Kirli su', i.dirty, 'kaynatınca su')}${C('9mm mermi', i.ammo.p)}${C('Fişek', i.ammo.s)}${C('Tüfek mermisi', i.ammo.r)}</div>
  <h3>Gizli belgeler ${i.notes.length}/3</h3><div class="igrid">${[1, 2, 3].map(n => i.notes.includes(n) ? `<div class="ic"><b>${NOTES[n].t}</b><button data-a="rnote" data-v="${n}">Oku</button></div>` : `<div class="ic off"><b>???</b><span>Bulunmadı</span></div>`).join('')}</div>
  <div class="row"><button data-a="close">Kapat (I)</button></div>`, 'invp');
}
function invUse(k) {
  const i = S.inv;
  if (k === 'eat' && i.food > 0) { if (P.hp >= 100) { toast('Karnın tok, canın dolu.', 2); return; } i.food--; P.hp = Math.min(100, P.hp + 15); AU.pickup(); vmAction('heal', .9); toast('Bir konserve yedin: +15 can', 2); }
  else if (k === 'drink' && i.water > 0) { i.water--; P.st = 100; P.hp = Math.min(100, P.hp + 5); AU.pickup(); toast('Su içtin: kondisyon doldu', 2); }
  else if (k === 'med') useMed();
  else if (k === 'mask') toggleMask();
  else if (k === 'flash') toggleFlash();
  else if (k === 'nv') toggleNV();
  else if (k === 'flare') { closePanel(); throwFlare(); return; }
  else if (k === 'fire') { lightFire(); return; }
  invPanel();
}
/* ---------- crafting ---------- */
const RES_N = { wood: 'odun', metal: 'metal', cloth: 'kumaş', chem: 'kimyasal', meat: 'çiğ et', dirty: 'kirli su', batt: 'pil', food: 'yiyecek', cash: '₺', hide: 'deri', bone: 'kemik', berry: 'meyve', narko: 'narkotik', seed: 'tohum', water: 'su', saddle: 'eyer' };
// the same resources go by other names in the Cretaceous: metal is stone, cloth is plant fibre
function setModeNames(dino) {
  Object.assign(RES_N, dino ? { metal: 'taş', cloth: 'lif', chem: 'reçine' } : { metal: 'metal', cloth: 'kumaş', chem: 'kimyasal' });
  BT[0].n = dino ? 'Kütük duvar' : 'Ahşap duvar'; BT[1].n = dino ? 'Taş duvar' : 'Metal duvar'; BT[2].n = dino ? 'Kazıklı barikat' : 'Dikenli barikat'; BT[3].n = dino ? 'Meşale direği (ışık)' : 'Ateş kazanı (ışık)';
}
const CRAFT = [
  { g: 'Yiyecek ve su', ic: 'campfire', l: [
    { id: 'cook', n: 'Et pişir', ic: 'meat', c: { meat: 2, wood: 1 }, d: '+2 yiyecek', f: i => i.food += 2 },
    { id: 'boil', n: 'Su kaynat', ic: 'droplet', c: { dirty: 2, wood: 1 }, d: '+2 temiz su', f: i => i.water += 2 },
    { id: 'stew', n: 'Büyük kazan çorba', ic: 'flame', c: { meat: 3, dirty: 2, wood: 2 }, d: '+4 yiyecek, +1 su', f: i => { i.food += 4; i.water += 1; } }] },
  { g: 'Tıbbi', ic: 'first-aid-kit', l: [
    { id: 'med', n: 'İlk yardım', ic: 'first-aid-kit', c: { cloth: 2, chem: 1 }, d: '+1 ilk yardım (+50 can)', f: i => i.med += 1 },
    { id: 'filter', n: 'Maske filtresi', ic: 'filter', c: { cloth: 1, chem: 1 }, d: '+1 filtre', f: i => i.filters += 1 },
    { id: 'mask', n: 'Gaz maskesi', ic: 'mask', c: { cloth: 3, metal: 2, chem: 1 }, d: 'Radyasyondan korur', f: i => { i.mask = 1; i.filters += 1; }, ok: i => !i.mask }] },
  { g: 'Mühimmat', ic: 'target', l: [
    { id: 'ap', n: '9mm mermi ×12', ic: 'target', c: { metal: 2, chem: 1 }, d: 'Tabanca', f: i => i.ammo.p += 12 },
    { id: 'as', n: 'Fişek ×6', ic: 'target', c: { metal: 2, chem: 1, cloth: 1 }, d: 'Pompalı', f: i => i.ammo.s += 6 },
    { id: 'ar', n: 'Tüfek mermisi ×10', ic: 'target', c: { metal: 3, chem: 2 }, d: 'Piyade tüfeği', f: i => i.ammo.r += 10 },
    { id: 'bat', n: 'Pil', ic: 'battery-2', c: { metal: 1, chem: 2 }, d: 'Fener için', f: i => i.batt += 1 },
    { id: 'fire', n: 'Kamp ateşi', ic: 'campfire', c: { wood: 4 }, d: 'Envanterden yak: ısıtır, akıl sağlığını düzeltir', f: i => i.fires = (i.fires || 0) + 1 },
    { id: 'flare', n: 'İşaret fişeği ×2', ic: 'flame', c: { chem: 1, cloth: 1 }, d: 'X: at. Kırmızı ışık, zombileri kendine çeker', f: i => i.flares += 2 }] },
  { g: 'Ekipman', ic: 'backpack', l: [
    { id: 'walkie', n: 'Telsiz', ic: 'microphone', c: { metal: 3, chem: 1, batt: 2 }, d: 'Y (basılı): uzaktaki takıma konuş. Cızırtısını zombiler de duyar', f: i => i.walkie = 1, ok: i => !i.walkie },
    { id: 'nvg', n: 'Gece görüş gözlüğü', ic: 'moon', c: { metal: 4, chem: 3, batt: 2, cash: 120 }, d: 'N: karanlıkta gör. Pil harcar', f: i => i.nvg = 1, ok: i => !i.nvg }] },
  { g: 'Silahlar', ic: 'sword', l: [
    { id: 'axe', n: 'Balta', ic: 'axe', c: { wood: 3, metal: 2 }, d: 'Sessiz yakın dövüş, ağaç keser', f: i => i.w.axe = 1, ok: i => !i.w.axe },
    { id: 'pistol', n: 'Tabanca', ic: 'target', c: { metal: 6, chem: 2 }, d: '12 mermilik şarjör', f: i => { i.w.pistol = 1; i.mag.pistol = 0; i.ammo.p += 12; }, ok: i => !i.w.pistol },
    { id: 'shotgun', n: 'Pompalı tüfek', ic: 'target', c: { metal: 10, wood: 4, chem: 3 }, d: 'Yakında devleri bile durdurur', f: i => { i.w.shotgun = 1; i.mag.shotgun = 0; i.ammo.s += 6; }, ok: i => !i.w.shotgun },
    { id: 'rifle', n: 'Piyade tüfeği', ic: 'target', c: { metal: 16, wood: 4, chem: 5 }, d: 'Uzak menzil', f: i => { i.w.rifle = 1; i.mag.rifle = 0; i.ammo.r += 10; }, ok: i => !i.w.rifle }] },
  { g: 'Araç', ic: 'car', l: [
    { id: 'car', n: 'Hurda kamyonet', ic: 'car', c: { metal: 20, wood: 6, chem: 4, batt: 2 }, d: 'Sığınak kapısına park edilir', car: 'pickup', ok: () => CARS.filter(c => !c.dead).length < 4 },
    { id: 'armor', n: 'Zırhlı araç', ic: 'tank', c: { metal: 45, chem: 10, batt: 4, cash: 300 }, d: 'Çok dayanıklı, zombi ezer', car: 'armored', ok: () => CARS.filter(c => !c.dead).length < 4 },
    { id: 'fix', n: 'Araç tamiri', ic: 'tool', c: { metal: 6, chem: 1 }, d: 'En yakın aracı tamir eder', fix: 1, ok: () => CARS.some(c => !c.dead && c.hp < c.maxhp) },
    { id: 'carmor', n: 'Zırh kaplama', ic: 'shield', c: { metal: 15, chem: 2 }, d: 'Yakındaki araç: hasar yarıya iner', f: () => carUpgrade(1), ok: () => { const c = nearestCar(); return c && !(c.up & 1); } },
    { id: 'cram', n: 'Ezici tampon', ic: 'barrier-block', c: { metal: 12, wood: 4 }, d: 'Yakındaki araç: zombileri biçer, yavaşlamaz', f: () => carUpgrade(2), ok: () => { const c = nearestCar(); return c && !(c.up & 2); } },
    { id: 'cgun', n: 'Tavan makinelisi', ic: 'target', c: { metal: 18, chem: 4, cash: 200 }, d: 'Sürerken ateş et (tüfek mermisi)', f: () => carUpgrade(4), ok: () => { const c = nearestCar(); return c && !(c.up & 4); } }] }];
const craftList = () => isDino() ? DCRAFT : CRAFT;
const crafty = (k, v) => k === 'cash' ? S.inv.cash >= v : (S.inv[k] || 0) >= v;
const ccost = r => S.flags && S.flags.up_shop ? Object.fromEntries(Object.entries(r.c).map(([k, v]) => [k, k === 'cash' ? v : Math.max(1, Math.ceil(v * .75))])) : r.c;
function craftPanel() {
  if (!S || S.phase === 'menu' || S.phase === 'ending' || S.phase === 'intro') return;
  const i = S.inv;
  const res = (isDino() ? ['wood', 'metal', 'cloth', 'hide', 'bone', 'meat', 'berry', 'narko', 'seed', 'dirty'] : ['wood', 'metal', 'cloth', 'chem', 'meat', 'dirty', 'batt']).map(k => `<span class="rs">${RES_N[k]} <b>${i[k] || 0}</b></span>`).join('');
  panel(`<h2>Üretim</h2>${isDino() ? `<div class="row"><button data-a="dark">Karakter · Sv ${arkS().lv} (${arkS().ep} EP)</button><button data-a="dtames">Evciller</button></div>` : ''}<p class="dim rsl">${res}<span class="rs">para <b>${i.cash}₺</b></span></p>` + craftList().map(g => `<h3>${ic(g.ic)} ${g.g}</h3><div class="igrid">` + g.l.map(r => {
    const can = Object.entries(ccost(r)).every(([k, v]) => crafty(k, v)) && (!r.ok || r.ok(i));
    const cost = Object.entries(ccost(r)).map(([k, v]) => `<em class="${crafty(k, v) ? '' : 'no'}">${v} ${RES_N[k]}</em>`).join(' ');
    if (!engKnown(r.id)) { const e = ENG[r.id], A = arkS(); return `<div class="ic cr off"><b>${ic(r.ic)}${r.n}</b><span>🔒 Engram: Sv ${e[0]} · ${e[1]} EP</span><button data-a="dlearn" data-v="${r.id}" ${A.lv >= e[0] && A.ep >= e[1] ? '' : 'disabled'}>Öğren</button></div>`; }
    return `<div class="ic cr ${can ? '' : 'off'}"><b>${ic(r.ic)}${r.n}</b><span>${r.d}</span><span class="cost">${cost}</span><button data-a="craft" data-v="${r.id}" ${can ? '' : 'disabled'}>Üret</button></div>`;
  }).join('') + '</div>').join('') + `<div class="row"><button data-a="close">Kapat (K)</button></div>`, 'invp craftp');
}
function craftDo(id) {
  let r = null; for (const g of craftList()) for (const x of g.l) if (x.id === id) r = x;
  if (!r) return; const i = S.inv;
  if (!engKnown(id)) { toast('Engram öğrenilmedi: Karakter (L)', 2); return; }
  if (!Object.entries(ccost(r)).every(([k, v]) => crafty(k, v)) || (r.ok && !r.ok(i))) { toast('Malzeme yetersiz', 1.5); return; }
  for (const [k, v] of Object.entries(ccost(r))) i[k] -= v;
  if (r.f) r.f(i);
  if (r.car || r.fix) { if (isClient()) csend({ t: 'act', a: 'craftw', k: r.car || 'fix' }); else craftWorld(r.car || 'fix'); }
  AU.chop(); setTimeout(() => AU.metal(), 250); vmAction('pickup', .5); NET.dirty = true;
  toast('Üretildi: ' + r.n, 2); arkXP(4); craftPanel();
}
function craftWorld(k) {
  if (k === 'fix') { let best = null, bd = 1e9; for (const c of CARS) if (!c.dead) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } } if (best) best.hp = best.maxhp; }
  else { const n = CARS.filter(c => !c.dead).length; CARS.push(mkCar(k, -6 + n * 4.5, 22, Math.PI / 2)); btoast((k === 'armored' ? 'Zırhlı araç' : 'Kamyonet') + ' sığınak kapısının önünde hazır.', 4); }
  NET.dirty = true;
}
/* ---------- in-game settings ---------- */
const OPTS = {
  preset: { n: 'Hazır ayar', vals: PRESET_ORDER, lab: v => QUALS[v].name, get: () => SET.q, set: v => applyPreset(v) },
  cap: { n: 'FPS sınırı', vals: [0, 60, 45, 30], lab: v => v ? v + ' FPS' : 'Sınırsız', get: () => SET.cap, set: v => { SET.cap = v; }, d: '30 FPS telefonu çok daha az ısıtır ve şarjı uzatır.' },
  cool: { n: 'Isınma önleyici', vals: [true, false], lab: v => v ? 'Açık' : 'Kapalı', get: () => SET.cool, set: v => { SET.cool = v; ADAPT.k = 1; }, d: 'Oyun kasarsa çözünürlüğü kendiliğinden düşürür, menüdeyken ekranı yavaşlatır. Telefon ısınıyorsa açık tut.' },
  g_scale: { n: 'Çözünürlük', vals: [.5, .6, .7, .85, 1], lab: v => '%' + Math.round(v * 100), d: 'Düşürmek telefonda en çok hız kazandıran ayar.' },
  g_dpr: { n: 'Keskinlik', vals: [1, 1.25, 1.5, 2], lab: v => v + 'x', d: 'Yüksek ekranlarda daha net, ama daha ağır.' },
  g_shadow: { n: 'Gölgeler', vals: [0, 1, 2], lab: v => ['Kapalı', 'Güneş', 'Güneş + fener'][v] },
  g_post: { n: 'Sinematik efektler', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Renk ayarı, vinyet, film greni, renk kayması.' },
  g_bloom: { n: 'Işık parlaması', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Bazı telefonlarda ekranı karartabilir; olursa kapat.' },
  g_grit: { n: 'Film greni', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı' },
  g_shafts: { n: 'Işık huzmeleri', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Fenerin ve lambaların sisteki ışık hüzmesi.' },
  g_ao: { n: 'Ortam gölgesi (AO)', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Köşelerde yumuşak gölge. Çok ağır: sadece güçlü cihazlar.' },
  g_rag: { n: 'Fiziksel ölüm (ragdoll)', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Cesetler vurulduğu yöne fiziksel olarak düşer.' },
  g_gore: { n: 'Vahşet', vals: [0, 1], lab: v => v ? 'Açık' : 'Kapalı', d: 'Kafa ve kol kopması, et parçaları.' },
  g_ash: { n: 'Kül yağışı', vals: [0, 120, 260, 420, 650], lab: v => ['Yok', 'Az', 'Orta', 'Yoğun', 'Fırtına'][[0, 120, 260, 420, 650].indexOf(v)] || v },
  g_fogk: { n: 'Görüş mesafesi', vals: [1.25, 1.1, 1, .88, .75], lab: v => ({ 1.25: 'Çok yakın', 1.1: 'Yakın', 1: 'Normal', .88: 'Uzak', .75: 'Çok uzak' })[v] || v },
  aim: { n: 'Nişan kilidi', vals: ['off', 'manual', 'auto'], lab: v => ({ off: 'Kapalı', manual: 'Tuşla kilitle', auto: 'Otomatik (kilitle + ateş)' })[v], get: () => SET.aim || 'off', set: v => { SET.aim = v; AIM.t = null; document.body.classList.toggle('aimbtn', v === 'manual'); }, d: 'Tuşla: hedef düğmesine (PC: X) basınca en yakın zombiye kilitlenir. Otomatik: görüşe giren zombiye kendisi döner ve ateş eder.' },
  micMode: { n: 'Mikrofon modu', vals: ['auto', 'ptt', 'open'], lab: v => ({ auto: 'Konuşunca açılır', ptt: 'Bas-konuş', open: 'Hep açık' })[v], get: () => SET.micMode || 'auto', set: v => { SET.micMode = v; VC.ptt = false; }, d: 'Bas-konuş: mikrofon tuşunu (PC: T) basılı tutarken duyulursun. Gürültüde en temizi.' },
  micGate: { n: 'Mikrofon hassasiyeti', vals: [.6, 1, 1.6, 2.4], lab: v => ({ .6: 'Çok hassas', 1: 'Normal', 1.6: 'Az hassas', 2.4: 'Sadece net ses' })[v], get: () => SET.micGate || 1, set: v => { SET.micGate = v; }, d: 'Arka plan sesi seni açıyorsa azalt. Sesin kesiliyorsa artır.' },
  voice: { n: 'Radyo seslendirme', vals: [true, false], lab: v => v ? 'Açık' : 'Kapalı', get: () => SET.voice, set: v => { SET.voice = v; } },
  fps: { n: 'FPS göstergesi', vals: [false, true], lab: v => v ? 'Açık' : 'Kapalı', get: () => SET.fps, set: v => { SET.fps = v; } }
};
const SLIDERS = {
  fov: { n: 'Görüş açısı', min: 60, max: 95, step: 1, lab: v => Math.round(v) + '°' },
  sens: { n: 'Bakış hassasiyeti', min: .3, max: 2.5, step: .05, lab: v => (+v).toFixed(2) },
  vol: { n: 'Ses seviyesi', min: 0, max: 1, step: .05, lab: v => '%' + Math.round(v * 100) },
  mus: { n: 'Müzik', min: 0, max: 1, step: .05, lab: v => '%' + Math.round(v * 100) }
};
let setFrom = null;
function settingsPanel(from) {
  if (from) setFrom = from;
  const row = (k) => { const o = OPTS[k], cur = o.get ? o.get() : SET[k] != null ? SET[k] : (k.startsWith('g_') ? Q()[k.slice(2)] : SET[k]); return `<div class="setrow"><span>${o.n}${o.d ? `<small>${o.d}</small>` : ''}</span><button data-a="opt" data-v="${k}">${o.lab(cur)}</button></div>`; };
  const sl = (k) => { const o = SLIDERS[k], v = SET[k]; return `<div class="setrow"><span>${o.n}</span><label class="rng"><input type="range" data-s="${k}" min="${o.min}" max="${o.max}" step="${o.step}" value="${v}"><b>${o.lab(v)}</b></label></div>`; };
  panel(`<h2>Ayarlar</h2><p class="dim">Değişiklikler anında uygulanır${S && S.phase !== 'menu' ? ', arkada oyunda görebilirsin' : ''}. Kasma olursa önce <b>Çözünürlük</b> ve <b>Gölgeler</b>'i düşür.</p>
  <h3>Performans ve ısınma</h3>${['cool', 'cap'].map(row).join('')}
  <h3>Grafik · ${Q().name}</h3>${['preset', 'g_scale', 'g_dpr', 'g_shadow', 'g_post', 'g_bloom', 'g_shafts', 'g_ao', 'g_rag', 'g_gore', 'g_grit', 'g_ash', 'g_fogk'].map(row).join('')}
  <h3>Kontrol ve ses</h3>${['aim'].map(row).join('')}${['fov', 'sens', 'vol', 'mus'].map(sl).join('')}${['micMode', 'micGate', 'voice', 'fps'].map(row).join('')}
  <div class="setrow"><span>Mikrofon<small>Açıkken mutantlar gerçek sesini duyar.</small></span><button data-a="micT">${VC.enabled ? 'Açık' : 'Kapalı'}</button></div>
  <div class="row"><button data-a="setBack">${setFrom === 'pause' ? 'Geri' : 'Tamam'}</button></div>`, 'setp');
}
function setOpt(k) {
  const o = OPTS[k]; if (!o) return; const cur = o.get ? o.get() : SET[k] != null ? SET[k] : (k.startsWith('g_') ? Q()[k.slice(2)] : SET[k]); const i = o.vals.indexOf(cur); const v = o.vals[(i + 1) % o.vals.length];
  if (o.set) o.set(v); else { SET[k] = v; SET.custom = true; }
  saveSet(); settingsPanel();
  try { refreshMenu(); } catch (e) { }
}
document.addEventListener('input', e => {
  const k = e.target && e.target.dataset && e.target.dataset.s; if (!k || !SLIDERS[k]) return;
  SET[k] = +e.target.value; const b = e.target.parentNode.querySelector('b'); if (b) b.textContent = SLIDERS[k].lab(SET[k]);
  if (k === 'vol' && AU.master) AU.master.gain.value = SET.vol;
  saveSet();
});
function pauseMenu() {
  if (!S || S.ui || S.phase === 'ending' || S.phase === 'menu') return;
  panel(`<h2>${isMP() ? 'Menü <small class="dim">(oyun arkada devam ediyor · oda ' + NET.code + ')</small>' : 'Duraklatıldı'}</h2><div class="col"><button data-a="resume">Devam</button><button data-a="photo">Fotoğraf modu</button>${P.traitor ? '<button data-a="trmenu" class="creepy">Hain menüsü</button>' : ''}<button data-a="settings">Ayarlar · grafik, ses, kontrol</button><button class="ghost" data-a="menu">Ana menü (kayıt: gün başı)</button></div>${helpHtml()}`);
}
function helpHtml() {
  return `<div class="help"><p><b>WASD</b> yürü · <b>Fare</b> bak · <b>Sol tık</b> ateş/vur · <b>Shift</b> koş (GÜRÜLTÜ) · <b>C</b> eğil (sessiz)</p>
  <p><b>I</b> envanter · <b>E</b> (basılı) etkileşim · <b>F</b> el feneri · <b>R</b> şarjör · <b>1-4</b> silahlar · <b>H</b> ilk yardım · <b>G</b> gaz maskesi</p>
  <p><b>B</b> inşa modu (<b>Z/X</b> parça, <b>R</b> döndür, <b>tık</b> yerleştir) · <b>Q</b> ekip: takip/bekle · <b>V</b> bağır (yem) · <b>M</b> harita · <b>K</b> üretim · <b>N</b> gece görüş · <b>X</b> işaret fişeği · <b>Y</b> (basılı) telsiz · yerdeyken <b>H</b>: kendini sar · yapıya bakıp <b>E</b> basılı: sök (malzeme geri) · <b>Esc</b> duraklat</p>
  <p class="dim">Mutantlar KÖR. Işık seni ele vermez, SES verir. Mikrofonu açarsan kendi sesin de duyulur.</p></div>`;
}

/* ================= MAP ================= */
function drawMap() {
  const c = $('map'), W = c.width = Math.min(innerWidth, innerHeight * 1.2) * devicePixelRatio, H = c.height = W * .9, g = c.getContext('2d');
  c.style.width = W / devicePixelRatio + 'px'; c.style.height = H / devicePixelRatio + 'px';
  if (isDino()) { dinoMapDraw(g, W, H); return; }
  const x0 = WX0, x1 = WX1, z0 = WX0, z1 = WX1, sx = W / (x1 - x0), sz = H / (z1 - z0);
  const X = x => (x - x0) * sx, Z = z => (z - z0) * sz;
  g.fillStyle = '#2b2925'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#4c4943'; g.lineWidth = 9 * sx;
  for (const z of ROADS_Z) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
  for (const x of ROADS_X) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
  g.fillStyle = 'rgba(90,255,60,.15)'; for (const r of RAD) { g.beginPath(); g.arc(X(r.x), Z(r.z), r.r * sx, 0, TAU); g.fill(); }
  g.font = `${Math.round(12 * devicePixelRatio)}px Oswald, sans-serif`; g.textAlign = 'center';
  for (const l of LANDMARKS) {
    if (l.id === 'metro' && !S.flags.market) continue;
    if (l.id === 'reactor' && !S.flags.boss) continue;
    const col = l.id === 'home' ? '#e8c34a' : l.id === 'reactor' || l.id === 'nest' ? '#7aff4a' : l.id === 'stad' ? '#7ab8ff' : '#ffffff', k = devicePixelRatio;
    const icn = l.ic || { home: 'home', super: 'shopping-cart', police: 'shield', hosp: 'building-hospital', gas: 'gas-station', metro: 'train', stad: 'helicopter', reactor: 'radioactive' }[l.id] || 'map-2';
    g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(X(l.x), Z(l.z), 11 * k, 0, TAU); g.fill();
    drawIcon(g, icn, X(l.x), Z(l.z), 15 * k, col, 2); g.fillStyle = col; g.fillText(l.name, X(l.x), Z(l.z) - 15 * k);
  }
  g.fillStyle = '#c89a5a'; for (const s of STRUCTS) g.fillRect(X(s.x) - 2, Z(s.z) - 2, 4, 4);
  if (S.flags.q && S.flags.q.x != null && !S.flags.q.have) { g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(X(S.flags.q.x), Z(S.flags.q.z), 12 * devicePixelRatio, 0, TAU); g.fill(); drawIcon(g, 'target', X(S.flags.q.x), Z(S.flags.q.z), 18 * devicePixelRatio, '#ffd23a', 2.4); }
  for (const cc of CARS) if (!cc.dead) drawIcon(g, cc.type === 'armored' ? 'tank' : 'car', X(cc.x), Z(cc.z), 13 * devicePixelRatio, cc.type === 'armored' ? '#b8c89a' : '#ff8a6a', 2);
  g.fillStyle = '#e8c34a'; for (const r of RP.values()) if (r.zone === 'out') { g.beginPath(); g.arc(X(r.x), Z(r.z), 4 * devicePixelRatio, 0, TAU); g.fill(); g.fillText(r.name, X(r.x), Z(r.z) - 7 * devicePixelRatio); }
  g.fillStyle = '#9ad'; for (const a of ALLY) if (a.alive && a.zone === 'out') { g.beginPath(); g.arc(X(a.x), Z(a.z), 3 * devicePixelRatio, 0, TAU); g.fill(); }
  if (P.zone === 'out') {
    const px = X(P.car ? P.car.x : P.x), pz = Z(P.car ? P.car.z : P.z), yw = P.car ? P.car.yaw + P.lookYaw : P.yaw;
    g.save(); g.translate(px, pz); g.rotate(-yw); g.fillStyle = '#fff'; g.beginPath(); const k = devicePixelRatio; g.moveTo(0, -10 * k); g.lineTo(6 * k, 7 * k); g.lineTo(-6 * k, 7 * k); g.fill(); g.restore();
  }
  g.fillStyle = '#d8d2c4'; g.textAlign = 'left'; g.fillText(P.zone === 'out' ? 'Kuzey yukarıda · M ile kapat' : 'Yeraltındasın · M ile kapat', 12, H - 12);
}
function toggleMap() { if (!S || S.phase === 'menu' || S.phase === 'ending' || (S.ui && S.ui !== 'map')) return; const m = $('map'); if (m.hidden) { m.hidden = false; S.ui = 'map'; drawMap(); } else { m.hidden = true; S.ui = null; } }

// ---- 5_sim.js
/* ================= NOISE / HEARING ================= */
function noise(x, z, r, src, loud) {
  if (src === P && P.zmb) return;
  if (src === P) { P.noise = Math.max(P.noise, r); P.lastNoiseT = T; } else if (src) src.lastNoiseT = T;
  if (isClient()) { if (src === P && P.zone === 'out') csend({ t: 'n', x: r2(x), z: r2(z), r: Math.round(r), l: loud ? 1 : 0 }); return; }
  for (const m of MONS) {
    if (!m.alive || m.flee) continue;
    if (m.dino) { const dd = Math.hypot(x - m.x, z - m.z), R2 = r * DINOS[m.sp].A.hear; if (dd < R2 && src !== m) dinoHear(m, x, z, r, src, loud || dd < R2 * .5); continue; }
    const d = Math.sqrt(dist2(x, z, m.x, m.z)), R_ = r * MDEF[m.type].hear * (nevOn('rain') ? .6 : 1);
    if (d > R_) continue;
    hearM(m, x, z, src, loud || d < R_ * .55);
  }
}
function hearM(m, x, z, src, strong) {
  const was = m.state;
  m.tx = x + rr(-1, 1); m.tz = z + rr(-1, 1); m.src = src; m.heardT = T;
  if (was === 'attack') return;
  if (strong || was === 'chase') m.state = 'chase'; else m.state = 'invest';
  if (was === 'idle' || was === 'sniff') {
    const s = spat(m.x, m.z);
    if (m.type === 'screamer' && (!m.screamed || T - m.screamed > 12)) { m.screamed = T; AU.screech(s[0] * 1.3, s[1]); setTimeout(() => noise(m.x, m.z, 45, null, true), 350); }
    else if (m.type === 'boss') AU.roar(.5 + s[0] * .5);
    else if (m.state === 'chase' && s[2] < 40) { AU.scream(Math.min(1.2, s[0] * 1.4 + .25), s[1]); m.voice = rr(.8, 1.6); }
    else if (R() < .35) AU.moan(s[0], s[1]); else AU.growl(s[0] * .9, s[1], m.type === 'crawler' ? 1.3 : 1);
  }
}

/* ================= MIC ================= */
const MIC = { lvl: 0, t: 0, talk: false };
function updateMic(dt) {
  if (!VC.enabled) { MIC.lvl = 0; return; }
  MIC.lvl = Math.max(VC.talking ? VC.rms : 0, MIC.lvl * .9); MIC.t -= dt;
  if (VC.talking && VC.rms > .02 && MIC.t <= 0 && P.zone === 'out' && P.alive) { MIC.t = .3; noise(P.x, P.z, Math.min(38, 6 + VC.rms * 140), P); }
}

/* ================= PLAYER ================= */
const lerpA = (a, b, t) => { let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * clamp(t, 0, 1); };
function canAct() { return S.phase === 'scramble' || S.phase === 'day' || S.phase === 'siege'; }
function look() {
  const k = .0023 * SET.sens;
  VMS.lmx = (VMS.lmx || 0) + INP.mx; VMS.lmy = (VMS.lmy || 0) + INP.my; AIM.mv += Math.abs(INP.mx) + Math.abs(INP.my);
  if (P.car) { P.lookYaw = clamp(P.lookYaw - INP.mx * k, -2.2, 2.2); }
  else if (S.phase !== 'intro' && S.phase !== 'dead' && P.alive) P.yaw -= INP.mx * k;
  if (S.phase !== 'intro' && S.phase !== 'dead' && P.alive) P.pitch = clamp(P.pitch - INP.my * k, -1.45, 1.45);
  INP.mx = 0; INP.my = 0;
}
function updatePlayer(dt) {
  if (P.car) { updateDrive(dt); return; }
  if (P.ride && isDino()) { if (rideUpdate(dt)) return; }
  if (P.hidden) { P.vx = P.vz = 0; P.eye = lerp(P.eye, 1.15, dt * 6); const h = P.hidden; let d = ((P.yaw - h.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; P.yaw = h.yaw + clamp(d, -1.1, 1.1); return; }
  let mx = 0, mz = 0; const k = INP.k;
  if (k.KeyW || k.ArrowUp) mz += 1; if (k.KeyS || k.ArrowDown) mz -= 1; if (k.KeyA || k.ArrowLeft) mx -= 1; if (k.KeyD || k.ArrowRight) mx += 1;
  mx += INP.jx; mz += INP.jy;
  const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
  P.crouch = !!INP.crouch;
  P.sprint = (INP.sprint || k.ShiftLeft || k.ShiftRight) && mz > .3 && P.st > 3 && !P.crouch;
  if (P.down) { P.sprint = false; P.crouch = true; }
  if (P.zmb) { P.st = 100; P.crouch = false; }
  const spd = P.zdead ? 0 : P.zmb ? (P.sprint ? 6.4 : 3.6) * (P.zmb === 2 ? 1.08 : 1) : P.down ? .55 : P.crouch ? 1.45 : P.sprint ? 5.9 : 3.1;
  const f = fwd(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw), wk_ = weightK();
  const tvx = (f[0] * mz + rx * mx) * spd * wk_, tvz = (f[1] * mz + rz * mx) * spd * wk_;
  const a = Math.min(1, dt * 10); P.vx = lerp(P.vx || 0, tvx, a); P.vz = lerp(P.vz || 0, tvz, a);
  // jump + gravity
  if (INP.jump) { INP.jump = false; if ((P.y || 0) <= .001 && !P.crouch && !P.down && P.st > 8) { P.vy = 4.6; P.st -= 8; AU.step(.6, P.zone === 'out'); } }
  if ((P.y || 0) > 0 || (P.vy || 0) > 0) { P.vy = (P.vy || 0) - 13.5 * dt; P.y = (P.y || 0) + P.vy * dt; if (P.y <= 0) { const imp = -P.vy; P.y = 0; P.vy = 0; if (imp > 3) { AU.thud(.45, 0); shake(.15); noise(P.x, P.z, 7, P); } } }
  collide(P.x + P.vx * dt, P.z + P.vz * dt, .32, P.y || 0); P.x = CX; P.z = CZ;
  const sp = Math.hypot(P.vx, P.vz);
  P.st = clamp(P.st + (P.sprint && sp > 1 ? -16 * (1 - stK('sta') * .06) : 11) * dt, 0, 100);
  P.eye = lerp(P.eye, P.down ? .42 : P.crouch ? 1.05 : 1.65, dt * (P.down ? 4 : 10));
  if (sp > .4) {
    P.bob += dt * sp * 2.1; P.stepT += sp * dt;
    if (P.stepT > (P.sprint ? .95 : .72)) {
      P.stepT = 0; AU.step(P.crouch ? .25 : P.sprint ? 1.25 : .7, P.zone === 'out'); footstepFx(P.x, P.z, P.yaw, 1);
      noise(P.x, P.z, P.crouch ? 1.2 : P.sprint ? 15 : 5.5, P);
    }
  }
}
function updateWeapon(dt) {
  P.cd -= dt; P.swing = Math.max(0, P.swing - dt * 2.8); P.recoil = Math.max(0, P.recoil - dt * 7); P.muzzle -= dt;
  if (P.rel > 0) { P.rel -= dt; if (P.rel <= 0) finishReload(); }
  if (!S.inv.w[P.w]) P.w = 'fist';
  if (P.ride) { if (INP.firePressed || INP.fire) rideBite(); INP.firePressed = false; return; }
  if (P.zmb || P.hidden) { if (P.hidden) INP.firePressed = false; return; }
  if (P.down && P.w !== 'pistol') { INP.firePressed = false; return; }
  const W = WEAP[P.w];
  if (BUILD.on) { if (INP.firePressed) placeBuild(); INP.firePressed = false; return; }
  const want = W.auto ? INP.fire : INP.firePressed; INP.firePressed = false;
  if (want && P.cd <= 0 && P.rel <= 0 && canAct()) {
    if (P.zone === 'market' || (P.zone === 'bunker' && !W.melee)) { if (INP.fireWarn !== S.day) { INP.fireWarn = S.day; toast(P.zone === 'market' ? 'Rıza: "Burada silah çeken dışarı atılır."' : 'Sığınakta ateş etmek mi? Kulaklarımız...', 3); } P.cd = .5; return; }
    fire(W);
  }
}

/* ---------- aim lock (mostly for phones): manual = a button locks on, auto = locks and shoots by itself ---------- */
const AIM = { t: null, auto: false, err: 9, mv: 0, cool: 0 };
function aimPoint(t) { if (t.isRemote) return [t.x, 1.35, t.z]; if (t.dino) return dinoParts(t).chest; const sc = (MDEF[t.type] && MDEF[t.type].sc) || 1, h = t.type === 'crawler' ? .5 : t.type === 'boss' ? 4.6 : 1.42 * sc; return [t.x, (t.y || 0) + h, t.z]; }
function aimTargets() { const L = []; for (const m of MONS) if (m.alive && !m.hideCh && !m.tamed && !m.ko) L.push(m); for (const r of RP.values()) if (r.zmb && r.alive && r.zone === P.zone) L.push(r); return L; }
function aimValid(t, cone, range) {
  if (!t || !t.alive || (t.isRemote && !t.zmb)) return null;
  const p = aimPoint(t), dx = p[0] - P.x, dy = p[1] - P.eye, dz = p[2] - P.z, d = Math.hypot(dx, dz), d3 = Math.hypot(d, dy);
  if (d > range || d3 < .3) return null;
  const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, d), ea = Math.abs(((yaw - P.yaw + Math.PI * 3) % TAU) - Math.PI), err = Math.hypot(ea, pitch - P.pitch);
  if (err > cone) return null;
  const hit = rayCol(P.x, P.eye, P.z, dx / d3, dy / d3, dz / d3, d3); if (hit != null && isFinite(hit) && hit < d3 - .6) return null;
  return { yaw, pitch, err, d };
}
function aimPick(cone, range) { let best = null, bs = 1e9; for (const t of aimTargets()) { const v = aimValid(t, cone, range); if (!v) continue; const sc = v.err * 6 + v.d * .02; if (sc < bs) { bs = sc; best = t; } } return best; }
function aimToggle() {
  if ((SET.aim || 'off') === 'off') { toast('Nişan kilidi kapalı (Ayarlar > Nişan kilidi)', 2); return; }
  if (AIM.t) { AIM.t = null; return; }
  const W = WEAP[P.w] || WEAP.fist; AIM.t = aimPick(.7, W.melee ? W.range + 1 : Math.min(W.range, 55)); if (!AIM.t) toast('Görüş alanında hedef yok', 1.2); else AU.ui && AU.ui();
}
function aimAssist(dt) {
  const mode = SET.aim || 'off', W = WEAP[P.w] || WEAP.fist;
  if (AIM.firing) { INP.fire = false; AIM.firing = false; }
  if (mode === 'off' || P.zone !== 'out' || !P.alive || P.zmb || P.car || P.hidden || CS.on || BUILD.on || S.ui || (S.phase !== 'day' && S.phase !== 'siege')) { AIM.t = null; return; }
  // you turning the camera yourself always wins: a real swipe breaks the lock, and auto waits a moment before grabbing again
  AIM.mv *= Math.max(0, 1 - dt * 6); AIM.cool -= dt;
  if (AIM.mv > 45) { AIM.t = null; AIM.mv = 0; AIM.cool = 1.6; }
  const range = W.melee ? W.range + 1 : Math.min(W.range, 55);
  let v = AIM.t && aimValid(AIM.t, 1.0, range * 1.15);
  if (!v) { AIM.t = null; if (mode === 'auto' && AIM.cool <= 0) { AIM.t = aimPick(.55, range); v = AIM.t && aimValid(AIM.t, .55, range); } }
  if (!v) { AIM.err = 9; return; }
  // turn toward it fast but not instantly (still feels like aiming)
  const k = Math.min(1, dt * (mode === 'auto' ? 10 : 14));
  P.yaw = lerpA(P.yaw, v.yaw, k); P.pitch += (v.pitch - P.pitch) * k; AIM.err = v.err;
  if (mode === 'auto' && v.err < (P.w === 'shotgun' ? .08 : .04) && P.cd <= 0 && P.rel <= 0) {
    if (W.melee ? v.d < W.range + .3 : true) { if (W.auto) { INP.fire = true; AIM.firing = true; } else INP.firePressed = true; }
  }
}
function drawLock() {
  const el = $('lockm'); if (!el) return;
  if (!AIM.t || !AIM.t.alive) { if (!el.hidden) el.hidden = true; return; }
  const p = aimPoint(AIM.t); _tv.set(p[0], p[1], p[2]).applyMatrix4(camera.matrixWorldInverse); if (_tv.z > -.3) { el.hidden = true; return; }
  _tv.applyMatrix4(camera.projectionMatrix); el.hidden = false;
  el.style.transform = `translate(${((_tv.x * .5 + .5) * innerWidth) | 0}px,${((1 - (_tv.y * .5 + .5)) * innerHeight) | 0}px)`;
  el.classList.toggle('on', AIM.err < .06);
}
function camDir() {
  const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch), cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
  return { f: [-sy * cp, sp, -cy * cp], u: [sy * sp, cp, cy * sp], r: [cy, 0, -sy] };
}
function fire(W) {
  const cd = camDir(), ox = P.x, oy = P.eye, oz = P.z;
  if (!W.melee) { S.lastShotDay = S.day; S.killsAtShot = S.kills; }
  if (W.melee) {
    P.cd = W.rate; P.swing = 1; AU.swing(); noise(P.x, P.z, W.noise, P);
    const f = fwd(P.yaw); let best = null, bd = W.range;
    for (const m of MONS) if (m.alive) {
      const dx = m.x - P.x, dz = m.z - P.z, dl = Math.hypot(dx, dz), d = dl - .45 * m.sc;
      if (d < bd && (dx * f[0] + dz * f[1]) / Math.max(.01, dl) > .5) { best = m; bd = d; }
    }
    if (best) { setTimeout(() => { if (best.alive) { hitMon(best, W.dmg, P.x, P.z, P); AU.chop(); } }, 120); return; }
    if (P.w === 'axe') for (const t of (isDino() ? JTREES : TREES)) if (!S.cut[t.id] && t.kind !== 'giant') {
      const dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz);
      if (d < 2.4 && (dx * f[0] + dz * f[1]) / d > .4) { setTimeout(() => chopTree(t), 150); break; }
    }
    return;
  }
  if (S.inv.mag[P.w] <= 0) { AU.dry(); P.cd = .3; if (S.inv.ammo[W.ammo] > 0) reload(); else toast('Mermi yok!', 1.5); return; }
  S.inv.mag[P.w]--; P.cd = W.rate; P.recoil = 1; P.muzzle = .06;
  P.pitch = clamp(P.pitch + W.kick, -1.4, 1.4); P.yaw += rr(-1, 1) * W.kick * .35;
  if ('atb'.includes(W.ammo)) { AU.swing(); AU.noise(.35, .25, 0, 900, 300, 1, 'bandpass', .01, .15); } else {
  if (W.ammo !== 's') ejectShell(W.ammo);
  AU.shot(W.ammo === 'p' ? 'p' : W.ammo === 's' ? 's' : 'r'); relay({ k: 'shot', a: W.ammo === 'p' ? 'p' : W.ammo === 's' ? 's' : 'r' }); shake(W.ammo === 's' ? .25 : .08); }
  noise(P.x, P.z, W.noise, P, true);
  for (let i = 0; i < (W.pellets || 1); i++) {
    const a = rr(-1, 1) * W.spread, b = rr(-1, 1) * W.spread;
    let dx = cd.f[0] + cd.r[0] * a + cd.u[0] * b, dy = cd.f[1] + cd.r[1] * a + cd.u[1] * b, dz = cd.f[2] + cd.r[2] * a + cd.u[2] * b;
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    shootRay(ox, oy, oz, dx, dy, dz, W.dmg, W.range, P, i === 0);
  }
  if (S.inv.mag[P.w] === 0 && S.inv.ammo[W.ammo] > 0) setTimeout(reload, 250);
}
function raySphere(ox, oy, oz, dx, dy, dz, c, r) {
  const lx = c[0] - ox, ly = c[1] - oy, lz = c[2] - oz, tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca; if (d2 > r * r) return Infinity;
  const th = Math.sqrt(r * r - d2); let t = tca - th; if (t < 0) t = tca + th; return t < 0 ? Infinity : t;
}
function shootRay(ox, oy, oz, dx, dy, dz, dmg, range, shooter, tracer) {
  const tw = rayCol(ox, oy, oz, dx, dy, dz, range); CHIT_SHOT = CHIT;
  if (dy < -.001) { const tg = -oy / dy; if (tg > 0 && tg < tw) { CHIT_SHOT = { x0: -1e9, x1: 1e9, z0: -1e9, z1: 1e9, y1: 0 }; } }
  const tw2 = dy < -.001 ? Math.min(tw, -oy / dy) : tw;
  let best = tw2, hm = null, part_ = 0, sac = -1;
  for (const m of MONS) {
    if (!m.alive) continue;
    if (Math.abs(m.x - ox) > range + 5 || Math.abs(m.z - oz) > range + 5) continue;
    const s = m.sc, hs = m.type === 'screamer' ? 1.3 : 1, mp = monParts(m);
    if (m.type === 'boss' && mp.sacs) for (let i = 0; i < 3; i++) if (m.sacs[i] > 0) {
      const t = raySphere(ox, oy, oz, dx, dy, dz, mp.sacs[i], .13 * s); if (t < best) { best = t; hm = m; part_ = 3; sac = i; }
    }
    let t = raySphere(ox, oy, oz, dx, dy, dz, mp.chest, .3 * s * (m.type === 'crawler' ? 1.2 : 1)); if (t < best) { best = t; hm = m; part_ = 1; sac = -1; }
    t = raySphere(ox, oy, oz, dx, dy, dz, mp.head, .15 * s * hs); if (t < best) { best = t; hm = m; part_ = 2; sac = -1; }
    t = raySphere(ox, oy, oz, dx, dy, dz, mp.hips, .25 * s); if (t < best) { best = t; hm = m; part_ = 1; sac = -1; }
  }
  let hzp = null;
  if (shooter === P && !P.zmb) for (const r of RP.values()) if (r.zmb && r.zone === 'out' && !r.hd) { let t = raySphere(ox, oy, oz, dx, dy, dz, [r.x, 1.2, r.z], .34); if (t < best) { best = t; hm = null; hzp = r; part_ = 1; } t = raySphere(ox, oy, oz, dx, dy, dz, [r.x, 1.62, r.z], .17); if (t < best) { best = t; hm = null; hzp = r; part_ = 2; } }
  const hx = ox + dx * best, hy = oy + dy * best, hz = oz + dz * best;
  if (hzp) { blood(hx, hy, hz, 12); AU.splat(1, 0); hostDo('pzhit', { pid: hzp.pid, d: Math.round(dmg * (part_ === 2 ? 2 : 1)) }); return; }
  if (tracer) for (let i = 1; i < 8; i++) { const t = Math.min(best, 40) * i / 8; part(ox + dx * t, oy + dy * t - .05, oz + dz * t, 0, 0, 0, .05, [1, .8, .45], 1.6, 0, true); }
  if (hm) {
    if (hm.type === 'boss') {
      if (part_ === 3 && isClient()) { csend({ t: 'hit', id: hm.id, sac, d: dmg }); blood(hx, hy, hz, 8); for (let i = 0; i < 5; i++) part(hx, hy, hz, rr(-2, 2), rr(0, 3), rr(-2, 2), .7, [.4, 1, .2], 6); }
      else if (part_ === 3) { hm.sacs[sac] -= dmg; blood(hx, hy, hz, 8); for (let i = 0; i < 5; i++) part(hx, hy, hz, rr(-2, 2), rr(0, 3), rr(-2, 2), .7, [.4, 1, .2], 6); if (hm.sacs[sac] <= 0) { AU.roar(1); shake(.8); toast('Kese patladı! (' + hm.sacs.filter(v => v > 0).length + ' kaldı)', 3); } if (hm.sacs.every(v => v <= 0)) killMon(hm); else { hm.state = 'chase'; hm.src = shooter; } }
      else { sparks(hx, hy, hz, 4); if (shooter === P && T - (S.bossTip || 0) > 8) { S.bossTip = T; toast('Kurşun işlemiyor! Yeşil parlayan KESELERİ vur.', 3); } }
    } else hitMon(hm, dmg * (part_ === 2 ? 2.3 : 1), shooter ? shooter.x : ox, shooter ? shooter.z : oz, shooter, hx, hy, hz);
  } else if (best < range) { sparks(hx, hy, hz, 4); dust(hx, hy, hz, 3); if (CHIT_SHOT) bulletHole(hx, hy, hz, CHIT_SHOT); if (R() < .5) debris(hx - dx * .05, hy, hz - dz * .05, 1 + (R() * 2 | 0)); if (hy < .1) dust(hx, .05, hz, 4); }
}
let CHIT_SHOT = null;
function hitMon(m, dmg, fx, fz, src, hx, hy, hz) {
  if (!m.alive) return;
  { const bone = hitBone(m, hy || 1.2), dx = (hx || m.x) - fx, dz = (hz || m.z) - fz, dl = Math.hypot(dx, dz) || 1, k = Math.min(9, 1.5 + dmg / 9);
    const lethal = m.hp - dmg <= 0 && !isClient() || dmg >= 45;
    m.lastHit = { t: T, bone, imp: [dx / dl * k, .8 + k * .15, dz / dl * k], gore: lethal && m.type !== 'boss' && (bone === 'Head' && dmg >= 30 ? 'Head' : (bone === 'LeftArm' || bone === 'RightArm') && dmg >= 35 ? bone.replace('Arm', 'ForeArm') : null) };
    if ((bone === 'LeftUpLeg' || bone === 'RightUpLeg') && m.type !== 'boss' && m.type !== 'brute') m.limp = 1;
    if (hx != null) { const c = rayCol(hx, hy || 1.2, hz, dx / dl, 0, dz / dl, 3); if (c != null && isFinite(c) && c < 3 && CHIT) wallBlood(hx + dx / dl * c, (hy || 1.2) + rr(-.2, .1), hz + dz / dl * c, CHIT, rr(.35, .7) * Math.min(1.4, dmg / 30)); }
    if (Math.hypot(P.x - m.x, P.z - m.z) < 2.2 && dmg >= 30) screenBlood(); }
  m.hitN = (m.hitN || 0) + 1; { const s = spat(m.x, m.z); AU.splat(s[0], s[1]); if (R() < .55) AU.mhit(s[0], s[1]); } if (R() < .4) bloodPool((hx || m.x) + rr(-.5, .5), (hz || m.z) + rr(-.5, .5), rr(.15, .35));
  if (isClient()) { csend({ t: 'hit', id: m.id, d: Math.round(dmg), hx: r2(hx || m.x), hy: r2(hy || 1), hz: r2(hz || m.z) }); blood(hx || m.x, hy || 1.2 * m.sc, hz || m.z, Math.min(14, 4 + dmg / 6)); m.hitT = T; return; }
  if (m.dino && isDino()) { const SW = src === P ? WEAP[P.w] : src && src.isRemote ? WEAP[src.w] : null; dmg = dinoTorp(m, dmg, SW); if (src === P || (src && src.isRemote)) dmg *= plDmgK(); if (m.ko || m.tamed && src && !src.dino) { m.hp -= dmg; m.stun = .2; blood(hx || m.x, hy || 1.2, hz || m.z, 6); if (m.hp <= 0) killMon(m); return; } if (dmg <= 0) return; }
  m.hp -= dmg; m.stun = .2;
  blood(hx || m.x, hy || 1.2 * m.sc, hz || m.z, Math.min(14, 4 + dmg / 6));
  if (m.state !== 'attack') { m.state = 'chase'; m.tx = fx; m.tz = fz; m.src = src; m.heardT = T; }
  if (m.hp <= 0) killMon(m);
  else if (R() < .35) { const s = spat(m.x, m.z); AU.growl(s[0], s[1], 1.3); }
}
function spawnDrop(m) {
  if (m.type === 'boss') return;
  const big = m.type === 'brute', i = S.inv, L = [];
  const r = () => R();
  const cashR = { crawler: [5, 15], stalker: [8, 28], screamer: [12, 35], brute: [60, 150] }[m.type] || [5, 20];
  const nk = dayK() < .45 || S.phase === 'siege' ? 1.7 : 1;
  if (r() < (big ? 1 : .7)) L.push({ k: 'cash', n: Math.round(rr(cashR[0], cashR[1]) * nk) });
  if (r() < (big ? .7 : .16) * nk) L.push({ k: pick(['cloth', 'chem', 'metal', 'meat']), n: big ? 3 : 1 });
  if (r() < (big ? .6 : .22)) L.push({ k: R() < .6 ? 'food' : 'water', n: big ? 2 : 1 });
  if (r() < (big ? .6 : .18)) { const a = pick(['p', 's', 'r']); L.push({ k: 'ammo', a, n: a === 'r' ? 15 : a === 's' ? 4 : 8 }); }
  if (r() < (big ? .3 : .06)) L.push({ k: 'med', n: 1 });
  if (r() < (big ? .35 : .035)) { const w = ['pistol', 'shotgun', 'rifle'].filter(w => !i.w[w]); if (w.length) L.push({ k: 'gun', w: pick(w) }); else L.push({ k: 'ammo', a: pick(['p', 's', 'r']), n: 20 }); }
  if (!S.drops) S.drops = [];
  L.forEach((d, j) => { const a = j / Math.max(1, L.length) * TAU + R(); S.drops.push(Object.assign({ id: 'dr' + Math.floor(T * 1000) + '_' + j + '_' + (m.id || 0), x: r2(m.x + Math.cos(a) * .6), z: r2(m.z + Math.sin(a) * .6), t: T }, d)); });
  if (S.drops.length > 60) S.drops.splice(0, S.drops.length - 60);
  NET.dirty = true;
}
const DROP_NAMES = { pistol: 'TABANCA', shotgun: 'POMPALI TÜFEK', rifle: 'PİYADE TÜFEĞİ' };
function takeDrop(d) {
  if (S.looted[d.id]) return; S.looted[d.id] = 1; const i = S.inv; let txt = '';
  if (d.k === 'cash') { i.cash += d.n; txt = '+' + d.n + '₺'; }
  else if (d.k === 'food') { i.food += d.n; txt = '+' + d.n + ' yiyecek'; }
  else if (d.k === 'water') { i.water += d.n; txt = '+' + d.n + ' su'; }
  else if (d.k === 'ammo') { i.ammo[d.a] += d.n; txt = '+' + d.n + ' ' + ({ p: '9mm mermi', s: 'fişek', r: 'tüfek mermisi' })[d.a]; }
  else if (d.k === 'med') { i.med += 1; txt = '+1 ilk yardım'; }
  else if (RES_N[d.k]) { i[d.k] = (i[d.k] || 0) + d.n; txt = '+' + d.n + ' ' + RES_N[d.k]; }
  else if (d.k === 'gun') { i.w[d.w] = 1; i.mag[d.w] = WEAP[d.w].mag; txt = 'SİLAH: ' + DROP_NAMES[d.w] + '!'; AU.metal(); }
  AU.pickup(); vmAction('pickup', .35); toast(txt, d.k === 'gun' ? 4 : 1.6);
  if (d._m) { flyToCam(d._m); }
}
function updateDrops() {
  if (!S.drops || P.zone !== 'out' || P.car || !P.alive) return;
  for (const d of S.drops) { if (S.looted[d.id]) continue; if (Math.abs(d.x - P.x) < 1.4 && Math.abs(d.z - P.z) < 1.4 && Math.hypot(d.x - P.x, d.z - P.z) < 1.3) takeDrop(d); }
  if (!isClient()) { const n0 = S.drops.length; S.drops = S.drops.filter(d => !S.looted[d.id] && T - d.t < 300); if (S.drops.length !== n0) NET.dirty = true; }
}
let chaseOn = false, chaseLast = -99;
function updateChase(dt) {
  let near = 99;
  if (P.zone === 'out' && P.alive) for (const m of MONS) if (m.alive && (m.state === 'chase' || m.state === 'attack') && m.type !== 'boss' || (m.alive && m.type === 'boss' && m.state === 'chase')) { const d = Math.hypot(m.x - P.x, m.z - P.z); if (d < near && (isClient() || m.src === P || d < 14)) near = d; }
  const chased = near < 32;
  if (chased) chaseLast = T;
  if (chased && !chaseOn) { chaseOn = true; if (T - (S.lastStinger || -99) > 12) { S.lastStinger = T; AU.stinger(); shake(.35); } }
  if (chaseOn && T - chaseLast > 4) chaseOn = false;
  AU.chase(chaseOn);
  if (chaseOn && P.sprint && R() < dt * .9) AU.pant(.8);
  $('vig').classList.toggle('chase', chaseOn);
  // distant screams in the ash
  if (P.zone === 'out' && S.phase !== 'menu' && !isDino()) { S.distT = (S.distT == null ? rr(20, 50) : S.distT) - dt; if (S.distT <= 0) { S.distT = dayK() < .5 ? rr(10, 24) : rr(28, 60); if (R() < (dayK() < .5 ? .6 : .35)) AU.help(); else AU.distant(); } }
  if (S.phase === 'day' && P.zone === 'out' && S.clock > 19.5 && S.duskDay !== S.day) { S.duskDay = S.day; btoast('GECE ÇÖKTÜ · Onlar artık daha hızlı ve daha çoklar. Ama gece düşürdükleri ganimet de iki kat.', 6); AU.stinger(); }
  if (HELI && S.day >= 100 && !S.flags.bossDead && !S.flags.heliGone && S.clock >= 21 && !isClient() && S.phase === 'day') { S.flags.heliGone = 1; NET.dirty = true; HELI.up = 0; btoast('Helikopter havalandı... Yetişemedin.', 6); setTimeout(() => { if (S.phase === 'day') { ending('terk'); if (isMP()) hev('end', { end: 'terk' }); } }, 7000); }
}
function killMon(m) {
  m.alive = false; m.dead = 0; S.kills++;
  if (!isClient() && !m.dino) { spawnDrop(m); questKill(m); }
  if (m.dino && isDino() && !isClient()) arkKill(m);
  onMonsterKilled(m); if (m.type === 'butcher' && !isClient()) { S.inv.cash += 400; S.inv.ammo.r += 30; btoast('KASAP ÖLDÜ! Önlüğünden 400₺ ve 30 tüfek mermisi çıktı.', 6); }
  const s = spat(m.x, m.z); AU.die(s[0] * 1.1, s[1]); blood(m.x, 1 * m.sc, m.z, 20);
  if (m.type === 'boss') {
    S.flags.bossDead = 1; BOSS = null; HELI = { t: 0 }; NET.dirty = true; m.hideCh = 1;
    if (!isClient()) { S.inv.cash += 300; cineStart('ana', { x: r2(m.x), z: r2(m.z), yaw: r2(m.yaw) }); }
  }
}
function reload() {
  const W = WEAP[P.w]; if (W.melee || P.rel > 0) return;
  if (S.inv.mag[P.w] >= W.mag || S.inv.ammo[W.ammo] <= 0) return;
  P.rel = W.rel; AU.reload(); setTimeout(() => AU.click(), W.rel * 500); noise(P.x, P.z, 3, P);
}
function finishReload() { const W = WEAP[P.w]; if (W.melee) return; const n = Math.min(W.mag - S.inv.mag[P.w], S.inv.ammo[W.ammo]); S.inv.mag[P.w] += n; S.inv.ammo[W.ammo] -= n; AU.click(); }
function chopTree(t) {
  if (S.cut[t.id]) return;
  t.hp--; AU.chop(); noise(t.x, t.z, 14, P); S.inv.wood += 1;
  for (let i = 0; i < 8; i++) part(t.x, 1.2, t.z, rr(-2, 2), rr(1, 3), rr(-2, 2), rr(.5, 1), [.35, .25, .15], 4);
  if (t.hp <= 0) { S.cut[t.id] = 1; if (t.col) t.col.dead = true; if (t.jungle) hideJTree(t); S.inv.wood += 2; AU.noise(1.2, .6, 0, 500, 60, 1, 'lowpass', .5, .05); noise(t.x, t.z, 22, P); toast('Ağaç devrildi · Odun: ' + S.inv.wood, 2); }
  else toast('+1 odun (' + S.inv.wood + ')', 1.2);
}
function selectWeapon(w) {
  if (w === 'melee') w = S.inv.w.axe ? 'axe' : 'fist';
  if (S.flags.r_melee && WEAP[w] && !WEAP[w].melee) { toast('Kural: sadece yakın dövüş', 1.5); return; }
  if (!S.inv.w[w]) { toast(WEAP[w].name + ' yok', 1.2); return; }
  if (P.w !== w) { P.w = w; P.rel = 0; AU.click(); P.swing = 0; }
}
function cycleWeapon(d) { const L = WLIST.filter(w => S.inv.w[w]); let i = L.indexOf(P.w); i = (i + d + L.length) % L.length; selectWeapon(L[i]); }
function useMed() { if (P.down) { if (S.inv.med > 0) { if (!(P.selfRev > 0)) { P.selfRev = 5; toast('Yaranı sarıyorsun... 5 saniye kımıldama', 2); vmAction('heal', 5); } } else toast('İlk yardım çantan yok! Arkadaşını bekle.', 2); return; } if (S.inv.med > 0 && P.hp < 100) { S.inv.med--; P.hp = Math.min(100, P.hp + 50); AU.pickup(); vmAction('heal', 1.1); toast('İlk yardım: +50 can', 2); } else toast(S.inv.med ? 'Canın dolu' : 'İlk yardım çantan yok', 1.5); }
function toggleMask() { if (!S.inv.mask) { toast('Gaz maskesi yok', 1.5); return; } P.maskOn = !P.maskOn; AU.noise(.3, .2, 0, 800, 300, 1, 'lowpass', .1); toast(P.maskOn ? 'Maske takıldı' : 'Maske çıkarıldı', 1.2); }
function toggleFlash() { if (S.flags.r_nolight) { toast('Kural: fener yok', 1.5); return; } if (!S.inv.flash) { toast('El fenerin yok', 1.5); return; } if (P.batt <= 0 && S.inv.batt > 0) { S.inv.batt--; P.batt = 100; } P.flOn = !P.flOn && P.batt > 0; AU.click(); }
function shout() { if (!canAct()) return; relay({ k: 'shout' }); AU.tone('sawtooth', 240, 170, .5, .35, 0, .5, .03, 0, [6, 8]); AU.noise(.5, .25, 0, 1200, 600, 2, 'bandpass', .5, .03); noise(P.x, P.z, 26, P, true); say('Sen', 'HEEEEY! BURADAYIM!', 1.5); }
// orders for the AI team: follow, hold, or go scavenge nearby (food, water, medicine, ammo, anything)
const ORDERS = { follow: ['Takip et', 'users-group'], hold: ['Burada bekle', 'hand-stop'], food: ['Yiyecek topla', 'meat'], water: ['Su topla', 'droplet'], med: ['İlaç topla', 'first-aid-kit'], ammo: ['Mermi topla', 'target'], all: ['Ne bulursan topla', 'package'] };
const LOOT_FOR = { food: ['super', 'gas', 'home', 'farm', 'hc', 'street', 'car', 'camp'], water: ['super', 'gas', 'home', 'farm', 'hc', 'street', 'car', 'camp', 'hosp'], med: ['hosp', 'home', 'camp', 'hc', 'street', 'car', 'police'], ammo: ['police', 'base', 'camp', 'street', 'car', 'nest', 'hc'], all: null };
function teamCmd() {
  if (!aliveAllies().length) { toast('Emir verebileceğin bir ekip yok', 2); return; }
  panel(`<h2>Ekibe emir</h2><p class="dim">Ekip dışarıda, sana yakın (45 m) yerleri arar. Tehlike görünce önce savaşır.</p>
  <div class="igrid">${Object.entries(ORDERS).map(([k, [n, i]]) => `<button class="ic" data-a="order" data-v="${k}"><b>${ic(i)}${n}</b></button>`).join('')}</div>
  <div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}
function teamOrder(o, pid) {
  if (!ORDERS[o]) return;
  if (isClient()) { hostDo('order', { o }); closePanel(); toast('Emir verildi: ' + ORDERS[o][0], 2); return; }
  const who = pid && pid !== NET.pid ? RP.get(pid) : P; if (!who) return;
  const al = aliveAllies().filter(a => a.zone === who.zone); if (!al.length) { closePanel(); toast('Yanında ekipten kimse yok', 2); return; }
  for (const a of al) { a.mode = o === 'follow' || o === 'hold' ? o : 'loot'; a.lootK = o; a.hx = a.x; a.hz = a.z; a.lt = null; a.skip = {}; a.anchor = who; }
  closePanel();
  const msg = { follow: 'Arkandayız.', hold: 'Burada bekliyoruz.', food: 'Yiyecek arıyoruz, uzaklaşma.', water: 'Su arıyoruz.', med: 'İlaç bakıyoruz.', ammo: 'Mermi arıyoruz.', all: 'Ne bulursak topluyoruz.' }[o];
  bsay(al[0].name, msg, 2.2);
}
function allyLoot(a, dt) {
  const anc = a.anchor && (a.anchor === P || a.anchor.alive) ? a.anchor : P, tabs = LOOT_FOR[a.lootK];
  if (!a.lt || S.looted[a.lt.id]) {
    let best = null, bd = 1e9;
    for (const L of LOOTS) {
      if (S.looted[L.id] || L.kind === 'note' || a.skip[L.id] || (tabs && !tabs.includes(L.table))) continue;
      if (Math.abs(L.x - anc.x) > 45 || Math.abs(L.z - anc.z) > 45 || Math.hypot(L.x - anc.x, L.z - anc.z) > 45) continue;
      if (ALLY.some(b => b !== a && b.lt === L)) continue;
      const d = Math.hypot(L.x - a.x, L.z - a.z); if (d < bd) { bd = d; best = L; }
    }
    a.lt = best; a.ltT = 0;
    if (!best) { a.mode = 'follow'; bsay(a.name, 'Buralarda işe yarar bir şey kalmadı. Yanına geliyorum.', 2.6); return false; }
  }
  const L = a.lt, d = Math.hypot(L.x - a.x, L.z - a.z);
  if (d > 1.35) {
    const sp = P.crouch ? 1.8 : 3.2; moveEnt(a, L.x, L.z, sp, dt, .3); a.spd = sp; a.ph += dt * sp * 2.4;
    if (a.stuck > 2.2) { a.stuck = 0; a.skip[L.id] = 1; a.lt = null; }
    return true;
  }
  a.spd = 0; a.yaw = lerpA(a.yaw, Math.atan2(-(L.x - a.x), -(L.z - a.z)), dt * 6); a.ltT += dt;
  if (a.ltT > 2.4) {
    S.looted[L.id] = 1; const got = lootTable(L.table); noise(a.x, a.z, L.kind === 'locker' ? 14 : 4, a); NET.dirty = true;
    bsay(a.name, got.length ? 'Buldum: ' + got.join(', ') : 'Boş çıktı.', 2.6); a.lt = null;
  }
  return true;
}
function die() {
  if (P.zmb) return;
  if (isDino() && !S.flags.hc && P.alive && S.phase !== 'ending') { dinoDie(); return; } // zombies don't die of hunger, radiation or exhaustion
  if (!P.alive) return; P.alive = false; P.deadT = 0; AU.screech(1.2, 0); $('blood').style.opacity = 1;
  if (P.car) exitCar();
  if (isMP()) { BUILD.on = false; P.alive = true; P.zdead = 3.5; P.zmb = 1; S.slowmo = 2; toast('Öldün...', 3); return; }
  S.phase = 'dead'; S.deadT = 0; S.slowmo = 1.6; AU.stinger();
}

/* ================= DRIVING ================= */
let engine = null;
function enterCar(c) {
  if (S.phase !== 'day' && S.phase !== 'siege') { toast('Garaj kapısı kapalı, zaman yok!', 2); return; }
  if (c.dead) { toast('Bu araç hurdaya döndü.', 2); return; }
  if (c.driver && c.driver !== NET.pid) { toast('Direksiyonda başkası var.', 2); return; }
  c.driver = NET.pid; csend({ t: 'act', a: 'car', i: CARS.indexOf(c), on: 1 });
  P.car = c; P.lookYaw = 0; P.pitch = -.05; P.flOn = false; BUILD.on = false;
  engine = AU.loop('engine'); if (engine) engine.g.gain.value = .13;
  for (const a of ALLY) if (a.alive && a.zone === 'out' && a.mode === 'follow') a.inCar = true;
  AU.bang(.3); toast('W/S gaz-fren · A/D direksiyon · E ile in · MOTOR ÇOK GÜRÜLTÜLÜ', 4);
}
function exitCar() {
  const c = P.car; if (!c) return; const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
  collide(c.x - cy * 2.3, c.z + sy * 2.3, .35); P.x = CX; P.z = CZ; P.yaw = c.yaw + P.lookYaw; P.car = null; c.spd = 0; stopEngine(); AU.bang(.3);
  c.driver = null; csend({ t: 'act', a: 'car', i: CARS.indexOf(c), on: 0 });
  for (const a of ALLY) if (a.inCar) { a.inCar = false; collide(P.x + rr(-1.5, 1.5), P.z + rr(-1.5, 1.5), .3); a.x = CX; a.z = CZ; }
}
function stopEngine() { if (engine) { engine.stop(); engine = null; } }
function updateDrive(dt) {
  const c = P.car, k = INP.k;
  let th = 0, st = 0;
  if (k.KeyW || k.ArrowUp) th += 1; if (k.KeyS || k.ArrowDown) th -= 1; if (k.KeyA || k.ArrowLeft) st -= 1; if (k.KeyD || k.ArrowRight) st += 1;
  th += INP.jy; st += INP.jx; th = clamp(th, -1, 1); st = clamp(st, -1, 1);
  const maxF = c.type === 'armored' ? 15 : 20;
  if (th > 0) c.spd += th * dt * (c.spd < 0 ? 14 : 7.5); else if (th < 0) c.spd += th * dt * (c.spd > 0 ? 16 : 5); else c.spd *= (1 - dt * .7);
  c.spd = clamp(c.spd, -6, maxF);
  c.yaw -= st * dt * clamp(c.spd / 5, -1, 1) * 1.5; c.steer = st; c.acc = th;
  const f = fwd(c.yaw);
  collide(c.x + f[0] * c.spd * dt, c.z + f[1] * c.spd * dt, 1.6);
  if (CHIT) { const imp = Math.abs(c.spd); if (imp > 3) { c.hp -= imp * (c.type === 'armored' ? .8 : 2.4) * (c.up & 1 ? .45 : 1); AU.bang(Math.min(1, imp / 12)); shake(imp / 25); sparks(c.x + f[0] * 2, 1, c.z + f[1] * 2, 8); if (CHIT.st && !isClient()) damageStruct(CHIT.st, imp * 8); } c.spd *= -.3; }
  c.x = CX; c.z = CZ; P.x = c.x; P.z = c.z;
  for (const m of MONS) {
    if (!m.alive) continue; const d = Math.hypot(m.x - c.x, m.z - c.z);
    if (d < (m.type === 'boss' ? 4 : 2.4) && Math.abs(c.spd) > 3) {
      if (m.type === 'boss') { c.spd *= -.5; c.hp -= 60; AU.bang(1); shake(.8); }
      else { hitMon(m, Math.abs(c.spd) * 13 * (c.up & 2 ? 2.4 : 1), c.x, c.z, P, m.x, 1.1 * m.sc, m.z); m.x += f[0] * 2; m.z += f[1] * 2; AU.bang(.8); AU.splat(1, 0); shake(.3); c.spd *= c.up & 2 ? .97 : .85; if (!(c.up & 2)) c.hp -= 2; }
    }
  }
  c.nT -= dt; if (c.nT <= 0) { c.nT = .5; noise(c.x, c.z, 20 + Math.abs(c.spd) * 1.6, P); }
  if (engine) { engine.o.frequency.value = 32 + Math.abs(c.spd) * 4.5; engine.f.frequency.value = 280 + Math.abs(c.spd) * 70; }
  if (c.hp <= 0) { c.dead = true; exitCar(); P.hp -= 25; P.hurtT = 1; AU.boom(); toast('Araç parçalandı!', 3); FIRES.push({ x: c.x, y: 1.4, z: c.z, zone: 'out' }); addLight(c.x, 1.8, c.z, [1.6, .7, .2], .5, 'out'); }
}

/* ================= BUILDING ================= */
const BUILD = { on: false, type: 0, rot: 0, x: 0, z: 0, ok: false };
const BT = [
  { n: 'Ahşap duvar', m: 'wallWood', cost: { wood: 3 }, hp: 180, w: 2, d: .3, h: 2.4 },
  { n: 'Metal duvar', m: 'wallMetal', cost: { metal: 4 }, hp: 420, w: 2, d: .3, h: 2.4 },
  { n: 'Dikenli barikat', m: 'barricade', cost: { metal: 2, wood: 1 }, hp: 260, w: 2, d: .5, h: 1.2 },
  { n: 'Ateş kazanı (ışık)', m: 'lamp', cost: { wood: 2 }, hp: 80, w: .5, d: .5, h: .7 }];
const costTxt = c => Object.entries(c).map(([k, v]) => v + ' ' + (RES_N[k] || k)).join(' + ');
const afford = c => Object.entries(c).every(([k, v]) => S.inv[k] >= v);
function toggleBuild() {
  if (BUILD.on) { BUILD.on = false; return; }
  if (P.zone !== 'out' || P.car || !(S.phase === 'day' || S.phase === 'siege')) { toast('İnşa sadece yüzeyde yapılabilir', 2); return; }
  BUILD.on = true; toast(IS_TOUCH ? 'İNŞA: ATEŞ yerleştir · SİLAH parça · R döndür · İNŞA çık' : 'İNŞA: tık yerleştir · Z/X parça · R döndür · B çık', 5);
}
function updateBuild() {
  if (!BUILD.on) return; const f = fwd(P.yaw), b = BT[BUILD.type];
  BUILD.x = Math.round((P.x + f[0] * 3) * 2) / 2; BUILD.z = Math.round((P.z + f[1] * 3) * 2) / 2;
  const hw = (BUILD.rot ? b.d : b.w) / 2, hd = (BUILD.rot ? b.w : b.d) / 2;
  colQuery(BUILD.x - hw, BUILD.z - hd, BUILD.x + hw, BUILD.z + hd, QB);
  let clear = true; for (const c of QB) if (c.x1 > BUILD.x - hw && c.x0 < BUILD.x + hw && c.z1 > BUILD.z - hd && c.z0 < BUILD.z + hd) { clear = false; break; }
  if (clear) for (const h of [P, ...RP.values(), ...ALLY.filter(a => a.alive && a.zone === 'out')]) { const qx = clamp(h.x, BUILD.x - hw, BUILD.x + hw), qz = clamp(h.z, BUILD.z - hd, BUILD.z + hd); if (Math.hypot(h.x - qx, h.z - qz) < .75) { clear = false; break; } }
  BUILD.ok = clear && afford(b.cost);
}
function placeBuild() {
  const b = BT[BUILD.type];
  if (btLocked(b)) { toast('Önce engramı öğren: Karakter (L) → ' + b.n, 2.5); return; }
  if (!BUILD.ok) { toast(afford(b.cost) ? 'Buraya yerleştirilemez' : 'Yetersiz malzeme: ' + costTxt(b.cost), 1.5); return; }
  for (const [k, v] of Object.entries(b.cost)) S.inv[k] -= v;
  if (isClient()) { csend({ t: 'act', a: 'build', type: BUILD.type, x: BUILD.x, z: BUILD.z, rot: BUILD.rot }); toast('İnşa ediliyor...', 1); }
  else { placeStruct(BUILD.type, BUILD.x, BUILD.z, BUILD.rot, b.hp); NET.dirty = true; }
  AU.chop(); setTimeout(() => AU.metal(), 200); noise(P.x, P.z, 12, P);
}
function placeStruct(type, x, z, rot, hp, id) {
  const b = BT[type], hw = (rot ? b.d : b.w) / 2, hd = (rot ? b.w : b.d) / 2;
  const st = { id: id || ++NET.stid, type, x, z, rot, hp: hp || b.hp, maxhp: b.hp };
  if (id) NET.stid = Math.max(NET.stid, id);
  st.col = colAdd(x - hw, z - hd, x + hw, z + hd, b.h, { st });
  if (type === 3) st.light = addLight(x, 1.3, z, [1.5, .8, .35], .3, 'out', { st: 1 });
  STRUCTS.push(st); return st;
}
function removeStruct(st) { st.col.dead = true; if (st.light) st.light.on = false; const k = STRUCTS.indexOf(st); if (k >= 0) STRUCTS.splice(k, 1); NET.dirty = true; dust(st.x, 1, st.z, 8); }
function unbuild(st) {
  const b = BT[st.type]; for (const [k, v] of Object.entries(b.cost)) S.inv[k] += v;
  if (isClient()) { csend({ t: 'act', a: 'unbuild', id: st.id }); removeStruct(st); } else removeStruct(st);
  AU.chop(); setTimeout(() => AU.thud(.6, 0), 200); toast('Söküldü: ' + b.n + ' (malzeme geri alındı)', 2); NET.dirty = true;
}
const DEMINT = { id: 'dem', hold: .7, label: () => DEMINT.st ? 'Sök: ' + BT[DEMINT.st.type].n + ' (' + costTxt(BT[DEMINT.st.type].cost) + ' geri)' : '', fn: () => { if (DEMINT.st && STRUCTS.includes(DEMINT.st)) unbuild(DEMINT.st); } };
function damageStruct(st, d) {
  st.hp -= d; const s = spat(st.x, st.z); AU.bang(s[0] * .7); dust(st.x, 1, st.z, 3);
  NET.dirty = true;
  if (st.hp <= 0) { st.col.dead = true; if (st.light) st.light.on = false; STRUCTS.splice(STRUCTS.indexOf(st), 1); AU.noise(.8, s[0], s[1], 900, 80, 1, 'lowpass', .6); dust(st.x, 1, st.z, 14); }
}

/* ================= ALLIES ================= */
const HROUTE = { L: [[-2.6, 4.75], [-1.7, 2.7], [0, 2.7]], K: [[1.7, 2.7], [0, 2.7]], B: [[-1.7, -2.7], [0, -2.7]], T: [[1.7, -2.7], [0, -2.7]], G: [[9.2, 2.25], [7.2, 2.25], [6, 1.1], [2.5, 1.1], [1.7, 2.7], [0, 2.7]], H: [] };
const roomOf = (x, z) => x > 8 ? 'G' : x < -1 ? (z > 0 ? 'L' : 'B') : x > 1 ? (z > 0 ? 'K' : 'T') : 'H';
function housePath(x0, z0, x1, z1) { const a = roomOf(x0, z0), b = roomOf(x1, z1); if (a === b) return [[x1, z1]]; return HROUTE[a].slice().concat(HROUTE[b].slice().reverse(), [[x1, z1]]); }
function moveEnt(e, tx, tz, sp, dt, r) {
  const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz); if (d < .05) return d;
  const st = Math.min(d, sp * dt), ox = e.x, oz = e.z;
  collide(e.x + dx / d * st, e.z + dz / d * st, r || .3); e.x = CX; e.z = CZ;
  e.yaw = lerpA(e.yaw, Math.atan2(-dx, -dz), dt * 8);
  const moved = Math.hypot(e.x - ox, e.z - oz);
  if (moved < st * .25 && st > .01) e.stuck = (e.stuck || 0) + dt; else e.stuck = Math.max(0, (e.stuck || 0) - dt);
  return d;
}
function scrambleAI(a, dt) {
  if (a.startDelay > 0) { a.startDelay -= dt; return; }
  const late = a.late ? 2.5 : 9;
  if (a.goalProp && (S.taken[a.goalProp.id] || S.count < late)) { a.path = null; a.goalProp = null; }
  if (!a.path || !a.path.length) {
    while (a.task.length && S.taken[a.task[0]]) a.task.shift();
    if (a.task.length && S.count > late) { const p = PROPS.find(q => q.id === a.task[0]); a.goalProp = p; a.toDoor = false; a.path = housePath(a.x, a.z, p.x, p.z); }
    else { a.goalProp = null; a.toDoor = true; a.path = housePath(a.x, a.z, 0, -5.4); }
  }
  const wp = a.path[0], last = a.path.length === 1;
  const d = moveEnt(a, wp[0], wp[1], a.late && S.count < 9 ? 3 : 4.3, dt, .28);
  a.spd = 4; a.ph += dt * 9;
  if (a.stuck > .6) { a.stuck = 0; const s = R() < .5 ? -1 : 1; a.path.unshift([a.x + Math.cos(a.yaw) * 1.2 * s, a.z - Math.sin(a.yaw) * 1.2 * s]); }
  if (d < (last && a.goalProp ? 1.45 : .4)) {
    a.path.shift();
    if (!a.path.length) {
      if (a.goalProp) { if (!S.taken[a.goalProp.id]) { takeProp(a.goalProp, true); toast(a.name + ': ' + ITEMS[a.goalProp.k].name + ' bende!', 2.2); } a.task.shift(); a.goalProp = null; a.path = null; }
      else if (a.toDoor) { a.inside = true; a.zone = 'bunker'; a.x = 499 + rr(-1, 2); a.z = rr(-2, 2); a.spd = 0; toast(a.name + ' sığınağa girdi', 2); }
    }
  }
}
const SLOTS = [[-1.4, 1.7], [1.4, 1.7], [0, 2.8], [-2.4, 3.2], [2.4, 3.2], [-1, 4.3], [1, 4.3], [0, 5.4]];
function updateAllies(dt) {
  if (isClient()) return;
  let si = 0;
  for (const a of ALLY) {
    if (!a.alive) { a.deadT = (a.deadT || 0) + dt; continue; }
    a.cd -= dt; a.talkT -= dt; a.hurtT -= dt; a.shootT = (a.shootT || 0) - dt;
    if (S.phase === 'scramble' && !a.inside) { scrambleAI(a, dt); continue; }
    if (S.phase === 'intro') { a.spd = 0; a.yaw = lerpA(a.yaw, Math.PI / 2, dt * 2); continue; }
    if (a.inCar) { a.x = P.x; a.z = P.z; continue; }
    if (a.zone !== P.zone) continue;
    if (P.zone !== 'out') { a.spd = 0; const d = Math.hypot(P.x - a.x, P.z - a.z); if (d < 4) a.yaw = lerpA(a.yaw, Math.atan2(-(P.x - a.x), -(P.z - a.z)), dt * 2); continue; }
    if (allyRevive(a, dt)) continue;
    // combat
    let tgt = null, td = a.sold ? 24 : 16;
    for (const m of MONS) if (m.alive && !m.flee) { const d = Math.hypot(m.x - a.x, m.z - a.z); if (d < td && (m.state === 'chase' || m.state === 'attack' || d < 6 || m.type === 'boss')) { td = d; tgt = m; } }
    if (tgt && a.cd <= 0 && canAct() && S.phase !== 'scramble') allyShoot(a, tgt, td);
    // movement
    if (a.mode === 'loot' && !(tgt && td < 7 && (tgt.state === 'chase' || tgt.state === 'attack')) && allyLoot(a, dt)) continue;
    let gx, gz;
    if (a.mode === 'hold') { gx = a.hx; gz = a.hz; }
    else { const s = SLOTS[si++ % SLOTS.length], cy = Math.cos(P.yaw), sy = Math.sin(P.yaw); gx = P.x + cy * s[0] + sy * s[1]; gz = P.z - sy * s[0] + cy * s[1]; }
    let d = Math.hypot(gx - a.x, gz - a.z);
    if (d > 45 && a.mode === 'follow') { const f = fwd(P.yaw); collide(P.x - f[0] * 3 + rr(-1, 1), P.z - f[1] * 3 + rr(-1, 1), .3); a.x = CX; a.z = CZ; continue; }
    let sp = 0;
    if (d > .9) { sp = d > 7 ? 5.3 : d > 2.5 ? 3.2 : 1.7; if (P.crouch && d < 12) sp = Math.min(sp, 1.6); }
    if (tgt && td < 4.5 && (tgt.state === 'chase' || tgt.state === 'attack')) { gx = a.x + (a.x - tgt.x); gz = a.z + (a.z - tgt.z); sp = 4.5; }
    if (sp > 0) { moveEnt(a, gx, gz, sp, dt, .3); if (a.stuck > 2.5 && d > 6) { a.stuck = 0; const f = fwd(P.yaw); collide(P.x - f[0] * 2, P.z - f[1] * 2, .3); a.x = CX; a.z = CZ; } }
    if (a.shootT > 0 && tgt) a.yaw = lerpA(a.yaw, Math.atan2(-(tgt.x - a.x), -(tgt.z - a.z)), dt * 10);
    a.spd = sp; a.ph += dt * sp * 2.4;
    a.stepT = (a.stepT || 0) + sp * dt; if (a.stepT > .8) { a.stepT = 0; if (sp > 2) noise(a.x, a.z, sp > 4.5 ? 11 : 4, a); }
    // chatter
    if (a.talkT <= 0) {
      a.talkT = rr(14, 30);
      const near = MONS.find(m => m.alive && Math.hypot(m.x - a.x, m.z - a.z) < 14);
      if (near && near.state !== 'chase') bsay(a.name, pick(['Şşşt... yakında bir şey var.', 'Kıpırdama. Duyuyor musun o tıkırtıyı?', 'Eğil... yavaş...']), 2.5);
      else if (!near && R() < .4) bsay(a.name, pick(['Bu sessizlik beni öldürecek.', 'Bir konserve daha bulsak yeter.', 'Annemi aramayı denedim... hat yok.', 'Kül yağıyor, kar gibi.', 'Hava kararmadan dönmeliyiz.']), 2.8);
    }
  }
}
function allyShoot(a, m, d) {
  a.cd = a.sold ? rr(.16, .3) : rr(.55, 1); a.shootT = .6; a.shots = (a.shots || 0) + 1;
  const s = spat(a.x, a.z); AU.shot(a.sold ? 'r' : 'p', s[0] * .75, s[1]); noise(a.x, a.z, 30, a);
  const acc = (a.sold ? .72 : .48) * (.8 + S.morale / 500) * (d < 8 ? 1.2 : 1);
  const f = fwd(a.yaw); part(a.x + f[0] * .7, 1.35, a.z + f[1] * .7, 0, 0, 0, .06, [1, .8, .4], 14, 0, true);
  if (m.type === 'boss') { if (R() < .3) { const i = m.sacs.findIndex(v => v > 0); if (i >= 0) { m.sacs[i] -= 10; if (m.sacs.every(v => v <= 0)) killMon(m); } } return; }
  if (R() < acc) hitMon(m, a.sold ? 26 : 18, a.x, a.z, a, m.x, 1.2 * m.sc, m.z);
  if (R() < .08) bsay(a.name, pick(['Ateş ediyorum!', 'Geri çekil!', 'Bir tane daha!', 'Vurdum!']), 1.4);
}
function hurtAlly(a, dmg) {
  a.hp -= dmg * (a.sold ? .7 : 1); a.hurtT = .3; const s = spat(a.x, a.z); AU.hurt(); blood(a.x, 1.2, a.z, 8);
  if (a.hp <= 0) { a.alive = false; a.deadT = 0; S.morale -= 18; btoast('✝ ' + a.name + ' öldü.', 5); }
  else if (R() < .4) bsay(a.name, pick(['Ahh! Yardım edin!', 'Beni yakaladı!', 'Vurun şunu!']), 1.6);
}

/* ================= MONSTERS ================= */
function spawnMon(type, x, z) {
  if (isClient()) return null;
  if (blocked(x, z, type === 'boss' ? 1.5 : .6)) return null;
  const d = MDEF[type];
  const m = { type, x, z, y: 0, leapCd: type === 'jumper' ? 2 : null, yaw: R() * TAU, hp: d.hp, maxhp: d.hp, alive: true, state: 'idle', tx: x, tz: z, t: rr(1, 4), ph: R() * 9, atkT: 0, stun: 0, sc: d.sc * (type === 'boss' ? 1 : rr(.92, 1.1)), spd: 0, voice: rr(1, 6), dead: 0, stuck: 0, src: null, heardT: -9, leanX: 0, atkCd: 0, slamCd: 6, screamCd: 10 };
  m.id = ++MID;
  if (type !== 'boss') { m.k = (1 + Math.max(0, (S.day || 1) - 5) * .008) * DK(.7, 1, 1.4); const hk = (1 + Math.max(0, (S.day || 1) - 5) * .012) * DK(.75, 1, 1.35); m.hp *= hk; m.maxhp = m.hp; }
  if (type === 'boss') { const k = isMP() ? 1 + RP.size * .5 : 1; m.sacs = [260 * k, 260 * k, 260 * k]; }
  MONS.push(m); return m;
}
let lastJump = -99;
function jumpscare() { lastJump = T; S.jump = .8; AU.screech(1.4, 0); AU.noise(.6, 1, 0, 3000, 500, 1, 'lowpass', .3); shake(1.2); }
function hurtPlayer(dmg, m) {
  if (isDino()) { dmg *= 1 - stK('hp') * .04; if (P.ride) { const rm = rideMon(); if (rm) { hostDo('dhit', { id: rm.id, d: dmg * .8 }); dmg *= .2; } } }
  if (P.zmb || CS.on || performance.now() < (CS.grace || 0)) return;
  if (isDino() && S.flags.armor) dmg *= S.flags.armor === 2 ? .55 : .75;
  if (P.hidden) unhide(true);
  if (m && m.x != null) { const dx = P.x - m.x, dz = P.z - m.z, l = Math.hypot(dx, dz) || 1; P.lastImp = [dx / l * 4, 1, dz / l * 4]; }
  if (P.car) { const c = P.car; c.hp -= dmg * (c.type === 'armored' ? .15 : .6); AU.bang(.7); shake(.5); return; }
  if (P.down) { P.downT -= dmg * .25; P.selfRev = 0; P.hurtT = 1; AU.hurt(); shake(.5); blood(P.x, .4, P.z, 4); return; }
  P.hp -= dmg; P.hurtT = 1; AU.hurt(); shake(.7); blood(P.x, P.eye - .3, P.z, 6);
  if (m && m.type !== 'boss' && (T - lastJump > 40 || R() < .2)) jumpscare();
  if (P.hp <= 0) { if (P.zone === 'out' && (S.phase === 'day' || S.phase === 'siege')) goDown(); else die(); }
}
function monTargets(m) {
  const L = [];
  if (P.zone === 'out' && P.alive && !P.zmb && !P.hidden) L.push(P);
  for (const r of RP.values()) if (r.zone === 'out' && r.alive && !r.zmb && !r.hd) L.push(r);
  for (const a of ALLY) if (a.alive && a.zone === 'out' && !a.inCar) L.push(a);
  return L;
}
function updateMon(m, dt) {
  if (m.dino) { updateDino(m, dt); return; }
  const d = MDEF[m.type];
  if (!m.alive) { m.dead += dt; return; }
  m.stun -= dt; m.atkCd -= dt; m.voice -= dt; if (m.leapCd != null) m.leapCd -= dt;
  const tg = monTargets(m);
  // touch sense
  for (const t of tg) { const dd = Math.hypot(t.x - m.x, t.z - m.z); if (dd < 1.5 * m.sc && m.state !== 'attack' && !m.flee) { m.state = 'chase'; m.src = t; m.tx = t.x; m.tz = t.z; } }
  let sp = 0;
  if (m.flee) { m.state = 'flee'; m.tx = m.x + (m.x - 0) * 2; m.tz = m.z + (m.z - 0) * 2; sp = d.run; if (Math.hypot(m.x - P.x, m.z - P.z) > 70) { m.alive = false; m.dead = 99; } }
  else switch (m.state) {
    case 'idle':
      m.t -= dt; if (m.t <= 0) { m.t = rr(3, 8); const a = R() * TAU; m.tx = m.x + Math.sin(a) * rr(2, 9); m.tz = m.z + Math.cos(a) * rr(2, 9); }
      sp = Math.hypot(m.tx - m.x, m.tz - m.z) > .8 ? d.walk * .6 : 0; break;
    case 'invest':
      sp = d.walk * 1.6; if (Math.hypot(m.tx - m.x, m.tz - m.z) < 1.2) { m.state = 'sniff'; m.t = rr(3, 6); } break;
    case 'sniff':
      m.t -= dt; if (m.t <= 0) { m.state = 'idle'; m.t = rr(2, 5); } break;
    case 'chase': {
      sp = d.run * 1.1 * (S.phase === 'siege' || dayK() < .45 ? 1.17 : 1) * (m.limp ? .62 : 1);
      const s = m.src;
      if (s && m.type !== 'boss') { const sd = Math.hypot(s.x - m.x, s.z - m.z); if (sd < 5 * m.sc && sd > d.reach) sp *= 1.35; }
      if (s && (s === P || s.alive)) { const sd = Math.hypot(s.x - m.x, s.z - m.z); if (T - (s.lastNoiseT || -9) < 1.6 || sd < 3.5 * m.sc) { m.tx = s.x; m.tz = s.z; } }
      for (const t of tg) { const dd = Math.hypot(t.x - m.x, t.z - m.z); if (dd < d.reach * (P.car && t === P ? 1.6 : 1) && m.atkCd <= 0) { m.state = 'attack'; m.atkT = m.type === 'boss' ? .8 : .5; m.atkTgt = t; break; } }
      if (m.state === 'chase' && Math.hypot(m.tx - m.x, m.tz - m.z) < 1.2) { m.state = 'sniff'; m.t = rr(2.5, 5); }
      if (m.type === 'jumper' && s && m.leapCd <= 0 && m.state === 'chase') {
        const sd = Math.hypot(s.x - m.x, s.z - m.z), ux = (s.x - m.x) / (sd || 1), uz = (s.z - m.z) / (sd || 1), hitW = sd > 0 ? rayCol(m.x, 1, m.z, ux, 0, uz, sd) : null;
        if (sd > 3.5 && sd < 15 && !(hitW != null && isFinite(hitW) && hitW < sd - .5)) { m.state = 'leap'; m.lp = { t: 0, d: .38 + sd * .045, x0: m.x, z0: m.z, x1: s.x - ux * .8, z1: s.z - uz * .8, h: 1 + sd * .16, tg: s }; m.yaw = Math.atan2(-ux, -uz); const q = spat(m.x, m.z); AU.screech(Math.min(1.3, q[0] * 1.5 + .3), q[1]); }
      }
      if (m.type === 'boss') {
        m.screamCd -= dt; m.slamCd -= dt;
        if (m.screamCd <= 0) { m.screamCd = rr(14, 20); AU.roar(1.2); shake(.9); for (let i = 0; i < 2; i++) { const a = R() * TAU; const c = spawnMon('crawler', m.x + Math.sin(a) * 8, m.z + Math.cos(a) * 8); if (c) { c.state = 'chase'; c.src = P; c.tx = P.x; c.tz = P.z; } } }
        const pd = Math.hypot(P.x - m.x, P.z - m.z);
        if (pd < 7.5 && m.slamCd <= 0) { m.slamCd = rr(7, 10); m.state = 'slam'; m.atkT = 1; }
        if (Math.hypot(m.x - 200, m.z - 60) > 85) { m.tx = 200; m.tz = 60; }
      }
      break;
    }
    case 'attack': {
      m.atkT -= dt; const t = m.atkTgt;
      if (t) m.yaw = lerpA(m.yaw, Math.atan2(-(t.x - m.x), -(t.z - m.z)), dt * 10);
      if (m.atkT <= 0) {
        if (t && Math.hypot(t.x - m.x, t.z - m.z) < d.reach + (P.car && t === P ? 2 : .5)) {
          const s = spat(m.x, m.z); AU.screech(s[0] * .8, s[1]);
          hurtAny(t, d.dmg * (m.k || 1), m);
        }
        m.state = 'chase'; m.atkCd = m.type === 'boss' ? 1.4 : .9;
      }
      break;
    }
    case 'leap': {
      const L = m.lp; L.t += dt; const k = Math.min(1, L.t / L.d);
      m.x = L.x0 + (L.x1 - L.x0) * k; m.z = L.z0 + (L.z1 - L.z0) * k; m.y = 4 * L.h * k * (1 - k); m.leapK = k; sp = 0;
      if (k >= 1) {
        m.y = 0; m.leapK = null; collide(m.x, m.z, .38); m.x = CX; m.z = CZ; m.leapCd = rr(3.5, 6); m.state = 'chase'; m.atkCd = .6;
        const q = spat(m.x, m.z); AU.thud(Math.min(1.3, q[0] * 1.5), q[1]);
        if (L.tg && Math.hypot(L.tg.x - m.x, L.tg.z - m.z) < 1.9) { hurtAny(L.tg, d.dmg * 1.5 * (m.k || 1), m); if (L.tg === P) { shake(1.2); P.vx -= Math.sin(m.yaw) * 6; P.vz -= Math.cos(m.yaw) * 6; } }
      }
      break;
    }
    case 'slam':
      m.atkT -= dt;
      if (m.atkT <= 0) {
        m.state = 'chase'; AU.boom(); shake(1.6);
        for (let i = 0; i < 40; i++) { const a = R() * TAU; part(m.x + Math.sin(a) * 3, .3, m.z + Math.cos(a) * 3, Math.sin(a) * 8, rr(1, 4), Math.cos(a) * 8, 1, [.4, .38, .33], 14, 6); }
        hev('snd', { s: 'boom', sh: 1.2 });
        for (const t of tg) if (Math.hypot(t.x - m.x, t.z - m.z) < 7) hurtAny(t, 26, null);
      }
      break;
  }
  if (m.stun > 0) sp *= .2;
  const dx = m.tx - m.x, dz = m.tz - m.z, dd = Math.hypot(dx, dz);
  if (dd > .5 && sp > 0) {
    const ox = m.x, oz = m.z, st = sp * dt;
    collide(m.x + dx / dd * st, m.z + dz / dd * st, m.type === 'boss' ? 1.3 : .38 * m.sc);
    const hit = CHIT; m.x = CX; m.z = CZ;
    m.yaw = lerpA(m.yaw, Math.atan2(-dx, -dz), dt * (m.type === 'crawler' ? 9 : 5));
    if (Math.hypot(m.x - ox, m.z - oz) < st * .3) {
      m.stuck += dt;
      if (hit && hit.st && (m.state === 'chase' || m.state === 'invest')) { m.wallT = (m.wallT || 0) - dt; if (m.wallT <= 0) { m.wallT = 1; damageStruct(hit.st, d.dmg * 1.6); m.atkAnim = .4; } }
      else if (m.stuck > 1) { m.stuck = 0; const s = R() < .5 ? -1 : 1; if (m.state !== 'chase') { m.tx = m.x + dz / dd * 4 * s; m.tz = m.z - dx / dd * 4 * s; } else { m.x += dz / dd * .5 * s; m.z -= dx / dd * .5 * s; collide(m.x, m.z, .4); m.x = CX; m.z = CZ; } }
    } else m.stuck = 0;
  } else if (m.state === 'idle') sp = 0;
  m.spd = sp; m.ph += dt * Math.max(sp, .3) * (m.type === 'crawler' ? 3.4 : 2.3);
  m.atkAnim = Math.max(0, (m.atkAnim || 0) - dt);
  if (m.voice <= 0) {
    const ch = m.state === 'chase'; m.voice = ch ? rr(1.1, 2.4) : rr(2.5, 6); const s = spat(m.x, m.z);
    if (s[2] < 50) { if (m.type === 'helper') AU.helpz(s, ch); else if (m.type === 'boss') AU.roar(s[0] * .6); else if (ch) { if (R() < .55) AU.scream(Math.min(1.2, s[0] * 1.3 + .15), s[1]); else AU.snarl(s[0] * 1.2 + .1, s[1]); } else if (R() < .25) AU.growl(s[0] * .8, s[1], m.type === 'crawler' ? 1.5 : 1); else AU.clicks(s[0] * 1.1, s[1]); }
  }
  if (m.state === 'chase' && m.spd > 3) { m.stepT2 = (m.stepT2 || 0) + dt * m.spd * .55; if (m.stepT2 > 1) { m.stepT2 = 0; const s = spat(m.x, m.z); if (s[2] < 25) AU.step(Math.min(1.4, s[0] * 2), true); } }
}
function updateMonsters(dt) {
  if (isClient()) { interpWorld(dt); return; }
  if (CS.on && CS.freeze) return;
  for (const m of MONS) updateMon(m, dt);
  for (let i = 0; i < MONS.length; i++) { const a = MONS[i]; if (!a.alive) continue; for (let j = i + 1; j < MONS.length; j++) { const b = MONS[j]; if (!b.alive) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), r = .7 * (a.sc + b.sc) * .5; if (d < r && d > .001) { const p = (r - d) / 2 / d; a.x -= dx * p; a.z -= dz * p; b.x += dx * p; b.z += dz * p; } } }
  MONS = MONS.filter(m => (m.alive || m.dead < 25) && (m.type === 'boss' || m.tamed || m.boss || S.phase === 'siege' || nearestHumanDist(m.x, m.z) < 110));
}
function director(dt) {
  if (isClient() || S.phase !== 'day') return;
  const H = humansOut(); if (!H.length) return;
  const C0 = pick(H);
  S.spawnT = (S.spawnT || 0) - dt; if (S.spawnT > 0) return; S.spawnT = .8;
  const night = dayK() < .5;
  let target = Math.min(Math.round(Q().mon * DK(1, 1, 1.3)), Math.round((6 + Math.max(0, S.day - 5) * 1.3 + (night ? 7 : 0)) * DK(.65, 1, 1.5)));
  target = Math.round(target * (1 + (H.length - 1) * .35));
  if (Math.hypot(C0.x, C0.z) < 20 && !night && S.day < 7) target = Math.min(target, 4);
  if (MONS.filter(m => m.alive && m.type !== 'boss').length >= target) return;
  const a = R() * TAU, d = rr(26, 52), x = C0.x + Math.sin(a) * d, z = C0.z + Math.cos(a) * d;
  if (nearestHumanDist(x, z) < 22) return;
  if (x < WX0 + 15 || x > WX1 - 15 || z < WX0 + 15 || z > WX1 - 15) return;
  const pb = S.day >= 6 ? (night ? .17 : .07) + Math.min(.1, S.day * .001) : 0, ph = S.day >= 6 ? .14 : 0;
  const r = R(); let ty = r < pb ? 'brute' : r < pb + ph ? 'helper' : r < .55 ? 'stalker' : r < .82 || S.day < 7 ? 'crawler' : 'screamer';
  if (S.flags.exitCine && ty !== 'brute' && R() < (night ? .16 : .1)) ty = 'jumper';
  spawnMon(ty, x, z);
  // giants' nest: always a few brutes guarding it
  const nest = LANDMARKS.find(l => l.id === 'nest');
  if (nest && Math.hypot(C0.x - nest.x, C0.z - nest.z) < 110 && MONS.filter(m => m.alive && m.type === 'brute' && Math.hypot(m.x - nest.x, m.z - nest.z) < 60).length < (night ? 4 : 2)) { const a2 = R() * TAU; spawnMon('brute', nest.x + Math.sin(a2) * 20, nest.z + Math.cos(a2) * 20); }
  if (ty !== 'brute' && R() < .35) for (let k = 0; k < 1 + (R() * 3 | 0); k++) { const m = spawnMon(R() < .6 ? 'stalker' : 'crawler', x + rr(-4, 4), z + rr(-4, 4)); if (m) m.state = 'idle'; }
  // rare scripted scare
  S.scareT = (S.scareT == null ? rr(90, 200) : S.scareT) - 1.4;
  if (S.scareT <= 0 && !P.car && C0 === P) {
    S.scareT = rr(150, 280); const f = fwd(P.yaw), c = spawnMon('crawler', P.x - f[0] * 7, P.z - f[1] * 7);
    if (c) { c.state = 'chase'; c.src = P; c.tx = P.x; c.tz = P.z; AU.screech(1, 0); shake(.5); }
  }
}
function bossCheck() {
  if (isClient() || !S.flags.boss || S.flags.bossDead || BOSS || S.phase !== 'day') return;
  const h = humansOut().find(h => Math.hypot(h.x - 200, h.z - 60) < 80);
  if (h) {
    BOSS = spawnMon('boss', 198, 58) || spawnMon('boss', 192, 52);
    if (BOSS) { BOSS.state = 'invest'; BOSS.tx = h.x; BOSS.tz = h.z; AU.roar(1.5); shake(1.8); hev('snd', { s: 'roar', v: 1.5, sh: 1.8 }); blocBig('ANA'); bsay('???', 'Kraterin dibinden insan sesine benzeyen bir çığlık yükseliyor...', 4, 'creepy'); btoast('Yeşil parlayan 3 KESE: biri göğsünde, ikisi sırtında. Onları patlat.', 7); }
  }
}
const dayK = () => { const h = S ? S.clock : 12; return clamp((h - 5) / 3, 0, 1) * (1 - clamp((h - 18.5) / 2.5, 0, 1)); };

/* ================= SURVIVAL ================= */
function updateSurvival(dt) {
  P.hurtT -= dt;
  if (S.phase === 'day' && (P.zone === 'out' || P.zone === 'market')) S.clock += dt / 45 * (dayK() < .45 ? DK(1.25, 1, .7) : 1);
  if (P.flOn) { P.batt -= dt * .33; if (P.batt <= 0) { if (S.inv.batt > 0) { S.inv.batt--; P.batt = 100; toast('Pil değiştirildi', 1.5); } else { P.flOn = false; P.batt = 0; toast('Fenerin pili bitti!', 2); } } }
  if (P.zone !== 'out' || isDino()) { P.rad = isDino() ? 0 : P.rad; P.radLvl = 0; return; }
  let lvl = Math.max(0, 1.4 - (S.day - 5) * .25);
  for (const r of RAD) { const d = Math.sqrt(dist2(P.x, P.z, r.x, r.z)); if (d < r.r) lvl += r.k * (1 - d / r.r); }
  let prot = 0;
  if (P.maskOn && S.inv.mask) {
    if (P.filterT <= 0 && S.inv.filters > 0) { S.inv.filters--; P.filterT = 150; toast('Yeni filtre takıldı', 1.5); }
    if (P.filterT > 0) { prot = .9; if (lvl > .05) P.filterT -= dt; }
  }
  P.radLvl = lvl * (1 - prot);
  P.rad = Math.min(100, P.rad + P.radLvl * dt * .5);
  if (P.zmb) P.rad = 0;
  if (P.rad > 60) { P.hp -= (P.rad - 60) * .02 * dt; if (P.hp <= 0) die(); }
  S.gT = (S.gT || 0) - dt; const rate = lvl * (1 - prot * .6) * 6;
  if (S.gT <= 0 && rate > .15) { S.gT = rr(.2, 1.8) / rate; AU.geiger(Math.min(1, .35 + lvl * .15)); }
  if (S.clock >= 29.5 && S.phase === 'day' && !P.zmb) { P.hp -= dt * .8; if (R() < dt * .1) toast('Bitkinsin. Sığınağa dönmelisin!', 2); if (P.hp <= 0) die(); }
  // heartbeat
  let nd = 99; for (const m of MONS) if (m.alive && m.state === 'chase') nd = Math.min(nd, Math.hypot(m.x - P.x, m.z - P.z));
  S.hbT = (S.hbT || 0) - dt; if (nd < 14 && S.hbT <= 0) { S.hbT = .35 + nd * .04; AU.heart(clamp(1.2 - nd / 14, .2, 1)); }
  if (P.st < 15 && R() < dt * .8) AU.noise(.5, .08, 0, 900, 400, 1, 'bandpass', .05, .2);
}

/* ================= PARTICLES ================= */
function initAsh() { ASH = []; for (let i = 0; i < QUALS[3].ash; i++) ASH.push([rr(-16, 16), rr(0, 14), rr(-16, 16), rr(.3, 1.2)]); }
function updateParts(dt) {
  for (let i = PARTS.length - 1; i >= 0; i--) { const p = PARTS[i]; p.l -= dt; if (p.l <= 0) { PARTS.splice(i, 1); continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.bl) { bloodParticle(p); if (p.l <= 0) continue; } if (p.y < .02) { p.y = .02; p.vy *= -.2; p.vx *= .5; p.vz *= .5; } }
  for (const f of FIRES) if (f.zone === P.zone && Math.abs(f.x - P.x) < 40 && Math.abs(f.z - P.z) < 40 && R() < dt * 10) part(f.x + rr(-.2, .2), f.y, f.z + rr(-.2, .2), rr(-.3, .3), rr(1, 2.5), rr(-.3, .3), rr(.5, 1.3), [1, .45 + R() * .35, .1], rr(2, 5), -.5, true);
  if (P.zone === 'bunker' && R() < dt * 4) part(rr(495, 505), rr(.5, 2.4), rr(-4, 4), rr(-.05, .05), rr(-.03, .03), rr(-.05, .05), 5, [.9, .8, .6], .8, 0, false, false, .5);
}

/* ================= INTERACTION ================= */
const CARINT = { id: 'carint', hold: 0, label: () => !canAct() || S.phase === 'scramble' ? 'Kamyonet: garaj kapısı kapalı, vakit yok!' : (CARINT.car.dead ? 'Hurdaya dönmüş araç' : (CARINT.car.type === 'armored' ? 'Zırhlı araca bin' : 'Kamyonete bin') + ' (' + Math.round(CARINT.car.hp / CARINT.car.maxhp * 100) + '%)'), fn: () => enterCar(CARINT.car) };
let PROMPT = null;
function updateInteract(dt) {
  let best = null, bd = 1e9;
  if (P.hidden) { PROMPT = null; if (INP.use) { INP.use = false; unhide(false); } return; }
  if (P.zmb) { PROMPT = null; return; }
  if (P.down || CCTV.on) { PROMPT = null; P.holdId = null; if (CCTV.on && INP.use) { INP.use = false; cctvToggle(false); } return; }
  if (!S.ui && !P.car) {
    const f = fwd(P.yaw);
    for (const it of INT) {
      if (it.zone !== P.zone) continue;
      const dx = it.x - P.x, dz = it.z - P.z; if (Math.abs(dx) > it.r || Math.abs(dz) > it.r) continue;
      if (it.cond && !it.cond()) continue;
      const d = Math.hypot(dx, dz); if (d > it.r) continue;
      const dot = d > .01 ? (dx * f[0] + dz * f[1]) / d : 1; if (dot < .3 && d > 1.1) continue;
      const sc = d * (1.7 - dot); if (sc < bd) { bd = sc; best = it; }
    }
    if (P.zone === 'out' && S.phase !== 'siege') for (const st of STRUCTS) { const dx = st.x - P.x, dz = st.z - P.z, d = Math.hypot(dx, dz); if (d > 3.2) continue; const dot = d > .01 ? (dx * f[0] + dz * f[1]) / d : 1; if (dot < .2 && d > 1) continue; const sc = d * (1.9 - dot) + .3; if (sc < bd) { bd = sc; best = DEMINT; DEMINT.st = st; DEMINT.id = 'dem' + st.id; } }
    if (P.zone === 'out' || P.zone === 'house') for (const c of CARS) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < 3.3 && d * .9 < bd) { bd = d * .9; best = CARINT; CARINT.car = c; } }
    const dyn = dynInteract(f, bd); if (dyn) { bd = dyn.sc; best = dyn.it; }
  }
  PROMPT = best;
  if (best && INP.use) {
    if (P.holdId !== best.id) { P.holdId = best.id; P.holdT = 0; P.holdDone = false; }
    P.holdT += dt;
    if (P.holdT >= (best.hold || 0) && !P.holdDone) { P.holdDone = true; INP.useOnce = false; best.fn(); }
  } else { P.holdId = null; P.holdT = 0; P.holdDone = false; }
}

// ---- 5b_feat.js
/* ================= EXTRA FEATURES =================
   downed/revive · walkie-talkie · night events · strangers · quests
   bunker upgrades + CCTV · night vision · flares
   Host-authoritative: anything that changes the shared world goes through hostDo(). */

function hostDo(a, o) { if (isClient()) csend(Object.assign({ t: 'act', a }, o || {})); else hostAct2(a, o || {}, null); }
// called on the host, for its own actions and for clients' 'act' messages (see 7_net)
function hostAct2(a, o, pid) {
  if (a[0] === 'd' && arkHost(a, o, pid)) return true;
  if (a === 'turn') { const m = spawnMon('helper', o.x, o.z); if (m) { m.state = 'chase'; m.turned = o.n || 'oyuncu'; } btoast((o.n || 'Biri') + ' kan kaybından öldü... ve AYAĞA KALKTI.', 5); return true; }
  if (a === 'rev') { if (o.pid === NET.pid) reviveMe(o.by); else if (NET.sock) NET.sock.emit('to', { pid: o.pid, m: { t: 'e', k: 'revive', by: o.by } }); return true; }
  if (a === 'zatk') { if (o.pid === NET.pid) hurtPlayer(o.d | 0, { type: 'x' }); else if (NET.sock) NET.sock.emit('to', { pid: o.pid, m: { t: 'e', k: 'hurt', d: o.d | 0 } }); return true; }
  if (a === 'zatka') { const al = ALLY[o.i | 0]; if (al && al.alive) hurtAlly(al, o.d | 0); return true; }
  if (a === 'pzhit') { if (o.pid === NET.pid) zmbHurt(o.d | 0); else if (NET.sock) NET.sock.emit('to', { pid: o.pid, m: { t: 'e', k: 'zhurt', d: o.d | 0 } }); return true; }
  if (a === 'tturn') { btoast((o.n || 'Biri') + ' HAİNMİŞ! Gözlerinin önünde dönüştü!', 6); return true; }
  if (a === 'sab') { sabotageHost(o.k); return true; }
  if (a === 'vote') { voteHost(pid || NET.pid, o.v); return true; }
  if (a === 'dsleep') { dinoSleep(); return true; }
  if (a === 'dhome') { const r = RP.get(pid); if (r) { r.zone = 'house'; } S.flags.home = (S.flags.home || 0) + 1; if (humansOut().length === 0) dinoEnd(); else btoast((r ? r.name : 'Biri') + ' portaldan geçti!', 3); return true; }
  if (a === 'order') { teamOrder(o.o, pid); return true; }
  if (a === 'exitcine') { if (!S.flags.exitCine && !CS.on) cineStart('exit'); return true; }
  if (a === 'dogtame') { if (DOG) { DOG.st = 'follow'; DOG.owner = o.pid || pid || NET.pid; S.flags.dogTame = 1; S.flags.dogOwner = DOG.owner; NET.dirty = true; } return true; }
  if (a === 'cup') { const c = CARS[o.i | 0]; if (c) { c.up = (c.up || 0) | (o.b | 0); NET.dirty = true; } return true; }
  if (a === 'qacc') { questAccept(o.i | 0); return true; }
  if (a === 'qpick') { const q = S.flags.q; if (q && !q.have) { q.have = 1; NET.dirty = true; btoast(q.k === 'child' ? 'Elif bulundu! Onu sığınağa götür.' : q.item + ' alındı. Sığınağa götür!', 4); AU.pickup(); } return true; }
  if (a === 'qdrop') { if (S.flags.q) { S.flags.q = null; NET.dirty = true; btoast('Görev bırakıldı.', 2); } return true; }
  if (a === 'upg') { upgradeDo(o.k); return true; }
  if (a === 'sgr') { strangerResolve(o.id, o.give, pid); return true; }
  return false;
}

/* ---------- 1. DOWNED / REVIVE / TURNING ---------- */
const BLEED = 45;
function goDown() {
  if (P.down || !P.alive) return;
  if (P.car) exitCar();
  P.down = true; P.downT = BLEED + (S.flags.up_med ? 15 : 0); P.hp = 1; P.selfRev = 0; BUILD.on = false; P.flOn = P.flOn && P.batt > 0;
  AU.screech(1, 0); AU.hurt(); shake(1.2); $('downed').hidden = false; $('blood').style.opacity = .85;
  if (S.inv.w.pistol) P.w = 'pistol'; else P.w = 'fist';
  say('Sen', 'Ahh... vuruldum... yardım edin!', 3);
  relay({ k: 'down' });
}
function reviveMe(by) {
  if (!P.down) return;
  P.down = false; P.hp = 30; P.selfRev = 0; $('downed').hidden = true; $('blood').style.opacity = 0;
  AU.pickup(); toast(by ? by + ' seni ayağa kaldırdı! (+30 can)' : 'Kendini toparladın. (+25 can)', 3);
  if (!by) P.hp = 25;
}
function updateDowned(dt) {
  if (!P.down) { if (!$('downed').hidden) $('downed').hidden = true; return; }
  P.downT -= dt;
  if (P.selfRev > 0) { P.selfRev -= dt; if (P.selfRev <= 0) { if (S.inv.med > 0) { S.inv.med--; reviveMe(null); return; } } }
  $('downT').textContent = Math.max(0, Math.ceil(P.downT)) + ' sn' + (P.selfRev > 0 ? ' · kendini sarıyorsun... ' + Math.ceil(P.selfRev) : '');
  $('blood').style.opacity = .55 + .3 * Math.sin(T * 3);
  if (P.downT <= 0) {
    P.down = false; $('downed').hidden = true;
    if (isMP()) hostDo('turn', { x: r2(P.x), z: r2(P.z), n: (MYNAME || 'Oyuncu') });
    die();
  }
}
// who on the team is lying on the ground and near me (for the E prompt)
const REVINT = { id: 'rev', hold: 3, label: () => 'Ayağa kaldır: ' + (REVINT.r ? REVINT.r.name : ''), fn: () => { const r = REVINT.r; if (!r) return; hostDo('rev', { pid: r.pid, by: MYNAME || 'Takım arkadaşın' }); unlock('kurtar'); r.down = false; AU.pickup(); toast(r.name + ' ayağa kalktı!', 2); } };
// AI teammates come and pick you up
function allyRevive(a, dt) {
  if (!P.down || P.zone !== 'out' || a.mode === 'hold') return false;
  const d = Math.hypot(P.x - a.x, P.z - a.z);
  if (d > 1.4) { moveEnt(a, P.x, P.z, 5, dt, .3); a.spd = 5; a.ph += dt * 12; return true; }
  a.spd = 0; a.yaw = lerpA(a.yaw, Math.atan2(-(P.x - a.x), -(P.z - a.z)), dt * 6);
  a.revT = (a.revT || 0) + dt;
  if (a.revT > 4) { a.revT = 0; reviveMe(a.name); say(a.name, pick(['Kalk! Kalk hadi, buradan gidiyoruz!', 'Seni bırakmam. Tut elimi!', 'Kanaman var ama yaşayacaksın. Yürü!']), 3); }
  return true;
}

/* ---------- 2. WALKIE-TALKIE ---------- */
const RADIO = { on: false, lastRx: 0, noiseT: 0 };
function radioPTT(on) {
  if (on && !S.inv.walkie) { toast('Telsizin yok. Üretim (K) menüsünden yapabilirsin.', 2.5); return; }
  if (on && !VC.enabled) { toggleMic(true); }
  if (RADIO.on === on) return; RADIO.on = on; relay({ k: 'vr', on: on ? 1 : 0 });
  AU.noise(.12, .25, 0, 2500, 1800, 1, 'bandpass', .01, .05);
  const b = document.querySelector('[data-k=radio]'); if (b) b.classList.toggle('act', on);
  if (on) toast('TELSİZ: konuşuyorsun... herkes duyuyor (zombiler de)', 1.5);
}
function radioRx() {
  if (T - RADIO.lastRx > .8) AU.play('static', .22, 0, 1.4);
  RADIO.lastRx = T;
  // the receiver crackles out loud: mutants nearby hear it
  if (P.zone === 'out' && T - RADIO.noiseT > 1.2) { RADIO.noiseT = T; noise(P.x, P.z, 9, P); }
}

/* ---------- 3. NIGHT EVENTS ---------- */
const NEV = {
  fog: { n: 'ÖLÜ SİS', d: 'Yoğun bir sis çöktü. Göz gözü görmüyor... onlar seni koklayarak bulur.' },
  blackout: { n: 'KARARTMA', d: 'Bütün ışıklar söndü. Sığınağın jeneratörü bile tekliyor.' },
  rain: { n: 'RADYOAKTİF YAĞMUR', d: 'Gökten zehir yağıyor: maskesiz dışarıda kalma. Yağmur sesleri seni de gizler.' },
  knock: { n: 'KAPIDAKİ DEV', d: 'Bir dev sığınağın kapısını yumrukluyor. Çelik kapın yoksa bütün gece uyuyamayacaksın.' },
  swarm: { n: 'SÜRÜ GÖÇÜ', d: 'Yüzlercesi şehrin içinden geçiyor. Saklan ve ses çıkarma.' }
};
const nevOn = k => S.flags.nevD === S.day && S.flags.nev === k && (S.clock > 19.5 || S.phase === 'siege');
function nightEventsHost() {
  if (isClient() || S.phase !== 'day' || S.day < 6) return;
  if (S.clock > 19.5 && S.flags.nevD !== S.day) {
    S.flags.nevD = S.day; S.flags.nev = R() < .2 ? null : pick(Object.keys(NEV)); NET.dirty = true;
    if (S.flags.nev === 'knock') { const m = spawnMon('brute', rr(-6, 6), -26); if (m) { m.state = 'invest'; m.tx = 0; m.tz = -6; m.knock = 1; } }
    if (S.flags.nev === 'swarm') { const a = R() * TAU; for (let i = 0; i < 16; i++) { const x = Math.cos(a) * 160 + rr(-14, 14) + 40, z = Math.sin(a) * 160 + rr(-14, 14) + 40, m = spawnMon(R() < .6 ? 'stalker' : 'crawler', x, z); if (m) { m.state = 'invest'; m.tx = 40 - Math.cos(a) * 160; m.tz = 40 - Math.sin(a) * 160; } } }
  }
}
function nightEventsClient(dt) {
  if (S.flags.nevD === S.day && S.flags.nev && S.nevShown !== S.day && S.clock > 19.5) { S.nevShown = S.day; const e = NEV[S.flags.nev]; AU.play('static', .4); setTimeout(() => { locBig(e.n); toast(e.d, 7); AU.stinger(); }, 600); }
  // rain: radiation outside, unless masked
  if (nevOn('rain') && !isDino() && P.zone === 'out' && !P.maskOn) P.rad = (P.rad || 0) + dt * 1.6;
  // knocking at the door while you are in the bunker
  if (nevOn('knock') && P.zone === 'bunker' && S.phase === 'day') { S.knockT = (S.knockT || 0) - dt; if (S.knockT <= 0) { S.knockT = rr(3, 8); const n = 1 + (R() * 3 | 0); for (let i = 0; i < n; i++) setTimeout(() => { AU.bang(); AU.play('thud', .9); shake(.5); S.flicker = .3; }, i * 380); if (R() < .3) setTimeout(() => AU.roar(.5), 1300); } }
}

/* ---------- 4. STRANGERS ---------- */
const STRANGERS = []; let SGID = 0;
const SG_LINES = {
  good: ['Lütfen... iki gündür bir şey yemedim...', 'Ateş etme! İnsanım! Sadece biraz yiyecek...', 'Kızım hasta... bir ilk yardım çantan var mı?'],
  trap: ['Arkadaşım yaralı, şurada! Yardım et, lütfen!', 'Gel, gel... sana bir şey göstereceğim...', 'Yiyeceğin varsa paylaşalım, ben de sana mermi veririm...'],
  mimic: ['Y-y-yardım... et... yardım et bana...', 'Lütfen... lüt... lütfen... gel... yakına gel...', 'Bana... bak... ben... insanım... insa-nım...']
};
function strangersHost(dt) {
  if (isClient()) return;
  for (let i = STRANGERS.length - 1; i >= 0; i--) {
    const s = STRANGERS[i]; s.life -= dt;
    const near = nearestHumanDist(s.x, s.z);
    if (s.st === 'leave') { const f = fwd(s.yaw); s.x -= f[0] * 4 * dt; s.z -= f[1] * 4 * dt; s.spd = 4; if (near > 60 || s.life < -20) { STRANGERS.splice(i, 1); NET.dirty = true; } continue; }
    if (s.life <= 0 || near > 140) { STRANGERS.splice(i, 1); NET.dirty = true; continue; }
    if (s.kind === 'mimic' && near < 3.4) { mimicReveal(s); STRANGERS.splice(i, 1); NET.dirty = true; continue; }
  }
  if (S.phase !== 'day' || S.day < 6 || STRANGERS.length) return;
  S.sgT = (S.sgT == null ? rr(40, 80) : S.sgT) - dt; if (S.sgT > 0) return; S.sgT = rr(90, 170);
  const hs = humansOut(); if (!hs.length) return; const h = pick(hs);
  for (let k = 0; k < 10; k++) {
    const a = R() * TAU, d = rr(28, 50), x = h.x + Math.sin(a) * d, z = h.z + Math.cos(a) * d;
    if (x < WX0 + 20 || x > WX1 - 20 || z < WX0 + 20 || z > WX1 - 20 || blocked(x, z, .6)) continue;
    const r = R(), kind = r < .45 ? 'good' : r < .72 ? 'trap' : 'mimic';
    STRANGERS.push({ id: ++SGID, x, z, yaw: Math.atan2(-(h.x - x), -(h.z - z)) + (kind === 'mimic' ? Math.PI * .8 : 0), kind, model: R() * 6 | 0, st: 'idle', life: 360, spd: 0 });
    NET.dirty = true; return;
  }
}
function mimicReveal(s) {
  const m = spawnMon('helper', s.x, s.z); if (m) { m.state = 'chase'; m.yaw = s.yaw; }
  AU.scream(1.4, 0); shake(1); hev('jump'); jumpscare();
  bsay('???', 'İnsan değildi... ONLARDAN BİRİYDİ!', 3, 'creepy');
}
function strangerResolve(id, give, pid) {
  const s = STRANGERS.find(q => q.id === id); if (!s || s.st === 'leave') return;
  const i = S.inv;
  if (s.kind === 'mimic') { mimicReveal(s); STRANGERS.splice(STRANGERS.indexOf(s), 1); NET.dirty = true; return; }
  if (give === 'none') { s.st = 'leave'; bsay('Yabancı', s.kind === 'trap' ? 'Pişman olacaksın...' : 'Anladım... Allah yardımcın olsun.', 2.5); NET.dirty = true; return; }
  if (s.kind === 'good') {
    const r = R(); let txt;
    if (r < .35) { const c = 60 + (R() * 120 | 0); i.cash += c; txt = c + '₺'; }
    else if (r < .6) { i.ammo.r += 15; i.ammo.p += 12; txt = '15 tüfek + 12 tabanca mermisi'; }
    else if (r < .8) { i.med += 2; i.filters += 2; txt = '2 ilk yardım ve 2 filtre'; }
    else if (!i.nvg) { i.nvg = 1; txt = 'GECE GÖRÜŞ GÖZLÜĞÜ'; } else { i.flares += 4; txt = '4 işaret fişeği'; }
    bsay('Yabancı', 'Sağ ol... Bunu al, bana artık lazım değil.', 3); btoast('Yabancı teşekkür etti: +' + txt, 4);
  } else {
    const st = Math.round(i.cash * .25); i.cash -= st;
    bsay('Yabancı', 'Teşekkürler, ENAYİ! GELİN BURAYA, YEMEK BURADA!', 3);
    noise(s.x, s.z, 80, null, true); AU.tone('sawtooth', 260, 180, .7, .5, 0, .6, .03, 0, [6, 8]);
    for (let k = 0; k < 4; k++) { const a = R() * TAU, m = spawnMon('stalker', s.x + Math.sin(a) * 22, s.z + Math.cos(a) * 22); if (m) { m.state = 'invest'; m.tx = s.x; m.tz = s.z; } }
    btoast('Tuzaktı! Yabancı bağırıp zombileri çağırdı' + (st ? ' ve ' + st + '₺ çalıp kaçtı!' : '!'), 5);
  }
  s.st = 'leave'; s.yaw += Math.PI; NET.dirty = true;
}
function strangerTalk(s) {
  if (s.kind === 'mimic' && !isClient()) { mimicReveal(s); STRANGERS.splice(STRANGERS.indexOf(s), 1); NET.dirty = true; return; }
  const line = pick(SG_LINES[s.kind || 'good'] || SG_LINES.good);
  panel(`<h2>Yabancı</h2><p class="${(s.kind === 'mimic') ? 'creepy' : ''}">"${line}"</p><p class="dim">Bazıları gerçekten yardım ister. Bazıları tuzak kurar. Bazıları da... insan değildir. Gözlerine bak: göz kırpıyor mu?</p>
  <div class="row"><button data-a="sgr" data-v="${s.id}:food" ${S.inv.food ? '' : 'disabled'}>1 yiyecek ver</button><button data-a="sgr" data-v="${s.id}:med" ${S.inv.med ? '' : 'disabled'}>İlk yardım ver</button><button data-a="sgr" data-v="${s.id}:none">Uzaklaş</button></div>`);
}
function strangerGive(v) {
  const [id, g] = v.split(':'); closePanel();
  if (g === 'food') { if (!S.inv.food) return; S.inv.food--; } else if (g === 'med') { if (!S.inv.med) return; S.inv.med--; }
  NET.dirty = true; hostDo('sgr', { id: +id, give: g });
}
const SGINT = { id: 'sg', hold: 0, label: () => 'Yabancıyla konuş', fn: () => { if (SGINT.s) strangerTalk(SGINT.s); } };

/* ---------- 5. QUESTS ---------- */
const Q_FETCH = [['hosp', 'insülin kutusu', 'Doktor Nesrin: "Hastaneden insülin kutusunu getirin, bir çocuk ölüyor."'], ['police', 'cephane kasası', 'Komiser Ali: "Karakolun arka odasında mühürlü bir cephane kasası var."'], ['super', 'bebek maması', 'Telsizden bir anne: "Süpermarkette bebek maması kalmış olmalı..."'], ['gas', 'jeneratör yakıtı', 'Rıza: "Benzinlikten bir bidon yakıt getir, pazar karanlıkta kalmasın."'], ['base', 'askeri harita', 'Kuzey Tahliye: "Üsteki harekat haritasını kurtarın. Ana\'nın yuvası işaretli."'], ['mall', 'pil kolisi', 'Rıza: "AVM\'nin deposunda bir koli pil var. İyi para veririm."'], ['farm', 'tohum çuvalı', 'Yaşlı çiftçi: "Çiftlikteki tohumlar... yeniden ekmeye başlamalıyız."'], ['church', 'kilise defteri', 'Ahmet: "Kilisedeki defterde hayatta kalanların listesi var."']];
function questOffers(day) {
  let seed = day * 9301 + 49297; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const L = [];
  const f = Q_FETCH[Math.floor(rnd() * Q_FETCH.length)];
  L.push({ k: 'fetch', lm: f[0], item: f[1], t: f[2], rw: 70 + Math.round(day * 2.5) });
  const r = rnd();
  if (r < .34) { const lm = ['mall', 'church', 'camp', 'metro', 'farm'][Math.floor(rnd() * 5)]; L.push({ k: 'child', lm, item: 'Elif', t: 'Kayıp çocuk: "Elif, 8 yaşında. En son ' + LANDMARKS.find(l => l.id === lm).name + ' civarında görüldü."', rw: 150 + day * 3 }); }
  else if (r < .7) { const n = 10 + Math.round(day / 4); L.push({ k: 'hunt', n, t: 'Rıza: "Pazarın yolunu temizle: ' + n + ' zombi öldür."', rw: 60 + n * 6 }); }
  else L.push({ k: 'giant', n: 1, t: 'Kuzey Tahliye: "Bir dev öldürün. Kalbini getirin, araştıracağız."', rw: 220 + day * 3 });
  return L;
}
function questAccept(i) {
  if (S.flags.q) return; const o = questOffers(S.day)[i]; if (!o) return;
  const q = Object.assign({ have: 0, d: S.day }, o);
  if (o.lm) { const l = LANDMARKS.find(x => x.id === o.lm); const a = R() * TAU, r = l.r * rr(.3, .6); collide(l.x + Math.sin(a) * r, l.z + Math.cos(a) * r, .8); q.x = r2(CX); q.z = r2(CZ); }
  S.flags.q = q; NET.dirty = true; btoast('Yeni görev: ' + questName(q), 4);
}
function questName(q) { return q.k === 'fetch' ? q.item + ' getir (' + LANDMARKS.find(l => l.id === q.lm).name + ')' : q.k === 'child' ? 'Kayıp Elif\'i bul' : q.k === 'hunt' ? q.n + ' zombi öldür (' + (q.have || 0) + '/' + q.n + ')' : 'Bir dev öldür'; }
function questKill(m) { const q = S.flags.q; if (!q) return; if (q.k === 'hunt') { q.have = (q.have || 0) + 1; NET.dirty = true; if (q.have >= q.n) questDone(); } else if (q.k === 'giant' && m.type === 'brute') questDone(); }
function questDone() {
  const q = S.flags.q; if (!q) return; S.flags.q = null; const i = S.inv;
  i.cash += q.rw; const extra = pick([['ammo', () => { i.ammo.r += 10; i.ammo.p += 12; }, '10 tüfek + 12 tabanca mermisi'], ['med', () => i.med += 2, '2 ilk yardım'], ['filt', () => i.filters += 2, '2 filtre'], ['fl', () => i.flares += 3, '3 işaret fişeği']]);
  extra[1](); S.morale = Math.min(100, S.morale + 8); NET.dirty = true;
  btoast('GÖREV TAMAMLANDI: +' + q.rw + '₺, ' + extra[2], 5); AU.stinger();
}
function questsHost() {
  if (isClient()) return; const q = S.flags.q; if (!q || !q.have || (q.k !== 'fetch' && q.k !== 'child')) return;
  if (P.zone === 'bunker' || [...RP.values()].some(r => r.zone === 'bunker')) questDone();
}
function questBoard() {
  const q = S.flags.q, offers = questOffers(S.day);
  panel(`<h2>Görev panosu <small class="dim">· Gün ${S.day}</small></h2>
  ${q ? `<h3>Aktif görev</h3><div class="ic"><b>${ic('target')}${questName(q)}</b><span>${q.t}</span><span>${q.have && (q.k === 'fetch' || q.k === 'child') ? 'ELİNDE! Sığınağa getir.' : 'Ödül: ' + q.rw + '₺ + ekstra'}</span><button data-a="qdrop">Görevi bırak</button></div>`
      : `<h3>Bugünün görevleri</h3><div class="igrid">${offers.map((o, k) => `<div class="ic"><b>${ic(o.k === 'hunt' || o.k === 'giant' ? 'skull' : o.k === 'child' ? 'user' : 'package')}${o.k === 'fetch' ? o.item : o.k === 'child' ? 'Kayıp çocuk' : o.k === 'hunt' ? o.n + ' zombi' : 'Dev avı'}</b><span>${o.t}</span><span class="cost"><em>${o.rw}₺ + ekstra</em></span><button data-a="qacc" data-v="${k}">Kabul et</button></div>`).join('')}</div>`}
  <p class="dim">Görevler her sabah yenilenir. Konum haritada sarı hedefle işaretlenir.</p><div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}
const QINT = { id: 'qi', hold: 1, label: () => S.flags.q && S.flags.q.k === 'child' ? 'Elif\'i kucağına al' : 'Al: ' + (S.flags.q ? S.flags.q.item : ''), fn: () => hostDo('qpick') };

/* ---------- 6. BUNKER UPGRADES + CCTV ---------- */
const UPG = [
  { k: 'bed', n: 'Ranzalar', ic: 'home', c: { wood: 8, cloth: 4 }, d: 'Uyurken +20 ekstra can, moral daha az düşer' },
  { k: 'med', n: 'Revir', ic: 'first-aid-kit', c: { metal: 6, cloth: 6, chem: 4 }, d: 'Her 3 günde 1 ilk yardım üretir, yerde kanama süresi +15 sn' },
  { k: 'shop', n: 'Atölye', ic: 'tools', c: { metal: 10, wood: 6 }, d: 'Bütün üretim tarifleri %25 daha ucuz' },
  { k: 'door', n: 'Çelik kapı', ic: 'shield', c: { metal: 14, chem: 2 }, d: 'Kapıdaki dev seni uyutmamazlık edemez, kuşatmada 2 zombi daha az' },
  { k: 'cam', n: 'Güvenlik kamerası', ic: 'target', c: { metal: 4, chem: 2, batt: 3 }, d: 'Sığınaktan dışarıyı izle: gelen sürüyü önceden gör' }
];
function upgradePanel() {
  panel(`<h2>Sığınağı geliştir</h2><div class="igrid">${UPG.map(u => { const has = !!S.flags['up_' + u.k], can = !has && Object.entries(u.c).every(([k, v]) => crafty(k, v));
    return `<div class="ic cr ${has ? 'sel' : can ? '' : 'off'}"><b>${ic(u.ic)}${u.n}</b><span>${u.d}</span><span class="cost">${has ? '<em>KURULDU</em>' : Object.entries(u.c).map(([k, v]) => `<em class="${crafty(k, v) ? '' : 'no'}">${v} ${RES_N[k]}</em>`).join(' ')}</span>${has ? '' : `<button data-a="upg" data-v="${u.k}" ${can ? '' : 'disabled'}>Kur</button>`}</div>`; }).join('')}</div>
  <div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}
function upgradeBuy(k) {
  const u = UPG.find(x => x.k === k); if (!u || S.flags['up_' + k]) return;
  if (!Object.entries(u.c).every(([kk, v]) => crafty(kk, v))) { toast('Malzeme yetersiz', 1.5); return; }
  for (const [kk, v] of Object.entries(u.c)) S.inv[kk] -= v; NET.dirty = true;
  AU.chop(); setTimeout(() => AU.metal(), 300); hostDo('upg', { k }); closePanel(); toast(u.n + ' kuruldu!', 3);
}
function upgradeDo(k) { if (UPG.some(u => u.k === k)) { S.flags['up_' + k] = 1; NET.dirty = true; } }
const CCTV = { on: false };
function cctvToggle(on) {
  CCTV.on = on; S.cctv = on; document.body.classList.toggle('cctv', on); $('cctvo').hidden = !on;
  if (on) { AU.play('static', .3); toast('Kamera 1 · çıkmak için E / dokun', 2); }
}
let UPGM = null;
function upgradeMeshes() {
  if (!UPGM && typeof G !== 'undefined' && G.bunker) {
    UPGM = {};
    const mk = (w, h, d, col, em, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: col, roughness: .7, emissive: em || 0, emissiveIntensity: em ? 1.4 : 0 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.bunker.add(m); m.visible = false; return m; };
    UPGM.cam = mk(.7, .45, .08, 0x111111, 0x4a8a5a, 503.4, 1.55, -4.85);
    UPGM.shop = mk(1.6, .9, .7, 0x5a4a3a, 0, 503.4, .45, 4.2);
    UPGM.med = mk(1.2, .5, .6, 0xdedad0, 0, 497.2, .3, 3.9);
    UPGM.door = mk(.12, 2.3, 1.6, 0x6a7078, 0, 494.1, 1.15, 0);
    UPGM.board = mk(1.2, .9, .05, 0x8a6a4a, 0, 497.4, 1.5, -4.86);
    UPGM.board.visible = true;
  }
  if (UPGM) for (const k of ['cam', 'shop', 'med', 'door']) UPGM[k].visible = !!S.flags['up_' + k];
}

/* ---------- 7. NIGHT VISION ---------- */
function toggleNV() {
  if (!S.inv.nvg) { toast('Gece görüş gözlüğün yok. Üretim (K) ya da askeri üs.', 2.5); return; }
  if (!P.nv && P.batt <= 0) { if (S.inv.batt > 0) { S.inv.batt--; P.batt = 100; } else { toast('Pil bitti', 1.5); return; } }
  P.nv = !P.nv; AU.tone('sine', 1800, 2600, .25, .12, 0, .05, .2, 0);
  document.body.classList.toggle('nv', P.nv);
  const b = document.querySelector('[data-k=nv]'); if (b) b.classList.toggle('act', P.nv);
}
function updateNV(dt) {
  if (!P.nv) return; P.batt -= dt * .55;
  if (P.batt <= 0) { P.batt = 0; P.nv = false; document.body.classList.remove('nv'); toast('Gece görüşün pili bitti', 2); }
}

/* ---------- 8. FLARES ---------- */
const FLARES = [];
function throwFlare() {
  if (!S.inv.flares) { toast('İşaret fişeğin yok. Üretim (K): kimyasal + kumaş.', 2.5); return; }
  if (!canAct() || P.car || P.down) return;
  S.inv.flares--; NET.dirty = true;
  const cp = Math.cos(P.pitch), f = fwd(P.yaw), sp = 15;
  const m = { x: r2(P.x + f[0] * .6), y: P.eye - .2, z: r2(P.z + f[1] * .6), vx: r2(f[0] * cp * sp), vy: r2(Math.sin(P.pitch) * sp + 4), vz: r2(f[1] * cp * sp) };
  flareSpawn(m, true); relay(Object.assign({ k: 'flare' }, m)); vmAction('swing', .4); AU.swing && AU.swing();
}
function flareSpawn(m, mine) {
  const L = { x: m.x, y: m.y, z: m.z, c: [3.2, .35, .18], fl: .35, on: true, zone: 'out' }; LIGHTS.push(L);
  FLARES.push({ x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, t: 0, L, nT: 0 });
  AU.noise(2.2, .35, 0, 4200, 2600, 1, 'highpass', .05, .6);
}
function updateFlares(dt) {
  for (let i = FLARES.length - 1; i >= 0; i--) {
    const f = FLARES[i]; f.t += dt;
    if (f.y > .06 || f.vy > 0) { f.vy -= 14 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; collide(f.x, f.z, .1); if (Math.abs(CX - f.x) + Math.abs(CZ - f.z) > .001) { f.vx *= -.3; f.vz *= -.3; f.x = CX; f.z = CZ; } if (f.y < .06) { f.y = .06; f.vy = Math.abs(f.vy) > 3 ? -f.vy * .3 : 0; f.vx *= .5; f.vz *= .5; } }
    f.L.x = f.x; f.L.y = f.y + .5; f.L.z = f.z;
    if (P.zone === 'out' && R() < .7) part(f.x, f.y + .05, f.z, rr(-.6, .6), rr(1, 2.5), rr(-.6, .6), .45, [1, .25, .12], 10, 5, true);
    if (P.zone === 'out' && R() < .25) part(f.x, f.y + .2, f.z, rr(-.2, .2), rr(.6, 1.2), rr(-.2, .2), 2.2, [.45, .25, .25], 36, -.3, false, 1.5);
    // mutants are drawn to the hiss and light
    f.nT -= dt; if (f.nT <= 0 && !isClient()) { f.nT = 1.5; for (const m of MONS) if (m.alive && m.type !== 'boss' && Math.hypot(m.x - f.x, m.z - f.z) < 45 && m.state !== 'attack') { m.state = 'invest'; m.tx = f.x + rr(-1, 1); m.tz = f.z + rr(-1, 1); m.alertT = 8; } }
    if (f.t > 32) { f.L.on = false; const k = LIGHTS.indexOf(f.L); if (k >= 0) LIGHTS.splice(k, 1); FLARES.splice(i, 1); }
  }
}

/* ---------- dynamic interactions ---------- */
function dynInteract(f, bd) {
  let best = null;
  const tryIt = (it, x, z, r) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); if (d > r) return; const dot = d > .01 ? (dx * f[0] + dz * f[1]) / d : 1; if (dot < .2 && d > 1) return; const sc = d * (1.7 - dot); if (sc < bd) { bd = sc; best = it; } };
  if (P.zone === 'out') {
    for (const r of RP.values()) if (r.down && r.zone === 'out') { REVINT.r = r; tryIt(REVINT, r.x, r.z, 2.2); }
    for (const s of STRANGERS) if (s.st !== 'leave') { const save = best; tryIt(SGINT, s.x, s.z, 2.6); if (best === SGINT && save !== SGINT) SGINT.s = s; }
    const q = S.flags.q; if (q && q.x != null && !q.have && (q.k === 'fetch' || q.k === 'child')) tryIt(QINT, q.x, q.z, 2.4);
    for (const h of HIDES) if (Math.abs(h.x - P.x) < 2.2 && Math.abs(h.z - P.z) < 2.2) { const save = best; tryIt(HIDEINT, h.x, h.z, 2); if (best === HIDEINT && save !== HIDEINT) HIDEINT.h = h; }
  }
  if (DOG && DOG.zone === P.zone) { tryIt(DOGINT, DOG.x, DOG.z, 2.8);
  }
  const dn = dinoInteract(f, bd); if (dn) return dn;
  return best ? { it: best, sc: bd } : null;
}

/* ---------- per-frame ---------- */
let SGCH = [], QCH = null;
function updateFeatures(dt) {
  updateDowned(dt); updateNV(dt); updateFlares(dt);
  nightEventsHost(); nightEventsClient(dt); strangersHost(dt); questsHost();
  upgradeMeshes();
  if (CCTV.on && (P.zone !== 'bunker' || S.ui)) cctvToggle(false);
  if (CCTV.on) $('cctvt').textContent = 'KAMERA 1 · GÜN ' + S.day + ' · ' + String(Math.floor(S.clock % 24)).padStart(2, '0') + ':' + String(Math.floor((S.clock % 1) * 60)).padStart(2, '0') + ' · ' + MONS.filter(m => m.alive && Math.hypot(m.x, m.z + 10) < 50).length + ' HAREKET';
}
function renderFeatures(zone) {
  if (zone !== 'out') return;
  for (const s of STRANGERS) { const ch = charFor(s, RIG.players[s.model % RIG.players.length]); ch.setGun(null); ch.update(DT, { x: s.x, z: s.z, yaw: s.yaw, spd: s.spd || 0, crouch: false, stun: s.kind === 'mimic' ? .15 + .15 * Math.sin(T * 13) : 0, blood: s.kind === 'good' ? .2 : 0 }); }
  const q = S.flags.q;
  if (q && q.x != null && !q.have && q.k === 'child') { if (!QCH) QCH = { s: 1 }; const ch = charFor(QCH, RIG.child); ch.setGun(null); ch.update(DT, { x: q.x, z: q.z, yaw: T * .2, spd: 0, crouch: true }); }
  if (q && q.x != null && !q.have && q.k === 'fetch') { if (!S._qm) { S._qm = new THREE.Mesh(MESH.crate, worldMat({ rough: .6, glow: true })); G.town.add(S._qm); } S._qm.visible = true; S._qm.position.set(q.x, 0, q.z); S._qm.material.userData.glow.value = .5 + .4 * Math.sin(T * 4); }
  else if (S._qm) S._qm.visible = false;
}

// ---- 5b_story.js
/* ================= STORY BEATS ================= */
function firstOut() {
  S.flags.firstOut = 1;
  const m = isClient() ? null : spawnMon('stalker', -4.2, 3.2);
  if (m) { m.state = 'idle'; m.t = 6; m.tx = -5.5; m.tz = 4.5; }
  const al = aliveAllies().filter(a => !a.sold);
  const a1 = al[0] ? al[0].name : 'İç ses', a2 = al[1] ? al[1].name : a1;
  if (m) setTimeout(() => say(a1, 'Şşşt! Dur... salonda bir şey var.', 3), 1200);
  if (m) setTimeout(() => say(a2, 'Gözleri... yok. Bizi GÖREMİYOR. Sakın ses çıkarma.', 3.5), 4600);
  setTimeout(() => toast('Onlar KÖR. Işık seni ele vermez, SES verir.', 6), 2600);
  setTimeout(() => toast('Koşmak (Shift) ve ateş etmek gürültü yapar. Eğilerek (C) yürümek neredeyse sessiz.', 7), 8500);
  setTimeout(() => toast('Sol alttaki ses göstergesini izle. Mikrofon açıksa gerçek sesin de duyulur!', 7), 15000);
  setTimeout(() => toast('B: inşa · M: harita · Q: ekip bekle/takip · V: bağır (yem) · Garajdaki kamyoneti kullanabilirsin.', 8), 22000);
}
function resetWorldObjs() {
  for (const t of TREES) { t.hp = 3; if (t.col) t.col.dead = !!(S && S.cut[t.id]); }
}

// ---- 5c_modes.js
/* ================= GAME MODES =================
   difficulty · hardcore · custom rules · secret traitor · playing as a zombie
   leaderboard · achievements · death camera · photo mode */

/* ---------- new-game options ---------- */
SET.ng = Object.assign({ diff: 1, hc: 0, traitor: 0, melee: 0, nolight: 0, halffood: 0 }, SET.ng || {});
const DIFF_N = ['Kolay', 'Normal', 'Kabus'];
const DIFF = () => (S && S.flags && S.flags.diff != null ? S.flags.diff : 1);
const DK = (a, b, c) => [a, b, c][DIFF()];
function newGamePanel(lobby) {
  const g = SET.ng, tg = (k, n, d) => `<div class="setrow"><span>${n}<small>${d}</small></span><button data-a="ngopt" data-v="${k}">${g[k] ? 'Açık' : 'Kapalı'}</button></div>`;
  panel(`<h2>${lobby ? 'Oyun kuralları' : 'Yeni oyun'}</h2>
  <div class="setrow"><span>Evren<small>${g.world === 'dino' ? 'Zaman makinesi bozuldu: 68 milyon yıl önce, dinozorlarla dolu bir ormanda 100 gün.' : 'Nükleer kıyamet, kör zombiler, 100 gün.'}</small></span><button data-a="ngopt" data-v="world">${g.world === 'dino' ? 'Dinozor Çağı' : 'Zombi Kıyameti'}</button></div>
  <div class="setrow"><span>Zorluk<small>${['Daha az ve zayıf zombi, kısa geceler.', 'Dengeli.', 'Zombiler %50 daha çok ve güçlü, geceler uzun. Önerilmez.'][g.diff]}</small></span><button data-a="ngopt" data-v="diff">${DIFF_N[g.diff]}</button></div>
  ${tg('hc', 'Hardcore', 'Ölürsen kayıt silinir, en baştan başlarsın. Ekipte ölen herkes zombi olarak kalır.')}
  ${tg('traitor', 'Gizli hain', 'Biri gizlice enfekte. Sabotaj yapar, sonra dönüşür. Tek kişilikte bir ekip arkadaşın enfekte olur.')}
  <h3>Özel kurallar</h3>
  ${tg('melee', 'Sadece yakın dövüş', 'Ateşli silah kullanılamaz.')}${tg('nolight', 'Fener yok', 'El feneri ve gece görüş çalışmaz.')}${tg('halffood', 'Kıtlık', 'Her gece 1,5 kat yemek ve su gerekir.')}
  <div class="row">${lobby ? '<button data-a="rulesok">Kaydet</button>' : '<button data-a="ngstart">Başla</button><button class="ghost" data-a="close">Geri</button>'}</div>`, 'invp');
}
function ngOpt(k) { const g = SET.ng; if (k === 'world') g.world = g.world === 'dino' ? 'zombie' : 'dino'; else if (k === 'diff') g.diff = (g.diff + 1) % 3; else g[k] = g[k] ? 0 : 1; saveSet(); newGamePanel($('panel').dataset.lobby === '1'); }
function applyGameOpts() {
  const g = SET.ng; Object.assign(S.flags, { dino: !isClient() && g.world === 'dino' ? 1 : 0, diff: g.diff, hc: g.hc, traitor: g.traitor, r_melee: g.melee, r_nolight: g.nolight, r_half: g.halffood });
  if (g.traitor && !isMP()) { S.flags.aiTr = Math.floor(Math.random() * Math.max(1, ALLY.length)); S.flags.aiTurn = 9 + Math.floor(Math.random() * 6); }
  if (g.traitor && isMP() && NET.host) setTimeout(pickTraitor, 4000);
}

/* ---------- hardcore + leaderboard ---------- */
function hardcoreWipe() { CKPT = null; try { localStorage.removeItem('sn_save'); } catch (e) { } }
function recordRun(end) {
  let L = []; try { L = JSON.parse(localStorage.getItem('sn_lb') || '[]'); } catch (e) { }
  L.push({ d: S.day, k: S.kills, df: DIFF(), hc: S.flags.hc ? 1 : 0, mp: isMP() ? 1 : 0, e: end, t: Date.now() });
  L.sort((a, b) => b.d - a.d || b.k - a.k); L = L.slice(0, 15); try { localStorage.setItem('sn_lb', JSON.stringify(L)); } catch (e) { }
}
function recordsPanel() {
  let L = [], A = {}; try { L = JSON.parse(localStorage.getItem('sn_lb') || '[]'); A = JSON.parse(localStorage.getItem('sn_ach') || '{}'); } catch (e) { }
  const nA = Object.keys(A).length;
  panel(`<h2>Rekorlar</h2>
  <div class="lb">${L.length ? L.map((r, i) => `<div><b>${i + 1}.</b><span>${r.d} gün</span><span>${r.k} zombi</span><span>${DIFF_N[r.df] || ''}${r.hc ? ' · Hardcore' : ''}${r.mp ? ' · Ekip' : ''}</span><span class="dim">${(ENDINGS[r.e] && ENDINGS[r.e].t) || ''}</span></div>`).join('') : '<p class="dim">Henüz kayıt yok. Bir oyunu bitirince burada görünür.</p>'}</div>
  <h3>Başarımlar ${nA}/${ACH.length}</h3><div class="igrid">${ACH.map(a => `<div class="ic ${A[a.id] ? 'sel' : 'off'}"><b>${ic(A[a.id] ? 'target' : 'skull')}${a.n}</b><span>${a.d}</span></div>`).join('')}</div>
  <div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}

/* ---------- achievements ---------- */
const ACH = [
  { id: 'kan', n: 'İlk kan', d: 'İlk zombini öldür.' }, { id: 'yuz', n: 'Kasap çırağı', d: '100 zombi öldür.' }, { id: 'bin', n: 'Katliam', d: '1000 zombi öldür.' },
  { id: 'g10', n: 'Hâlâ buradayız', d: '10. güne ulaş.' }, { id: 'g50', n: 'Yarı yol', d: '50. güne ulaş.' }, { id: 'g100', n: 'Yüz gün', d: '100. güne ulaş.' },
  { id: 'dev', n: 'Dev avcısı', d: 'Bir dev öldür.' }, { id: 'kasap', n: 'Kasabın kasabı', d: 'Kasap\'ı öldür.' }, { id: 'ana', n: 'Ana\'nın sonu', d: 'Ana\'yı öldür.' },
  { id: 'kurtar', n: 'Kimseyi geride bırakma', d: 'Yerdeki bir arkadaşını kaldır.' }, { id: 'sakla', n: 'Saklambaç', d: 'Kasap 3 metre yakınındayken saklanıp kurtul.' },
  { id: 'kopek', n: 'Sadık dost', d: 'Bir köpek evcilleştir.' }, { id: 'hain', n: 'Hain avcısı', d: 'Oylamayla gerçek haini sığınaktan at.' },
  { id: 'gece', n: 'Gece kuşu', d: 'Bir geceyi sabaha kadar dışarıda geçir.' }, { id: 'sessiz', n: 'Sessiz ölüm', d: '5 gün boyunca hiç ateş etme (ama zombi öldür).' },
  { id: 'tahliye', n: 'Tahliye', d: 'Helikoptere bin.' }, { id: 'hc100', n: 'Efsane', d: 'Hardcore modda 100. güne ulaş.' }, { id: 'kafa', n: 'Kafa avcısı', d: 'Bir zombinin kafasını kopar.' }
];
function unlock(id) {
  let A = {}; try { A = JSON.parse(localStorage.getItem('sn_ach') || '{}'); } catch (e) { }
  if (A[id]) return; A[id] = Date.now(); try { localStorage.setItem('sn_ach', JSON.stringify(A)); } catch (e) { }
  const a = ACH.find(x => x.id === id); if (!a) return;
  const el = $('ach'); el.innerHTML = `${ic('target')}<div><small>BAŞARIM</small><b>${a.n}</b><span>${a.d}</span></div>`; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  AU.tone('sine', 660, 990, .35, .25, 0, .02, .3, 0); setTimeout(() => AU.tone('sine', 990, 1320, .4, .2, 0, .02, .3, 0), 180);
}
function achTick() {
  if (!S || S.phase === 'menu') return;
  if (S.lastShotDay == null) { S.lastShotDay = S.day; S.killsAtShot = S.kills; }
  if (S.kills >= 1) unlock('kan'); if (S.kills >= 100) unlock('yuz'); if (S.kills >= 1000) unlock('bin');
  if (S.day >= 10) unlock('g10'); if (S.day >= 50) unlock('g50'); if (S.day >= 100) { unlock('g100'); if (S.flags.hc) unlock('hc100'); }
  if (S.flags.bossDead) unlock('ana');
  if (P.zone === 'out' && S.clock >= 29 && S.phase === 'day') unlock('gece');
  if (S.day - (S.lastShotDay || 0) >= 5 && S.kills > (S.killsAtShot || 0)) unlock('sessiz');
}
function onMonsterKilled(m) {
  if (m.type === 'brute') unlock('dev'); if (m.type === 'butcher') unlock('kasap');
  if (m.lastHit && m.lastHit.gore === 'Head' && T - m.lastHit.t < 1 && Q().gore) unlock('kafa');
}

/* ---------- playing as a zombie (multiplayer) ---------- */
function becomeZombie(traitor) {
  if (P.car) exitCar();
  P.zmb = traitor ? 2 : 1; P.zdead = 0; P.alive = true; P.down = false; P.hp = traitor ? 340 : 170; P.flOn = false; P.nv = false; P.hidden = null; BUILD.on = false;
  document.body.classList.remove('nv'); document.body.classList.add('zmb'); $('downed').hidden = true; $('blood').style.opacity = 0;
  if (P.zone !== 'out') { P.zone = 'out'; AU.ambience('out'); }
  const a = R() * TAU; collide(Math.sin(a) * 70, -20 + Math.cos(a) * 70, .5); P.x = CX; P.z = CZ; P.w = 'fist';
  locBig(traitor ? 'HAİN ORTAYA ÇIKTI' : 'ARTIK ONLARDANSIN'); AU.scream(1.2, 0); AU.stinger();
  toast(traitor ? 'Dönüştün! Eski ekibini avla. Güçlüsün ama öldürülebilirsin.' : 'Öldün... ve kalktın. Eski ekibini avla. Her ölümde yeniden doğarsın.' + (S.flags.hc ? '' : ' Sabah tedavi olacaksın.'), 7);
}
function zmbHurt(d) {
  if (!P.zmb || P.zdead) return;
  P.hp -= d; P.hurtT = 1; AU.snarl(1, 0); blood(P.x, 1.3, P.z, 6); shake(.4);
  if (P.hp <= 0) { P.zdead = 4; S.slowmo = 1.5; toast('Vuruldun. Birazdan başka bir yerde kalkacaksın...', 3); }
}
function updateZombiePlayer(dt) {
  if (!P.zmb) return;
  if (P.zdead) { P.zdead -= dt; if (P.zdead <= 0) { P.zdead = 0; becomeZombie(P.zmb === 2); } return; }
  P.zcd = (P.zcd || 0) - dt;
  if ((INP.firePressed || INP.fire) && P.zcd <= 0) {
    INP.firePressed = false; P.zcd = .75; vmAction('swing', .4); AU.snarl(.9, 0); relay({ k: 'zswing' });
    const f = fwd(P.yaw), dmg = P.zmb === 2 ? 34 : 24;
    let hit = null;
    for (const r of RP.values()) if (r.alive && !r.zmb && r.zone === 'out' && !r.hd) { const dx = r.x - P.x, dz = r.z - P.z, d = Math.hypot(dx, dz); if (d < 2 && (dx * f[0] + dz * f[1]) / Math.max(.01, d) > .3) { hit = r; break; } }
    if (hit) { hostDo('zatk', { pid: hit.pid, d: dmg }); blood(hit.x, 1.3, hit.z, 10); }
    else ALLY.forEach((a, i) => { if (!hit && a.alive && a.zone === 'out') { const dx = a.x - P.x, dz = a.z - P.z, d = Math.hypot(dx, dz); if (d < 2 && (dx * f[0] + dz * f[1]) / Math.max(.01, d) > .3) { hit = a; hostDo('zatka', { i, d: dmg }); blood(a.x, 1.3, a.z, 10); } } });
  }
  INP.firePressed = false;
}

/* ---------- secret traitor ---------- */
function pickTraitor() {
  if (!NET.host || !S.flags.traitor) return;
  const ids = [NET.pid, ...RP.keys()]; const pid = pick(ids); S.trP = pid; const turn = S.day + 3 + Math.floor(Math.random() * 3);
  if (pid === NET.pid) becomeTraitor(turn); else if (NET.sock) NET.sock.emit('to', { pid, m: { t: 'e', k: 'traitor', d: turn } });
}
function becomeTraitor(turn) {
  P.traitor = { turn, used: {} };
  panel(`<h2 class="creepy">Sen enfektesin.</h2><p>Kolundaki ısırığı kimse görmedi. Kimseye söyleme.</p><p>Gizlice sabotaj yap: yiyecekleri çürüt, suyu zehirle, radyoyu boz, gece kapıyı açık bırak. <b>${turn}. günden</b> sonra istediğin an dönüşebilirsin.</p><p class="dim">Hain menüsü: J tuşu ya da duraklat menüsü. Ekip seni oylayıp sığınaktan atabilir.</p><div class="row"><button data-a="close">Anlaşıldı</button></div>`);
}
function traitorPanel() {
  const t = P.traitor; if (!t) return; const inB = P.zone === 'bunker', d = S.day;
  const b = (k, n, c) => `<button data-a="sab" data-v="${k}" ${c && t.used[k] !== d ? '' : 'disabled'}>${n}</button>`;
  panel(`<h2 class="creepy">Hain menüsü</h2><p class="dim">Her sabotaj günde bir kez. Sığınakta olman gerekir. Kimse kim yaptığını bilmez.</p>
  <div class="row">${b('food', 'Yiyecekleri çürüt', inB)}${b('water', 'Suyu zehirle', inB)}${b('radio', 'Radyoyu boz', inB)}${b('door', 'Gece kapıyı açık bırak', inB)}</div>
  <div class="row"><button data-a="sab" data-v="turn" ${d >= t.turn ? '' : 'disabled'}>${d >= t.turn ? 'DÖNÜŞ' : 'Dönüşmeye ' + (t.turn - d) + ' gün'}</button><button class="ghost" data-a="close">Kapat</button></div>`);
}
function sabotage(k) {
  const t = P.traitor; if (!t) return; closePanel();
  if (k === 'turn') { if (S.day < t.turn) return; P.traitor = null; hostDo('tturn', { n: MYNAME }); becomeZombie(true); return; }
  if (t.used[k] === S.day || P.zone !== 'bunker') return; t.used[k] = S.day; hostDo('sab', { k }); toast('Yapıldı. Kimse görmedi.', 2);
}
function sabotageHost(k) {
  const i = S.inv;
  if (k === 'food') { i.food = Math.max(0, i.food - 3); btoast('Yiyeceklerin bir kısmı çürümüş! Konserveler delinmiş... Aranızda HAİN var.', 5); }
  if (k === 'water') { i.water = Math.max(0, i.water - 3); btoast('Su bidonlarına bir şey karışmış! Birini dökmek zorunda kaldınız.', 5); }
  if (k === 'radio') { S.flags.radioBroken = S.day; btoast('Radyonun kabloları kopartılmış! Bugün yayın yok.', 5); }
  if (k === 'door') { S.flags.doorOpen = S.day; }
  NET.dirty = true;
}
function votePanel() {
  const L = isMP() ? [{ pid: NET.pid, name: MYNAME + ' (sen)' }, ...[...RP.values()].filter(r => r.alive && !r.zmb).map(r => ({ pid: r.pid, name: r.name }))] : ALLY.map((a, i) => a.alive ? { pid: 'ai' + i, name: a.name } : null).filter(Boolean);
  panel(`<h2>Oylama</h2><p>${isMP() ? 'Kimin enfekte olduğunu düşünüyorsunuz? Çoğunluk oyu alan sığınaktan atılır (2 gün giremez).' : 'Birinden şüpheleniyor musun? Kovarsan ekipten ayrılır.'}</p>
  <div class="row">${L.map(p => `<button data-a="vote" data-v="${p.pid}">${escH(p.name)}</button>`).join('')}</div><div class="row"><button class="ghost" data-a="close">Vazgeç</button></div>`);
}
function voteHost(voter, target) {
  if (!S.votes || S.votes.d !== S.day) S.votes = { d: S.day, v: {} };
  S.votes.v[voter] = target; const cnt = {}; for (const k in S.votes.v) cnt[S.votes.v[k]] = (cnt[S.votes.v[k]] || 0) + 1;
  const n = 1 + [...RP.values()].filter(r => r.alive && !r.zmb).length, need = Math.floor(n / 2) + 1;
  const nm = target === NET.pid ? MYNAME : (RP.get(target) || {}).name || '?';
  btoast(`Oy verildi: ${nm} (${cnt[target]}/${need})`, 3);
  if (cnt[target] >= need) {
    S.votes.v = {}; const guilty = target === S.trP;
    btoast(`${nm} sığınaktan atıldı! ${guilty ? 'Kolunda ısırık izi vardı... DOĞRU KARAR.' : 'Masummuş... Hain hâlâ aranızda.'}`, 6);
    if (guilty) { hev('ach', { id: 'hain' }); unlock('hain'); }
    if (target === NET.pid) exileMe(); else if (NET.sock) NET.sock.emit('to', { pid: target, m: { t: 'e', k: 'exile' } });
  }
}
function exileMe() { P.exiled = S.day + 2; if (P.zone === 'bunker') { P.zone = 'out'; P.x = 0; P.z = -6; AU.ambience('out'); } toast('Ekip seni dışarı attı. 2 gün sığınağa giremezsin.', 6); }
function aiTraitorTick() {
  if (isMP() || !S.flags.traitor || S.flags.aiTr == null) return;
  const a = ALLY[S.flags.aiTr]; if (!a || !a.alive) return;
  if (a.zone === P.zone && R() < DT * .02) say(a.name, pick(['*öksürük* ...iyiyim, iyiyim.', 'Kolum mu? Bir yere sürttüm sadece.', 'Biraz ateşim var galiba...', 'Bana öyle bakma. İyiyim dedim.']), 3);
  if (S.day >= S.flags.aiTurn && a.zone === 'out' && dayK() < .45 && P.zone === 'out') {
    a.alive = false; a.hp = 0; S.flags.aiTr = null; const m = spawnMon('helper', a.x, a.z); if (m) { m.state = 'chase'; m.maxhp = m.hp = 260; }
    AU.scream(1.3, 0); shake(1); locBig(a.name.toUpperCase() + ' DÖNÜŞTÜ'); say(a.name, 'Aaaaahhh... AAAAĞĞHHH!', 2, 'creepy');
  }
}
function aiVote(i) {
  const a = ALLY[i]; if (!a) return; const guilty = S.flags.aiTr === i; ALLY.splice(i, 1);
  if (S.flags.aiTr != null && S.flags.aiTr > i) S.flags.aiTr--; if (guilty) { S.flags.aiTr = null; unlock('hain'); }
  closePanel(); toast(a.name + ' ekipten kovuldu. ' + (guilty ? 'Giderken kolundaki ısırığı gördün... Haklıydın.' : 'Arkasından bakarken içinde bir şüphe kaldı.'), 6);
}

/* ---------- death camera / slow motion ---------- */
const DCAM = { t: 0 };
function deathCam(cam) {
  if (!(S.phase === 'dead' || P.zdead)) { DCAM.t = 0; return false; }
  DCAM.t += DT; const a = DCAM.t * .35 + P.yaw, d = 2.6 + DCAM.t * .5;
  cam.x = P.x + Math.sin(a) * d; cam.z = P.z + Math.cos(a) * d; cam.y = 1.2 + DCAM.t * .45;
  cam.yaw = Math.atan2(-(P.x - cam.x), -(P.z - cam.z)); cam.p = -Math.atan2(cam.y - .3, d) * .9; return true;
}

/* ---------- photo mode ---------- */
const PHOTO = { on: false, x: 0, y: 2, z: 0, yaw: 0, p: 0, f: 0, shot: false };
const PH_F = ['none', 'grayscale(1) contrast(1.25)', 'sepia(.8) contrast(1.1)', 'grayscale(1) contrast(1.8) brightness(.9)', 'saturate(1.6) contrast(1.15)'];
const PH_N = ['Doğal', 'Siyah-beyaz', 'Sepya', 'Noir', 'Canlı'];
function photoToggle(on) {
  if (on && (S.phase === 'menu' || S.phase === 'ending')) return;
  PHOTO.on = on; document.body.classList.toggle('photo', on); $('photob').hidden = !on;
  if (on) { closePanel(); Object.assign(PHOTO, { x: P.x, y: P.eye + .2, z: P.z, yaw: P.yaw, p: P.pitch }); toast(isMP() ? 'Fotoğraf modu (oyun durmaz!)' : 'Fotoğraf modu · oyun durdu', 2); }
  $('cv').style.filter = on ? PH_F[PHOTO.f] : '';
  $('phf').textContent = PH_N[PHOTO.f];
}
function photoTick(dt) {
  if (!PHOTO.on) return; const k = INP.k, sp = (k.ShiftLeft ? 9 : 3.5) * dt;
  PHOTO.yaw -= INP.mx * .0022 * (SET.sens || 1); PHOTO.p = clamp(PHOTO.p - INP.my * .0022 * (SET.sens || 1), -1.5, 1.5);
  let mx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0) + INP.jx, mz = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0) + INP.jy;
  const f = fwd(PHOTO.yaw), cp = Math.cos(PHOTO.p);
  PHOTO.x += (f[0] * cp * mz + Math.cos(PHOTO.yaw) * mx) * sp; PHOTO.z += (f[1] * cp * mz - Math.sin(PHOTO.yaw) * mx) * sp; PHOTO.y = clamp(PHOTO.y + (Math.sin(PHOTO.p) * mz + ((k.Space ? 1 : 0) - (k.KeyC ? 1 : 0))) * sp, .2, 40);
  // stay near the player
  const dx = PHOTO.x - P.x, dz = PHOTO.z - P.z, d = Math.hypot(dx, dz); if (d > 30) { PHOTO.x = P.x + dx / d * 30; PHOTO.z = P.z + dz / d * 30; }
}
function photoCycle() { PHOTO.f = (PHOTO.f + 1) % PH_F.length; $('cv').style.filter = PH_F[PHOTO.f]; $('phf').textContent = PH_N[PHOTO.f]; }
function photoCapture() { PHOTO.shot = true; }
function photoDoCapture() {
  // runs right after a frame is rendered, while the drawing buffer is still valid
  try {
    const src = renderer.domElement, c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d');
    if ('filter' in g) g.filter = PH_F[PHOTO.f] === 'none' ? 'none' : PH_F[PHOTO.f]; g.drawImage(src, 0, 0);
    g.filter = 'none'; g.font = `600 ${Math.round(c.height / 40)}px Oswald, sans-serif`; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText('SIFIR NOKTASI · GÜN ' + S.day, c.height / 40, c.height - c.height / 40);
    const url = c.toDataURL('image/jpeg', .92), a = document.createElement('a'); a.href = url; a.download = 'sifir-noktasi-' + Date.now() + '.jpg'; document.body.appendChild(a); a.click(); a.remove();
    $('flashw').classList.remove('on'); void $('flashw').offsetWidth; $('flashw').classList.add('on'); AU.click(); toast('Fotoğraf kaydedildi', 2);
  } catch (e) { toast('Fotoğraf kaydedilemedi', 2); }
}

// ---- 5d_world2.js
/* ================= WORLD 2 =================
   seasons + cold + snow tracks · the dog · sanity · the Butcher · hiding spots · vehicle upgrades · campfires */

/* ---------- seasons ---------- */
const SEASONS = [{ k: 'autumn', n: 'Sonbahar', d: 'Yapraklar düşüyor, yağmur sık. Kış yaklaşıyor: odun biriktir.' }, { k: 'winter', n: 'Kış', d: 'Kar yağıyor. Dışarıda üşürsün: kamp ateşi yak, araçta ya da içeride ısın. Kardaki ayak izlerini takip ediyorlar!' }, { k: 'spring', n: 'İlkbahar', d: 'Karlar eridi. Sis ve yağmur artıyor, sürünenler çoğalıyor.' }, { k: 'summer', n: 'Yaz', d: 'Kavurucu sıcak: her gece daha çok su gerekiyor. Tahliyeye az kaldı.' }];
const SEASON = () => SEASONS[clamp(Math.floor(((S && S.day) || 1) - 1) / 25 | 0, 0, 3)];
function seasonDayStart() {
  const s = SEASON(); WX_SNOW.value = s.k === 'winter' ? 1 : 0;
  if (S.seasonShown !== s.k) { S.seasonShown = s.k; setTimeout(() => { locBig(s.n.toUpperCase()); toast(s.d, 7); }, 3500); }
}
// cold: only in winter, outside, away from heat
function updateCold(dt) {
  if (P.cold == null) P.cold = 100;
  const winter = SEASON().k === 'winter', out = P.zone === 'out' && !P.car && S.phase !== 'menu';
  let warm = !out || !winter;
  if (out) for (const f of CAMPF) if (Math.hypot(f.x - P.x, f.z - P.z) < 5) warm = true;
  if (out && FLARES.some(f => Math.hypot(f.x - P.x, f.z - P.z) < 2.5)) warm = true;
  P.cold = clamp(P.cold + (warm ? 6 : -(dayK() < .45 ? .75 : .38)) * dt, 0, 100);
  $('coldw').hidden = !(winter && P.cold < 99); $('coldb').style.width = P.cold + '%';
  if (P.cold < 25 && !P.zmb) { P.hp -= dt * (P.cold < 8 ? 2.2 : .9); if (R() < dt * .5) say('Sen', pick(['Çok... üşüyorum...', 'Ellerimi hissetmiyorum...', 'Ateş... bir ateş lazım...']), 2); if (P.hp <= 0) hurtPlayer(1); }
  if (winter && out && R() < dt * 2.5) { const f = fwd(P.yaw); part(P.x + f[0] * .35, P.eye - .05, P.z + f[1] * .35, f[0] * .4, .15, f[1] * .4, .9, [.8, .82, .85], 9, -.05, false, true, .25); }
}
// mutants follow fresh tracks in the snow
function trackHunt(dt) {
  if (isClient() || SEASON().k !== 'winter' || !TRACKS.length) return;
  S.trackT = (S.trackT || 0) - dt; if (S.trackT > 0) return; S.trackT = 1;
  for (const m of MONS) {
    if (!m.alive || m.state === 'chase' || m.state === 'attack' || m.type === 'boss') continue;
    for (let i = TRACKS.length - 1; i >= Math.max(0, TRACKS.length - 40); i--) { const t = TRACKS[i]; if (T - t.t > 90) break; if (Math.abs(t.x - m.x) < 3 && Math.abs(t.z - m.z) < 3) { m.state = 'invest'; m.tx = P.x + rr(-3, 3); m.tz = P.z + rr(-3, 3); m.sniffT = 2; break; } }
  }
}
/* ---------- campfires ---------- */
const CAMPF = [];
function lightFire() {
  if (!S.inv.fires) { toast('Kamp ateşin yok. Üretim (K): 4 odun.', 2.5); return; }
  if (P.zone !== 'out' || P.car) { toast('Ateşi dışarıda yakabilirsin.', 2); return; }
  S.inv.fires--; NET.dirty = true; const f = fwd(P.yaw), m = { x: r2(P.x + f[0] * 1.3), z: r2(P.z + f[1] * 1.3) };
  fireSpawn(m); relay(Object.assign({ k: 'fire' }, m)); closePanel();
}
function fireSpawn(m) {
  const L = { x: m.x, y: .8, z: m.z, c: [1.8, .75, .3], fl: .35, on: true, zone: 'out' }; LIGHTS.push(L);
  CAMPF.push({ x: m.x, z: m.z, t: 0, L }); AU.noise(1.5, .3, 0, 900, 400, 1, 'lowpass', .4, .5);
}
function updateFires(dt) {
  for (let i = CAMPF.length - 1; i >= 0; i--) {
    const f = CAMPF[i]; f.t += dt;
    if (P.zone === 'out' && Math.abs(f.x - P.x) < 50 && Math.abs(f.z - P.z) < 50) {
      if (R() < dt * 14) part(f.x + rr(-.25, .25), .15, f.z + rr(-.25, .25), rr(-.3, .3), rr(1, 2.2), rr(-.3, .3), rr(.5, 1.1), [1, .45 + R() * .3, .1], rr(4, 9), -.5, true);
      if (R() < dt * 3) part(f.x, .9, f.z, rr(-.2, .2), rr(.5, 1), rr(-.2, .2), 3, [.3, .28, .26], 40, -.2, false, true, .4);
    }
    // crackling fire is a small noise source
    f.nT = (f.nT || 0) - dt; if (f.nT <= 0 && !isClient()) { f.nT = 3; noise(f.x, f.z, 6, null); }
    if (f.t > 160) { f.L.on = false; const k = LIGHTS.indexOf(f.L); if (k >= 0) LIGHTS.splice(k, 1); CAMPF.splice(i, 1); }
  }
}

/* ---------- the dog ---------- */
let DOG = null, DOGM = null;
function dogSpawnHost() {
  if (isClient() || DOG || !MODELS.dog || S.day < 5 || S.flags.dogDead) return;
  const c = S.flags.dogX != null ? { x: S.flags.dogX, z: S.flags.dogZ } : LANDMARKS.find(l => l.id === 'camp');
  DOG = { x: c.x + 3, z: c.z + 2, yaw: 0, spd: 0, st: S.flags.dogTame ? 'follow' : 'stray', hp: 120, owner: S.flags.dogOwner || NET.pid, zone: S.flags.dogTame ? 'bunker' : 'out' };
  if (S.flags.dogTame) { DOG.x = 498; DOG.z = 2; }
}
function dogOwner() { const o = DOG && DOG.owner; if (!o || o === NET.pid || !RP.get(o)) return P; return RP.get(o); }
function updateDogHost(dt) {
  if (!DOG || isClient()) return;
  const o = dogOwner();
  if (DOG.st === 'follow') {
    if (DOG.zone !== o.zone) { DOG.zone = o.zone; DOG.x = o.x - 1.2; DOG.z = o.z + 1; }
    const d = Math.hypot(o.x - DOG.x, o.z - DOG.z);
    const f = fwd(o.yaw || 0), gx = o.x - f[0] * 1.8 + Math.cos(o.yaw || 0) * 1.2, gz = o.z - f[1] * 1.8 - Math.sin(o.yaw || 0) * 1.2;
    const gd = Math.hypot(gx - DOG.x, gz - DOG.z);
    if (gd > 1) { const sp = gd > 6 ? 6.5 : gd > 2.5 ? 3.5 : 1.5; moveEnt(DOG, gx, gz, sp, dt, .25); DOG.spd = sp; } else { DOG.spd = 0; DOG.yaw = lerpA(DOG.yaw, o.yaw || 0, dt * 2); }
    if (d > 40) { DOG.x = o.x - 1; DOG.z = o.z + 1; }
    // smells danger
    DOG.gT = (DOG.gT || 0) - dt;
    if (DOG.zone === 'out' && DOG.gT <= 0) { let best = null, bd = 22; for (const m of MONS) if (m.alive) { const md = Math.hypot(m.x - DOG.x, m.z - DOG.z); if (md < bd) { bd = md; best = m; } } if (best) { DOG.gT = rr(6, 10); hev('dog', { k: 'growl', x: r2(best.x), z: r2(best.z) }); dogGrowl(best.x, best.z); } }
    // fetches things now and then
    DOG.fT = (DOG.fT == null ? rr(90, 180) : DOG.fT) - dt; if (DOG.fT <= 0 && DOG.zone === 'out') { DOG.fT = rr(120, 220); const r = R(), i = S.inv; const txt = r < .3 ? (i.food++, 'bir konserve') : r < .55 ? (i.ammo.p += 6, '6 mermi') : r < .75 ? (i.cloth++, 'bir parça kumaş') : r < .9 ? (i.batt++, 'bir pil') : (i.cash += 25, '25₺'); btoast('Karabaş ağzında ' + txt + ' getirdi!', 3); NET.dirty = true; }
    // monsters can hurt it
    for (const m of MONS) if (m.alive && (m.state === 'attack') && Math.hypot(m.x - DOG.x, m.z - DOG.z) < 1.6 && R() < dt * 1.5) { DOG.hp -= MDEF[m.type].dmg * .5; AU.play('hurt', .4, 0, 1.8); if (DOG.hp <= 0) { S.flags.dogDead = 1; btoast('Karabaş... öldü. Son ana kadar seni korudu.', 6); hev('dog', { k: 'dead' }); P.san = Math.max(0, (P.san || 100) - 25); DOG = null; NET.dirty = true; return; } }
  } else { DOG.spd = 0; DOG.yaw += dt * .3 * Math.sin(T * .2); }
  S.flags.dogX = r2(DOG.x); S.flags.dogZ = r2(DOG.z);
}
function dogGrowl(x, z) { const s = spat(x, z); AU.growl(.7, s[1], 1.9); AU.play('snarl', .35, s[1], 1.7); if (Math.hypot(x - P.x, z - P.z) < 30) toast('Karabaş hırlıyor... ' + dirName(x, z) + ' tarafında bir şey var.', 2.5); }
function dirName(x, z) { const a = Math.atan2(-(x - P.x), -(z - P.z)) - P.yaw, d = ((a % TAU) + TAU + Math.PI) % TAU - Math.PI; return Math.abs(d) < .6 ? 'ön' : Math.abs(d) > 2.4 ? 'arka' : d > 0 ? 'sol' : 'sağ'; }
const DOGINT = { id: 'dog', hold: .6, r: 2.8, label: () => DOG && DOG.st === 'stray' ? 'Köpeği evcilleştir (1 çiğ et ya da yiyecek)' : 'Karabaş\'ı sev', fn: () => {
  if (!DOG) return;
  if (DOG.st === 'stray') { if (S.inv.meat > 0) S.inv.meat--; else if (S.inv.food > 0) S.inv.food--; else { toast('Ona verecek yiyeceğin yok. Seni kokluyor ve geri çekiliyor.', 3); return; } NET.dirty = true; hostDo('dogtame', { pid: NET.pid }); unlock('kopek'); toast('Köpek eline yaklaştı... Artık seninle. Adı: Karabaş.', 4); }
  else { P.san = Math.min(100, (P.san || 100) + 12); AU.play('pant', .3, 0, 1.6); toast('Karabaş kuyruğunu sallıyor. (+akıl sağlığı)', 2); }
} };
function renderDog(zone) {
  if (!DOG || !MODELS.dog || DOG.zone !== zone) { if (DOGM) DOGM.root.visible = false; return; }
  if (isClient() && DOG.tx != null) { DOG.x = lerp(DOG.x, DOG.tx, Math.min(1, DT * 3)); DOG.z = lerp(DOG.z, DOG.tz, Math.min(1, DT * 3)); }
  if (!DOGM) { const r = SkeletonUtils.clone(MODELS.dog.scene); const root = new THREE.Group(); root.add(r); r.scale.setScalar(MODELS.dog.k); scene.add(root); const mx = new THREE.AnimationMixer(r); const A = {}; for (const k of ['idle', 'walk', 'run']) if (MODELS.dog.clips[k]) { A[k] = mx.clipAction(MODELS.dog.clips[k]); A[k].play(); A[k].setEffectiveWeight(0); } DOGM = { root, mx, A }; }
  const s = DOG.spd || 0, wr = smooth(3, 5, s), ww = smooth(.2, 1.5, s) * (1 - wr), wi = Math.max(0, 1 - wr - ww);
  if (DOGM.A.idle) DOGM.A.idle.setEffectiveWeight(wi); if (DOGM.A.walk) { DOGM.A.walk.setEffectiveWeight(ww); DOGM.A.walk.timeScale = clamp(s / 1.5, .6, 1.6); } if (DOGM.A.run) { DOGM.A.run.setEffectiveWeight(wr); DOGM.A.run.timeScale = clamp(s / 5, .7, 1.4); }
  DOGM.mx.update(DT); DOGM.root.visible = true; DOGM.root.position.set(DOG.x, 0, DOG.z); DOGM.root.rotation.y = DOG.yaw + Math.PI;
}

/* ---------- sanity ---------- */
let HALLU = null;
function updateSanity(dt) {
  if (P.san == null) P.san = 100; if (S.phase === 'menu' || P.zmb) return;
  let d = 0; const out = P.zone === 'out', night = dayK() < .45;
  if (out && night && !P.flOn && !P.nv) d -= .22;
  if (out && night) d -= .05;
  if (S.chaseOn || chaseOn) d -= .6;
  if (MONS.some(m => m.alive && m.type === 'butcher' && Math.hypot(m.x - P.x, m.z - P.z) < 30)) d -= .9;
  if (P.zone === 'bunker') d += .35; if (DOG && DOG.st === 'follow' && DOG.zone === P.zone && Math.hypot(DOG.x - P.x, DOG.z - P.z) < 6) d += .12;
  if (out && CAMPF.some(f => Math.hypot(f.x - P.x, f.z - P.z) < 5)) d += .3;
  P.san = clamp(P.san + d * dt, 0, 100);
  $('sanb').style.width = P.san + '%'; $('sanw').classList.toggle('low', P.san < 40);
  // hallucinations get worse the lower it goes
  S.halT = (S.halT == null ? 20 : S.halT) - dt; if (S.halT > 0 || P.san > 60) return;
  S.halT = rr(10, 28) * (.5 + P.san / 120);
  const r = R();
  if (r < .3) { AU.play('hw', .25 + (60 - P.san) / 120, rr(-1, 1), rr(.8, 1)); }
  else if (r < .55) { for (let i = 0; i < 4; i++) setTimeout(() => AU.step(.5, true), i * 420); }
  else if (r < .8 && out && P.san < 45) { const f = fwd(P.yaw), side = R() < .5 ? -1 : 1, a = P.yaw + side * rr(.5, .9); HALLU = { x: P.x - Math.sin(a) * rr(14, 22), z: P.z - Math.cos(a) * rr(14, 22), t: 3, e: { s: 1 } }; }
  else if (P.san < 25) { jumpscare(); }
  else AU.play('whisper', .4, rr(-1, 1));
  if (P.san < 30 && isMP() && R() < .5) { const r2_ = pick([...RP.values()]); if (r2_) r2_.halT = T + .7; }
}
function renderHallu(zone) {
  if (!HALLU || zone !== 'out') return;
  HALLU.t -= DT; const dx = HALLU.x - P.x, dz = HALLU.z - P.z, l = Math.hypot(dx, dz), f = fwd(P.yaw);
  if (HALLU.t <= 0 || (dx * f[0] + dz * f[1]) / l > .97) { if (HALLU.e._ch) HALLU.e._ch.root.visible = false; HALLU = null; return; }
  const ch = charFor(HALLU.e, RIG.stalker); ch.update(DT, { x: HALLU.x, z: HALLU.z, yaw: Math.atan2(-dx, -dz) + Math.PI, spd: 0, blood: .6 });
}

/* ---------- the Butcher ---------- */
let BUTCH = null;
function butcherHost(dt) {
  if (isClient() || S.phase !== 'day' || S.day < 15) return;
  BUTCH = MONS.find(m => m.alive && m.type === 'butcher') || null;
  if (BUTCH || dayK() > .45 || S.flags.butchD === S.day) return;
  S.flags.butchD = S.day; if (R() > DK(.25, .4, .7)) return;
  const H = humansOut(); if (!H.length) return; const h = pick(H), a = R() * TAU;
  const m = spawnMon('butcher', h.x + Math.sin(a) * 85, h.z + Math.cos(a) * 85); if (!m) return;
  m.state = 'invest'; m.tx = h.x; m.tz = h.z; btoast('Uzaktan zincir sesleri geliyor... KASAP avlanıyor.', 6); hev('snd', { s: 'roar', v: .6, sh: 0 });
}
function butcherSounds(dt) {
  for (const m of MONS) {
    if (!m.alive || m.type !== 'butcher') continue;
    const s = spat(m.x, m.z); if (s[2] > 60) continue;
    m.chT = (m.chT || 0) - dt * Math.max(.4, (m.spd || 0) / 1.5);
    if (m.chT <= 0) { m.chT = rr(.35, .6); AU.play(R() < .5 ? 'tink' : 'metal', s[0] * .9, s[1], rr(.55, .8)); }
    m.brT = (m.brT || 0) - dt; if (m.brT <= 0 && s[2] < 30) { m.brT = rr(2.2, 3.5); AU.play('pant', s[0] * 1.1, s[1], .5); }
    if (m.state === 'chase' && !m.roared) { m.roared = 1; AU.roar(s[0] * 1.2); AU.scream(s[0], s[1]); }
    if (m.state !== 'chase') m.roared = 0;
  }
}

/* ---------- hiding ---------- */
const HIDES = [];
function hideIn(h) {
  if (P.car || P.down || P.zmb) return;
  P.hidden = h; P.hx = P.x; P.hz = P.z; P.x = h.x; P.z = h.z; P.flOn = false; P.breath = P.breath == null ? 100 : P.breath; P.yaw = h.yaw;
  $('hideo').hidden = false; AU.play('door', .35, 0, 1.4); toast('Saklandın. Yakına gelirlerse nefesini tut (Boşluk / koş tuşu). E: çık', 4);
}
function unhide(pushed) {
  const h = P.hidden; if (!h) return; P.hidden = null; $('hideo').hidden = true;
  const f = fwd(h.yaw); collide(h.x + f[0] * 1.3, h.z + f[1] * 1.3, .4); P.x = CX; P.z = CZ; AU.play('door', .4, 0, 1.2);
  if (pushed) { shake(.8); AU.scream(1, 0); toast('BULDU SENİ!', 2); }
}
function updateHide(dt) {
  if (!P.hidden) { if (P.breath != null && P.breath < 100) P.breath = Math.min(100, P.breath + dt * 15); return; }
  const hold = INP.k.Space || INP.sprint;
  if (hold) P.breath -= dt * 17; else P.breath = Math.min(100, P.breath + dt * 11);
  $('breathb').style.width = Math.max(0, P.breath) + '%'; $('hideo').classList.toggle('hold', !!hold);
  if (P.breath <= 0) { P.breath = 15; AU.play('pant', 1, 0, 1); noise(P.x, P.z, 10, P); toast('Nefesin kesildi!', 1.5); }
  // nearby mutants sniff around
  S.hideT = (S.hideT || 0) - dt; if (S.hideT > 0) return; S.hideT = 1;
  for (const m of MONS) {
    if (!m.alive) continue; const d = Math.hypot(m.x - P.x, m.z - P.z); if (d > 3.4) continue;
    if (m.type === 'butcher' && d < 3) S.nearButch = T;
    const p = hold && P.breath > 0 ? (m.type === 'butcher' ? .08 : 0) : (m.type === 'butcher' ? .55 : .3);
    if (R() < p) { unhide(true); if (!isClient()) { m.state = 'chase'; m.src = P; } else noise(P.x, P.z, 20, P, true); return; }
  }
  if (S.nearButch && T - S.nearButch > 8 && !MONS.some(m => m.alive && m.type === 'butcher' && Math.hypot(m.x - P.x, m.z - P.z) < 10)) { S.nearButch = 0; unlock('sakla'); }
}
const HIDEINT = { id: 'hide', hold: .3, label: () => 'Saklan', fn: () => { if (HIDEINT.h) hideIn(HIDEINT.h); } };

/* ---------- vehicle upgrades ---------- */
const CUP = { armor: 1, ram: 2, gun: 4 };
function nearestCar(r) { if (P.car) return P.car; let best = null, bd = r || 10; for (const c of CARS) if (!c.dead) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } } return best; }
function carUpgrade(bit) { const c = nearestCar(); if (!c) return false; hostDo('cup', { i: CARS.indexOf(c), b: bit }); c.up = (c.up || 0) | bit; return true; }
function carExtras(c) {
  const m = c._m; if (!m || (m.userData.up || 0) === (c.up || 0)) return; m.userData.up = c.up || 0;
  if (m.userData.ex) m.remove(m.userData.ex); const g = new THREE.Group(); m.userData.ex = g; m.add(g);
  const dark = MATS.gunMetal, plate = new THREE.MeshStandardMaterial({ color: 0x3a3c3a, metalness: .6, roughness: .55 });
  const L = c.type === 'armored' ? 3.1 : 2.6, W = c.type === 'armored' ? 1.25 : 1.05;
  if (c.up & 1) for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.06, .55, L * 1.4), plate); p.position.set(s * (W + .04), .9, 0); p.castShadow = true; g.add(p); for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.08, .06, .06), dark); b.position.set(s * (W + .08), .9 + (i % 2 ? .18 : -.18), -L * .5 + i * L * .33); g.add(b); } }
  if (c.up & 2) { for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(.07, .45, 6).rotateX(-Math.PI / 2), dark); sp.position.set(-W * .8 + i * W * .4, .6, -L - .35); g.add(sp); } const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 2, .35, .12), plate); bar.position.set(0, .6, -L - .1); g.add(bar); }
  if (c.up & 4) { const tu = new THREE.Group(); const base = new THREE.Mesh(new THREE.CylinderGeometry(.3, .35, .25, 12), dark); const bar = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 1.1, 8).rotateX(Math.PI / 2), dark); bar.position.set(0, .15, -.55); const box = new THREE.Mesh(new THREE.BoxGeometry(.3, .22, .4), plate); box.position.y = .15; tu.add(base, bar, box); tu.position.set(0, c.type === 'armored' ? 2.4 : 1.85, .2); g.add(tu); m.userData.turret = tu; }
}
function turretTick(dt) {
  const c = P.car; if (!c || !(c.up & 4) || c.dead) return;
  P.tcd = (P.tcd || 0) - dt;
  if ((INP.fire || INP.firePressed) && P.tcd <= 0) {
    INP.firePressed = false;
    if (S.inv.ammo.r <= 0) { if (T - (P.tdry || 0) > 1) { P.tdry = T; AU.dry(); toast('Tavan silahında mermi yok (tüfek mermisi)', 1.5); } return; }
    P.tcd = .11; S.inv.ammo.r--; const yaw = c.yaw + (P.lookYaw || 0), p = P.pitch || 0, f = fwd(yaw);
    const ox = c.x + f[0] * .3, oy = c.type === 'armored' ? 2.6 : 2.05, oz = c.z + f[1] * .3;
    shootRay(ox, oy, oz, f[0] * Math.cos(p), Math.sin(p), f[1] * Math.cos(p), 30, 70, P, true);
    AU.shot('r', 1, 0); P.muzzle = .05; shake(.08); noise(c.x, c.z, 45, P, true); relay({ k: 'shot', a: 'r' });
  }
}

// ---- 5e_cine.js
/* ================= CINEMATICS =================
   Scripted, uncontrollable cutscenes (camera shots, actors, poses, dialogue).
   The host starts one and every player plays the same scene locally. */
const CS = { on: false, id: null, t: 0, d: null, C: null, ci: 0, act: [], props: [], cam: {}, sky: false, freeze: false, fogD: null, fogC: null, lightC: null, lightI: 0, lightP: null, me: false, grace: 0 };
const CINES = {};
const CORPSES = []; // bodies and heads left behind by cutscenes (cosmetic, local)
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
function camLook(o, p, t, fov, roll) { o.x = p[0]; o.y = p[1]; o.z = p[2]; o.yaw = Math.atan2(-(t[0] - p[0]), -(t[2] - p[2])); o.p = Math.atan2(t[1] - p[1], Math.hypot(t[0] - p[0], t[2] - p[2])); o.fov = fov || 55; o.roll = roll || 0; return o; }
// shots: [t0, t1, fromPos, toPos, fromTarget, toTarget, fov0, fov1, shake]
function shotCam(o, shots, t) {
  let s = shots[0]; for (const q of shots) if (t >= q[0]) s = q;
  const k = ease((t - s[0]) / Math.max(.01, s[1] - s[0]));
  const p = typeof s[2] === 'function' ? s[2](t, k) : mix3(s[2], s[3], k), g = typeof s[4] === 'function' ? s[4](t, k) : mix3(s[4], s[5], k);
  const sh = s[8] || 0; if (sh) { p[0] += Math.sin(T * 1.7) * sh * .04; p[1] += Math.sin(T * 2.3 + 1) * sh * .03; g[0] += Math.sin(T * 1.1 + 2) * sh * .05; }
  return camLook(o, p, g, s[6] + ((s[7] == null ? s[6] : s[7]) - s[6]) * k, sh ? Math.sin(T * .9) * .01 * sh : 0);
}
// local frame helpers: a point "f metres in front, r to the right, y up" of (x, z, yaw)
function at(b, f, r, y) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [b.x - s * f + c * r, y, b.z - c * f - s * r]; }
function cline(who, txt, d, o) {
  say(who, txt, d || Math.max(2.2, txt.length * .06), o && o.cls);
  if (o && o.mute) return; const fem = /Selin|Deniz|Kadın|Ayla/.test(who);
  AU.speak(txt.replace(/\.\.\./g, ', '), { pitch: o && o.pitch || (fem ? 1.15 : .78), rate: o && o.rate || (o && o.shout ? 1.12 : .98), vol: 1 });
}

/* ---------- running a cutscene ---------- */
function cineStart(id, d) {
  if (!CINES[id]) return;
  if (isMP() && !isClient()) hev('cine', { id, d: d || {} });
  cinePlay(id, d || {});
}
function cinePlay(id, d) {
  if (CS.on) cineEnd(true);
  const C = CINES[id]; if (!C) return;
  Object.assign(CS, { on: true, id, t: 0, d, C, ci: 0, act: [], props: [], sky: false, freeze: !!C.freeze, fogD: null, fogC: null, lightI: 0, me: false, k: {}, standK: 0, wom: null, jum: null, head: null, hd: null, vic: null, mon: null, ex: null, hprop: null, headP: null, hakan: null });
  $('cskip').hidden = isClient();
  closePanel(); setLetterbox(true); P.vx = P.vz = 0; INP.fire = false; if (P.flOn && C.noLight) P.flOn = false;
  document.body.classList.add('incine');
  AU.music(C.music || null); AU.chase && AU.chase(false);
  try { C.init && C.init(d); } catch (e) { console.error(e); }
}
function cineTick(dt) {
  if (!CS.on) return;
  CS.t += dt; const C = CS.C;
  const cues = C.cues || [];
  while (CS.ci < cues.length && CS.t >= cues[CS.ci][0]) { try { cues[CS.ci][1](CS.d); } catch (e) { console.error(e); } CS.ci++; }
  try { C.tick && C.tick(CS.d, CS.t, dt); } catch (e) { console.error(e); }
  for (const pr of CS.props) if (pr.tick) pr.tick(dt);
  if (CS.t >= C.dur) cineEnd(false);
}
function cineEnd(skipped) {
  if (!CS.on) return; const C = CS.C, d = CS.d;
  if (skipped) { const cues = C.cues || []; while (CS.ci < cues.length) { const c = cues[CS.ci++]; if (c[2]) try { c[1](d); } catch (e) { } } }
  CS.on = false; CS.sky = false; CS.freeze = false; CS.grace = performance.now() + 1500; // a moment to get your bearings
  for (const a of CS.act) if (!a.keep && a.ent._ch) { a.ent._ch.dispose(); CHARS.delete(a.ent); a.ent._ch = null; }
  for (const pr of CS.props) if (!pr.keep && pr.m) scene.remove(pr.m);
  CS.act = []; CS.props = [];
  if (CINE_SKY) CINE_SKY.visible = false; if (GIANT_HAND) GIANT_HAND.visible = false;
  setLetterbox(false); $('cskip').hidden = true; document.body.classList.remove('incine');
  SUBQ.length = 0; subCur = null; AU.hush();
  try { C.end && C.end(d, skipped); } catch (e) { console.error(e); }
}
function cineSkip() {
  if (!CS.on) return;
  if (isMP()) { if (isClient()) { toast('Ara sahneyi odanın kurucusu geçebilir', 2); return; } hev('cineskip'); }
  cineEnd(true);
}
function cineCam(o) { if (!CS.on || !CS.C.cam) return false; CS.C.cam(o, CS.t, CS.d); return true; }

/* ---------- actors ---------- */
function cAct(rig, x, z, yaw, o) { const a = Object.assign({ ent: {}, rig, st: { x, z, yaw, spd: 0, y: 0 }, zone: P.zone }, o || {}); CS.act.push(a); return a; }
function actWalk(a, tx, tz, sp, dt) {
  const s = a.st, dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
  if (d < .05) { s.spd = 0; return true; }
  const st = Math.min(d, sp * dt); s.x += dx / d * st; s.z += dz / d * st; s.yaw = lerpA(s.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 10)); s.spd = sp; return d < .1;
}
function renderCineActors(zone) {
  if (CS.on) for (const a of CS.act) { if (a.zone !== zone || a.hide) continue; const ch = charFor(a.ent, a.rig); ch.setGun(a.gun || null); ch.update(DT, a.st); if (a.onDraw) a.onDraw(ch); }
  for (const c of CORPSES) {
    if (c.zone !== zone) continue;
    if (c.head) { c.head.visible = Math.hypot(c.x - P.x, c.z - P.z) < 120; continue; }
    if (Math.hypot(c.x - P.x, c.z - P.z) > 120) continue;
    const ch = charFor(c.ent, c.rig); ch.update(DT, c.st); if (c.cut && !c.didCut) { c.didCut = 1; ch.dismember('Head'); }
  }
}

/* ---------- poses (applied on top of the walk/idle animation) ---------- */
function tiltRoot(ch, rx, y, rz) { ch.root.rotation.x = rx || 0; ch.root.rotation.z = rz || 0; ch.root.position.y += y || 0; ch.root.updateMatrixWorld(true); }
function lowerHips(ch, y) { ch.model.position.y = y; ch.root.updateMatrixWorld(true); }
const SIDES = [['Left', -1], ['Right', 1]];
function vdir(F, R, U, f, r, u) { return F.clone().multiplyScalar(f).add(R.clone().multiplyScalar(r)).add(U.clone().multiplyScalar(u)).normalize(); }
function armTo(ch, sd, d1, d2, w) { const B = ch.B; pointBone(B[sd + 'Arm'], B[sd + 'ForeArm'], d1, w == null ? 1 : w); pointBone(B[sd + 'ForeArm'], B[sd + 'Hand'], d2 || d1, w == null ? 1 : w); }
function legTo(ch, sd, d1, d2, w) { const B = ch.B; pointBone(B[sd + 'UpLeg'], B[sd + 'Leg'], d1, w == null ? 1 : w); pointBone(B[sd + 'Leg'], B[sd + 'Foot'], d2 || d1, w == null ? 1 : w); }
// sitting on a sofa (k: 1 sitting, 0 standing)
function poseSit(k) {
  return (ch, s, R, F, U) => {
    if (k <= 0) return; lowerHips(ch, -.43 * k);
    for (const [sd, sg] of SIDES) { legTo(ch, sd, vdir(F, R, U, .96, sg * .12, -.15), vdir(F, R, U, .12, sg * .04, -1), k); armTo(ch, sd, vdir(F, R, U, .35, sg * .2, -.9), vdir(F, R, U, .95, -sg * .1, -.25), k * .85); }
    rotBone(ch.B.Spine, R, .12 * k);
  };
}
function poseFloorSit(k) {
  return (ch, s, R, F, U) => {
    if (k <= 0) return; lowerHips(ch, -.8 * k);
    for (const [sd, sg] of SIDES) { legTo(ch, sd, vdir(F, R, U, .75, sg * .62, -.1), vdir(F, R, U, .2, -sg * 1, -.15), k); armTo(ch, sd, vdir(F, R, U, .25, sg * .3, -.92), vdir(F, R, U, .9, -sg * .1, -.4), k * .8); }
    rotBone(ch.B.Spine, R, -.12 * k);
  };
}
function poseLean() { return (ch, s, R, F, U) => { rotBone(ch.B.Spine, F, .06); for (const [sd, sg] of SIDES) armTo(ch, sd, vdir(F, R, U, .45, sg * .25, -.85), vdir(F, R, U, .7, -sg * .6, .1), .7); }; }
// lying on the back, arms up defending (k blend, flail: 0..1)
function poseLieBack(k, flail) {
  return (ch, s, R, F, U) => {
    tiltRoot(ch, -1.45 * k, .13 * k);
    const t = T * 11, f = flail || 0;
    const UP = U, FW = F; // world axes for a body lying face up: chest normal = up
    for (const [sd, sg] of SIDES) {
      armTo(ch, sd, vdir(FW, R, UP, -.25 + Math.sin(t + sg) * .3 * f, sg * .35, .95), vdir(FW, R, UP, -.6 + Math.sin(t * 1.3 + sg) * .5 * f, -sg * .3, .7), k);
      legTo(ch, sd, vdir(FW, R, UP, -1, sg * .15, .25 + Math.sin(t * .8 + sg * 2) * .4 * f), vdir(FW, R, UP, -1, sg * .1, -.2), k * .8);
    }
  };
}
// lying face down
function poseLieFront(k) { return (ch, s, R, F, U) => { tiltRoot(ch, 1.45 * k, .16 * k); for (const [sd, sg] of SIDES) armTo(ch, sd, vdir(F, R, U, .9, sg * .4, -.2), null, k * .8); }; }
// a monster crouched over a victim, eating (bite: head bobbing)
function poseFeed(k, bite) {
  return (ch, s, R, F, U) => {
    lowerHips(ch, -.55 * k);
    for (const [sd, sg] of SIDES) { legTo(ch, sd, vdir(F, R, U, .25, sg * .35, -1), vdir(F, R, U, -1, sg * .1, -.1), k); armTo(ch, sd, vdir(F, R, U, .75, sg * .3, -.7), vdir(F, R, U, .4, sg * .1, -1), k); }
    rotBone(ch.B.Spine, R, -.55 * k); rotBone(ch.B.Spine1, R, -.35 * k); rotBone(ch.B.Neck, R, (.55 + Math.sin(T * 13) * .35 * (bite || 0)) * k);
    if (bite) rotBone(ch.B.Head, F, Math.sin(T * 17) * .25 * bite);
  };
}
// the jumper's resting stance: low, knees out, knuckles near the ground
function poseJumper(ch, s, R, F, U) {
  const sp = clamp((s.spd || 0) / 5, 0, 1), k = 1 - sp * .55, t = ch.t;
  lowerHips(ch, -.42 * k);
  for (const [sd, sg] of SIDES) { legTo(ch, sd, vdir(F, R, U, .55, sg * .55, -.6), vdir(F, R, U, -.35, sg * .1, -1), .9 * k); armTo(ch, sd, vdir(F, R, U, .35, sg * .35, -1), vdir(F, R, U, .45, sg * .15, -1), .85 * k); }
  rotBone(ch.B.Spine, R, -.45 * k); rotBone(ch.B.Spine1, R, -.25 * k); rotBone(ch.B.Neck, R, .75 * k);
  rotBone(ch.B.Head, F, Math.sin(t * 9.3) * Math.sin(t * 2.1) * .35 + (Math.sin(t * 1.7) > .93 ? .6 : 0));
  if (s.leap != null) poseLeap(s.leap)(ch, s, R, F, U);
}
function poseLeap(k) {
  return (ch, s, R, F, U) => {
    const up = k < .5; // reaching forward, legs tucked
    for (const [sd, sg] of SIDES) { armTo(ch, sd, vdir(F, R, U, 1, sg * .3, up ? .35 : -.1), null, .95); legTo(ch, sd, vdir(F, R, U, up ? .6 : -.2, sg * .2, -.6), vdir(F, R, U, -.9, 0, -.4), .9); }
    rotBone(ch.B.Spine, R, -.4);
  };
}
function poseCrouch(k) { return (ch, s, R, F, U) => { lowerHips(ch, -.48 * k); for (const [sd, sg] of SIDES) { legTo(ch, sd, vdir(F, R, U, .7, sg * .25, -.6), vdir(F, R, U, -.3, 0, -1), k); armTo(ch, sd, vdir(F, R, U, .5, sg * .1, .2), vdir(F, R, U, -.2, -sg * .6, .8), k * .9); } rotBone(ch.B.Spine, R, -.3 * k); }; }
function poseKneel(k, push) { // one knee down (big Ana), push: 0..1 rising
  return (ch, s, R, F, U) => {
    lowerHips(ch, -.5 * k);
    legTo(ch, 'Left', vdir(F, R, U, .9, -.15, -.35), vdir(F, R, U, -.1, 0, -1), k);
    legTo(ch, 'Right', vdir(F, R, U, .15, .15, -1), vdir(F, R, U, -1, 0, -.1), k);
    rotBone(ch.B.Spine, R, -(.55 - (push || 0) * .35) * k); rotBone(ch.B.Neck, R, .5 * k);
    for (const [sd, sg] of SIDES) armTo(ch, sd, vdir(F, R, U, .45, sg * .35, -1), vdir(F, R, U, .3, 0, -1), k);
  };
}
function poseClutchHead(k) { return (ch, s, R, F, U) => { for (const [sd, sg] of SIDES) armTo(ch, sd, vdir(F, R, U, .2, sg * .9, .35), vdir(F, R, U, .3, -sg * .6, .75), k); rotBone(ch.B.Spine, R, -.35 * k); }; }
function poseReach(k, up) { return (ch, s, R, F, U) => { for (const [sd, sg] of SIDES) armTo(ch, sd, vdir(F, R, U, 1, sg * .15, up || .1), null, k); }; }
function poseHoldUp(k, side) { return (ch, s, R, F, U) => { const sd = side || 'Right'; armTo(ch, sd, vdir(F, R, U, .45, .25, .9), vdir(F, R, U, .6, 0, .7), k); rotBone(ch.B.Neck, R, -.25 * k); }; }
function poseThrow(k) { return (ch, s, R, F, U) => { armTo(ch, 'Right', vdir(F, R, U, .3 + k * 1.2, .3, .9 - k * 1.6), null, 1); rotBone(ch.B.Spine1, U, -.5 + k * 1.0); }; }
function poseSwing(k) { return (ch, s, R, F, U) => { const a = -1.6 + k * 3.2; armTo(ch, 'Right', vdir(F, R, U, Math.cos(a), Math.sin(a), .15), null, 1); rotBone(ch.B.Spine1, U, -.7 + k * 1.4); }; }
function posePhone() { return (ch, s, R, F, U) => { armTo(ch, 'Right', vdir(F, R, U, .2, .45, -.85), vdir(F, R, U, .1, -.3, 1), .95); rotBone(ch.B.Head, F, .18); rotBone(ch.B.Neck, R, .15); }; }
function poseCurtain(k, open) { // both arms up to the curtain, then spread apart
  return (ch, s, R, F, U) => { for (const [sd, sg] of SIDES) armTo(ch, sd, vdir(F, R, U, .85, sg * (.15 + open * .9), .5 - open * .2), vdir(F, R, U, .7, sg * (.1 + open * .6), .55), k); };
}
const combine = (...ps) => (ch, s, R, F, U) => { for (const p of ps) if (p) p(ch, s, R, F, U); };

/* ---------- props: severed heads, curtains, the sky outside, the giant hand ---------- */
let HEADGEO = null;
function makeHead(fem) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a988, roughness: .7 }), hair = new THREE.MeshStandardMaterial({ color: fem ? 0x1a1310 : 0x3a2a1e, roughness: .9 }), gore = new THREE.MeshStandardMaterial({ color: 0x5a0606, roughness: .3 });
  const h = new THREE.Mesh(new THREE.SphereGeometry(.105, 14, 12), skin); h.scale.set(.9, 1.15, 1); g.add(h);
  const hr = new THREE.Mesh(new THREE.SphereGeometry(.112, 14, 10, 0, TAU, 0, Math.PI * .55), hair); hr.position.set(0, .02, -.01); hr.scale.set(.95, 1.15, 1.05); g.add(hr);
  if (fem) { const tail = new THREE.Mesh(new THREE.CylinderGeometry(.05, .02, .3, 8), hair); tail.position.set(0, -.08, -.1); tail.rotation.x = .3; g.add(tail); }
  const st = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .07, 10), gore); st.position.y = -.13; g.add(st);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function headProp(fem, zone) {
  const m = makeHead(fem); scene.add(m);
  const pr = { m, v: new THREE.Vector3(), w: new THREE.Vector3(), fly: false, zone: zone || P.zone, follow: null };
  pr.tick = dt => {
    m.visible = pr.zone === P.zone;
    if (pr.follow) { pr.follow(m); return; }
    if (!pr.fly) return;
    pr.v.y -= 9.8 * dt; m.position.addScaledVector(pr.v, dt); m.rotation.x += pr.w.x * dt; m.rotation.z += pr.w.z * dt;
    if (m.position.y < .1) { m.position.y = .1; if (pr.v.y < -1.5) { blood(m.position.x, .15, m.position.z, 4); bloodSplat(m.position.x, m.position.z, .12); AU.thud(.5, 0); } pr.v.y *= -.3; pr.v.x *= .7; pr.v.z *= .7; pr.w.multiplyScalar(.7); if (pr.v.length() < .3) { pr.fly = false; } }
    if (R() < dt * 25) part(m.position.x, m.position.y - .1, m.position.z, rr(-.3, .3), rr(-.5, .2), rr(-.3, .3), .8, [.3, .01, .01], 3, 9.8);
  };
  CS.props.push(pr); return pr;
}
// curtains on the living room window (built once, animated by the intro)
let CURTAINS = null;
function buildCurtains() {
  if (CURTAINS) return CURTAINS;
  const mat = new THREE.MeshStandardMaterial({ color: 0x7a2e2a, roughness: .95, side: THREE.DoubleSide });
  const mk = side => { const g = new THREE.PlaneGeometry(.85, 1.75, 18, 6); const m = new THREE.Mesh(g, mat); m.userData.base = g.attributes.position.array.slice(); m.userData.side = side; m.castShadow = true; G.house.add(m); return m; };
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 2.1, 6).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2520, metalness: .6, roughness: .4 })); rod.position.set(-5.5, 2.4, 5.8); G.house.add(rod);
  CURTAINS = { L: mk(-1), R: mk(1), open: 0 }; setCurtains(0); return CURTAINS;
}
function setCurtains(open) {
  const c = buildCurtains(); c.open = open;
  const w = .85 * (1 - open * .72); // a bunched panel gets narrower
  for (const m of [c.L, c.R]) {
    const sd = m.userData.side, base = m.userData.base, a = m.geometry.attributes.position, n = a.count;
    for (let i = 0; i < n; i++) {
      const u = (base[i * 3] + .425) / .85, v = base[i * 3 + 1];
      const uo = sd < 0 ? u : 1 - u; // 0 at the outer edge of the window
      const x = sd < 0 ? -.425 + uo * w : .425 - uo * w;
      const fold = Math.sin(uo * (18 + open * 10) + (sd < 0 ? 0 : 1.3)) * (.02 + open * .05);
      a.setXYZ(i, x, v, fold);
    }
    a.needsUpdate = true; m.geometry.computeVertexNormals();
    m.position.set(-5.5 + sd * .425 + sd * open * .12, 1.52, 5.76);
  }
}
// what you see through the window: an evening skyline, missiles, and the first strike
let CINE_SKY = null;
function buildCineSky() {
  if (CINE_SKY) return CINE_SKY;
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uFlash: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform float uFlash; varying vec3 vP; void main(){ float h = clamp(vP.y,0.,1.); vec3 hor = vec3(.42,.16,.06), mid = vec3(.12,.07,.1), top = vec3(.015,.02,.045); vec3 c = mix(hor, mid, smoothstep(0.,.12,h)); c = mix(c, top, smoothstep(.12,.6,h)); float fl = uFlash * exp(-length(vP.xz - normalize(vec2(-.14,1.)) * length(vP.xz)) * 2.) * (1.-h); c += vec3(1.,.62,.3) * fl * 1.4 + vec3(.9,.45,.2) * uFlash * .25; gl_FragColor = vec4(c,1.); }' }));
  dome.renderOrder = -10; g.add(dome);
  const gnd = new THREE.Mesh(new THREE.PlaneGeometry(4000, 3000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1c1915, fog: false })); gnd.position.set(0, -.02, 1506.2); g.add(gnd);
  // skyline silhouettes with lit windows
  const bl = [], win = [];
  for (let i = 0; i < 160; i++) { const a = rr(-1.2, 1.2), d = rr(180, 1100); if (Math.abs(a + .145) < .13 && d < 1000) continue; const w = rr(14, 40), h = rr(12, d > 600 ? 120 : 60); const x = Math.sin(a) * d - 5.5, z = Math.cos(a) * d + 6; bl.push([x, h / 2, z, w, h, rr(14, 40)]); for (let k = 0; k < 6; k++) win.push([x + rr(-w / 2, w / 2), rr(2, h - 2), z - 20]); }
  const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x14121a, fog: false }), bl.length);
  const MM = new THREE.Matrix4(), QQ = new THREE.Quaternion(), YY = new THREE.Vector3(0, 1, 0);
  bl.forEach((b, i) => { MM.compose(new THREE.Vector3(b[0], b[1], b[2]), QQ.setFromAxisAngle(YY, R() * .3), new THREE.Vector3(b[3], b[4], b[5])); bm.setMatrixAt(i, MM); }); g.add(bm);
  const wm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.4, 1.1), new THREE.MeshBasicMaterial({ color: 0xffd28a, fog: false, side: THREE.DoubleSide }), win.length);
  win.forEach((p, i) => { MM.makeTranslation(p[0], p[1], p[2]); wm.setMatrixAt(i, MM); }); g.add(wm);
  // missiles: a bright head with a long smoke trail
  g.userData.miss = [];
  for (let i = 0; i < 3; i++) { const m = new THREE.Group(); const head = new THREE.Mesh(new THREE.SphereGeometry(7, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false })); const trail = new THREE.Mesh(new THREE.CylinderGeometry(3, 9, 1, 8, 1, true).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: 0x6a5a52, transparent: true, opacity: .7, fog: false, depthWrite: false })); m.add(head); m.add(trail); m.userData = { head, trail }; m.visible = false; g.add(m); g.userData.miss.push(m); }
  // the mushroom cloud
  const mc = new THREE.Group(); mc.position.set(-160, 0, 1100); g.add(mc);
  const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(22, 55, 1, 16, 1, true).translate(0, .5, 0), cm); mc.add(stem);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), cm); mc.add(cap);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .42, 12, 24).rotateX(Math.PI / 2), cm); mc.add(ring);
  const base = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2), cm); mc.add(base);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); mc.add(glow);
  const core = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xff7a20, fog: false, transparent: true, opacity: .9 })); mc.add(core);
  mc.userData = { stem, cap, ring, base, glow, cm, core }; mc.visible = false;
  g.userData.mc = mc; g.userData.dome = dome;
  CINE_SKY = g; return g;
}
function mushroom(k, t) { // k: 0..1 growth since detonation
  const g = buildCineSky(), mc = g.userData.mc, u = mc.userData; mc.visible = k > 0;
  const H = 40 + 260 * ease(k), capR = 40 + 120 * ease(Math.min(1, k * 1.3));
  u.stem.scale.set(.5 + k * .6, H, .5 + k * .6); u.cap.position.y = H; u.cap.scale.set(capR, capR * .62, capR); u.ring.position.y = H - capR * .25; u.ring.scale.setScalar(capR * .95);
  u.base.scale.set(60 + k * 160, 25 + k * 30, 60 + k * 160); u.core.position.y = H - capR * .35; u.core.scale.set(capR * .8, capR * .35, capR * .8); u.core.material.opacity = .95 - k * .5;
  const hot = Math.max(0, 1 - k * 1.6); u.cm.color.setRGB(.2 + hot * 2.2, .12 + hot * 1.0, .08 + hot * .3);
  u.glow.scale.setScalar(900 * (1 - k) + 50); u.glow.position.y = H * .5; u.glow.lookAt(camera.position); u.glow.material.opacity = Math.max(0, 1 - k * 3);
  g.userData.dome.material.uniforms.uFlash.value = k > 0 ? Math.max(0, 1 - k * 2.5) : 0;
}
// the colossal hand that takes Ana's head (chapter 2)
let GIANT_HAND = null;
function buildGiantHand() {
  if (GIANT_HAND) return GIANT_HAND;
  const mat = mutantMat(new THREE.MeshStandardMaterial({ color: 0x8a7a70, roughness: .85 }), 'boss', .22); mat.userData.blood.value = .25;
  const H = new THREE.Group(); H.visible = false; scene.add(H);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.3, 4.6, 4, 2, 4), mat); palm.position.y = 2.3; H.add(palm); // fingers hang down from the palm's lower edge
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.6, 70, 12).translate(0, 35 + 2.8, 0), mat); H.add(arm);
  const finger = (x, z, lens, r, rx) => { const root = new THREE.Group(); root.position.set(x, 1.7, z); H.add(root); let p = root; const segs = []; lens.forEach((l, i) => { const j = new THREE.Group(); j.position.y = i === 0 ? 0 : -lens[i - 1]; p.add(j); const m = new THREE.Mesh(new THREE.CapsuleGeometry(r * (1 - i * .12), l, 4, 8).translate(0, -l / 2, 0), mat); m.castShadow = true; j.add(m); segs.push(j); p = j; }); root.rotation.x = rx || 0; return segs; };
  H.userData.fingers = [finger(-1.5, 1.7, [2.4, 2.0, 1.5], .48), finger(-.5, 1.9, [2.7, 2.2, 1.6], .5), finger(.5, 1.9, [2.6, 2.1, 1.6], .5), finger(1.5, 1.7, [2.2, 1.8, 1.3], .45)];
  H.userData.thumb = finger(-2.2, -1.2, [2.2, 1.8], .55, -.6);
  H.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  GIANT_HAND = H; return H;
}
function handPose(open, pinch) { // open: fingers spread 0..1, pinch: index+thumb closing 0..1
  const H = buildGiantHand(), F = H.userData.fingers, Th = H.userData.thumb;
  F.forEach((f, i) => { const curl = i === 1 ? .25 + (1 - pinch) * .1 : .9 - open * .6; f[0].rotation.x = (i === 1 ? .35 + pinch * .35 : curl * .6); f[1].rotation.x = i === 1 ? pinch * .4 : curl * .8; f[2].rotation.x = i === 1 ? pinch * .3 : curl * .6; f[0].rotation.z = (i - 1.5) * .08 * open; });
  Th[0].rotation.x = -.6 + pinch * 1.1; Th[0].rotation.z = -.4 + pinch * .3; Th[1].rotation.x = pinch * .5;
}
// world position between the index fingertip and the thumb tip
function handPinchPoint(out) { const H = buildGiantHand(); H.updateMatrixWorld(true); const a = new THREE.Vector3(0, -1.5, 0), b = new THREE.Vector3(0, -1.8, 0); H.userData.fingers[1][2].localToWorld(a); H.userData.thumb[1].localToWorld(b); return (out || new THREE.Vector3()).addVectors(a, b).multiplyScalar(.5); }

/* ---------- render hooks ---------- */
function cineRenderHook(zone) {
  if (CURTAINS) { CURTAINS.L.visible = CURTAINS.R.visible = zone === 'house'; }
  if (CINE_SKY) CINE_SKY.visible = CS.on && CS.sky;
  if (CS.on && CS.lightI > 0 && CS.lightP) { muzzleL.position.set(CS.lightP[0], CS.lightP[1], CS.lightP[2]); muzzleL.color.setRGB(CS.lightC[0], CS.lightC[1], CS.lightC[2]); muzzleL.intensity = CS.lightI; }
  if (CS.on && CS.fogD != null) { scene.fog.density = CS.fogD; if (CS.fogC) { scene.fog.color.setRGB(CS.fogC[0], CS.fogC[1], CS.fogC[2]); scene.background.copy(scene.fog.color); } }
}

/* ================= PROLOGUE: the last evening ================= */
const SEATS = [[-3.5, 2.8, 's'], [-3.5, 1.95, 's'], [-3.5, 3.65, 's'], [-5.25, 1.45, 'f'], [-5.25, 4.2, 'f'], [-2.5, 4.9, 'w'], [-2.5, .9, 'w'], [-6.8, 5.0, 'w'], [-6.9, 1.0, 'w'], [-1.7, 2.9, 'w']];
function seatPose(x, z, k) { if (k == null) k = 1; if (k <= 0) return null; for (const s of SEATS) if (Math.hypot(s[0] - x, s[1] - z) < .35) return s[2] === 's' ? poseSit(k) : s[2] === 'f' ? poseFloorSit(k) : poseLean(); return null; }
const HAKAN = { x: -5.5, z: 5.05, yaw: Math.PI, ent: {}, on: false };
CINES.intro = {
  dur: 27, noLight: 1,
  init() {
    CS.me = true; buildCurtains(); setCurtains(0); buildCineSky(); HAKAN.on = false;
    $('tvtxt').classList.remove('on'); locBig('PROLOG · SON DAKİKA');
    const h = CS.hakan = cAct(RIG.man ? Object.assign({}, RIG.man, { cloth: 0x4a4f58 }) : RIG.friends[0], -2.55, 4.75, Math.PI / 2 + .4); h.name = 'Hakan';
    AU.ambience && AU.ambience('house');
  },
  cues: [
    [.6, () => cline(nm(0, 'Kerem'), 'Abi maç başlıyor, şunun sesini açsana.')],
    [2.6, () => cline('Hakan', 'Açtım işte! Kumandayı bırak artık.')],
    [4.6, () => { $('tvtxt').classList.add('on'); AU.alarm(); shake(.15); }, 1],
    [5.0, () => say('TELEFON', 'ACİL UYARI: Balistik füze tehdidi. Derhal sığınağa geçin. Bu bir tatbikat DEĞİLDİR.', 3.4, 'alert')],
    [6.8, () => AU.alarm()],
    [8.2, () => cline(nm(1, 'Selin'), 'Bütün kanallarda aynı şey var... Bu ne?')],
    [9.4, () => cline('Hakan', 'Durun. Dışarıya bir bakayım.')],
    [12.2, () => AU.noise(.9, .25, 0, 2400, 900, 1, 'highpass', .05, .4)],
    [14.0, () => { AU.noise(5, .18, 0, 300, 80, .5, 'lowpass', 1.5, 1.5); }],
    [16.0, () => { AU.noise(.4, .5, 0, 5000, 2000, 1, 'highpass', .01, .3); }],
    [18.2, () => { AU.boom(); shake(.6); AU.noise(2.5, .6, .2, 260, 50, .5, 'lowpass', .8, 1.2); }],
    [19.0, () => AU.play('help', .3, -.8, .9)],
    [21.3, () => cline('Hakan', 'Bu... bu bir saldırı.', 2, { rate: .85 })],
    [22.6, () => cline('Hakan', 'HERKES AŞAĞI! SIĞINAĞA!', 1.8, { shout: 1 })],
    [24.0, () => AU.siren(80), 1],
    [24.5, () => cline(nm(2, 'Burak'), 'Ne bulursanız alın! YEMEK, SU, HER ŞEY!', 2.4, { shout: 1 })],
  ],
  tick(d, t, dt) {
    const h = CS.hakan, s = h.st;
    // Hakan: stands by the shelf, walks to the window, opens the curtain, freezes, turns
    if (t > 7.6 && t < 10.6) actWalk(h, -5.5, 5.05, 1.35, dt); else { s.spd = 0; if (t >= 10.2) s.yaw = lerpA(s.yaw, Math.PI, Math.min(1, dt * 6)); }
    const grab = seg(t, 10.6, 11.4), open = ease(seg(t, 11.7, 13.0));
    s.pose = t > 10.4 && t < 21 ? poseCurtain(grab * (1 - seg(t, 13.4, 14.2) * .6), open) : t >= 21 ? combine(poseCurtain(.35 * (1 - seg(t, 21, 22)), 1), (ch, st, R, F, U) => rotBone(ch.B.Spine1, U, -.5 * seg(t, 20.6, 21.6))) : null;
    setCurtains(open);
    // the window brightens as the curtain opens; the flash later
    const fl = t > 16 ? Math.max(0, 1 - (t - 16) * .35) : 0;
    CS.lightP = [-5.5, 1.9, 5.82]; CS.lightC = [1, .85 - fl * .1, .65 - fl * .2]; CS.lightI = open * 5 + fl * 26;
    // outside: missiles, then the first strike far away
    CS.sky = t > 13.4 && t < 21; $('tvtxt').classList.toggle('on', t > 4.6 && !CS.sky);
    if (CINE_SKY) {
      CINE_SKY.userData.miss.forEach((m, i) => { const k = seg(t, 14 + i * .45, 15.6 + i * .45); m.visible = k > 0 && k < 1; const x = [-420, 60, 380][i], z = [900, 1300, 1000][i]; const y = 900 - k * 880; m.position.set(x + k * 40, y, z); m.userData.trail.scale.y = Math.min(600, k * 900); });
      mushroom(t > 16 ? Math.min(1, (t - 16) / 5.5) : 0, t);
    }
    // everyone jumps up at the end
    CS.standK = seg(t, 24.2, 25.2);
  },
  cam(o, t) {
    shotCam(o, [
      [0, 4.2, [-6.9, 1.25, .75], [-6.7, 1.3, .95], [-3.6, 1.0, 3.0], [-3.7, 1.0, 2.9], 52, 48],
      [4.2, 8.0, [-2.4, 1.85, 3.4], [-2.9, 1.8, 3.2], [-7.7, 1.25, 2.8], [-7.7, 1.25, 2.8], 40, 33],
      [8.0, 10.6, [-2.2, 1.6, 1.2], [-2.4, 1.6, 1.4], (tt) => { const s = CS.hakan.st; return [s.x, 1.45, s.z]; }, null, 46, 44],
      [10.6, 13.6, [-5.05, 1.8, 4.3], [-5.2, 1.75, 4.62], [-5.5, 1.55, 6.0], [-5.5, 1.6, 6.0], 50, 46],
      [13.6, 16.6, [-5.5, 1.65, 6.45], [-5.5, 1.66, 6.5], [-5, 12, 300], [-60, 25, 600], 62, 60],
      [16.6, 21.0, [-5.5, 1.66, 6.5], [-5.5, 1.7, 6.5], [-60, 25, 600], [-160, 130, 1100], 60, 17, .5],
      [21.0, 24.0, [-5.15, 1.66, 5.72], [-5.2, 1.64, 5.7], [-5.5, 1.55, 5.05], [-5.5, 1.55, 5.05], 46, 42, .3],
      [24.0, 27.0, [-7.1, 1.75, .7], [-6.9, 1.7, .9], [-3.6, 1.0, 3.0], [-3.4, 1.1, 3.0], 55, 52, .6],
    ], t);
  },
  end(d) {
    HAKAN.on = true; setCurtains(1); CS.standK = 1;
    if (!isClient()) startScramble(); else if (S.phase === 'intro') startScramble();
    // stand up where you sat
    const s = SEATS.find(q => Math.hypot(q[0] - P.x, q[1] - P.z) < .4); if (s && s[2] === 's') P.x = -2.7;
  }
};
function nm(i, def) { const a = aliveAllies()[i]; return a ? a.name : def; }
// Hakan stays at the window, on the phone, until the end
function renderHakan(zone) {
  if (!HAKAN.on || zone !== 'house' || (S.phase !== 'scramble' && S.phase !== 'blast')) return;
  const ch = charFor(HAKAN.ent, CS_HAKAN_RIG()); ch.update(DT, { x: HAKAN.x, z: HAKAN.z, yaw: HAKAN.yaw, spd: 0, pose: posePhone() });
}
const CS_HAKAN_RIG = () => CS_HAKAN_RIG.r || (CS_HAKAN_RIG.r = RIG.man ? Object.assign({}, RIG.man, { cloth: 0x4a4f58 }) : RIG.friends[0]);

/* ================= FIRST TIME OUTSIDE: the woman and the jumper ================= */
CINES.exit = {
  dur: 23.5, freeze: 1,
  init(d) {
    P.zone = 'bunker'; P.x = 497.5; P.z = .5; P.yaw = Math.PI / 2;
    CS.flash = 0;
  },
  cues: [
    [.3, () => { AU.metal(); AU.play('thud', .5); }],
    [.6, () => cline(nm(0, 'İç ses'), 'Yavaşça aç. Ses yok.', 2)],
    [1.0, () => { openDoor('bunker'); }],
    [3.5, () => { $('fade').style.transition = 'opacity .4s'; $('fade').style.opacity = 1; }],
    [4.0, () => { P.zone = 'out'; P.x = 0; P.z = 9.2; P.yaw = Math.PI; for (const a of ALLY) if (a.alive) a.zone = 'out'; placeAllies([[-1.2, 7.8], [1.2, 7.8], [0, 7.2], [-1.8, 7], [1.8, 7]]); openDoor('out'); setTimeout(() => { $('fade').style.opacity = 0; }, 120); }, 1],
    [5.2, () => cline(nm(0, 'İç ses'), 'Tanrım... Her yer kül olmuş.', 2.4, { rate: .9 })],
    [8.2, () => cline(nm(1, 'İç ses'), 'Burası bizim sokağımızdı...', 2.2, { rate: .9 })],
    [9.4, () => { AU.play('help', 1.25, .7, 1.05); say('Kadın', 'İMDAAAT! Biri yardım etsin!', 2.2, 'alert'); }],
    [11.2, () => AU.play('help', 1.4, .5, 1.1)],
    [12.0, () => { const s = CS.jum.st; AU.screech(1.1, .4); }],
    [13.0, () => { AU.thud(1.3, .3); AU.splat(1, .3); AU.play('help', 1.3, .3, 1.2); shake(.25); }],
    [14.4, () => AU.snarl(1.2, .3)],
    [15.2, () => AU.play('help', 1.1, .3, 1.25)],
    [16.2, () => { const w = CS.wom; if (w.ent._ch) w.ent._ch.dismember('Head'); AU.splat(1.4, .3); AU.play('splat', 1.2, .3, .6); CS.head = headProp(true); }],
    [17.0, () => AU.growl(1.2, .3, .8)],
    [17.9, () => AU.screech(.9, .3)],
    [19.3, () => cline(nm(0, 'İç ses'), 'Kıpırdama... Bizi göremiyor.', 2.4, { pitch: .7, rate: .85, cls: 'whisper' })],
    [21.2, () => cline(nm(1, 'İç ses'), 'Sadece duyuyor. Tek bir ses... ve sıra bizde.', 2.4, { pitch: .7, rate: .85, cls: 'whisper' })],
  ],
  tick(d, t, dt) {
    if (t >= 4 && !CS.wom) {
      CS.wom = cAct(RIG.woman ? Object.assign({}, RIG.woman, { cloth: 0x6a8aa8 }) : RIG.doctor, 32, 21.2, Math.PI / 2, { zone: 'out' });
      CS.jum = cAct(RIG.jumperH || RIG.stalker, 20.5, 31.5, Math.PI * .8, { zone: 'out' }); CS.jum.st.blood = .5;
    }
    if (!CS.wom) return;
    const w = CS.wom.st, j = CS.jum.st;
    // the woman runs along the road, looking back
    if (t < 13) { if (t > 9) actWalk(CS.wom, 10.6, 21.1, 5.0, dt); w.pose = t > 11.5 ? (ch, s, R, F, U) => rotBone(ch.B.Neck, U, .9) : null; }
    // the jumper: crouched, then the leap
    const L0 = [20.5, 31.5], L1 = [11.1, 21.6];
    if (t < 12) { j.spd = 0; j.yaw = lerpA(j.yaw, Math.atan2(-(w.x - j.x), -(w.z - j.z)), dt * 4); j.leap = null; }
    else if (t < 13) { const k = seg(t, 12, 13); j.x = L0[0] + (L1[0] - L0[0]) * k; j.z = L0[1] + (L1[1] - L0[1]) * k; j.y = 4.2 * k * (1 - k) * 4 * .9; j.leap = k; j.spd = 6; }
    else { j.y = 0; j.leap = null; j.spd = 0; }
    if (t >= 13) {
      // pinned on her back, struggling; it bites, then takes her head
      w.spd = 0; w.yaw = -Math.PI / 2; w.x = 10.6; w.z = 21.1;
      const fall = ease(seg(t, 13, 13.4)), alive = t < 16.2;
      w.pose = poseLieBack(fall, alive ? 1 : Math.max(0, 1 - (t - 16.2) * 2) * .4);
      j.x = 10.95; j.z = 21.15; j.yaw = -Math.PI / 2 + Math.PI; // facing her head
      if (t < 16.4) j.pose = combine(poseFeed(ease(seg(t, 13, 13.5)), t < 15.6 ? 1 : 0), t > 15.6 ? poseReach(seg(t, 15.6, 16.0), -.8) : null);
      else if (t < 17.6) j.pose = combine(poseFeed(1 - ease(seg(t, 16.4, 17.0)), 0), poseHoldUp(ease(seg(t, 16.4, 17.0))));
      else j.pose = combine(poseThrow(ease(seg(t, 17.6, 18.0))), null);
      if (t > 18.4) { j.pose = null; }
    }
    // the head: in its hand, then thrown toward us
    if (CS.head) {
      const ch = CS.jum.ent._ch;
      if (t < 17.85 && ch) { CS.head.follow = m => { ch.bonePos('RightHand', m.position); m.position.y += .02; m.rotation.set(Math.sin(T * 3) * .3, T * .5, .2); }; }
      else if (CS.head.follow) { CS.head.follow = null; CS.head.fly = true; CS.head.v.set(-2.6, 3.6, -4.2); CS.head.w.set(rr(-8, -4), 0, rr(-3, 3)); }
    }
  },
  cam(o, t) {
    const w = CS.wom ? CS.wom.st : { x: 25, z: 21 }, j = CS.jum ? CS.jum.st : { x: 20, z: 31, y: 0 };
    shotCam(o, [
      [0, 3.6, [498.6, 1.65, 1.6], [497.9, 1.6, 1.1], [494.6, 1.3, 0], [494.6, 1.25, 0], 50, 46, .4],
      [3.6, 4.0, [497.9, 1.6, 1.1], [497.9, 1.6, 1.1], [494.6, 1.25, 0], [494.6, 1.25, 0], 46, 46],
      [4.0, 9.0, (tt, k) => [Math.sin(tt * 4.2) * .05, 1.62 + Math.abs(Math.sin(tt * 4.2)) * .05, -4.2 + 13.2 * k], (tt, k) => [Math.sin(tt * 1.3) * .6, 1.5, 4 + 14 * k], 70, 66],
      [9.0, 11.0, [0, 1.62, 9.0], [0, 1.62, 9.1], [0, 1.4, 25], [19, 1.3, 21], 62, 58, .5],
      [11.0, 13.2, [-2.6, 1.5, 10.4], [-2.4, 1.45, 10.8], () => [(w.x + j.x) / 2, 1.2 + (j.y || 0) * .5, (w.z + j.z) / 2], null, 52, 44, .6],
      [13.2, 18.6, [8.0, 1.05, 17.6], [8.4, 1.0, 18.2], [10.7, .55, 21.1], [10.8, .9, 21.2], 40, 36, .4],
      [18.6, 23.5, [0, 1.95, 9.2], [0, 1.95, 9.3], [10.8, 1.0, 21.2], [10.8, 1.05, 21.2], 32, 27, .3],
    ], t);
  },
  end(d) {
    const wom = CS.wom, head = CS.head;
    P.zone = 'out'; P.x = 0; P.z = 9.3; P.yaw = Math.atan2(-(10.8 - 0), -(21.2 - 9.3)); P.pitch = -.05;
    for (const a of ALLY) if (a.alive) a.zone = 'out';
    $('fade').style.opacity = 0;
    if (!wom) CORPSES.push({ ent: {}, rig: RIG.woman || RIG.doctor, x: 10.6, z: 21.1, zone: 'out', cut: 1, st: { x: 10.6, z: 21.1, yaw: -Math.PI / 2, spd: 0, pose: poseLieBack(1, 0) } });
    if (wom) { CORPSES.push({ ent: wom.ent, rig: wom.rig, x: 10.6, z: 21.1, zone: 'out', st: { x: 10.6, z: 21.1, yaw: -Math.PI / 2, spd: 0, pose: poseLieBack(1, 0) } }); wom.keep = 1; if (wom.ent._ch && !wom.ent._ch.B.Head.userData.cut) wom.ent._ch.dismember('Head'); }
    if (head) { head.keep = 1; head.fly = false; head.follow = null; if (!head.m.position.lengthSq()) head.m.position.set(3.5, .1, 17); head.m.position.y = .1; CORPSES.push({ head: head.m, x: head.m.position.x, z: head.m.position.z, zone: 'out' }); }
    else { const h = makeHead(true); h.position.set(3.4, .1, 16.5); h.rotation.set(1.2, .5, .3); scene.add(h); CORPSES.push({ head: h, x: 3.4, z: 16.5, zone: 'out' }); }
    S.flags.exitCine = 1; S.flags.seen_jumper = 1; S.flags.firstOut = 1;
    if (!isClient()) { const m = spawnMon('jumper', 11.1, 21.8); if (m) { m.state = 'sniff'; m.t = 7; m.yaw = Math.PI; } NET.dirty = true; }
    locBig('BÖLÜM 1 · SESSİZLİK');
    setTimeout(() => toast('Onlar KÖR. Işık seni ele vermez, SES verir.', 6), 1500);
    setTimeout(() => toast('Koşmak ve ateş etmek gürültü yapar. Eğilerek (C) yürümek neredeyse sessiz.', 7), 8000);
    setTimeout(() => toast('Ekibine emir vermek için Q: takip, bekle, yiyecek/su/ilaç topla.', 8), 15000);
  }
};

/* ================= FIRST SIGHTINGS: every new kind kills someone in front of you ================= */
const MEET = {
  stalker: { who: 'Normal olanlar yavaş... ama asla durmuyorlar.', dur: 12 },
  crawler: { who: 'Koşanlar. Bunlardan kaçamazsın, sadece saklanabilirsin.', dur: 11.5 },
  screamer: { who: 'Çığlıkçı... Diğerlerini çağırıyor. Önce onu indir.', dur: 13 },
  brute: { who: 'Dev... Kurşunu zor işler. Ondan uzak dur.', dur: 12.5 },
  helper: { who: '"Yardım et" diye bağıran ses... O bir insan değil.', dur: 13 },
  butcher: { who: 'Kasap. Onu gören bir daha bir şey görmüyor.', dur: 11.5 },
};
function meetCheck(dt) {
  if (isDino()) return;
  if (isClient() || CS.on || S.phase !== 'day' || !S.flags.exitCine) return;
  S.meetT = (S.meetT || 0) - dt; if (S.meetT > 0) return; S.meetT = 1;
  if (MONS.some(m => m.alive && (m.state === 'chase' || m.state === 'attack'))) return;
  for (const m of MONS) {
    if (!m.alive || !MEET[m.type] || S.flags['seen_' + m.type]) continue;
    const h = humansOut().find(h => !h.car && Math.hypot(h.x - m.x, h.z - m.z) < 34); if (!h) continue;
    const yaw = h === P ? P.yaw : (h.yaw || 0);
    for (const da of [0, .5, -.5, 1, -1]) for (const dist of [11, 9, 13]) {
      const f = fwd(yaw + da), E = [h.x + f[0] * dist, h.z + f[1] * dist], side = [f[1], -f[0]];
      let ok = true; for (let k = -16; k <= 16 && ok; k += 2) if (blocked(E[0] + side[0] * k, E[1] + side[1] * k, .5)) ok = false;
      for (let k = 0; k <= dist && ok; k += 1.5) if (blocked(h.x + f[0] * k, h.z + f[1] * k, .3)) ok = false;
      if (!ok) continue;
      S.flags['seen_' + m.type] = 1; NET.dirty = true;
      cineStart('meet', { type: m.type, mid: m.id, ex: r2(E[0]), ez: r2(E[1]), sx: r2(side[0]), sz: r2(side[1]), vx: r2(h.x), vz: r2(h.z), fem: R() < .5 ? 1 : 0 });
      return;
    }
  }
}
CINES.meet = {
  dur: 12, freeze: 1,
  init(d) {
    const M = MEET[d.type]; this.dur = M.dur;
    const E = [d.ex, d.ez], sd = [d.sx, d.sz], face = Math.atan2(-sd[0], -sd[1]); // running toward -side
    const vr = d.fem ? (RIG.woman ? Object.assign({}, RIG.woman, { cloth: 0x8a6a4a }) : RIG.doctor) : (RIG.man ? Object.assign({}, RIG.man, { cloth: 0x5a6a7a }) : RIG.trader);
    const mrig = (d.type === 'stalker' || d.type === 'crawler' || d.type === 'screamer') && RIG[d.type + 'H'] ? RIG[d.type + 'H'] : RIG[d.type];
    const V = d.type === 'helper' ? [E[0] + sd[0] * 7, E[1] + sd[1] * 7] : d.type === 'screamer' ? [E[0] + sd[0] * 1.5, E[1] + sd[1] * 1.5] : [E[0] + sd[0] * 12, E[1] + sd[1] * 12];
    const K = d.type === 'crawler' ? [E[0] + sd[0] * 26, E[1] + sd[1] * 26] : d.type === 'brute' ? [E[0] - sd[0] * 2.2, E[1] - sd[1] * 2.2] : d.type === 'helper' ? [E[0] - sd[0] * .5, E[1] - sd[1] * .5] : d.type === 'butcher' ? [E[0] - sd[0] * 2.5, E[1] - sd[1] * 2.5] : d.type === 'screamer' ? [E[0] - sd[0] * 3.5, E[1] - sd[1] * 3.5] : [E[0] + (E[0] - d.vx) * .45 - sd[0] * 3, E[1] + (E[1] - d.vz) * .45 - sd[1] * 3];
    CS.vic = cAct(vr, V[0], V[1], face, { zone: 'out' }); CS.vic.fem = d.fem;
    CS.mon = cAct(mrig, K[0], K[1], face + Math.PI, { zone: 'out' }); CS.mon.st.blood = .4;
    if (d.type === 'screamer') { CS.ex = [cAct(RIG.stalkerH || RIG.stalker, E[0] + (E[0] - d.vx) * .9 + sd[0] * 4, E[1] + (E[1] - d.vz) * .9 + sd[1] * 4, 0, { zone: 'out' }), cAct(RIG.crawlerH || RIG.crawler, E[0] + (E[0] - d.vx) * 1.1 - sd[0] * 5, E[1] + (E[1] - d.vz) * 1.1 - sd[1] * 5, 0, { zone: 'out' })]; }
    if (d.type === 'helper') { CS.vic.st.yaw = face + Math.PI; }
    CS.E = E; CS.sd = sd;
    // where we watch from
    const vy = Math.atan2(-(E[0] - d.vx), -(E[1] - d.vz)); CS.view = { x: d.vx, z: d.vz, yaw: vy };
    if (P.zone === 'out') { P.yaw = vy; }
  },
  cues: [],
  tick(d, t, dt) {
    const v = CS.vic.st, m = CS.mon.st, E = CS.E, sd = CS.sd, ty = d.type;
    const toE = (a, sp) => actWalk(a, E[0], E[1], sp, dt);
    const once = (k, fn) => { if (!CS.k[k]) { CS.k[k] = 1; fn(); } };
    const S0 = spat(m.x, m.z);
    if (ty === 'stalker') {
      if (t > .4 && t < 3.0) toE(CS.vic, 4.6); if (t > .2 && t < 3.3) actWalk(CS.mon, E[0] - sd[0] * .7, E[1] - sd[1] * .7, 3.8, dt);
      if (t > .5) once(1, () => { AU.play('help', .9, 0, 1.1); say(d.fem ? 'Kadın' : 'Adam', 'Hayır! HAYIR!', 1.6, 'alert'); });
      if (t >= 3.0) { v.spd = 0; v.pose = poseLieBack(ease(seg(t, 3.0, 3.4)), t < 6.5 ? 1 : .2); once(2, () => { AU.thud(1, 0); AU.screech(1, 0); }); }
      if (t >= 3.3) { m.spd = 0; m.x = v.x + sd[0] * .35; m.z = v.z + sd[1] * .35; m.yaw = Math.atan2(sd[0], sd[1]); m.pose = poseFeed(ease(seg(t, 3.3, 3.8)), 1); if (t > 4) once(3, () => { AU.splat(1, 0); blood(v.x, .4, v.z, 14); bloodPool(v.x, v.z, .6); }); if (R() < dt * 3) { AU.splat(.6, 0); blood(v.x, .3, v.z, 3); } }
    } else if (ty === 'crawler') {
      if (t > .3 && t < 2.9) toE(CS.vic, 4.6); if (t > .3 && t < 3.1) actWalk(CS.mon, E[0] + sd[0] * .6, E[1] + sd[1] * .6, 8.6, dt);
      if (t > .6) once(1, () => { AU.scream(1.2, 0); AU.play('help', 1, 0, 1.15); });
      if (t >= 2.9) { const k = ease(seg(t, 2.9, 3.2)); v.spd = 0; v.pose = poseLieFront(k); once(2, () => { AU.thud(1, 0); AU.snarl(1.3, 0); }); if (t > 3.6 && t < 6.5) { v.x += sd[0] * dt * 1.2; v.z += sd[1] * dt * 1.2; } }
      if (t >= 3.1) { m.spd = t > 3.6 && t < 6.5 ? 1.2 : 0; m.x = v.x + sd[0] * .7; m.z = v.z + sd[1] * .7; m.yaw = Math.atan2(-sd[0] * -1, -sd[1] * -1) + Math.PI; m.pose = poseFeed(.8, 1); if (R() < dt * 4) { AU.splat(.7, 0); blood(v.x, .3, v.z, 3); } once(3, () => bloodPool(v.x, v.z, .5)); }
    } else if (ty === 'screamer') {
      v.pose = t < 3 ? poseCrouch(1) : t < 5.5 ? combine(poseClutchHead(ease(seg(t, 3, 3.4))), poseCrouch(1 - seg(t, 3, 3.6))) : poseLieBack(ease(seg(t, 5.5, 6)), .6);
      m.yaw = Math.atan2(-(v.x - m.x), -(v.z - m.z)); m.pose = t > 2.4 && t < 5.2 ? (ch, s, R, F, U) => { rotBone(ch.B.Spine, R, .35); rotBone(ch.B.Neck, R, -.6); for (const [sd2, sg] of SIDES) armTo(ch, sd2, vdir(F, R, U, -.3, sg * .9, -.3), null, .9); } : null;
      if (t > 2.4) once(1, () => { AU.scream(1.5, 0); AU.play('shriek', 1.3, 0, .8); shake(.6); $('flash').style.transition = 'none'; $('flash').style.opacity = .15; setTimeout(() => { $('flash').style.transition = 'opacity 1s'; $('flash').style.opacity = 0; }, 60); });
      if (t > 3.2) once(2, () => say(d.fem ? 'Kadın' : 'Adam', 'Kulaklarım! KULAKLARIM!', 2, 'alert'));
      if (t > 5.2) for (const [i, e] of CS.ex.entries()) { const tg = [v.x + (i ? -.6 : .6) * sd[1], v.z + (i ? .6 : -.6) * sd[0]]; if (Math.hypot(e.st.x - tg[0], e.st.z - tg[1]) > .3) actWalk(e, tg[0], tg[1], i ? 7 : 4.5, dt); else { e.st.spd = 0; e.st.yaw = Math.atan2(-(v.x - e.st.x), -(v.z - e.st.z)); e.st.pose = poseFeed(1, 1); if (R() < dt * 3) { AU.splat(.6, 0); blood(v.x, .3, v.z, 3); } } }
      if (t > 6) once(3, () => bloodPool(v.x, v.z, .6));
    } else if (ty === 'brute') {
      if (t > .3 && t < 3.0) toE(CS.vic, 4.4);
      m.yaw = Math.atan2(-(v.x - m.x), -(v.z - m.z));
      if (t > 2.6 && t < 3.6) m.pose = poseReach(ease(seg(t, 2.6, 3.0)), .4);
      if (t >= 3.0 && t < 6.2) { // lifted by the throat
        const ch = CS.mon.ent._ch; once(1, () => { AU.growl(1.4, 0, .6); say(d.fem ? 'Kadın' : 'Adam', 'BIRAK BENİ!', 1.4, 'alert'); });
        m.pose = poseHoldUp(ease(seg(t, 3.0, 3.6))); if (ch) { const hp = ch.bonePos('RightHand'); v.x = hp.x; v.z = hp.z; v.y = Math.max(0, hp.y - 1.55); } v.spd = 0; v.pose = (ch2, s, R, F, U) => { for (const [s2, sg] of SIDES) { armTo(ch2, s2, vdir(F, R, U, .3, sg * .2, .9), null, .9); legTo(ch2, s2, vdir(F, R, U, Math.sin(T * 9 + sg) * .4, sg * .1, -1), null, .9); } };
      }
      if (t >= 6.2) { const k = ease(seg(t, 6.2, 6.5)); v.y = Math.max(0, (v.y || 0) * (1 - k)); v.pose = poseLieBack(1, 0); m.pose = poseThrow(1); once(2, () => { AU.boom(); shake(1); blood(v.x, .3, v.z, 26); bloodPool(v.x, v.z, 1); dust(v.x, .2, v.z, 12); }); }
      if (t >= 7.6) { m.pose = (ch, s, R, F, U) => legTo(ch, 'Right', vdir(F, R, U, .5, .1, -.4 - Math.max(0, Math.sin(t * 5)) * .5), null, 1); if (Math.sin(t * 5) > .97) once('s' + Math.floor(t), () => { AU.thud(1.2, 0); shake(.4); blood(v.x, .2, v.z, 10); }); }
    } else if (ty === 'helper') {
      m.pose = t < 4.6 ? poseCrouch(1) : t < 5.2 ? poseReach(1, .1) : poseFeed(1, 1);
      m.yaw = Math.atan2(-(v.x - m.x), -(v.z - m.z));
      if (t > .5) once(1, () => AU.play('hm', 1.1, 0, 1));
      if (t > 1.3) once(2, () => cline(d.fem ? 'Kadın' : 'Adam', 'Kim var orada? İyi misin?', 2, { rate: .9 }));
      if (t > 3.0) once(3, () => AU.play('hw', 1.2, 0, 1));
      if (t > .8 && t < 4.6) actWalk(CS.vic, m.x + CS.sd[0] * 1.1, m.z + CS.sd[1] * 1.1, 1.0, dt);
      if (t >= 4.6) { once(4, () => { AU.screech(1.4, 0); AU.play('help', 1.2, 0, 1.2); shake(.3); }); v.spd = 0; v.pose = poseLieBack(ease(seg(t, 4.8, 5.2)), t < 8 ? 1 : .2); if (t > 5.2) { m.x = v.x + sd[0] * .35; m.z = v.z + sd[1] * .35; m.yaw = Math.atan2(sd[0], sd[1]); } if (R() < dt * 3) { AU.splat(.6, 0); blood(v.x, .3, v.z, 3); } once(5, () => bloodPool(v.x, v.z, .6)); }
    } else if (ty === 'butcher') {
      if (t > .3 && t < 2.8) toE(CS.vic, 4.8);
      m.yaw = Math.atan2(-(v.x - m.x), -(v.z - m.z));
      if (t > 2.2 && t < 3.2) m.pose = poseSwing(ease(seg(t, 2.4, 3.0)));
      if (t >= 2.8) { v.spd = 0; if (t > 2.95) once(1, () => { const ch = CS.vic.ent._ch; if (ch) { const hp = ch.bonePos('Head'); ch.dismember('Head'); CS.hd = headProp(d.fem); CS.hd.m.position.copy(hp); CS.hd.fly = true; CS.hd.v.set(-sd[0] * 2 + rr(-1, 1), 3.4, -sd[1] * 2 + rr(-1, 1)); CS.hd.w.set(9, 0, 4); } AU.splat(1.5, 0); AU.play('splat', 1.3, 0, .55); }); v.pose = t < 3.6 ? null : poseLieFront(ease(seg(t, 3.4, 4.0))); }
      if (t > 4) once(2, () => { AU.roar(.7); bloodPool(v.x, v.z, .8); });
    }
    // the killer's sound now and then
    if (t > 4 && R() < dt * .7) AU.growl(Math.min(1.2, S0[0] * 1.4 + .2), S0[1]);
    if (t > CS.C.dur - 3.6) once(9, () => cline(nm(0, 'İç ses'), MEET[ty].who, 3.2, { pitch: .72, rate: .9, cls: 'whisper' }));
  },
  cam(o, t, d) {
    const v = CS.vic.st, m = CS.mon.st, mid = [(v.x + m.x) / 2, 1.1 + (v.y || 0) * .5, (v.z + m.z) / 2], E = CS.E, sd = CS.sd, V = CS.view;
    const close = [E[0] - sd[0] * 3.4 + (V.x - E[0]) * .25, 1.15, E[1] - sd[1] * 3.4 + (V.z - E[1]) * .25];
    const tc = { stalker: 3.2, crawler: 3.0, screamer: 2.2, brute: 2.9, helper: 4.4, butcher: 2.6 }[d.type] || 3;
    shotCam(o, [
      [0, tc, [V.x, 1.62, V.z], [V.x, 1.62, V.z], () => mid, null, 56, 48, .4],
      [tc, CS.C.dur - 3.6, close, [close[0] + sd[0] * .5, 1.05, close[1] + sd[1] * .5], () => [v.x, .7 + (v.y || 0), v.z], null, 42, 38, .3],
      [CS.C.dur - 3.6, CS.C.dur, [V.x, 1.62, V.z], [V.x, 1.6, V.z], () => [m.x, .9, m.z], null, 50, 44, .2],
    ], t);
  },
  end(d) {
    const v = CS.vic, m = CS.mon;
    if (v) { v.keep = 1; CORPSES.push({ ent: v.ent, rig: v.rig, x: v.st.x, z: v.st.z, zone: 'out', st: Object.assign({}, v.st, { y: 0, spd: 0, pose: d.type === 'crawler' || d.type === 'butcher' ? poseLieFront(1) : poseLieBack(1, 0) }) }); }
    if (CS.hd) { CS.hd.keep = 1; CS.hd.fly = false; CORPSES.push({ head: CS.hd.m, x: CS.hd.m.position.x, z: CS.hd.m.position.z, zone: 'out' }); CS.hd.m.position.y = .1; }
    if (CORPSES.length > 24) { const c = CORPSES.shift(); if (c.head) scene.remove(c.head); else if (c.ent._ch) { c.ent._ch.dispose(); CHARS.delete(c.ent); } }
    if (!isClient() && m) { const real = MONS.find(x => x.id === d.mid && x.alive); if (real) { collide(m.st.x, m.st.z, .5); real.x = CX; real.z = CZ; real.yaw = m.st.yaw; real.state = 'sniff'; real.t = 6; real.tx = real.x; real.tz = real.z; } }
    if (P.zone === 'out' && Math.hypot(P.x - d.vx, P.z - d.vz) < 2) { P.yaw = Math.atan2(-(m.st.x - P.x), -(m.st.z - P.z)); P.pitch = -.05; }
  }
};

/* ================= ANA FALLS: the hand from the fog ================= */
CINES.ana = {
  dur: 14.5, freeze: 1, music: 'boss',
  init(d) {
    for (const m of MONS) if (m.type === 'boss') m.hideCh = 1;
    const a = CS.ana = cAct(RIG.boss, d.x, d.z, d.yaw, { zone: 'out' }); a.st.sacs = [0, 0, 0]; a.st.blood = .9;
    buildGiantHand(); GIANT_HAND.visible = false; CS.B = { x: d.x, z: d.z, yaw: d.yaw };
    CS.fogD = .03; CS.fogC = [.55, .55, .55];
  },
  cues: [
    [.2, () => { AU.roar(1.2); shake(1.2); }],
    [1.4, () => { AU.thud(1.5, 0); shake(1); dust(CS.B.x, .3, CS.B.z, 30); }],
    [3.3, () => AU.growl(1.4, 0, .5)],
    [4.4, () => { AU.noise(4, .9, .1, 120, 40, .3, 'lowpass', 1.5, 2); shake(.8); }],
    [5.5, () => AU.roar(.6)],
    [7.4, () => { AU.screech(1.3, 0); }],
    [9.6, () => { const ch = CS.ana.ent._ch; if (ch) ch.dismember('Head'); CS.ahead = true; AU.splat(1.8, 0); AU.play('splat', 1.5, 0, .4); AU.roar(1.6); shake(1.6); for (let i = 0; i < 6; i++) blood(CS.B.x, 4.6, CS.B.z, 30); }],
    [10.4, () => { AU.thud(1.5, 0); AU.boom(); shake(1.2); dust(CS.B.x, .3, CS.B.z, 40); }],
    [12.2, () => { locBig('BÖLÜM 2 · EVLAT'); AU.whisper && AU.whisper(1); }, 1],
    [12.8, () => say('???', '...anne...', 2.4, 'creepy')],
  ],
  tick(d, t, dt) {
    const a = CS.ana.st, Hh = GIANT_HAND, ch = CS.ana.ent._ch;
    // Ana: drops to a knee, tries to stand, then is held by the head and falls headless
    a.spd = 0;
    if (t < 9.6) a.pose = poseKneel(ease(seg(t, .3, 1.4)), t > 3.2 ? ease(seg(t, 3.2, 4.6)) * (1 - seg(t, 7.4, 8)) : 0);
    else a.pose = combine(poseKneel(1, 0), (c, s, R, F, U) => { const k = ease(seg(t, 9.8, 10.6)); tiltRoot(c, 1.3 * k, 0); });
    // the hand: comes down out of the fog behind her, pinches her head between two fingers, pulls
    const head = ch ? ch.bonePos('Head') : new THREE.Vector3(d.x, 4, d.z);
    if (!CS.headP) CS.headP = head.clone(); if (t < 9.6) CS.headP.copy(head);
    const hp = CS.headP, back = at(CS.B, -9, 0, 40);
    if (t > 4.4) {
      Hh.visible = true; const k = ease(seg(t, 4.4, 7.2)), up = t > 8.8 ? ease(seg(t, 8.8, 9.6)) * 1.2 + (t > 10.6 ? ease(seg(t, 10.6, 14)) * 40 : 0) : 0;
      Hh.rotation.set(-.15, CS.B.yaw, 0);
      handPose(1 - seg(t, 6.6, 7.6), ease(seg(t, 7.0, 7.9)));
      // move the hand so the point between its two fingers lands exactly on her head
      const want = new THREE.Vector3(back[0] + (hp.x - back[0]) * k, back[1] + (hp.y + .25 - back[1]) * k + up, back[2] + (hp.z - back[2]) * k);
      const now = handPinchPoint(); Hh.position.add(want.sub(now)); Hh.updateMatrixWorld(true);
      if (t > 9.6) { const pp = handPinchPoint(); if (!CS.hprop) { CS.hprop = new THREE.Mesh(new THREE.SphereGeometry(.38, 12, 10), mutantMat(new THREE.MeshStandardMaterial({ color: 0x8a8070 }), 'boss', 1)); CS.hprop.scale.set(1, 1.2, 1.05); scene.add(CS.hprop); CS.props.push({ m: CS.hprop }); } CS.hprop.position.copy(pp); if (R() < dt * 30) part(pp.x, pp.y - .4, pp.z, rr(-.5, .5), rr(-2, 0), rr(-.5, .5), 1.2, [.3, .01, .01], 5, 9.8); }
    }
    CS.fogD = .03 + seg(t, 3.8, 5) * .02 - seg(t, 12, 14.5) * .02;
  },
  cam(o, t) {
    const B = CS.B, hp = CS.headP || new THREE.Vector3(B.x, 4, B.z);
    shotCam(o, [
      [0, 3.2, at(B, 9, -5, 1.2), at(B, 8.4, -4.6, 1.3), at(B, 0, 0, 4), at(B, 0, 0, 3.2), 50, 46, .8],
      [3.2, 5.0, at(B, 6.5, 3, 2.4), at(B, 6, 2.8, 2.5), at(B, 0, 0, 3.6), at(B, 0, 0, 4.0), 44, 42, .5],
      [5.0, 8.8, at(B, 17, -2.5, .8), at(B, 16, -2.2, .9), at(B, -3, 0, 9), at(B, -1, 0, 6.5), 60, 56, .4],
      [8.8, 10.6, at(B, 5.5, -2.8, 5.2), at(B, 5.2, -2.6, 5.4), () => [hp.x, hp.y + .3, hp.z], null, 40, 36, .6],
      [10.6, 14.5, at(B, 21, 4, 3), at(B, 22, 4.2, 3.2), at(B, -3, 0, 10), at(B, -6, 0, 26), 55, 50, .3],
    ], t);
  },
  end(d) {
    if (CS.hprop) scene.remove(CS.hprop); CS.hprop = null; CS.headP = null;
    const m = MONS.find(x => x.type === 'boss'); if (m) { m.decap = 1; m.hideCh = 0; }
    S.flags.evlat = 1;
    if (!isClient()) {
      setTimeout(() => bsay('Kuzey Tahliye (telsiz)', 'Yaratık düştü! Tekrar ediyorum, yaratık düştü! Helikopter iniyor, stadyuma gelin!', 5, 'radio'), 1500);
      setTimeout(() => bsay('Kuzey Tahliye (telsiz)', '...bekleyin. Sisin içinde... radarda çok büyük bir şey var. Ne olursa olsun, ACELE EDİN.', 5, 'radio'), 7500);
      btoast('+300₺ ödül · Haritada: STADYUM', 5);
    }
  }
};
// radio from the fog after Ana is gone
const EVLAT_RADIO = ['...anne... neredesin...', '...hepsi bana geliyor... annem gibi...', '...sesinizi duyuyorum... duvarların arkasında...', '...büyüyorum...', '...gelin... gelin bana...'];

// ---- 6_main.js
/* ================= HUD ================= */
let hudT = 0;
function updateSubs(dt) {
  if (!subCur && SUBQ.length) { subCur = SUBQ.shift(); subT = subCur.d; const el = $('sub'); el.className = 'on ' + (subCur.cls || ''); el.innerHTML = (subCur.who ? `<b>${subCur.who}</b>` : '') + `<span>${subCur.txt}</span>`; }
  if (subCur) { subT -= dt; if (subT <= 0) { subCur = null; $('sub').className = ''; } }
}
function hud(dt) {
  hudT -= dt; const B = $('blood');
  B.style.opacity = !P.alive && S.phase !== 'menu' ? 1 : clamp(Math.max(P.hurtT, 0) * .8 + (P.hp < 30 ? .35 + .15 * Math.sin(T * 4) : 0), 0, 1);
  if (P.maskOn) $('vig').classList.add('mask'); else $('vig').classList.remove('mask');
  if (hudT > 0) return; hudT = .1;
  const pr = $('prompt');
  if (PROMPT && !S.ui && canAct()) {
    pr.hidden = false; const l = PROMPT.label(); $('ptxt').textContent = (IS_TOUCH ? '' : '[E] ') + l;
    const h = PROMPT.hold || 0; $('pbar').style.display = h > 0 ? '' : 'none'; if (h > 0) $('pbar').firstChild.style.width = clamp(P.holdT / h, 0, 1) * 100 + '%';
  } else pr.hidden = true;
  if (S.phase === 'menu' || S.phase === 'ending') return;
  $('dayl').textContent = S.phase === 'scramble' || S.phase === 'intro' ? 'SON DAKİKA' : `GÜN ${S.day} · ${fmtClock(S.clock)}`;
  const lm = P.zone === 'out' ? LANDMARKS.find(l => dist2(P.x, P.z, l.x, l.z) < l.r * l.r && (l.id !== 'metro' || S.flags.market)) : null;
  $('loc').textContent = P.zone === 'bunker' ? 'Sığınak' : P.zone === 'market' ? 'Laboratuvar Pazarı' : P.zone === 'house' ? 'Ev' : isDino() && P.zone === 'out' ? (Math.hypot(P.x - CAMP.x, P.z - CAMP.z) < 30 ? 'Portal kampı' : Math.hypot(P.x - OLDCAMP.x, P.z - OLDCAMP.z) < 25 ? 'Ekip 0 kampı' : Math.hypot(P.x - REXNEST.x, P.z - REXNEST.z) < 45 ? 'Büyük yuva' : inWater(P.x, P.z) ? 'Nehir' : 'Kretase ormanı') : lm ? lm.name : (S.phase === 'menu' ? '' : 'Harabe şehir');
  $('hpB').style.width = clamp(P.hp, 0, 100) + '%'; $('stB').style.width = P.st + '%';
  const st = [];
  if (S.inv.mask) st.push(`<i class="${P.maskOn ? 'on' : ''}">Maske ${P.maskOn ? (P.filterT > 0 ? Math.ceil(P.filterT) + 's' : 'filtresiz') : 'kapalı'} · ${S.inv.filters} filtre</i>`);
  if (S.inv.flash) st.push(`<i class="${P.flOn ? 'on' : ''}">Fener %${Math.ceil(P.batt)}${S.inv.batt ? ' +' + S.inv.batt : ''}</i>`);
  if (isDino() && S.flags.ark) { const A = S.flags.ark, w = wInfo(), tf = Math.round(P.feel || 25); st.push(`<i>Sv ${A.lv} · XP ${Math.round(A.xp / xpNeed(A.lv) * 100)}%${A.sp || A.ep ? ' · <b>L</b>' : ''}</i>`, `<i class="${tf < 10 || tf > 38 ? 'bad' : tf < 16 ? 'warn' : ''}">Sıcaklık ${tf}°</i>`, `<i class="${w.w > w.c ? 'bad' : ''}">Yük ${w.w}/${w.c}</i>`); }
  if (P.zone === 'out' && !isDino()) st.push(`<i class="${P.rad > 50 ? 'bad' : P.radLvl > .3 ? 'warn' : ''}">Radyasyon ${Math.round(P.rad)}${P.radLvl > .3 ? ' ▲' : ''}</i>`);
  $('stat').innerHTML = st.join('');
  const W = WEAP[P.w];
  $('wname').textContent = BUILD.on ? 'İNŞA MODU' : W.name;
  $('ammo').textContent = BUILD.on ? '' : W.melee ? '' : `${S.inv.mag[P.w]} / ${S.inv.ammo[W.ammo]}`;
  $('res').textContent = isDino() ? `Yiyecek ${S.inv.food} · Su ${S.inv.water} · İlaç ${S.inv.med} · Odun ${S.inv.wood} · Taş ${S.inv.metal} · Lif ${S.inv.cloth} · Deri ${S.inv.hide || 0} · Kemik ${S.inv.bone || 0} · Ok ${S.inv.ammo.a || 0}` : `Yiyecek ${S.inv.food} · Su ${S.inv.water} · İlaç ${S.inv.med} · Odun ${S.inv.wood} · Metal ${S.inv.metal} · ${S.inv.cash}₺`;
  $('obj').textContent = objective();
  $('team').innerHTML = [...RP.values()].map(r => `<div class="${r.alive ? '' : 'dead'}"><span style="color:var(--haz)">${escH(r.name)}${r.talk ? ' ◉' : ''}</span><i><b style="width:${clamp(r.hp, 0, 100)}%"></b></i>${r.zone !== P.zone ? `<em>${r.zone === 'bunker' ? 'sığınakta' : r.zone === 'market' ? 'pazarda' : r.zone === 'house' ? 'evde' : 'dışarıda'}</em>` : ''}</div>`).join('') + ALLY.filter(Boolean).map(a => `<div class="${a.alive ? '' : 'dead'}"><span>${a.name}</span>${S.phase === 'scramble' ? `<em>${a.inside ? 'sığınakta' : a.alive ? 'evde' : ''}</em>` : a.alive ? `<i><b style="width:${a.hp / a.maxhp * 100}%"></b></i>${a.mode === 'hold' ? '<em>bekliyor</em>' : a.mode === 'loot' ? '<em>' + (a.lt ? 'arıyor' : 'topluyor') + '</em>' : ''}` : '<em>öldü</em>'}</div>`).join('');
  const nl = clamp(Math.max(P.noise, MIC.lvl * 140) / 40, 0, 1);
  $('noiseM').firstChild.style.width = nl * 100 + '%'; $('noiseM').className = nl > .6 ? 'hi' : nl > .25 ? 'mid' : '';
  $('noiseL').textContent = nl > .6 ? 'ÇOK GÜRÜLTÜLÜ' : nl > .25 ? 'DUYULUYOR' : nl > .03 ? 'SESSİZ' : 'SESSİZ';
  $('micL').textContent = VC.enabled ? (MIC.talk ? '● KONUŞUYORSUN' : 'MİKROFON AÇIK') : '';
  $('build').hidden = !BUILD.on;
  $('gear').hidden = !!S.ui || S.phase === 'menu' || S.phase === 'ending';
  if (BUILD.on) { const b = BT[BUILD.type]; $('build').innerHTML = `<b>${b.n}</b> · ${costTxt(b.cost)} <span class="${afford(b.cost) ? '' : 'bad'}">(${RES_N.wood} ${S.inv.wood} · ${RES_N.metal} ${S.inv.metal})${btLocked(b) ? ' · 🔒 engram gerekli' : ''}</span><br><small>${IS_TOUCH ? 'ATEŞ: yerleştir · SİLAH: parça · R: döndür' : 'Tık: yerleştir · Z/X: parça · R: döndür · B: çık'}</small>`; }
  $('cross').className = PROMPT ? 'use' : '';
}

/* ================= INPUT ================= */
const locked = () => document.pointerLockElement === cvs;
function gameActive() { return S && S.phase !== 'menu' && S.phase !== 'ending' && !S.ui; }
addEventListener('keydown', e => {
  if (!S) return; AU.init();
  const c = e.code;
  if (CHAT.open) { if (c === 'Enter') { e.preventDefault(); chatSend(); } else if (c === 'Escape') chatClose(); return; }
  if ((c === 'Enter' || c === 'NumpadEnter') && NET.on && NET.code && !CS.on && S.phase !== 'intro') { e.preventDefault(); chatOpen(); return; }
  if (c === 'Escape') { if (S.ui === 'map') toggleMap(); else if (S.ui) { if (!$('panel').querySelector('.end')) closePanel(); } else pauseMenu(); return; }
  if (c === 'KeyM') { toggleMap(); return; }
  if (c === 'KeyK') { if (S.ui === 'panel' && $('panel').classList.contains('craftp')) closePanel(); else if (!S.ui) craftPanel(); return; }
  if (c === 'KeyI' || c === 'Tab') { e.preventDefault(); if (S.ui === 'panel' && $('panel').classList.contains('invp')) closePanel(); else if (!S.ui) invPanel(); return; }
  if (!gameActive()) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(c)) e.preventDefault();
  INP.k[c] = true;
  if (CS.on) { if (c === 'Space' || c === 'Enter' || c === 'Escape') cineSkip(); return; }
  if (S.phase === 'intro' && (c === 'Space' || c === 'Enter')) { skipIntro(); return; }
  if (e.repeat) return;
  switch (c) {
    case 'Space': INP.jump = true; break;
    case 'KeyE': if (P.car) { exitCar(); P.holdId = 'carint'; P.holdDone = true; } INP.use = true; break;
    case 'KeyF': toggleFlash(); break;
    case 'KeyR': if (BUILD.on) BUILD.rot ^= 1; else reload(); break;
    case 'Digit1': selectWeapon('melee'); break; case 'Digit2': selectWeapon('pistol'); break; case 'Digit3': selectWeapon('shotgun'); break; case 'Digit4': selectWeapon('rifle'); break;
    case 'KeyH': useMed(); break; case 'KeyG': toggleMask(); break; case 'KeyB': toggleBuild(); break;
    case 'KeyQ': teamCmd(); break; case 'KeyV': shout(); break;
    case 'KeyT': if (SET.micMode === 'ptt') { if (!VC.enabled) toggleMic(true); VC.ptt = true; } else toggleMic(); break;
    case 'KeyC': INP.crouch = !INP.crouch; break; case 'ControlLeft': INP.crouch = true; break;
    case 'KeyZ': if (BUILD.on) BUILD.type = btNext(-1); break; case 'KeyX': if (!BUILD.on) { aimToggle(); break; } if (BUILD.on) BUILD.type = btNext(1); else throwFlare(); break;
    case 'KeyN': toggleNV(); break; case 'KeyY': radioPTT(true); break;
    case 'KeyJ': if (P.traitor) traitorPanel(); break; case 'KeyL': if (isDino()) { if (S.ui === 'panel') closePanel(); else arkPanel(); } break; case 'KeyO': if (isDino()) tamesPanel(); break; case 'KeyP': photoToggle(!PHOTO.on); break;
  }
});
addEventListener('keyup', e => { INP.k[e.code] = false; if (e.code === 'KeyT' && SET.micMode === 'ptt') { VC.ptt = false; } if (e.code === 'KeyY') radioPTT(false); if (e.code === 'KeyE') INP.use = false; if (e.code === 'ControlLeft') INP.crouch = false; });
addEventListener('blur', () => { INP.k = {}; INP.fire = false; INP.use = false; });
document.addEventListener('pointerlockchange', () => { if (!locked() && !IS_TOUCH && gameActive()) setTimeout(() => { if (!locked() && gameActive()) pauseMenu(); }, 80); });
$('chatf').addEventListener('submit', e => { e.preventDefault(); chatSend(); });
$('chatin').addEventListener('blur', () => { if (CHAT.open && IS_TOUCH) setTimeout(() => { if (document.activeElement !== $('chatin')) chatClose(); }, 150); });
$('cskip').addEventListener('click', e => { e.stopPropagation(); cineSkip(); });
$('gear').addEventListener('click', e => { e.stopPropagation(); AU.init(); if (S && S.ui) closePanel(); else pauseMenu(); });
function wantLock() { if (IS_TOUCH || locked()) return; try { const p = cvs.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
addEventListener('mousedown', e => {
  if (e.target !== cvs || IS_TOUCH) return; AU.init();
  if (!gameActive()) return;
  if (S.phase === 'intro' || CS.on) return;
  if (e.button === 2) { INP.lookDrag = true; return; }
  if (!locked()) { wantLock(); if (!INP.lockTried) { INP.lockTried = 1; return; } }
  if (e.button === 0) { INP.fire = true; INP.firePressed = true; }
});
addEventListener('mouseup', e => { if (e.button === 0) INP.fire = false; if (e.button === 2) INP.lookDrag = false; });
addEventListener('contextmenu', e => { if (e.target === cvs) e.preventDefault(); });
addEventListener('mousemove', e => { if (IS_TOUCH) return; if (locked() || INP.lookDrag) { INP.mx += e.movementX || 0; INP.my += e.movementY || 0; } });
addEventListener('wheel', e => { if (gameActive() && !P.car) { if (BUILD.on) BUILD.type = btNext(e.deltaY > 0 ? 1 : -1); else cycleWeapon(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
// touch
const TCH = { joy: null, look: null, jx0: 0, jy0: 0, lx: 0, ly: 0 };
function touchSetup() {
  const tz = $('touch');
  tz.addEventListener('touchstart', e => {
    AU.init();
    for (const t of e.changedTouches) {
      const btn = t.target.closest('[data-k]');
      if (btn) { e.preventDefault(); tbtn(btn.dataset.k, true, btn); btn.classList.add('dn'); btn._id = t.identifier; continue; }
      if (S.phase === 'intro') { skipIntro(); continue; }
      if (t.clientX < innerWidth * .42 && TCH.joy == null) { TCH.joy = t.identifier; TCH.jx0 = t.clientX; TCH.jy0 = t.clientY; const s = $('stick'); s.style.left = t.clientX + 'px'; s.style.top = t.clientY + 'px'; s.classList.add('on'); }
      else if (TCH.look == null) { TCH.look = t.identifier; TCH.lx = t.clientX; TCH.ly = t.clientY; }
    }
  }, { passive: false });
  tz.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === TCH.joy) { const dx = t.clientX - TCH.jx0, dy = t.clientY - TCH.jy0, l = Math.hypot(dx, dy), m = 55; const k = l > m ? m / l : 1; INP.jx = dx * k / m; INP.jy = -dy * k / m; $('knob').style.transform = `translate(${dx * k}px,${dy * k}px)`; INP.sprint = l > m * 1.6 || INP.tSprint; }
      else if (t.identifier === TCH.look) { INP.mx += (t.clientX - TCH.lx) * 1.7; INP.my += (t.clientY - TCH.ly) * 1.7; TCH.lx = t.clientX; TCH.ly = t.clientY; }
    }
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === TCH.joy) { TCH.joy = null; INP.jx = INP.jy = 0; $('knob').style.transform = ''; $('stick').classList.remove('on'); INP.sprint = INP.tSprint; }
      if (t.identifier === TCH.look) TCH.look = null;
      for (const b of tz.querySelectorAll('.dn')) if (b._id === t.identifier) { b.classList.remove('dn'); tbtn(b.dataset.k, false, b); }
    }
  };
  tz.addEventListener('touchend', end); tz.addEventListener('touchcancel', end);
}
function tbtn(k, down, el) {
  if (!S) return;
  if (k === 'fire') { INP.fire = down; if (down) INP.firePressed = true; return; }
  if (k === 'use') { if (down && P.car) { exitCar(); P.holdId = 'carint'; P.holdDone = true; } INP.use = down; return; }
  if (k === 'mic' && SET.micMode === 'ptt') { if (down && !VC.enabled) toggleMic(true); VC.ptt = down; el.classList.toggle('act', down); return; }
  if (!down) return;
  if (k === 'pause') { pauseMenu(); return; } if (k === 'inv') { invPanel(); return; } if (k === 'flare') { throwFlare(); return; } if (k === 'nv') { toggleNV(); return; } if (k === 'radio') { radioPTT(!RADIO.on); return; } if (k === 'craft') { craftPanel(); return; } if (k === 'chat') { chatOpen(); return; } if (k === 'lock') { aimToggle(); return; } if (k === 'mic') { toggleMic(); return; } if (k === 'map') { toggleMap(); return; }
  if (!gameActive()) return;
  ({
    sprint: () => { INP.tSprint = !INP.tSprint; INP.sprint = INP.tSprint; el.classList.toggle('act', INP.tSprint); },
    crouch: () => { INP.crouch = !INP.crouch; el.classList.toggle('act', INP.crouch); },
    flash: toggleFlash, reload: () => BUILD.on ? BUILD.rot ^= 1 : reload(), weap: () => BUILD.on ? BUILD.type = btNext(1) : cycleWeapon(1),
    build: toggleBuild, shout, chat: chatOpen, mic: () => toggleMic(), jump: () => { INP.jump = true; }, heal: useMed, mask: toggleMask, team: teamCmd
  })[k]?.();
}

/* ================= MENU ================= */
function refreshMenu() {
  $('qv').textContent = Q().name; $('tv').textContent = SET.team + ' kişi'; $('vv').textContent = SET.voice ? 'Açık' : 'Kapalı'; $('mv').textContent = VC.enabled ? 'Açık' : 'Kapalı'; $('sv').textContent = '';
  let has = false; try { has = !!localStorage.getItem('sn_save'); } catch (e) { }
  $('mcont').hidden = !has && !CKPT;
  const n = Object.keys(FOUND).length; $('ends').textContent = n ? `Bulunan sonlar: ${n}/${Object.keys(ENDINGS).length} · ${Object.keys(FOUND).map(k => ENDINGS[k].t).join(' · ')}` : '10 farklı son seni bekliyor.';
}
function toMenu() {
  S.phase = 'menu'; S.ui = null; stopEngine(); RP.clear(); if (P.car) P.car = null; AU.ambience('menu'); AU.chase(false); AU.hush(); if (staticLoop) { staticLoop.stop(); staticLoop = null; }
  MONS = []; BUILD.on = false; P.zone = 'out'; P.car = null;
  $('hud').hidden = true; $('touch').hidden = true; $('menu').hidden = false; $('count').hidden = true; setLetterbox(false); refreshMenu();
  try { document.exitPointerLock(); } catch (e) { }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return; AU.init(); AU.ui();
  const m = b.dataset.m;
  if (m === 'new') { $('panel').dataset.lobby = '0'; newGamePanel(false); }
  if (m === 'rec') recordsPanel();
  else if (m === 'cont') ACT.load();
  else if (m === 'q') { applyPreset(PRESET_ORDER[(PRESET_ORDER.indexOf(SET.q) + 1) % PRESET_ORDER.length]); }
  else if (m === 'set') { settingsPanel('menu'); return; }
  else if (m === 't') { SET.team = SET.team >= 6 ? 2 : SET.team + 1; }
  else if (m === 'v') { SET.voice = !SET.voice; }
  else if (m === 'mic') { toggleMic(); return; }
  else if (m === 'mp') { mpPanel(); return; }
  else if (m === 's') { SET.sens = SET.sens >= 2 ? .5 : Math.round((SET.sens + .25) * 100) / 100; }
  else if (m === 'help') { $('mhelp').hidden = !$('mhelp').hidden; }
  saveSet(); refreshMenu();
});

/* ================= LOOP ================= */
let last = 0; const FPS = { n: 0, t: 0, v: 0 };
function update(dt) {
  updateSubs(dt);
  AU.music(S.phase === 'menu' ? 'menu' : S.phase === 'scramble' ? 'scramble' : S.phase === 'intro' || S.phase === 'blast' || S.phase === 'dead' ? null : S.phase === 'ending' ? 'safe' : S.phase === 'siege' ? 'boss' : P.zone !== 'out' ? (P.zone === 'house' ? null : 'safe') : BOSS && BOSS.alive && Math.hypot(BOSS.x - P.x, BOSS.z - P.z) < 90 ? 'boss' : chaseOn ? 'chase' : dayK() < .45 ? 'amb' : 'explore');
  AU.musicTick(Math.min(.1, dt));
  AU.heliTick(HELI && !(HELI.up > 200) && S.phase !== 'menu' ? Math.pow(clamp(1 - Math.hypot(P.x - 10, P.z + 165) / 260, 0, 1), 1.4) * (P.zone === 'out' ? .95 : .06) : 0);
  if (S.phase === 'menu') { T += dt; return; }
  // a menu pauses a single-player game; in multiplayer the world keeps running (the host simulates for everyone)
  if (S.ui && !isMP()) return;
  const uiOpen = !!S.ui;
  // photo mode: a single-player game freezes, multiplayer keeps running underneath
  if (PHOTO.on) { photoTick(dt); INP.mx = INP.my = 0; if (!isMP()) return; }
  // slow motion (death camera)
  if (S.slowmo > 0) { S.slowmo -= dt; dt *= .35; }
  T += dt;
  cineTick(dt);
  if (!PHOTO.on && !uiOpen && !CS.on) { look(); aimAssist(dt); }
  if (S.phase === 'intro') { if (!CS.on) updateIntro(dt); }
  else if (S.phase === 'scramble') updateScramble(dt);
  else if (S.phase === 'blast') updateBlast(dt);
  else if (S.phase === 'siege') updateSiege(dt);
  else if (S.phase === 'dead') { S.deadT2 = (S.deadT2 || 0) + dt; if (S.deadT2 > 3.2) { S.deadT2 = 0; ending('olum'); } }
  if (CS.on) { P.vx = P.vz = 0; PROMPT = null; }
  else if (P.alive && !uiOpen && (S.phase === 'scramble' || S.phase === 'day' || S.phase === 'siege' || S.phase === 'blast')) { updatePlayer(dt); updateWeapon(dt); updateInteract(dt); updateBuild(); }
  else if (uiOpen) { P.vx = P.vz = 0; PROMPT = null; }
  interpRP(dt);
  updateFeatures(dt);
  updateZombiePlayer(dt); updateHide(dt); updateSanity(dt); updateCold(dt); updateFires(dt); turretTick(dt);
  if (!isClient()) { butcherHost(dt); trackHunt(dt); updateDogHost(dt); aiTraitorTick(); if (!DOG && S.phase === 'day') dogSpawnHost(); }
  butcherSounds(dt);
  S.achT = (S.achT || 0) - dt; if (S.achT <= 0) { S.achT = 2; achTick(); }
  updateAllies(dt); updateMonsters(dt); if (!CS.on) { if (isDino()) dinoDirector(dt); else { director(dt); bossCheck(); } } meetCheck(dt); dinoTick(dt); arkTick(dt); updateSurvival(dt); updateMic(dt); updateParts(dt); updateDrops(); updateChase(dt);
  netHost(dt); netClient(dt); RTC.tick(dt);
  P.noise = Math.max(0, P.noise - dt * 14); P.shake = Math.max(0, P.shake - dt * 2.2);
  if (P.zone !== loop.zone) { loop.zone = P.zone; AU.ambience(P.zone); }
}
function loop(t) {
  requestAnimationFrame(loop);
  // frame limit: fewer frames = less heat. Menus and panels run slow; the heat guard caps play at 30.
  const idle = S && (S.phase === 'menu' || S.ui);
  let cap = SET.cap || 0; if (SET.cool) cap = cap ? Math.min(cap, 30) : 30; if (idle && (SET.cool || cap)) cap = 20;
  if (cap) { const iv = 1000 / cap; if (loop.lt && t - loop.lt < iv - 2) return; loop.lt = loop.lt && t - loop.lt < iv * 2 ? loop.lt + iv : t; }
  const now = t / 1000; DT = Math.min(.05, Math.max(.001, now - last || .016)); last = now;
  FPS.n++; if (now - FPS.t > 1) { FPS.v = Math.round(FPS.n / (now - FPS.t)); FPS.n = 0; FPS.t = now; heatGuard(FPS.v, cap, idle); const e = $('fps'); if (e) { e.hidden = !SET.fps; e.textContent = FPS.v + ' FPS'; } }
  const fail = (w, e) => { console.error(e); const k = w + e.message; if (loop.err !== k) { loop.err = k; toast('Hata (' + w + '): ' + e.message + ' · ' + String(e.stack || '').split('\n')[1]?.trim().slice(0, 60), 10); } };
  try { update(DT); } catch (e) { fail('güncelleme', e); }
  try { render(); } catch (e) { fail('çizim', e); }
  try { hud(DT); drawTags(); drawLock(); } catch (e) { fail('arayüz', e); }
}
// heat guard: if the phone can't keep the frame rate, lower the resolution step by step; raise it back slowly
function heatGuard(fps, cap, idle) {
  if (!SET.cool || idle || !S || S.phase === 'menu') { ADAPT.lo = ADAPT.hi = 0; return; }
  const target = (cap || 60) * .85;
  if (fps < target) { ADAPT.hi = 0; if (++ADAPT.lo >= 3 && ADAPT.k > .55) { ADAPT.k = Math.max(.55, ADAPT.k - .1); ADAPT.lo = 0; } }
  else { ADAPT.lo = 0; if (++ADAPT.hi >= 10 && ADAPT.k < 1) { ADAPT.k = Math.min(1, ADAPT.k + .05); ADAPT.hi = 0; } }
}
async function boot() {
  const ld = $('loading');
  try { initMaterials(); initRender(); } catch (e) { console.error(e); ld.innerHTML = '<p>Bu cihazda 3D grafik (WebGL2) başlatılamadı.</p>'; return; }
  ld.textContent = 'DÜNYA KURULUYOR'; fillIcons();
  await new Promise(r => setTimeout(r, 30));
  buildAll();
  for (const t of TREES) t.col = colAdd(t.x - .3, t.z - .3, t.x + .3, t.z + .3, 5);
  buildSceneStatics();
  try { await loadModels(p => { ld.textContent = 'KARAKTERLER YÜKLENİYOR %' + Math.round(p * 100); }); } catch (e) { console.error(e); ld.innerHTML = '<p>Karakter modelleri yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.</p>'; return; }
  buildRigs(); // again, now that the human model is loaded
  S = newState(); S.phase = 'menu'; resetPlayer(); P.zone = 'out';
  initAsh(); touchSetup(); if (IS_TOUCH) document.body.classList.add('touch'); document.body.classList.toggle('aimbtn', SET.aim === 'manual');
  setupPost(); if (AU.master) AU.master.gain.value = SET.vol;
  // warm up shaders for characters so the first mutant does not stutter
  try { const w = [new Char(RIG.stalker), new Char(RIG.crawler), new Char(RIG.friends[0])]; w.forEach((c, i) => c.update(.016, { x: 0, z: -900 - i * 3, yaw: 0, spd: 0 })); renderer.compile(scene, camera); w.forEach(c => c.dispose()); } catch (e) { }
  ld.hidden = true; $('menu').hidden = false; $('fade').style.opacity = 0; refreshMenu();
  requestAnimationFrame(loop);
}
(function grain() {
  const c = $('grain'); if (!c) return; const g = c.getContext('2d'), id = g.createImageData(c.width, c.height);
  setInterval(() => { if (!Q().grit || composer) { c.style.display = composer ? 'none' : ''; return; } for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; } g.putImageData(id, 0, 0); }, 80);
})();


// ---- 6_render.js
/* ================= RENDERER / SCENE ================= */
let renderer, scene, camera, composer, rpWorld, rpVM, bloomPass, gradePass, hemi, sun, flashL, muzzleL, PTL = [], cvs;
const G = {};
let CW = 0, CH = 0, curQ = '';
const GRADE = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uGrain: { value: .05 }, uVig: { value: .55 }, uCA: { value: .006 }, uSat: { value: .86 }, uFlash: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uT, uGrain, uVig, uCA, uSat, uFlash; varying vec2 vUv;
    void main(){ vec2 d = vUv - .5; float r = dot(d, d); vec2 o = d * uCA * r * 4.0;
      vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, uSat);
      c *= 1.0 - uVig * smoothstep(.08, .55, r * 1.6);
      float n = fract(sin(dot(vUv * vec2(1234.5, 678.9) + uT, vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - .5) * uGrain * (.25 + l);
      c = mix(c, vec3(2.5), uFlash);
      gl_FragColor = vec4(max(c, 0.0), 1.0); }`
};
function initRender() {
  cvs = $('cv');
  renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.autoClear = false;
  scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x777777, .02); scene.background = new THREE.Color(0x777777);
  camera = new THREE.PerspectiveCamera(72, 1, .05, 450); camera.rotation.order = 'YXZ';
  hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -38; sc.right = 38; sc.top = 38; sc.bottom = -38; sc.near = 1; sc.far = 220; sun.shadow.bias = -.0005; sun.shadow.normalBias = .04;
  scene.add(sun, sun.target);
  flashL = new THREE.SpotLight(0xfff0d8, 0, 48, .5, .6, 1.4); flashL.shadow.mapSize.set(1024, 1024); flashL.shadow.bias = -.0025; flashL.shadow.normalBias = .06; flashL.shadow.camera.near = .2; scene.add(flashL, flashL.target);
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffaa66, 0, 18, 2); scene.add(l); PTL.push(l); }
  muzzleL = new THREE.PointLight(0xffb070, 0, 14, 2); scene.add(muzzleL);
  for (const k of ['house', 'town', 'bunker', 'market']) { G[k] = new THREE.Group(); scene.add(G[k]); }
  initParticles(); initDecals();
  buildViewmodel(); buildGuns();
}
function setupPost() {
  const q = Q(); curQ = gfxSig();
  if (composer) { composer.dispose && composer.dispose(); composer = null; }
  renderer.shadowMap.enabled = q.shadow > 0; sun.castShadow = q.shadow > 0; flashL.castShadow = q.shadow > 1;
  sun.shadow.mapSize.set(q.shadow > 1 ? 2048 : 1024, q.shadow > 1 ? 2048 : 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  if (!q.post) return;
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: q.msaa });
  composer = new EffectComposer(renderer, rt);
  rpWorld = new RenderPass(scene, camera); composer.addPass(rpWorld);
  if (q.ao) { try { const ao = new GTAOPass(scene, camera, 16, 16); ao.output = GTAOPass.OUTPUT.Default; ao.blendIntensity = .9; ao.updateGtaoMaterial({ radius: .45, distanceExponent: 1.6, thickness: 1, scale: 1, samples: 12 }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 }); composer.addPass(ao); } catch (e) { } }
  rpVM = new RenderPass(vmScene, vmCam); rpVM.clear = false; rpVM.clearDepth = true; composer.addPass(rpVM);
  if (q.bloom) { bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), .5, .55, .92); composer.addPass(bloomPass); } else bloomPass = null;
  gradePass = new ShaderPass(GRADE); composer.addPass(gradePass);
  composer.addPass(new OutputPass());
  CW = 0;
}
function refreshMaterials() { const seen = new Set(); const f = o => { const m = o.material; if (!m) return; for (const x of Array.isArray(m) ? m : [m]) if (!seen.has(x)) { seen.add(x); x.needsUpdate = true; } }; scene.traverse(f); vmScene.traverse(f); }
function resize() {
  if (curQ !== gfxSig()) { setupPost(); refreshMaterials(); }
  const q = Q(), dpr = Math.round(Math.min(devicePixelRatio || 1, q.dpr) * q.scale * (SET.cool ? ADAPT.k : 1) * 20) / 20;
  const w = innerWidth, h = innerHeight;
  if (w !== CW || h !== CH || dpr !== resize.dpr) {
    CW = w; CH = h; resize.dpr = dpr;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); vmCam.aspect = w / h; vmCam.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); }
    PMAT_A.uniforms.uScale.value = PMAT_B.uniforms.uScale.value = h * dpr / (2 * Math.tan(camera.fov * Math.PI / 360)) * .01;
  }
}

/* ---------- static scene ---------- */
const DOORS = {};
function mkDoorMesh() {
  const g = mkf(g => { box(g, null, .65, 1.15, 0, 1.3, 2.3, .12, C('#4d575c')); for (let y = .3; y < 2.2; y += .4) box(g, null, .65, y, .065, 1.25, .1, .02, C('#d8b23a'), .2); box(g, null, 1.1, 1.1, .08, .1, .25, .06, C('#222')); M4.trs(TM, .65, 1.2, .09, Math.PI / 2, 0, 0, 1); cyl(g, TM, 0, 0, 0, .16, .16, .04, 14, C('#8a1d1d')); });
  const m = new THREE.Mesh(g, MATS.metal); m.castShadow = m.receiveShadow = true; const p = new THREE.Group(); p.add(m); return p;
}
function buildSceneStatics() {
  const add = (grp, geo, mat, shadow) => { const m = new THREE.Mesh(geo, mat || MATS.world); m.castShadow = shadow !== false; m.receiveShadow = true; grp.add(m); return m; };
  add(G.house, BATCH.house); add(G.bunker, BATCH.bunker); add(G.market, BATCH.market);
  add(G.town, BATCH.town.always, MATS.world, false); for (const c of BATCH.town.chunks) add(G.town, c);
  // doors (animated)
  DOORS.house = mkDoorMesh(); DOORS.house.position.set(-.65, 0, -5.92); G.house.add(DOORS.house);
  DOORS.out = mkDoorMesh(); DOORS.out.position.set(-.65, 0, -5.92); G.town.add(DOORS.out);
  DOORS.bunker = mkDoorMesh(); DOORS.bunker.position.set(494.15, 0, .65); DOORS.bunker.rotation.y = Math.PI / 2; DOORS.bunker.userData.base = Math.PI / 2; G.bunker.add(DOORS.bunker);
  for (const d of Object.values(DOORS)) { d.userData.base = d.userData.base || 0; d.userData.open = 0; d.userData.t = 0; }
  // house pickups (bigger + glowing so they are easy to spot)
  for (const p of PROPS) { const mat = worldMat({ rough: .5, det: .3, glow: true }); const m = new THREE.Mesh(MESH[ITEMS[p.k].mesh], mat); m.position.set(p.x, p.y, p.z); m.rotation.y = p.rot; m.scale.setScalar(1.45); m.castShadow = true; G.house.add(m); p.mesh = m; }
  for (const c of HOUSE_CH) { c.mesh = add(G.house, MESH[c.kind], worldMat({ rough: .6, det: .5, glow: true })); c.mesh.position.set(c.x, 0, c.z); c.mesh.rotation.y = c.rot; }
  // town props
  for (const t of TREES) { t.mesh = add(G.town, MESH.trees[t.v]); t.mesh.position.set(t.x, 0, t.z); t.mesh.rotation.y = t.x * 3; t.stump = add(G.town, MESH.stump); t.stump.position.set(t.x, 0, t.z); t.stump.visible = false; }
  for (const s of SCRAPS) { s.mesh = add(G.town, MESH.scrap[s.v], MATS.metal); s.mesh.position.set(s.x, 0, s.z); s.mesh.rotation.y = s.z; }
  MATS.looted = worldMat({ det: .6 }); MATS.looted.color.setRGB(.42, .42, .42);
  for (const L of LOOTS) {
    if (L.kind === 'trunk') continue;
    const geo = L.kind === 'note' ? MESH.note : MESH[L.kind === 'shelf' ? 'crate' : L.kind];
    const mat = worldMat({ rough: .6, det: .5, glow: true });
    L.mesh = add(G.town, geo, mat); L.mesh.position.set(L.x, L.kind === 'note' ? .02 : 0, L.z); L.mesh.rotation.y = L.rot != null ? L.rot : L.x; if (L.kind === 'note') L.mesh.scale.setScalar(1.6);
  }
  for (const f of FIRES) if (f.mesh) { const m = add(G.town, MESH.barrelFire); m.position.set(f.x, 0, f.z); }
  // market note
  const n3 = add(G.market, MESH.note, worldMat({ glow: true })); n3.position.set(-517.5, .81, 9); n3.scale.setScalar(1.6); DOORS.note3 = n3;
  // cars & helicopter geometry
  buildCarGeos();
  HELIM = new THREE.Group(); const hb = add(HELIM, CARG.heli, MATS.metal); HELIM.rotor = add(HELIM, CARG.rotor, MATS.metal); HELIM.rotor.position.y = 4.1; HELIM.visible = false; G.town.add(HELIM);
}
function openDoor(k) { const d = DOORS[k]; if (!d) return; d.userData.open = 1; d.userData.t = 2.2; AU.door(); }
function updateDoors(dt) { for (const d of Object.values(DOORS)) { if (!d.userData || d.userData.t == null) continue; d.userData.t -= dt; if (d.userData.t <= 0) d.userData.open = 0; const cur = d.rotation.y - d.userData.base, tgt = d.userData.open ? -1.45 : 0; d.rotation.y = d.userData.base + lerp(cur, tgt, Math.min(1, dt * 5)); } }

/* ---------- vehicles ---------- */
const CARG = {}; let HELIM = null;
function buildCarGeos() {
  CARG.pickup = mkf(g => {
    const b = C('#8a3a2a');
    box(g, null, 0, .75, 0, 1.9, .6, 4.6, b); box(g, null, 0, 1.35, .3, 1.8, .7, 1.6, b);
    box(g, null, 0, 1.4, -.5, 1.7, .55, .04, C('#16191c')); box(g, null, 0, 1.4, 1.1, 1.7, .5, .04, C('#16191c'));
    for (const s of [-1, 1]) box(g, null, s * .9, 1.4, .3, .04, .5, 1.4, C('#16191c'));
    box(g, null, 0, .9, 1.9, 1.9, .3, 1.4, shade(b, .8));
    for (const s of [-1, 1]) box(g, null, s * .7, .82, -2.31, .35, .15, .02, C('#fff6d0'), 3);
    for (const s of [-1, 1]) box(g, null, s * .75, .85, 2.31, .25, .12, .02, C('#ff2020'), 1.5);
    box(g, null, 0, .55, -2.32, 1.95, .2, .1, C('#999'));
    for (const [dx, dz] of [[-.95, -1.4], [.95, -1.4], [-.95, 1.4], [.95, 1.4]]) { M4.trs(TM, dx, .4, dz, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -.14, 0, .4, .4, .28, 14, C('#151515')); cyl(g, TM, 0, -.15, 0, .22, .22, .3, 10, C('#6a6a6a')); }
  });
  CARG.armored = mkf(g => {
    const b = C('#3e4a32');
    box(g, null, 0, 1, 0, 2.3, 1.1, 5.2, b); box(g, null, 0, 1.9, .4, 2.1, .9, 2.8, b);
    for (let i = 0; i < 6; i++) box(g, null, 0, .9, -2.2 + i * .9, 2.36, .2, .7, shade(b, .8));
    box(g, null, 0, 1.95, -1, 1.6, .18, .04, C('#0a0a0a')); for (const s of [-1, 1]) box(g, null, s * 1.06, 1.95, .2, .04, .16, 1.2, C('#0a0a0a'));
    for (const s of [-1, 1]) box(g, null, s * .8, 1, -2.62, .3, .15, .02, C('#fff6d0'), 3);
    box(g, null, 0, .55, -2.7, 2.3, .4, .3, C('#2a2a2a'));
    cyl(g, null, 0, 2.35, .6, .4, .35, .3, 12, shade(b, .9)); box(g, null, 0, 2.5, -.1, .1, .1, 1.2, C('#1a1a1a'));
    for (const [dx, dz] of [[-1.1, -1.7], [1.1, -1.7], [-1.1, 0], [1.1, 0], [-1.1, 1.7], [1.1, 1.7]]) { M4.trs(TM, dx, .5, dz, 0, 0, Math.PI / 2, 1); cyl(g, TM, 0, -.17, 0, .5, .5, .34, 14, C('#141414')); }
  });
  const interior = (b, armored) => mkf(g => {
    const k = armored ? 1.25 : 1, y = armored ? .45 : 0;
    box(g, null, 0, .95 + y, -1.75 * k, 1.9 * k, .35, 1.5, b);
    box(g, null, 0, 1.08 + y, -.62 * k, 1.75 * k, .22, .35, C('#1c1c1e'));
    box(g, null, -.2, 1.2 + y, -.6 * k, .5, .03, .2, C('#3a3a3a')); box(g, null, .3, 1.22 + y, -.6 * k, .2, .06, .02, C('#3aff6a'), 1.2);
    M4.trs(TM, -.42, 1.24 + y, -.42 * k, -1.05, 0, 0, 1); cyl(g, TM, 0, 0, 0, .19, .19, .025, 18, C('#111'), 0, false); cyl(g, TM, 0, 0, 0, .03, .03, .05, 6, C('#222'));
    for (const s of [-1, 1]) { M4.trs(TM, s * .88 * k, 1.45 + y, -.55 * k, .45, 0, 0, 1); box(g, TM, 0, 0, 0, .07, .62, .07, shade(b, .6)); box(g, null, s * .93 * k, .95 + y, .2, .06, .55, 1.6, shade(b, .8)); box(g, null, s * .9 * k, 1.45 + y, .9, .06, .6, .08, shade(b, .6)); }
    box(g, null, 0, 1.78 + y, .25, 1.8 * k, .05, 1.35, shade(b, .5)); box(g, null, 0, 1.45 + y, .95, 1.8 * k, .5, .05, C('#16191c'));
    if (armored) { box(g, null, 0, 1.55 + y, -.75 * k, 1.9 * k, .22, .06, shade(b, .7)); box(g, null, 0, 2.05 + y, -.75 * k, 1.9 * k, .25, .06, shade(b, .7)); }
    box(g, null, 0, .9 + y, 2, 1.9 * k, .3, 1.8, shade(b, .8));
  });
  CARG.pickupIn = interior(C('#8a3a2a'), false); CARG.armoredIn = interior(C('#3e4a32'), true);
  CARG.heli = mkf(g => {
    const b = C('#3d4636');
    sph(g, null, 0, 2, 0, 1.7, 1.6, 3.4, 16, 10, b); box(g, null, 0, 2.4, 5.5, .5, .5, 6, b); box(g, null, 0, 3.6, 8.3, .2, 2, 1, b);
    sph(g, null, 0, 2.4, -2.4, 1.2, .9, 1.3, 12, 8, C('#7aa0b0'), .3);
    for (const s of [-1, 1]) { box(g, null, s * 1.3, .3, 0, .12, .12, 4.5, C('#222')); box(g, null, s * 1.3, .9, -1, .1, 1.2, .1, C('#222')); box(g, null, s * 1.3, .9, 1, .1, 1.2, .1, C('#222')); }
    cyl(g, null, 0, 3.5, 0, .25, .2, .6, 10, C('#222')); box(g, null, 0, 1.2, 3.3, .3, .2, .3, C('#ff2a2a'), 3);
  });
  CARG.rotor = mkf(g => { box(g, null, 0, 0, 0, 13, .06, .4, C('#1a1a1a')); box(g, null, 0, 0, 0, .4, .06, 13, C('#1a1a1a')); });
}
function carMesh(c) {
  if (!c._m) { c._m = new THREE.Group(); c._body = new THREE.Mesh(CARG[c.type], MATS.metal); c._body.castShadow = c._body.receiveShadow = true; c._in = new THREE.Mesh(CARG[c.type + 'In'], MATS.prop); c._m.add(c._body, c._in); G.town.add(c._m); c._m.add(c._lights = new THREE.Group()); }
  return c._m;
}
const SMESH = new Map();
function structMesh(st) { let m = SMESH.get(st); if (!m) { if (!MESH[BT[st.type].m]) arkMeshes(); m = new THREE.Mesh(MESH[BT[st.type].m], MATS.prop); m.castShadow = m.receiveShadow = true; m.position.set(st.x, 0, st.z); m.rotation.y = st.rot ? Math.PI / 2 : 0; (isDino() ? G.jungle : G.town).add(m); SMESH.set(st, m); } return m; }
let ghostM = null;

/* ---------- monster drops ---------- */
const DMESH = new Map(); let BEAMGEO = null;
const DROP_COL = { cash: 0x5aff7a, food: 0xfff0c0, water: 0x9ad8ff, ammo: 0xffd070, med: 0xff6a6a, gun: 0xffc020, meat: 0xff9a8a, cloth: 0xd0c0ff, chem: 0x9aff5a, metal: 0xc0c8d0 };
function syncDrops(zone) {
  const want = new Set();
  if (zone === 'out' && S.drops) for (const d of S.drops) {
    if (S.looted[d.id]) continue; want.add(d.id);
    let g = DMESH.get(d.id);
    if (!g) {
      if (!BEAMGEO) BEAMGEO = new THREE.CylinderGeometry(.035, .1, 2.2, 8, 1, true).translate(0, 1.1, 0);
      g = new THREE.Group(); g.position.set(d.x, 0, d.z);
      const geo = d.k === 'gun' ? GUN3[d.w] : MESH[{ cash: 'cash', food: 'can', water: 'bottle', ammo: 'shells', med: 'medkit', meat: 'can', cloth: 'bag', chem: 'bottle', metal: 'shells' }[d.k] || 'crate'];
      const mat = d.k === 'gun' ? MATS.gunMetal : worldMat({ rough: .5, det: .2, glow: true });
      const it = new THREE.Mesh(geo, mat); it.castShadow = true; it.scale.setScalar(d.k === 'gun' ? 1.3 : d.k === 'cash' ? 3 : 2.2); if (d.k === 'gun') { it.rotation.set(0, R() * 3, Math.PI / 2); it.position.y = .06; }
      g.add(it); g.userData.it = it;
      const beam = new THREE.Mesh(BEAMGEO, new THREE.MeshBasicMaterial({ color: DROP_COL[d.k], transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }));
      g.add(beam); G.town.add(g); DMESH.set(d.id, g); d._m = it;
    } else d._m = g.userData.it;
    const it = g.userData.it; if (d.k !== 'gun') { it.position.y = .15 + Math.sin(T * 3 + d.x) * .05; it.rotation.y = T * 1.5; } if (it.material.userData && it.material.userData.glow) it.material.userData.glow.value = .35 + .25 * Math.sin(T * 5);
  }
  for (const [id, g] of DMESH) if (!want.has(id)) { G.town.remove(g); DMESH.delete(id); }
}

/* ---------- particles ---------- */
let PMAT_A, PMAT_B, PTS_A, PTS_B;
const PCAP = 3200;
function mkPoints(additive) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PCAP * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('pcol', new THREE.BufferAttribute(new Float32Array(PCAP * 4), 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(new Float32Array(PCAP), 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 300 }, uFogC: { value: new THREE.Color() }, uFogD: { value: .02 } },
    vertexShader: `attribute float size; attribute vec4 pcol; varying vec4 vC; varying float vF; uniform float uScale; uniform float uFogD;
      void main(){ vC = pcol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * uScale / -mv.z, 1.0, 90.0); float d = -mv.z; vF = exp(-uFogD * uFogD * d * d); }`,
    fragmentShader: `varying vec4 vC; varying float vF; uniform vec3 uFogC; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard; float a = (1.0 - r) * vC.a; gl_FragColor = vec4(mix(uFogC, vC.rgb, vF), a * (` + (additive ? 'vF' : '1.0') + `)); }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts); return [pts, mat];
}
function initParticles() { [PTS_A, PMAT_A] = mkPoints(false); [PTS_B, PMAT_B] = mkPoints(true); }
function fillParticles(zone, cx, cy, cz) {
  const fa = (pts) => [pts.geometry.attributes.position.array, pts.geometry.attributes.pcol.array, pts.geometry.attributes.size.array];
  const [pa, ca, sa] = fa(PTS_A), [pb, cb, sb] = fa(PTS_B); let na = 0, nb = 0;
  for (const p of PARTS) {
    const k = p.l / p.m;
    if (p.add) { if (nb >= PCAP) continue; pb.set([p.x, p.y, p.z], nb * 3); cb.set([p.c[0] * 2, p.c[1] * 2, p.c[2] * 2, k], nb * 4); sb[nb++] = p.s * (.5 + .5 * k); }
    else { if (na >= PCAP) continue; pa.set([p.x, p.y, p.z], na * 3); ca.set([p.c[0], p.c[1], p.c[2], Math.min(1, k * 2) * (p.a || 1)], na * 4); sa[na++] = p.s * (p.grow ? (1.5 - k) : (.5 + .5 * k)); }
  }
  if (zone === 'out') {
    const nA = isDino() ? 0 : Math.min(ASH.length, Q().ash), dk = S.phase === 'menu' ? .75 : .2 + dayK() * .55;
    for (let i = 0; i < nA && na < PCAP; i++) {
      const a = ASH[i]; a[1] -= DT * a[3] * .6; a[0] += DT * .5 * Math.sin(T * .3 + i); a[2] += DT * .3; if (a[1] < 0) a[1] += 14;
      const x = cx + ((a[0] - cx) % 32 + 48) % 32 - 16, z = cz + ((a[2] - cz) % 32 + 48) % 32 - 16;
      pa.set([x, cy - 4 + a[1], z], na * 3); ca.set([.75 * dk, .73 * dk, .7 * dk, .85], na * 4); sa[na++] = 3.2 * a[3];
    }
    if (nevOn('rain')) for (let i = 0; i < 260 && na < PCAP; i++) {
      const h = (i * 7.31) % 1, y = 12 - ((T * 14 + i * 1.37) % 12), x = cx + ((i * 13.7) % 30) - 15 + Math.sin(i) * 2, z = cz + ((i * 29.3) % 30) - 15;
      pa.set([x, cy - 4 + y, z], na * 3); ca.set([.45, .7, .4, .55], na * 4); sa[na++] = 2.2 + h;
    }
  }
  for (const [pts, n] of [[PTS_A, na], [PTS_B, nb]]) { const g = pts.geometry; g.setDrawRange(0, n); g.attributes.position.needsUpdate = g.attributes.pcol.needsUpdate = g.attributes.size.needsUpdate = true; }
}

/* ---------- decals (blood pools, bullet holes) ---------- */
const DECALS = [];
let BLOODGEO, HOLEGEO;
function initDecals() { BLOODGEO = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2); HOLEGEO = new THREE.PlaneGeometry(.09, .09); }
function addDecal(m) { const z = P.zone; m.userData.zone = z; (G[z === 'house' ? 'house' : z] || G.town).add(m); DECALS.push(m); if (DECALS.length > 150) { const o = DECALS.shift(); o.parent && o.parent.remove(o); } }
function bloodPool(x, z, size, gs) { if (P.zone !== 'out' && P.zone !== 'house') return; const m = new THREE.Mesh(BLOODGEO, MATS.blood); m.position.set(x, .025 + Math.random() * .01, z); m.rotation.y = Math.random() * TAU; m.scale.setScalar(.05); m.userData.grow = size; m.userData.gs = gs || .6; m.userData.pool = 1; m.receiveShadow = true; addDecal(m); }
function bulletHole(x, y, z, c) {
  if (!c) return; const m = new THREE.Mesh(HOLEGEO, MATS.hole);
  const dx = Math.min(Math.abs(x - c.x0), Math.abs(x - c.x1)), dz = Math.min(Math.abs(z - c.z0), Math.abs(z - c.z1)), dy = Math.abs(y - c.y1);
  if (dy < dx && dy < dz) { m.rotation.x = -Math.PI / 2; y += .01; } else if (dx < dz) { m.rotation.y = Math.PI / 2; x += Math.abs(x - c.x0) < Math.abs(x - c.x1) ? -.01 : .01; } else { z += Math.abs(z - c.z0) < Math.abs(z - c.z1) ? -.01 : .01; }
  m.position.set(x, y, z); m.rotation.z = Math.random() * TAU; addDecal(m);
}
function updateDecals(dt) { for (const m of DECALS) { const u = m.userData; if (u.grow) { const s = m.scale.x; if (s < u.grow) m.scale.setScalar(Math.min(u.grow, s + dt * (u.gs || .6) * u.grow)); } if (u.drip != null && u.drip < u.dmax) { u.drip = Math.min(u.dmax, u.drip + dt * u.dsp); m.scale.y = 1 + u.drip; m.position.y = u.y0 - u.drip * u.h0 * .5; } } }

/* ---------- simple rigid-body physics (shells, debris, cans) ---------- */
const PHYS = [];
let SHELLGEO, SHELLGEO2, CHUNKGEO;
function physSpawn(geo, mat, x, y, z, vx, vy, vz, o) {
  if (!SHELLGEO) { SHELLGEO = new THREE.CylinderGeometry(.005, .005, .02, 8).rotateZ(Math.PI / 2); SHELLGEO2 = new THREE.CylinderGeometry(.01, .01, .055, 10).rotateZ(Math.PI / 2); CHUNKGEO = new THREE.DodecahedronGeometry(.05, 0); }
  const m = new THREE.Mesh(typeof geo === 'string' ? { shell: SHELLGEO, shell2: SHELLGEO2, chunk: CHUNKGEO }[geo] : geo, mat); m.castShadow = true;
  m.position.set(x, y, z); scene.add(m);
  const b = Object.assign({ m, v: new THREE.Vector3(vx, vy, vz), w: new THREE.Vector3(rr(-15, 15), rr(-15, 15), rr(-15, 15)), r: .02, life: 12, bounce: .35, snd: null, zone: P.zone }, o || {});
  PHYS.push(b); if (PHYS.length > 70) { const q = PHYS.shift(); scene.remove(q.m); }
  return b;
}
function updatePhys(dt) {
  for (let i = PHYS.length - 1; i >= 0; i--) {
    const b = PHYS[i]; b.life -= dt; b.m.visible = b.zone === P.zone;
    if (b.life <= 0) { scene.remove(b.m); PHYS.splice(i, 1); continue; }
    if (b.sleep) continue;
    b.v.y -= 9.8 * dt; const p = b.m.position;
    p.addScaledVector(b.v, dt);
    collide(p.x, p.z, b.r); if (CHIT && p.y < CHIT.y1) { const nx = CX - p.x, nz = CZ - p.z; p.x = CX; p.z = CZ; if (Math.abs(nx) > Math.abs(nz)) b.v.x *= -b.bounce; else b.v.z *= -b.bounce; }
    if (p.y < b.r) {
      p.y = b.r; if (b.blood && Math.abs(b.v.y) > 1.2) bloodSplat(p.x, p.z, rr(.1, .22)); if (Math.abs(b.v.y) > 1) { if (b.snd === 'tink') { const s = spat(p.x, p.z); AU.tink(Math.min(1, Math.abs(b.v.y) / 4) * s[0], s[1]); } }
      b.v.y *= -b.bounce; b.v.x *= .6; b.v.z *= .6; b.w.multiplyScalar(.5);
      if (Math.abs(b.v.y) < .3 && b.v.x * b.v.x + b.v.z * b.v.z < .02) { b.sleep = true; b.v.set(0, 0, 0); }
    }
    b.m.rotation.x += b.w.x * dt; b.m.rotation.y += b.w.y * dt; b.m.rotation.z += b.w.z * dt;
  }
}
const _cd = new THREE.Vector3();
function ejectShell(kind) {
  if (!MATS.brass) { MATS.brass = new THREE.MeshStandardMaterial({ color: 0xb08a3a, metalness: 1, roughness: .3 }); MATS.shellRed = new THREE.MeshStandardMaterial({ color: 0x9a1f1a, roughness: .5 }); }
  const yaw = P.yaw, rx = Math.cos(yaw), rz = -Math.sin(yaw), f = fwd(yaw);
  const x = P.x + rx * .18 + f[0] * .35, z = P.z + rz * .18 + f[1] * .35, y = (P.y || 0) + P.eye - .12;
  physSpawn(kind === 's' ? 'shell2' : 'shell', kind === 's' ? MATS.shellRed : MATS.brass, x, y, z, rx * rr(1.6, 2.6) + f[0] * .3, rr(1.5, 2.6), rz * rr(1.6, 2.6) + f[1] * .3, { snd: 'tink', life: 20, r: .012 });
}
function debris(x, y, z, n, mat) { for (let i = 0; i < n; i++) physSpawn('chunk', mat || MATS.prop, x, y, z, rr(-2.5, 2.5), rr(1, 3.5), rr(-2.5, 2.5), { life: 6, r: .04, bounce: .25 }).m.scale.setScalar(rr(.4, 1.1)); }

/* ---------- environment ---------- */
const ENVC = { fog: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), sun: new THREE.Color() };
function computeEnv(zone, clock) {
  let sky, gnd, sunC, fogC, fog, exp = 1, sunI = 0, hemiI = 1, sd = [.3, -.6, .4];
  if (zone === 'house') {
    const al = S.phase === 'scramble' || S.phase === 'blast' ? .5 + .5 * Math.sin(T * 6) : 0;
    sky = [.9 + al * .3, .82 - al * .35, .7 - al * .35]; gnd = [.3, .24, .19]; sunC = [0, 0, 0]; fogC = [.5, .47, .43]; fog = .012; hemiI = .5; exp = .95;
  } else if (zone === 'bunker') { sky = [.4, .33, .26]; gnd = [.12, .1, .08]; sunC = [0, 0, 0]; fogC = [.03, .026, .022]; fog = .05; hemiI = .35; exp = 1.25; }
  else if (zone === 'market') { sky = [.5, .5, .46]; gnd = [.16, .16, .15]; sunC = [0, 0, 0]; fogC = [.05, .05, .045]; fog = .03; hemiI = .45; exp = 1.2; }
  else {
    const h = clock, k = clamp((h - 5) / 3, 0, 1) * (1 - clamp((h - 18.5) / 2.5, 0, 1)), dusk = Math.max(0, 1 - Math.abs(h - 19) / 1.6) + Math.max(0, 1 - Math.abs(h - 6.5) / 1.4);
    sky = mix3([.16, .19, .28], [.78, .72, .64], k); sky = mix3(sky, [1, .6, .4], dusk * .3);
    gnd = mix3([.03, .03, .05], [.32, .27, .22], k);
    sunC = mix3([.35, .45, .7], [1, .72, .5], k); sunC = mix3(sunC, [1.1, .5, .25], dusk * .4); sunI = lerp(.18, 2.4, k);
    fogC = mix3([.025, .028, .042], [.5, .46, .41], k); fogC = mix3(fogC, [.55, .38, .28], dusk * .3);
    fog = lerp(.034, .02, k) * Q().fogk; hemiI = lerp(.3, .85, k);
    const a = (h - 6) / 13 * Math.PI; sd = [-Math.cos(a) * .7, -Math.max(.3, Math.sin(a)), -.5];
    if (S.phase !== 'menu') { const rd = Math.hypot(P.x - 200, P.z - 60); if (rd < 70) { const t = 1 - rd / 70; fogC = mix3(fogC, [.22, .36, .16], t * .6); fog *= 1 + t * .4; } }
  }
  if (zone === 'out' && isDino()) { // humid Cretaceous forest: green haze by day, near-black nights
    const k = dayK(); sky = mix3([.05, .07, .1], [.6, .72, .64], k); gnd = mix3([.02, .03, .02], [.16, .22, .11], k);
    fogC = mix3([.012, .02, .025], [.42, .52, .44], k); fog = lerp(.042, .016, k) * Q().fogk; hemiI = lerp(.22, .9, k); sunI = lerp(.12, 2.6, k); exp = lerp(1.1, 1, k);
  }
  if (zone === 'out' && nevOn('fog')) { fog *= 2.6; fogC = mix3(fogC, [.12, .13, .12], .5); }
  if (nevOn('blackout') && zone === 'bunker') { hemiI *= .25; exp *= .7; }
  if (nevOn('rain') && zone === 'out') { fogC = mix3(fogC, [.08, .12, .07], .5); fog *= 1.4; }
  // night vision / infrared camera: amplify whatever ambient light there is
  if ((P.nv || S.cctv) && S.phase !== 'menu') { const amp = 1 - Math.min(1, hemiI / .85); sky = mix3(sky, [.85, .85, .85], amp); gnd = mix3(gnd, [.38, .38, .38], amp); hemiI = Math.max(hemiI, 1.05); fogC = mix3(fogC, [.1, .11, .1], amp); fog *= .6; exp = Math.max(exp, S.cctv ? 2.8 : 1.6); }
  if (S.flicker > 0 && (zone === 'house' || zone === 'bunker')) { S.flicker -= DT; if (R() < .25) { hemiI *= .2; exp *= .6; } }
  const SC = THREE.SRGBColorSpace;
  scene.fog.color.setRGB(fogC[0], fogC[1], fogC[2], SC); scene.fog.density = fog; scene.background.copy(scene.fog.color);
  hemi.color.setRGB(sky[0], sky[1], sky[2], SC); hemi.groundColor.setRGB(gnd[0], gnd[1], gnd[2], SC); hemi.intensity = hemiI;
  sun.color.setRGB(sunC[0], sunC[1], sunC[2], SC); sun.intensity = sunI; const l = Math.hypot(...sd); ENVC.sunD = [sd[0] / l, sd[1] / l, sd[2] / l];
  renderer.toneMappingExposure = exp;
  PMAT_A.uniforms.uFogC.value.copy(scene.fog.color); PMAT_A.uniforms.uFogD.value = fog; PMAT_B.uniforms.uFogC.value.copy(scene.fog.color); PMAT_B.uniforms.uFogD.value = fog;
  vmHemi.color.setRGB(sky[0], sky[1], sky[2], SC); vmHemi.groundColor.setRGB(gnd[0], gnd[1], gnd[2], SC); vmHemi.intensity = hemiI * .9; vmKey.color.setRGB(sunC[0], sunC[1], sunC[2], SC); vmKey.intensity = zone === 'out' ? sunI * .5 : .25;
}
function pickLights(zone, cx, cz) {
  const c = [];
  const bo = nevOn('blackout');
  for (const l of LIGHTS) { if (!l.on || l.zone !== zone || (bo && l.c[0] < 3)) continue; const d = dist2(l.x, l.z, cx, cz); if (d < 55 * 55) c.push([d, l]); }
  c.sort((a, b) => a[0] - b[0]);
  let n = 0;
  for (const r of RP.values()) if (r.fl && r.zone === zone && r.alive && n < 1) { const f = fwd(r.yaw), L = PTL[n++]; L.position.set(r.x + f[0] * 2.5, 1.3, r.z + f[1] * 2.5); L.color.setRGB(1, .95, .85); L.intensity = 6; L.distance = 12; }
  for (let i = 0; i < c.length && n < 4; i++, n++) {
    const l = c[i][1], L = PTL[n]; let k = 1 - l.fl * (.5 + .5 * Math.sin(T * 17 + l.x * 3) * Math.sin(T * 7.3 + l.z));
    if (S.flicker > 0 && zone !== 'out' && R() < .3) k *= .1;
    L.position.set(l.x, l.y, l.z); L.color.setRGB(l.c[0], l.c[1], l.c[2]); L.intensity = k * (zone === 'out' ? 14 : 9); L.distance = zone === 'out' ? 20 : 14;
  }
  for (; n < 4; n++) PTL[n].intensity = 0;
  lightBudget();
}

/* ---------- character state builders ---------- */
const BOSS_SACS = [];
// how often a character's animation runs, by distance (0 = every frame)
function charLod(x, z) { const d = Math.hypot(x - P.x, z - P.z), lite = Q().lite; return d > (lite ? 22 : 45) ? .12 : d > (lite ? 11 : 25) ? .066 : 0; }
// fewer lamp lights on the weakest setting (every light costs on every pixel)
function lightBudget() { const lite = Q().lite; PTL.forEach((l, i) => { l.visible = !lite || i < 1; }); }
function syncChars(zone) {
  const humans = (zone === 'out' || zone === 'house' || zone === 'bunker' || zone === 'market');
  for (const a of ALLY) {
    if (!a || a.zone !== zone || a.inCar || (S.phase === 'scramble' && a.inside && zone === 'house')) continue;
    if (!a.alive && a.deadT > 120) continue;
    const ch = charFor(a, a.rig);
    ch.setGun(zone === 'out' ? (a.sold ? 'rifle' : 'pistol') : null);
    ch.update(DT, { lod: charLod(a.x, a.z), x: a.x, z: a.z, yaw: a.yaw, spd: a.spd || 0, aim: a.shootT > 0, pitch: 0, crouch: P.crouch && zone === 'out' && (a.spd || 0) < 2, stun: a.hurtT > 0 ? a.hurtT * .5 : 0, dead: a.alive ? null : a.deadT, pose: S.phase === 'intro' && zone === 'house' ? seatPose(a.x, a.z, 1 - (CS.standK || 0)) : null });
  }
  for (const r of RP.values()) {
    if (r.zone !== zone || r.car >= 0 || r.hd) continue;
    if (r.zmb || (r.halT && T < r.halT)) { const zc = charFor(r, r.trz ? RIG.pzT : RIG.pz); const at = r.atkT && T - r.atkT < .5 ? (T - r.atkT) / .5 : null; zc.update(DT, { x: r.x, z: r.z, yaw: r.yaw, spd: r.spd || 0, atk: at, blood: .7 }); continue; }
    const ch = charFor(r, RIG.players[r.slot % RIG.players.length]);
    ch.setGun(r.w !== 'fist' ? r.w : null);
    if (!r.alive && r.deadAt == null) r.deadAt = T; if (r.alive) r.deadAt = null;
    ch.update(DT, { lod: charLod(r.x, r.z) * .5, y: r.rideY || 0, pose: r.rideY ? poseSit(1) : S.phase === 'intro' && zone === 'house' ? seatPose(r.x, r.z, 1 - (CS.standK || 0)) : null, x: r.x, z: r.z, yaw: r.yaw, spd: r.down ? 0 : r.spd || 0, aim: !r.down && r.w !== 'fist' && r.w !== 'axe', pitch: r.pitch, crouch: !!r.cr, dead: r.down ? .9 + .03 * Math.sin(T * 2) : r.alive ? null : T - r.deadAt, blood: r.down ? .8 : 0 });
  }
  if (zone === 'market') MARKET_NPC.forEach((n, i) => { if (!n.ent) n.ent = { i }; const ch = charFor(n.ent, RIG[n[0]]); ch.setGun(n[0] === 'soldier' ? 'rifle' : null); ch.update(DT, { x: n[1], z: n[2], yaw: n[3], spd: 0, aim: false }); });
  if (zone === 'out' && HELI && !S.flags.heliGone && Math.hypot(P.x - 10, P.z + 165) < 140) STAD_NPC.forEach(n => { if (!n.ent) n.ent = { s: 1 }; const ch = charFor(n.ent, RIG.soldier); ch.setGun('rifle'); ch.update(DT, { x: n[0], z: n[1], yaw: n[2], spd: 0, aim: n[3] }); });
  renderCineActors(zone); renderHakan(zone);
  // weakest setting: draw only the nearest few monsters (each one is thousands of triangles)
  let near = null;
  if (Q().lite && zone === 'out') { near = new Set(MONS.filter(m => m.alive || Math.hypot(m.x - P.x, m.z - P.z) < 20).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)).slice(0, 7)); }
  if (zone === 'out') for (const m of MONS) {
    if (near && !near.has(m)) continue;
    const dx = m.x - P.x, dz = m.z - P.z, cd = Q().cd; if (dx * dx + dz * dz > cd * cd) continue;
    if (m.hideCh || m.gone) continue;
    if (m.dino) { if (!DINO.ready) continue; const dc = dinoCharFor(m), rd = P.ride === m.id; dc.update(DT, { g: m.g || 1, x: rd ? P.x : m.x, z: rd ? P.z : m.z, y: rd ? (P.y || 0) : m.y || 0, yaw: rd ? P.yaw : m.yaw, spd: rd ? Math.hypot(P.vx || 0, P.vz || 0) : m.spd || 0, state: m.state, atkT: m.atkT, dead: m.alive ? (m.ko ? 1.2 : null) : m.dead, lod: rd || m.state === 'attack' || m.state === 'chase' ? 0 : charLod(m.x, m.z) }); arkFx(m, dc); continue; }
    const ch = charFor(m, Q().lite ? (RIG[m.type + 'S'] || RIG[m.type]) : (m.id % 4 === 1 && RIG[m.type + 'W']) || (m.id % 4 !== 0 && RIG[m.type + 'H']) || RIG[m.type + 'W'] || RIG[m.type]);
    const lh = m.lastHit, st = { lod: m.state === 'attack' || m.state === 'leap' ? 0 : charLod(m.x, m.z), y: m.y || 0, leap: m.state === 'leap' ? (m.leapK != null ? m.leapK : .4) : null, x: m.x, z: m.z, yaw: m.yaw, spd: m.spd || 0, stun: m.stun > 0 ? .3 : 0, sniff: m.state === 'sniff', blood: .15 + (m.hitN || 0) * .08 + (m.maxhp ? (1 - m.hp / m.maxhp) * .5 : 0), sacs: m.sacs, ph: m.ph, dead: m.alive ? null : m.dead, limp: m.limp && m.alive, hit: lh };
    if (!m.alive) { if (lh && T - lh.t < 1) { st.imp = lh.imp; st.hitBone = lh.bone; st.gore = Q().gore && lh.gore ? lh.gore : null; } else st.imp = [rr(-1, 1), 0, rr(-1, 1)]; }
    // wounded mutants leave a trail
    if (m.alive && (m.hitN || 0) > 1 && m.spd > .5) { m.trail = (m.trail || 0) + DT * m.spd; if (m.trail > 1.3) { m.trail = 0; bloodSplat(m.x + rr(-.2, .2), m.z + rr(-.2, .2), rr(.06, .13)); } }
    if (m.state === 'attack' || m.state === 'slam') st.atk = 1 - clamp((m.atkT || 0) / (m.type === 'boss' ? .8 : .5), 0, 1); else if (m.atkAnim > 0) st.atk = .8;
    ch.update(DT, st); if (m.decap && !m.decapDone) { m.decapDone = 1; ch.dismember('Head'); }
    if ((m.type === 'brute' || m.type === 'boss') && m.alive && m.spd > .5) { m.stepT = (m.stepT || 0) + DT * m.spd / (m.type === 'boss' ? 3 : 2); if (m.stepT > 1) { m.stepT = 0; const s = spat(m.x, m.z); AU.thud(s[0] * 1.3, s[1]); if (s[2] < 25) shake((25 - s[2]) / 25 * (m.type === 'boss' ? .9 : .5)); } }
    if (!m.alive && !m.pooled && m.dead > .5) { m.pooled = 1; if (!RAGDOLL_ON()) bloodPool(m.x, m.z, rr(.8, 1.3) * Math.min(2.5, m.sc)); AU.thud(spat(m.x, m.z)[0], 0); }
  }
}
const STAD_NPC = [[0, -150, 0, 1], [20, -150, 0, 1], [10, -146, 0, 0], [-4, -160, -Math.PI / 2, 1], [24, -160, Math.PI / 2, 1], [6, -172, Math.PI, 0], [15, -172, Math.PI, 0]];
const MARKET_NPC = [['trader', -500, -9.4, 0], ['doctor', -490, -9.4, 0], ['trader', -510, -9.4, 0], ['soldier', -484, -4, Math.PI / 2], ['soldier', -484, 4, Math.PI / 2], ['soldier', -506, 8, Math.PI], ['soldier', -494, 9, Math.PI * 1.1]];
// hit-test points for a monster (bones when available)
const _hp1 = new THREE.Vector3(), _hp2 = new THREE.Vector3(), _hp3 = new THREE.Vector3();
function monParts(m) {
  if (m.dino) return dinoParts(m);
  const c = m._ch, s = m.sc;
  if (c && c.root.visible && c.deadT < 0) {
    const h = c.bonePos('Head', _hp1), b = c.bonePos('Spine1', _hp2), p = c.bonePos('Hips', _hp3);
    return { head: [h.x, h.y + .08 * s, h.z], chest: [b.x, b.y, b.z], hips: [p.x, p.y, p.z], sacs: c.sacs ? c.sacs.map(o => o.getWorldPosition(new THREE.Vector3()).toArray()) : null };
  }
  const cr = m.type === 'crawler', f = fwd(m.yaw);
  return { head: [m.x + f[0] * (cr ? .7 : .1) * s, (cr ? .6 : 1.65) * s, m.z + f[1] * (cr ? .7 : .1) * s], chest: [m.x, (cr ? .55 : 1.25) * s, m.z], hips: [m.x, (cr ? .5 : .95) * s, m.z], sacs: null };
}

/* ---------- main render ---------- */
const _cam = new THREE.Vector3();
let jumpCh = null;
function render() {
  resize();
  const cctv = S.cctv && P.zone === 'bunker', zone = S.phase === 'menu' || cctv ? 'out' : P.zone;
  const dz = isDino(); for (const k in G) G[k].visible = (k === zone && k !== 'out') || (k === 'town' && zone === 'out' && !dz) || (k === 'jungle' && zone === 'out' && dz);
  // camera
  let cx, cy, cz, cyaw, cp, roll = 0;
  const dc = {};
  const cc = CS.cam; let cfov = null;
  if (CS.on && cineCam(cc)) { cx = cc.x; cy = cc.y; cz = cc.z; cyaw = cc.yaw; cp = cc.p; roll = cc.roll || 0; cfov = cc.fov; }
  else if (PHOTO.on) { cx = PHOTO.x; cy = PHOTO.y; cz = PHOTO.z; cyaw = PHOTO.yaw; cp = PHOTO.p; }
  else if (!P.car && deathCam(dc)) { cx = dc.x; cy = dc.y; cz = dc.z; cyaw = dc.yaw; cp = dc.p; collide(cx, cz, .3); cx = CX; cz = CZ; }
  else if (cctv) { cx = 6; cy = 4.8; cz = -17; cyaw = Math.atan2(-(0 - cx), -(-6 - cz)) + Math.sin(T * .2) * .35; cp = -.32; }
  else if (S.phase === 'menu') { const a = T * .03; cx = 30 + Math.sin(a) * 40; cz = 45 + Math.cos(a) * 30; cy = 9 + Math.sin(T * .1) * 2; cyaw = Math.atan2(-(5 - cx), -(0 - cz)); cp = -.12; }
  else if (P.car) { const c = P.car, ca = Math.cos(c.yaw), sa = Math.sin(c.yaw), lx = -.42, lz = c.type === 'armored' ? -.6 : -.25; cx = c.x + ca * lx + sa * lz; cz = c.z - sa * lx + ca * lz; cy = (c.type === 'armored' ? 2.05 : 1.55) + (c.bob || 0); cyaw = c.yaw + P.lookYaw; cp = P.pitch; roll = -clamp(c.spd, -10, 10) * .002 + (c.roll || 0); }
  else {
    cx = P.x; cz = P.z; cyaw = P.yaw; cp = P.pitch;
    const bobA = Math.min(1, Math.hypot(P.vx || 0, P.vz || 0) / 3) * (P.y > .01 ? 0 : 1);
    cy = P.eye + (P.y || 0) + Math.abs(Math.sin(P.bob)) * .045 * bobA; roll = Math.sin(P.bob) * .006 * bobA + (P.lean || 0);
    if (P.ride) { const rc = rideCam(); if (rc) { cx = rc[0]; cy = rc[1]; cz = rc[2]; roll = 0; } }
    if (!P.alive) { P.deadT = (P.deadT || 0) + DT; cy = Math.max(.25, P.eye - P.deadT * 1.6); roll = Math.min(1.2, P.deadT * 1.5); }
  }
  if (P.shake > 0 && !(CS.on && CS.id === 'intro' && CS.t < 16)) { const s = P.shake * P.shake * .06; cx += rr(-s, s); cy += rr(-s, s); cz += rr(-s, s); cp += rr(-s, s) * .5; }
  camera.position.set(cx, cy, cz); camera.rotation.set(cp, cyaw, roll); camera.fov = cfov || SET.fov || 72; camera.far = CS.on && CS.sky ? 4000 : Q().far; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  computeEnv(zone, S.phase === 'menu' ? 18.6 : S.clock);
  // sun follows camera
  const sd = ENVC.sunD; sun.position.set(cx - sd[0] * 80, Math.max(20, -sd[1] * 80), cz - sd[2] * 80); sun.target.position.set(cx, 0, cz); sun.visible = zone === 'out';
  sun.castShadow = zone === 'out' && Q().shadow > 0 && sun.intensity > .5;
  // flashlight / headlights
  const cpp = Math.cos(cp), spp = Math.sin(cp), cyy = Math.cos(cyaw), syy = Math.sin(cyaw), fx = -syy * cpp, fy = spp, fz = -cyy * cpp;
  flashL.intensity = 0;
  if (P.car && !P.car.dead && S.phase !== 'menu') { const f = fwd(P.car.yaw); flashL.position.set(P.car.x + f[0] * 2.5, 1.1, P.car.z + f[1] * 2.5); flashL.target.position.set(P.car.x + f[0] * 20, .2, P.car.z + f[1] * 20); flashL.intensity = 120; flashL.angle = .62; }
  else if (P.flOn && S.phase !== 'menu' && !cctv) {
    flashL.position.set(cx + cyy * .22 - fx * .1, cy - .16, cz - syy * .22 - fz * .1);
    const k = Math.min(1, DT * 14); FL.x = lerp(FL.x, fx, k); FL.y = lerp(FL.y, fy, k); FL.z = lerp(FL.z, fz, k);
    flashL.target.position.set(flashL.position.x + FL.x * 10, flashL.position.y + FL.y * 10, flashL.position.z + FL.z * 10);
    flashL.intensity = (P.batt < 15 ? (R() < .15 ? 0 : 25) : 45); flashL.angle = .56; flashL.decay = 1.15; flashL.penumbra = .55;
  }
  flashL.target.updateMatrixWorld();
  muzzleL.intensity = 0; if (P.muzzle > 0 && S.phase !== 'menu') { muzzleL.position.set(cx + fx * 1.2, cy - .1, cz + fz * 1.2); muzzleL.intensity = 40; }
  pickLights(zone, cx, cz);
  // dynamic objects
  if (zone === 'house') for (const p of PROPS) { p.mesh.visible = !S.taken[p.id]; if (p.mesh.visible) { const near = Math.hypot(p.x - P.x, p.z - P.z) < 4.5; p.mesh.material.userData.glow.value = (PROMPT && PROMPT.id === p.id ? .9 : near ? .25 + .2 * Math.sin(T * 4) : .08); p.mesh.position.y = p.y + (PROMPT && PROMPT.id === p.id ? .02 * Math.sin(T * 6) : 0); } }
  if (zone === 'out') {
    for (const t of TREES) { const cut = !!S.cut[t.id]; t.mesh.visible = !cut; t.stump.visible = cut; if (!cut && t.shakeT > 0) { t.shakeT -= DT; t.mesh.rotation.z = Math.sin(T * 40) * .03 * t.shakeT; } }
    for (const s of SCRAPS) { const left = S.scrap[s.id] == null ? s.left : S.scrap[s.id]; s.mesh.visible = left > 0; s.mesh.scale.setScalar(.5 + left * .15); }
    for (const c of HOUSE_CH) if (c.mesh) { const done = !!S.taken[c.id]; if (done && c.mesh.material !== MATS.looted) c.mesh.material = MATS.looted; else if (!done) c.mesh.material.userData.glow.value = PROMPT && PROMPT.id === c.id ? .5 : .12 + .1 * Math.sin(T * 3); }
    for (const L of LOOTS) { if (!L.mesh) continue; const done = !!S.looted[L.id]; if (L.kind === 'note') { L.mesh.visible = !done; } else if (done && L.mesh.material !== MATS.looted) L.mesh.material = MATS.looted; if (!done && L.mesh.material.userData.glow) L.mesh.material.userData.glow.value = PROMPT && PROMPT.id === L.id ? .5 : (L.kind === 'note' ? .4 + .3 * Math.sin(T * 4) : 0); }
    for (const st of STRUCTS) { const m = structMesh(st); m.userData.used = T; m.material = st.hp < st.maxhp * .5 ? MATS.burnt : MATS.prop; }
    for (const [st, m] of SMESH) if (m.userData.used !== T) { G.town.remove(m); SMESH.delete(st); }
    if (BUILD.on) { if (!ghostM || ghostM.userData.t !== BUILD.type) { if (ghostM) scene.remove(ghostM); ghostM = new THREE.Mesh(MESH[BT[BUILD.type].m], new THREE.MeshBasicMaterial({ color: 0x66ff66, transparent: true, opacity: .45, depthWrite: false })); ghostM.userData.t = BUILD.type; scene.add(ghostM); } ghostM.visible = true; ghostM.position.set(BUILD.x, 0, BUILD.z); ghostM.rotation.y = BUILD.rot ? Math.PI / 2 : 0; ghostM.material.color.setHex(BUILD.ok ? 0x66ff66 : 0xff5544); } else if (ghostM) ghostM.visible = false;
    if (HELI) { HELI.t += DT; if (S.flags.heliGone) HELI.up = (HELI.up || 0) + DT * (3 + (HELI.up || 0) * .3); HELIM.visible = !(HELI.up > 200); HELIM.position.set(10 + (HELI.up || 0) * .6, HELI.up != null ? HELI.up : Math.max(0, 30 - HELI.t * 3), -165 - (HELI.up || 0) * .8); HELIM.rotation.y = .5; HELIM.rotor.rotation.y = T * 18; } else HELIM.visible = false;
  } else if (ghostM) ghostM.visible = false;
  syncDrops(zone);
  for (const c of CARS) {
    const m = carMesh(c); const show = (zone === 'out') || (zone === 'house' && c.type === 'pickup');
    m.visible = show; if (!show) continue;
    if (m.parent !== (zone === 'house' ? G.house : G.town)) (zone === 'house' ? G.house : G.town).add(m);
    const inside = c === P.car; c._body.visible = !inside; c._in.visible = inside;
    c.roll = lerp(c.roll || 0, clamp((c.steer || 0) * (c.spd || 0) * .006, -.08, .08), Math.min(1, DT * 4)); c.pitchA = lerp(c.pitchA || 0, clamp((c.acc || 0) * -.004, -.04, .04), Math.min(1, DT * 4));
    c.bob = Math.sin(T * 9) * Math.min(.02, Math.abs(c.spd || 0) * .002);
    m.position.set(c.x, c.bob, c.z); m.rotation.set(c.pitchA, c.yaw, c.roll, 'YXZ');
    c._body.material = c.dead ? MATS.burnt : MATS.metal;
  }
  RD_ACTIVE = 0;
  if (S.phase !== 'menu') { syncChars(zone); renderFeatures(zone); renderDog(zone); renderHallu(zone); for (const c of CARS) carExtras(c); }
  // your own body: seen in the death camera and in photo mode
  if ((dc.x != null || PHOTO.on) && zone === P.zone && !P.car && !P.hidden) { const me = charFor(P, P.zmb ? (P.zmb === 2 ? RIG.pzT : RIG.pz) : RIG.players[(NET.slot || 0) % RIG.players.length]); me.setGun(null); me.update(DT, { x: P.x, z: P.z, yaw: P.yaw, spd: 0, dead: (S.phase === 'dead' || P.zdead) ? 1 : null, imp: P.lastImp || [rr(-2, 2), 0, rr(-2, 2)], blood: .8 }); }
  if (P.ride && zone === P.zone) { const rm = rideMon(); if (rm) { const me = charFor(P, RIG.players[(NET.slot || 0) % RIG.players.length]); me.setGun(null); me.update(DT, { x: P.x, z: P.z, y: DINOS[rm.sp].eye * dGrow(rm) * .72 + (P.y || 0), yaw: P.yaw, spd: 0, pose: poseSit(1) }); } }
  if (CS.on && CS.me && zone === P.zone) { const me = charFor(P, RIG.players[(NET.slot || 0) % RIG.players.length]); me.setGun(null); me.update(DT, { x: P.x, z: P.z, yaw: Math.PI / 2, spd: 0, pose: seatPose(P.x, P.z, 1 - (CS.standK || 0)) }); }
  // jumpscare: a mutant face right in the camera
  if (S.jump > 0 && S.phase !== 'menu') {
    S.jump -= DT; if (!jumpCh) jumpCh = new Char(RIG.stalker);
    const k = S.jump, f = fwd(cyaw); jumpCh.update(DT, { x: cx + f[0] * (.55 + (1 - k) * .3), z: cz + f[1] * (.55 + (1 - k) * .3), y: cy - 1.85 + rr(-.03, .03), yaw: cyaw + Math.PI + rr(-.1, .1), spd: 0, atk: 1 - k, blood: .8 });
    muzzleL.position.set(cx + f[0] * .3, cy, cz + f[1] * .3); muzzleL.color.setRGB(1, .2, .15); muzzleL.intensity = 30;
  } else { muzzleL.color.setRGB(1, .7, .44); if (jumpCh) jumpCh.root.visible = false; }
  cineRenderHook(zone);
  updateDoors(DT); updateDecals(DT); updatePhys(DT); updateGore(DT); updateShafts(cx, cy, cz, zone);
  fillParticles(zone, cx, cy, cz);
  sweepChars();
  if (jumpCh && S.jump > 0) jumpCh.root.visible = true;
  // first-person
  const showVM = !(P.ride || CS.on || S.phase === 'menu' || cctv || PHOTO.on || dc.x != null || P.hidden || P.car || S.phase === 'intro' || S.phase === 'ending' || !P.alive);
  updateViewmodel(DT, showVM);
  vmCam.fov = 58; vmCam.updateProjectionMatrix();
  // post
  if (gradePass) { const u = gradePass.uniforms; u.uT.value = T % 100; u.uGrain.value = Q().grit ? .06 : .03; u.uVig.value = P.maskOn ? .95 : .55; u.uCA.value = .006 + (P.hurtT > 0 ? P.hurtT * .03 : 0) + (S.jump > 0 ? .05 : 0); u.uSat.value = zone === 'out' ? .78 : .9; u.uFlash.value = 0; }
  if (bloomPass) bloomPass.strength = zone === 'out' && dayK() > .5 ? .35 : .6;
  renderer.clear();
  if (composer) composer.render();
  else { renderer.render(scene, camera); renderer.clearDepth(); renderer.render(vmScene, vmCam); }
  if (PHOTO.shot) { PHOTO.shot = false; photoDoCapture(); }
}
const FL = { x: 0, y: 0, z: -1 };

// ---- 6b_fx.js
/* ================= FX: liquid blood, wall splatter, footprints, light shafts ================= */
let SPLAT_MAT = null, WALLB_MAT = null, FOOT_MAT = null, SNOWF_MAT = null, SPLATGEO = null, WALLGEO = null, FOOTGEO = null;
function splatTexture(drip) {
  const c = document.createElement('canvas'); c.width = 128; c.height = drip ? 256 : 128; const g = c.getContext('2d');
  const blob = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(80,4,4,${a})`); gr.addColorStop(.7, `rgba(60,2,2,${a * .9})`); gr.addColorStop(1, 'rgba(40,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  blob(64, 64, 30, 1); for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, d = 20 + Math.random() * 38; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + Math.random() * 7, .9); }
  if (drip) for (let i = 0; i < 7; i++) { const x = 40 + Math.random() * 48, w = 2 + Math.random() * 4, l = 60 + Math.random() * 120; const gr = g.createLinearGradient(0, 70, 0, 70 + l); gr.addColorStop(0, 'rgba(70,3,3,.95)'); gr.addColorStop(.85, 'rgba(60,2,2,.8)'); gr.addColorStop(1, 'rgba(60,2,2,0)'); g.fillStyle = gr; g.fillRect(x - w / 2, 70, w, l); blob(x, 70 + l * .86, w * .9, .8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function fxInit() {
  if (SPLAT_MAT) return;
  const base = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, roughness: .1, metalness: .05 };
  SPLAT_MAT = new THREE.MeshStandardMaterial(Object.assign({ map: splatTexture(false), color: 0xb02020 }, base));
  WALLB_MAT = new THREE.MeshStandardMaterial(Object.assign({ map: splatTexture(true), color: 0xb02020 }, base));
  const fc = document.createElement('canvas'); fc.width = 32; fc.height = 64; const g = fc.getContext('2d'); g.fillStyle = 'rgba(90,6,6,.9)'; g.beginPath(); g.ellipse(16, 22, 9, 16, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(16, 50, 7, 9, 0, 0, TAU); g.fill();
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
  FOOT_MAT = new THREE.MeshStandardMaterial(Object.assign({ map: ft, color: 0x902020 }, base));
  const sc = document.createElement('canvas'); sc.width = 32; sc.height = 64; const s2 = sc.getContext('2d'); s2.fillStyle = 'rgba(40,50,70,.55)'; s2.beginPath(); s2.ellipse(16, 22, 9, 16, 0, 0, TAU); s2.fill(); s2.beginPath(); s2.ellipse(16, 50, 7, 9, 0, 0, TAU); s2.fill();
  const st = new THREE.CanvasTexture(sc); SNOWF_MAT = new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  SPLATGEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); WALLGEO = new THREE.PlaneGeometry(1, 2); FOOTGEO = new THREE.PlaneGeometry(.13, .26).rotateX(-Math.PI / 2);
}
let splatBudget = 0;
function bloodSplat(x, z, s) {
  if ((P.zone !== 'out' && P.zone !== 'house') || splatBudget <= 0) return; splatBudget--; fxInit();
  // merge with a nearby splat instead of stacking hundreds of decals
  for (let i = DECALS.length - 1; i >= Math.max(0, DECALS.length - 25); i--) { const m = DECALS[i]; if (m.userData.splat && Math.abs(m.position.x - x) < .12 && Math.abs(m.position.z - z) < .12) { m.userData.grow = Math.min(.9, (m.userData.grow || m.scale.x) + s * .25); return; } }
  const m = new THREE.Mesh(SPLATGEO, SPLAT_MAT); m.position.set(x, .028 + Math.random() * .008, z); m.rotation.y = Math.random() * TAU; m.scale.set(s * rr(.8, 1.3), 1, s * rr(.8, 1.3)); m.userData.splat = 1; m.userData.pool = 1; m.receiveShadow = true; addDecal(m);
}
function wallBlood(x, y, z, c, s) {
  if ((P.zone !== 'out' && P.zone !== 'house') || splatBudget <= 0) return; splatBudget -= 2; fxInit();
  const m = new THREE.Mesh(WALLGEO, WALLB_MAT); const k = s || rr(.35, .6);
  const dx = Math.min(Math.abs(x - c.x0), Math.abs(x - c.x1)), dz = Math.min(Math.abs(z - c.z0), Math.abs(z - c.z1));
  if (dx < dz) { m.rotation.y = Math.PI / 2 * (Math.abs(x - c.x0) < Math.abs(x - c.x1) ? -1 : 1); x = Math.abs(x - c.x0) < Math.abs(x - c.x1) ? c.x0 - .012 : c.x1 + .012; }
  else { m.rotation.y = Math.abs(z - c.z0) < Math.abs(z - c.z1) ? Math.PI : 0; z = Math.abs(z - c.z0) < Math.abs(z - c.z1) ? c.z0 - .012 : c.z1 + .012; }
  m.position.set(x, y, z); m.scale.set(k, k * .5, 1); m.rotation.z = rr(-.15, .15);
  // the splatter keeps running down the wall
  m.userData.drip = 0; m.userData.dmax = rr(.4, 1.1); m.userData.dsp = rr(.05, .14); m.userData.y0 = y; m.userData.h0 = k; addDecal(m);
}
// called from the particle update: blood droplets land, stick and spread
function bloodParticle(p) {
  if (p.y <= .03) { if (Math.random() < .45) bloodSplat(p.x, p.z, rr(.05, .14)); p.l = 0; return; }
  if ((p.n = (p.n || 0) + 1) % 3) return;
  const c = blocked(p.x, p.z, .02); if (c && p.y < (c.y1 || 3)) { if (Math.random() < .3) wallBlood(p.x, p.y, p.z, c, rr(.2, .45)); p.l = 0; }
}
// bloody / snowy footprints
const FOOT = { wet: 0, side: 1, d: 0 };
function footstepFx(x, z, yaw, sp) {
  if (P.zone !== 'out') return;
  FOOT.d += sp; if (FOOT.d < .75) return; FOOT.d = 0; FOOT.side = -FOOT.side; fxInit();
  // stepping in a pool soaks the boots
  for (let i = DECALS.length - 1; i >= Math.max(0, DECALS.length - 60); i--) { const m = DECALS[i]; if (m.userData.pool && Math.hypot(m.position.x - x, m.position.z - z) < m.scale.x * .5) { FOOT.wet = 12; break; } }
  const snow = WX_SNOW.value > .5;
  if (FOOT.wet <= 0 && !snow) return;
  const r = Math.cos(yaw), s = -Math.sin(yaw), fx = x + r * .12 * FOOT.side, fz = z + s * .12 * FOOT.side;
  const m = new THREE.Mesh(FOOTGEO, FOOT.wet > 0 ? FOOT_MAT : SNOWF_MAT); m.position.set(fx, .03, fz); m.rotation.y = yaw; if (FOOT.wet > 0) { m.material = FOOT_MAT; FOOT.wet--; m.scale.setScalar(.6 + FOOT.wet / 20); }
  m.userData.foot = T; addDecal(m);
  if (snow) TRACKS.push({ x: fx, z: fz, t: T }); if (TRACKS.length > 120) TRACKS.shift();
}
const TRACKS = [];

/* ---------- volumetric light shafts ---------- */
let SHAFT = null, LAMPSH = [];
function shaftMat(k) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uI: { value: 0 }, uT: { value: 0 }, uC: { value: new THREE.Color(1, .93, .8) }, uL: { value: k } },
    vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vec4 w = modelViewMatrix * vec4(position,1.0); vV = normalize(-w.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * w; }',
    fragmentShader: `uniform float uI, uT, uL; uniform vec3 uC; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){ float ax = clamp(-vP.y / uL + .5, 0., 1.); float fall = pow(1. - ax, 1.6) * smoothstep(0., .06, ax);
        float edge = pow(abs(dot(vN, vV)), 1.6); float dust = .65 + .35 * n2(vec2(atan(vP.x, vP.z) * 3., vP.y * .6 - uT * .4)) * n2(vP.xz * 2.5 + uT * .15);
        gl_FragColor = vec4(uC * uI * fall * edge * dust, 1.0); }`
  });
}
function initShafts() {
  // cone pointing along -Y, apex at origin
  const L = 16, geo = new THREE.ConeGeometry(Math.tan(.5) * L, L, 28, 1, true).translate(0, -L / 2, 0);
  SHAFT = new THREE.Mesh(geo, shaftMat(L)); SHAFT.frustumCulled = false; SHAFT.renderOrder = 5; scene.add(SHAFT); SHAFT.visible = false;
  const lg = new THREE.ConeGeometry(2.6, 6, 20, 1, true).translate(0, -3, 0);
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(lg, shaftMat(6)); m.material.uniforms.uC.value.setRGB(1, .7, .45); m.visible = false; m.renderOrder = 5; scene.add(m); LAMPSH.push(m); }
}
const _sd = new THREE.Vector3(), _up = new THREE.Vector3(0, -1, 0);
function updateShafts(cx, cy, cz, zone) {
  splatBudget = Math.min(30, splatBudget + 6);
  if (!SHAFT) initShafts();
  const on = Q().shafts && S.phase !== 'menu';
  const fogK = clamp(scene.fog.density * 30, .25, 1.6), night = zone === 'out' ? 1 - dayK() * .85 : 1;
  SHAFT.visible = on && flashL.intensity > 0;
  if (SHAFT.visible) {
    SHAFT.position.copy(flashL.position); _sd.subVectors(flashL.target.position, flashL.position).normalize(); SHAFT.quaternion.setFromUnitVectors(_up, _sd);
    const car = !!P.car; SHAFT.scale.set(car ? 1.4 : 1, car ? 1.6 : 1, car ? 1.4 : 1);
    SHAFT.material.uniforms.uI.value = .075 * fogK * night * (P.nv ? .3 : 1) * (flashL.intensity / 45); SHAFT.material.uniforms.uT.value = T;
  }
  // nearest street lamps glow through the haze
  let n = 0;
  if (on && zone === 'out' && !nevOn('blackout')) for (const l of LIGHTS) { if (n >= LAMPSH.length) break; if (!l.on || l.zone !== 'out' || l.y < 3.5) continue; if (Math.abs(l.x - cx) > 40 || Math.abs(l.z - cz) > 40) continue; const m = LAMPSH[n++]; m.visible = true; m.position.set(l.x, l.y - .1, l.z); m.material.uniforms.uI.value = .05 * fogK * night * (1 - l.fl * .5 * (1 + Math.sin(T * 17 + l.x))); m.material.uniforms.uT.value = T; }
  for (; n < LAMPSH.length; n++) LAMPSH[n].visible = false;
  // world wetness and snow cover follow the weather
  const wetT = nevOn('rain') ? 1 : SEASON().k === 'spring' && zone === 'out' ? .35 : 0, snowT = SEASON().k === 'winter' ? 1 : 0;
  WX_WET.value += (wetT - WX_WET.value) * Math.min(1, DT * .2); WX_SNOW.value += (snowT - WX_SNOW.value) * Math.min(1, DT * .3);
}
function screenBlood() { const e = $('sblood'); if (!e) return; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }

// ---- 7_net.js
/* ================= MULTIPLAYER (Socket.io "/sn") ================= */
// Kurucu (host) dünyayı simüle eder; diğerleri kendi karakterini oynatır, gerisini kurucudan alır.
const NET = { on: false, host: true, pid: null, code: null, sock: null, slot: 0, ai: 1, lobby: null, sendT: 0, slowT: 0, dirty: true, base: null, known: null, stid: 0, ckSent: '', status: '' };
const RP = new Map(); // uzaktaki insan oyuncular
let MID = 0;
const isClient = () => NET.on && !NET.host;
const isMP = () => NET.on;
try { NET.pid = localStorage.getItem('sn_pid'); } catch (e) { }
if (!NET.pid) { NET.pid = 'p' + Math.random().toString(36).slice(2, 10); try { localStorage.setItem('sn_pid', NET.pid); } catch (e) { } }
let MYNAME = ''; try { MYNAME = localStorage.getItem('sn_name') || ''; } catch (e) { }
const r2 = v => Math.round(v * 100) / 100;

function serverUrl() {
  if (window.SN_SERVER) return window.SN_SERVER;
  const h = location.hostname;
  if (/^https?:/.test(location.protocol) && (/onrender\.com$/.test(h) || location.port === '3000')) return location.origin;
  return 'https://world-chaos-geopolitics.onrender.com';
}
function loadIO(url) {
  return new Promise((res, rej) => {
    if (window.__SN_FAKE_IO) return res(window.__SN_FAKE_IO);
    if (window.io) return res(window.io);
    const s = document.createElement('script'); s.src = url + '/vendor/socket.io.min.js';
    s.onload = () => window.io ? res(window.io) : rej(new Error('yok')); s.onerror = () => rej(new Error('Sunucuya ulaşılamadı'));
    document.head.appendChild(s);
  });
}
async function netConnect() {
  if (NET.sock) return NET.sock;
  const url = serverUrl();
  NET.status = 'Sunucuya bağlanılıyor... (sunucu uyuyorsa 1 dakika sürebilir)'; mpPanel();
  const ioF = await loadIO(url);
  const s = ioF(url + '/sn', { transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 800 });
  NET.sock = s;
  s.on('connect', () => { NET.status = ''; if (NET.code) s.emit('join', { code: NET.code, pid: NET.pid, name: MYNAME }, r => { if (!r.ok) netLost(r.err); }); });
  s.on('disconnect', () => { if (NET.on) toast('Bağlantı koptu, yeniden bağlanılıyor...', 3); });
  s.on('lobby', d => { NET.lobby = d; NET.ai = d.ai; for (const p of d.players) if (p.pid === NET.pid) { NET.host = p.host; NET.slot = p.slot; } if (S.ui === 'panel' && $('panel').querySelector('.mp')) mpPanel(); });
  s.on('start', d => onStart(d));
  s.on('h', m => onHostMsg(m));
  s.on('c', ({ pid, m }) => onClientMsg(pid, m));
  s.on('r', ({ pid, m }) => onRelay(pid, m));
  s.on('voice', ({ pid, a, r }) => onVoice(pid, a, r));
  s.on('rtc', ({ from, d }) => RTC.onSig(from, d));
  s.on('chat', m => chatAdd(m));
  s.on('pjoin', d => { RP.set(d.pid, mkRP(d)); btoast(d.name + ' oyuna katıldı', 3); netSendFull(d.pid); });
  s.on('pleave', d => { const p = RP.get(d.pid); RP.delete(d.pid); if (p) btoast(p.name + ' oyundan ayrıldı', 3); });
  s.on('handover', () => { if (NET.host && S.phase !== 'menu') NET.sock.emit('handed', snapshot()); });
  s.on('unhost', () => { NET.host = false; toast('Odanın kurucusu geri döndü, oyunu o yönetiyor.', 5); });
  s.on('host', d => { NET.host = true; toast(d.owner ? 'Kurucu olarak geri döndün. Oyunu sen yönetiyorsun.' : 'Kurucu ayrıldı. Oyunu sen devraldın!', 5); if (d.ck) { loadSnap(d.ck); } else if (d.started && S.phase !== 'menu') { startDay(false); } });
  return new Promise((res, rej) => { if (s.connected) return res(s); s.once('connect', () => res(s)); s.once('connect_error', e => { NET.status = 'Bağlanamadı: ' + (e && e.message || 'sunucu kapalı'); mpPanel(); }); });
}
function netLost(err) { toast(err || 'Odadan düşüldü', 4); NET.code = null; NET.on = false; mpPanel(); }
function mkRP(p) { return { pid: p.pid, name: p.name || 'Oyuncu', slot: p.slot || 0, x: 0, z: 0, tx: 0, tz: 0, yaw: 0, tyaw: 0, pitch: 0, zone: 'house', cr: 0, w: 'fist', fl: 0, hp: 100, alive: true, isRemote: true, lastNoiseT: -9, spd: 0, ph: 0, car: -1, talkT: -9, shotT: -9 }; }
const humansOut = () => { const L = []; if (P.zone === 'out' && P.alive && !P.zmb) L.push(P); for (const r of RP.values()) if (r.zone === 'out' && r.alive && !r.zmb) L.push(r); return L; };
function nearestHumanDist(x, z) { let d = 1e9; for (const h of humansOut()) d = Math.min(d, Math.hypot(h.x - x, h.z - z)); return d; }
const humansAlive = () => (P.alive && !P.zmb ? 1 : 0) + [...RP.values()].filter(r => r.alive && !r.zmb).length;

/* ---------- broadcast helpers ---------- */
function hsend(m, vol) { if (NET.on && NET.host && NET.sock) NET.sock.emit(vol ? 'hv' : 'h', m); }
function csend(m, vol) { if (NET.on && !NET.host && NET.sock) NET.sock.emit(vol ? 'cv' : 'c', m); }
function relay(m) { if (NET.on && NET.sock) NET.sock.emit('r', m); }
function bsay(who, txt, d, cls) { say(who, txt, d, cls); hsend({ t: 'e', k: 'say', who, txt, d, cls }); }
function btoast(t, d) { toast(t, d); hsend({ t: 'e', k: 'toast', txt: t, d }); }
function blocBig(t) { locBig(t); hsend({ t: 'e', k: 'loc', txt: t }); }
function hev(k, o) { hsend(Object.assign({ t: 'e', k }, o || {})); }

/* ---------- inventory / world diffs (client -> host) ---------- */
const NUMK = ['food', 'water', 'med', 'filters', 'batt', 'wood', 'metal', 'cash', 'cloth', 'chem', 'meat', 'dirty', 'flares', 'hide', 'bone', 'berry', 'narko', 'seed', 'saddle', 'fires'], FLAGK = ['mask', 'radio', 'flash', 'cards', 'walkie', 'nvg'], AMK = ['p', 's', 'r', 'a', 't', 'b'];
function invSnap(i) { return { n: NUMK.map(k => i[k] || 0), a: AMK.map(k => i.ammo[k] || 0), f: FLAGK.map(k => i[k]), w: Object.assign({}, i.w), notes: i.notes.slice() }; }
function resetBase() { NET.base = invSnap(S.inv); NET.known = { taken: Object.assign({}, S.taken), looted: Object.assign({}, S.looted), cut: Object.assign({}, S.cut), scrap: Object.assign({}, S.scrap) }; }
function clientDiff() {
  if (!NET.base) resetBase();
  const c = invSnap(S.inv), b = NET.base, d = {}; let any = false;
  NUMK.forEach((k, j) => { const v = c.n[j] - b.n[j]; if (v) { d[k] = v; any = true; } });
  AMK.forEach((k, j) => { const v = c.a[j] - b.a[j]; if (v) { (d.ammo = d.ammo || {})[k] = v; any = true; } });
  FLAGK.forEach((k, j) => { if (c.f[j] && !b.f[j]) { (d.set = d.set || {})[k] = 1; any = true; } });
  for (const w in c.w) if (c.w[w] && !b.w[w]) { (d.w = d.w || {})[w] = 1; any = true; }
  for (const n of c.notes) if (!b.notes.includes(n)) { (d.notes = d.notes || []).push(n); any = true; }
  for (const key of ['taken', 'looted', 'cut']) for (const k in S[key]) if (!NET.known[key][k]) { (d[key] = d[key] || []).push(k); NET.known[key][k] = 1; any = true; }
  for (const k in S.scrap) if (S.scrap[k] !== NET.known.scrap[k]) { (d.scrap = d.scrap || {})[k] = S.scrap[k]; NET.known.scrap[k] = S.scrap[k]; any = true; }
  NET.base = c;
  return any ? d : null;
}
function applyDiff(d) {
  const i = S.inv;
  for (const k of NUMK) if (d[k]) i[k] = Math.max(0, (i[k] || 0) + d[k]);
  if (d.ammo) for (const k of AMK) if (d.ammo[k]) i.ammo[k] = Math.max(0, (i.ammo[k] || 0) + d.ammo[k]);
  if (d.set) for (const k in d.set) if (FLAGK.includes(k)) i[k] = 1;
  if (d.w) for (const k in d.w) if (k in i.w) i.w[k] = 1;
  if (d.notes) for (const n of d.notes) if (!i.notes.includes(n) && n >= 1 && n <= 3) i.notes.push(n);
  for (const key of ['taken', 'looted', 'cut']) if (d[key]) for (const k of d[key]) { S[key][k] = 1; if (key === 'cut') { const t = TREES.find(t => t.id === k); if (t && t.col) t.col.dead = true; } }
  if (d.scrap) for (const k in d.scrap) S.scrap[k] = Math.min(S.scrap[k] == null ? 99 : S.scrap[k], +d.scrap[k]);
  NET.dirty = true;
}

/* ---------- host: snapshots ---------- */
const MTYPES = ['stalker', 'crawler', 'screamer', 'boss', 'brute', 'helper', 'butcher', 'jumper', 'dino'], MSTATES = ['idle', 'invest', 'sniff', 'chase', 'attack', 'slam', 'flee', 'leap', 'wander', 'graze', 'alert', 'roar', 'stalk', 'hunt', 'eat', 'sleep'];
function myState() { const c = P.car; return [NET.pid, r2(c ? c.x : P.x), r2(c ? c.z : P.z), r2(c ? c.yaw + P.lookYaw : P.yaw), r2(P.pitch), P.zone, P.crouch ? 1 : 0, P.w, P.flOn ? 1 : 0, P.alive ? (P.zmb ? 3 : P.down ? 2 : 1) : 0, Math.round(P.hp), c ? CARS.indexOf(c) : -1, MIC.talk ? 1 : 0, P.hidden ? 1 : 0, P.zmb === 2 ? 1 : 0]; }
function hostSnap() {
  const pl = [myState()];
  for (const r of RP.values()) pl.push([r.pid, r2(r.x), r2(r.z), r2(r.yaw), r2(r.pitch), r.zone, r.cr, r.w, r.fl, r.alive ? (r.zmb ? 3 : r.down ? 2 : 1) : 0, r.hp, r.car, r.talk ? 1 : 0, r.hd ? 1 : 0, r.trz ? 1 : 0]);
  return {
    t: 's', ph: S.phase, cnt: S.count != null ? r2(S.count) : null, day: S.day, clk: r2(S.clock), sg: S.siege ? r2(S.siege.t) : null, pl,
    m: MONS.map(m => [m.id, MTYPES.indexOf(m.type), r2(m.x), r2(m.z), r2(m.yaw), MSTATES.indexOf(m.state), m.alive ? 1 : 0, r2(m.spd), m.stun > 0 ? 1 : 0, m.sacs ? m.sacs.map(v => Math.max(0, Math.round(v))) : 0, r2(m.atkT || 0), r2(m.y || 0), m.dino ? m.sp : -1, ...(m.dino && (m.tamed || m.ko || m.alpha || m.bola > 0) ? [(m.tamed ? 1 : 0) | (m.ko ? 2 : 0) | (m.alpha ? 4 : 0) | (m.saddle ? 8 : 0), m.rider || 0, m.name || 0, r2(m.g || 1), Math.round(m.tame || 0), m.ko ? Math.round(m.torp / m.maxTorp * 100) : 0, Math.max(0, ORDS.indexOf(m.ord)), m.sex || 0, m.lvl || 0, Math.round(m.hp / m.maxhp * 100)] : [])]),
    a: ALLY.map((a, i) => [i, a.sold ? -1 : RIG.friends.indexOf(a.rig), r2(a.x), r2(a.z), r2(a.yaw), a.alive ? 1 : 0, Math.round(a.hp), a.zone, r2(a.spd || 0), a.shots || 0, a.inCar ? 1 : 0, a.inside ? 1 : 0, a.name, a.maxhp]),
    c: CARS.map(c => [c.type, r2(c.x), r2(c.z), r2(c.yaw), c.dead ? 1 : 0, Math.round(c.hp), r2(c.spd), c.driver || ''])
  };
}
function hostSlow() {
  return { t: 'w', drops: S.drops || [], inv: S.inv, taken: S.taken, looted: S.looted, cut: S.cut, scrap: S.scrap, flags: S.flags, heard: S.heard, morale: S.morale, kills: S.kills, st: STRUCTS.map(s => [s.id, s.type, s.x, s.z, s.rot, Math.round(s.hp)]), heli: HELI ? 1 : 0, sgr: STRANGERS.map(s => [s.id, r2(s.x), r2(s.z), r2(s.yaw), s.model, s.st === 'leave' ? 1 : 0, s.kind]), dog: DOG ? [r2(DOG.x), r2(DOG.z), r2(DOG.yaw), DOG.st === 'follow' ? 1 : 0, DOG.zone, r2(DOG.spd || 0)] : 0, cup: CARS.map(c => c.up || 0) };
}
function netSendFull(pid) { if (!NET.sock || !NET.host) return; NET.sock.emit('to', { pid, m: { t: 'full', ph: S.phase, ck: snapshot() } }); NET.dirty = true; }
function netHost(dt) {
  if (!NET.on || !NET.host || !NET.sock || S.phase === 'menu') return;
  NET.sendT -= dt; NET.slowT -= dt;
  if (NET.sendT <= 0) { NET.sendT = 1 / 12; hsend(hostSnap(), true); }
  if (NET.slowT <= 0 || (NET.dirty && NET.slowT < .75)) { NET.slowT = 1; NET.dirty = false; hsend(hostSlow()); }
  // herkes bayıldıysa
  if (S.phase !== 'ending' && humansAlive() === 0) { NET.allDeadT = (NET.allDeadT || 0) + dt; if (NET.allDeadT > 3) { NET.allDeadT = 0; ending('olum'); } } else NET.allDeadT = 0;
}
function onClientMsg(pid, m) {
  if (!NET.host || !m) return;
  let r = RP.get(pid);
  if (!r) { const lp = NET.lobby && NET.lobby.players.find(p => p.pid === pid); r = mkRP(lp || { pid }); RP.set(pid, r); }
  switch (m.t) {
    case 'p':
      r.x = m.x; r.z = m.z; r.yaw = m.yaw; r.pitch = m.pi; r.zone = m.zone; r.cr = m.cr; r.w = m.w; r.fl = m.fl; r.hp = m.hp; r.alive = !!m.al; r.down = m.al === 2; r.zmb = m.al === 3; r.hd = !!m.hd; r.trz = !!m.trz; r.talk = m.tk; r.car = m.car; r.ry = m.ry || 0;
      if (m.car >= 0 && CARS[m.car]) { const c = CARS[m.car]; c.x = m.x; c.z = m.z; c.yaw = m.cy; c.hp = m.chp; c.spd = m.cs; c.dead = !!m.cd; c.driver = pid; }
      break;
    case 'd': applyDiff(m.d); break;
    case 'n': if (S.phase !== 'menu') noise(m.x, m.z, Math.min(70, m.r), r, !!m.l); break;
    case 'hit': {
      const mon = MONS.find(x => x.id === m.id); if (!mon || !mon.alive) break;
      if (m.sac >= 0 && mon.sacs) { mon.sacs[m.sac] -= m.d; if (mon.sacs[m.sac] <= 0) { AU.roar(1); btoast('Kese patladı! (' + mon.sacs.filter(v => v > 0).length + ' kaldı)', 3); } if (mon.sacs.every(v => v <= 0)) killMon(mon); else { mon.state = 'chase'; mon.src = r; } }
      else if (mon.type !== 'boss') hitMon(mon, m.d, r.x, r.z, r, m.hx, m.hy, m.hz);
      break;
    }
    case 'act': hostAct(r, m); break;
  }
}
function hostAct(r, m) {
  if (hostAct2(m.a, m, r.pid)) return;
  if (m.a === 'radio') { if (P.zone === 'bunker' || r.zone === 'bunker') playRadio(); }
  else if (m.a === 'craftw') { craftWorld(m.k === 'armored' ? 'armored' : m.k === 'fix' ? 'fix' : 'pickup'); }
  else if (m.a === 'unbuild') { const st = STRUCTS.find(s => s.id === m.id); if (st) removeStruct(st); }
  else if (m.a === 'build') { placeStruct(m.type | 0, +m.x, +m.z, m.rot ? 1 : 0); NET.dirty = true; noise(m.x, m.z, 12, r); }
  else if (m.a === 'buy') { const it = SHOP[m.who] && SHOP[m.who].items[m.i]; if (it && (!it.c || it.c())) it.g(S.inv); NET.dirty = true; }
  else if (m.a === 'car') { const c = CARS[m.i]; if (c) c.driver = m.on ? r.pid : null; }
  else if (m.a === 'sleep') { if (P.zmb && S.phase === 'day') { btoast(r.name + ' günü bitirdi.', 3); sleep('full'); } else toast(r.name + ' yatmak istiyor. Günü bitirmek için yatağa yat.', 4); }
  else if (m.a === 'final') toast(r.name + ' helikopterin yanında. Kararı sen ver!', 4);
  else if (m.a === 'shut' && S.phase === 'scramble' && S.count > 3) { S.count = .01; btoast(r.name + ' kapıyı kilitledi!', 3); }
}
function hurtAny(t, dmg, m) {
  if (t === P) hurtPlayer(dmg, m);
  else if (t.isRemote) { if (NET.sock) NET.sock.emit('to', { pid: t.pid, m: { t: 'e', k: 'hurt', d: dmg, boss: m && m.type === 'boss' ? 1 : 0 } }); const s = spat(t.x, t.z); AU.hurt(); blood(t.x, 1.3, t.z, 8); }
  else if (t.dino) tamedHurt(t, dmg, m);
  else hurtAlly(t, dmg);
}

/* ---------- client ---------- */
function netClient(dt) {
  if (!isClient() || !NET.sock) return;
  NET.sendT -= dt; NET.slowT -= dt;
  if (NET.sendT <= 0) {
    NET.sendT = 1 / 12; const c = P.car;
    csend({ t: 'p', x: r2(c ? c.x : P.x), z: r2(c ? c.z : P.z), yaw: r2(c ? c.yaw + P.lookYaw : P.yaw), pi: r2(P.pitch), zone: P.zone, cr: P.crouch ? 1 : 0, w: P.w, fl: P.flOn ? 1 : 0, hp: Math.round(P.hp), al: P.alive ? (P.zmb ? 3 : P.down ? 2 : 1) : 0, hd: P.hidden ? 1 : 0, trz: P.zmb === 2 ? 1 : 0, tk: MIC.talk ? 1 : 0, car: c ? CARS.indexOf(c) : -1, cy: c ? r2(c.yaw) : 0, chp: c ? Math.round(c.hp) : 0, cs: c ? r2(c.spd) : 0, cd: c && c.dead ? 1 : 0, ry: r2(P.y || 0) }, true);
  }
  if (NET.slowT <= 0) { NET.slowT = .25; const d = clientDiff(); if (d) csend({ t: 'd', d }); }
}
function applyPlayers(pl) {
  const seen = new Set();
  for (const a of pl) {
    if (a[0] === NET.pid) continue; seen.add(a[0]);
    let r = RP.get(a[0]); if (!r) { const lp = NET.lobby && NET.lobby.players.find(p => p.pid === a[0]); r = mkRP(lp || { pid: a[0] }); r.x = a[1]; r.z = a[2]; RP.set(a[0], r); }
    r.tx = a[1]; r.tz = a[2]; r.tyaw = a[3]; r.pitch = a[4]; r.zone = a[5]; r.cr = a[6]; r.w = a[7]; r.fl = a[8]; r.alive = !!a[9]; r.down = a[9] === 2; r.zmb = a[9] === 3; r.hp = a[10]; r.car = a[11]; r.talk = a[12]; r.hd = !!a[13]; r.trz = !!a[14];
  }
  for (const k of RP.keys()) if (!seen.has(k)) RP.delete(k);
}
function onHostMsg(m) {
  if (!m || NET.host) return;
  if (m.t === 's') {
    if (S.phase === 'menu' || S.phase === 'ending') return;
    if (m.cnt != null) S.count = m.cnt; S.day = m.day; if (Math.abs(S.clock - m.clk) > .1) S.clock = m.clk; if (m.sg != null && S.siege) S.siege.t = m.sg;
    applyPlayers(m.pl);
    // monsters
    const byId = new Map(MONS.map(x => [x.id, x])), next = [];
    for (const a of m.m) {
      let x = byId.get(a[0]);
      const type = MTYPES[a[1]];
      if (!x) { x = { id: a[0], type, x: a[2], z: a[3], yaw: a[4], hp: 1, alive: true, hitN: 0, state: 'idle', ph: R() * 9, sc: MDEF[type] ? MDEF[type].sc : 1, spd: 0, dead: 0, voice: rr(1, 5), leanX: 0, stun: 0 }; }
      const prevState = x.state, prevAlive = x.alive;
      x.tx_ = a[2]; x.tz_ = a[3]; x.tyaw = a[4]; x.state = MSTATES[a[5]]; x.alive = !!a[6]; x.spd = a[7]; x.stun = a[8] ? .1 : 0; if (a[9]) x.sacs = a[9]; x.atkT = a[10]; x.y = a[11] || 0; if (a[12] >= 0 && type === 'dino') { x.dino = 1; x.sp = a[12]; x.sc = DINOS[x.sp].sc; if (a.length > 13) { const f = a[13]; x.tamed = f & 1; x.ko = f & 2 ? 1 : 0; x.alpha = f & 4 ? 1 : 0; x.saddle = f & 8 ? 1 : 0; x.rider = a[14]; x.name = a[15] || ''; x.g = a[16]; x.tame = a[17]; x.torpP = a[18]; x.ord = ORDS[a[19]]; x.sex = a[20]; x.lvl = a[21]; x.hpP = a[22]; } else { x.tamed = x.ko = x.alpha = x.saddle = 0; x.rider = 0; x.g = 1; } }
      if (x.alive && prevState !== x.state) { const s = spat(x.x, x.z); if (x.state === 'attack') AU.screech(s[0] * .8, s[1]); else if (x.state === 'chase' && prevState !== 'attack') { if (x.type === 'boss') AU.roar(.5 + s[0] * .5); else if (s[2] < 40) { AU.scream(Math.min(1.2, s[0] * 1.4 + .25), s[1]); x.voice = rr(.8, 1.6); } else AU.growl(s[0] * .9, s[1], x.type === 'crawler' ? 1.5 : 1); } }
      if (prevAlive && !x.alive) { const s = spat(x.x, x.z); AU.die(s[0] * 1.1, s[1]); blood(x.x, 1 * x.sc, x.z, 18); x.dead = 0; }
      next.push(x);
    }
    MONS = next;
    // allies
    for (const a of m.a) {
      let al = ALLY[a[0]];
      if (!al) { al = mkAlly(a[1] < 0 ? 0 : a[1], a[1] < 0, a[2], a[3]); ALLY[a[0]] = al; al.shots = a[9]; }
      al.name = a[12]; al.maxhp = a[13]; al.rig = a[1] < 0 ? RIG.soldier : RIG.friends[a[1]];
      al.tx_ = a[2]; al.tz_ = a[3]; al.tyaw = a[4]; al.zone = a[7]; al.spd = a[8]; al.inCar = !!a[10]; al.inside = !!a[11]; al.hp = a[6];
      if (al.alive && !a[5]) { al.deadT = 0; } al.alive = !!a[5];
      if (a[9] > (al.shots || 0)) { al.shots = a[9]; al.shootT = .6; if (al.zone === P.zone) { const s = spat(al.x, al.z); AU.shot(al.sold ? 'r' : 'p', s[0] * .75, s[1]); } }
    }
    ALLY.length = m.a.length;
    // cars
    m.c.forEach((a, i) => {
      let c = CARS[i]; if (!c) { c = mkCar(a[0], a[1], a[2], a[3]); CARS[i] = c; }
      c.dead = !!a[4]; c.driver = a[7];
      if (c !== P.car) { c.tx_ = a[1]; c.tz_ = a[2]; c.tyaw = a[3]; c.hp = a[5]; c.spd = a[6]; }
    });
    return;
  }
  if (m.t === 'w') {
    const pend = clientDiff(); if (pend) csend({ t: 'd', d: pend }); // bekleyen değişiklikleri önce gönder
    const mag = S.inv.mag; S.inv = m.inv; S.inv.mag = mag;
    if (m.dog) { if (!DOG) DOG = {}; if (DOG.x == null) { DOG.x = m.dog[0]; DOG.z = m.dog[1]; } Object.assign(DOG, { tx: m.dog[0], tz: m.dog[1], yaw: m.dog[2], st: m.dog[3] ? 'follow' : 'stray', zone: m.dog[4], spd: m.dog[5] }); } else if (m.dog === 0) DOG = null;
    if (m.cup) m.cup.forEach((u, i) => { if (CARS[i]) CARS[i].up = u; });
    if (m.sgr) { const keep = new Map(STRANGERS.map(s => [s.id, s])); STRANGERS.length = 0; for (const a of m.sgr) { const s = keep.get(a[0]) || { id: a[0] }; Object.assign(s, { x: a[1], z: a[2], yaw: a[3], model: a[4], st: a[5] ? 'leave' : 'idle', spd: a[5] ? 4 : 0, kind: a[6] }); STRANGERS.push(s); } }
    for (const key of ['taken', 'looted', 'cut']) S[key] = Object.assign({}, S[key], m[key]);
    for (const k in m.scrap) S.scrap[k] = Math.min(S.scrap[k] == null ? 99 : S.scrap[k], m.scrap[k]);
    resetBase();
    for (const t of TREES) if (t.col) t.col.dead = !!S.cut[t.id];
    S.drops = m.drops || []; S.flags = m.flags; S.heard = m.heard; S.morale = m.morale; S.kills = m.kills;
    if (m.heli && !HELI) HELI = { t: 0 };
    // yapılar
    const want = new Map(m.st.map(a => [a[0], a]));
    for (let i = STRUCTS.length - 1; i >= 0; i--) { const s = STRUCTS[i]; const a = want.get(s.id); if (!a) { s.col.dead = true; if (s.light) s.light.on = false; STRUCTS.splice(i, 1); } else { s.hp = a[5]; want.delete(s.id); } }
    for (const a of want.values()) placeStruct(a[1], a[2], a[3], a[4], a[5], a[0]);
    return;
  }
  if (m.t === 'full') { if (m.ph === 'intro' || m.ph === 'scramble') { startNewGame(); } else { loadSnap(m.ck); } return; }
  if (m.t === 'e') onEvent(m);
}
function onEvent(m) {
  switch (m.k) {
    case 'say': say(m.who, m.txt, m.d, m.cls); break;
    case 'toast': toast(m.txt, m.d); break;
    case 'loc': locBig(m.txt); break;
    case 'cine': if (S.phase !== 'menu') { if (/^d/.test(m.id)) { S.flags.dino = 1; setModeNames(true); ensureDino().then(() => cinePlay(m.id, m.d || {})); } else cinePlay(m.id, m.d || {}); } break;
    case 'lvup': arkLvFx(m.lv); break;
    case 'dday': S.day = m.day; S.clock = 7; S.phase = 'day'; locBig('GÜN ' + S.day + ' / 100'); setTimeout(() => scientistMsg(S.day), 4200); break;
    case 'cineskip': cineEnd(true); break;
    case 'scr': if (CS.on && CS.id === 'intro') cineEnd(true); if (S.phase === 'intro') { SUBQ.length = 0; subCur = null; startScramble(); } break;
    case 'blast': if (S.phase === 'scramble') blast(); break;
    case 'day': closePanel(); fade(() => startDay(m.first), m.txt || ''); break;
    case 'night': panel(`<h2>Gece</h2>${m.log.map(l => `<p>${l}</p>`).join('')}<p class="dim">Kurucu sabahı bekliyor...</p>`); P.hp = clamp(P.hp + m.dh, 5, 100); P.rad = Math.max(0, P.rad - 45); break;
    case 'radio': radioRun(m.b, m.lines); break;
    case 'siege': startSiege(true); break;
    case 'siegeEnd': toast('ŞAFAK SÖKTÜ. Dayanabildin!', 5); setTimeout(() => toBunker(), 2500); break;
    case 'end': ending(m.end); break;
    case 'hurt': if (P.alive) hurtPlayer(m.d, m.boss ? null : { type: 'x' }); break;
    case 'revive': reviveMe(m.by); break;
    case 'traitor': becomeTraitor(m.d); break;
    case 'exile': exileMe(); break;
    case 'zhurt': zmbHurt(m.d); break;
    case 'ach': unlock(m.id); break;
    case 'dog': if (m.k === 'growl') dogGrowl(m.x, m.z); else if (m.k === 'dead') toast('Karabaş öldü...', 5); break;
    case 'jump': jumpscare(); break;
    case 'snd': { const s = spat(m.x, m.z); if (m.s === 'roar') AU.roar(m.v || 1); else if (m.s === 'boom') AU.boom(); shake(m.sh || 0); break; }
  }
}
function onRelay(pid, m) {
  if (!m) return; const r = RP.get(pid); if (r && m.k === 'vr') { r.vr = !!m.on; return; } if (!r || r.zone !== P.zone) return;
  const s = spat(r.x, r.z);
  if (m.k === 'shot') { AU.shot(m.a, s[0] * .9, s[1]); r.shotT = T; part(r.x - Math.sin(r.yaw) * .7, 1.45, r.z - Math.cos(r.yaw) * .7, 0, 0, 0, .06, [1, .85, .5], 14, 0, true); }
  else if (m.k === 'flare') flareSpawn(m, false);
  else if (m.k === 'fire') fireSpawn(m);
  else if (m.k === 'zswing') { r.atkT = T; AU.snarl(s[0], s[1]); }
  else if (m.k === 'down') { say(r.name, 'Vuruldum! Yerdeyim, kaldırın beni!', 3); AU.hurt(); }
  else if (m.k === 'shout') { AU.tone('sawtooth', 220, 160, .5, .4 * s[0], s[1], .5, .03, 0, [6, 8]); say(r.name, 'HEEEEY!', 1.2); }
  else if (m.k === 'swing') AU.swing();
}

/* ---------- client: interpolation ---------- */
function interpWorld(dt) {
  const k = Math.min(1, dt * 10);
  for (const m of MONS) {
    if (m.tx_ != null) { m.x += (m.tx_ - m.x) * k; m.z += (m.tz_ - m.z) * k; m.yaw = lerpA(m.yaw, m.tyaw, k); }
    if (!m.alive) { m.dead += dt; continue; }
    m.ph += dt * Math.max(m.spd, .3) * (m.type === 'crawler' ? 3.4 : 2.3);
    m.voice -= dt;
    if (m.voice <= 0) { const ch = m.state === 'chase'; m.voice = ch ? rr(1.1, 2.4) : rr(2.5, 6); const s = spat(m.x, m.z); if (s[2] < 50 && P.zone === 'out') { if (m.type === 'helper') AU.helpz(s, ch); else if (m.type === 'boss') AU.roar(s[0] * .6); else if (ch) { if (R() < .55) AU.scream(Math.min(1.2, s[0] * 1.3 + .15), s[1]); else AU.snarl(s[0] * 1.2 + .1, s[1]); } else if (R() < .25) AU.growl(s[0] * .8, s[1], m.type === 'crawler' ? 1.5 : 1); else AU.clicks(s[0] * 1.1, s[1]); } }
    if (m.state === 'chase' && m.spd > 3) { m.stepT2 = (m.stepT2 || 0) + dt * m.spd * .55; if (m.stepT2 > 1) { m.stepT2 = 0; const s = spat(m.x, m.z); if (s[2] < 25) AU.step(Math.min(1.4, s[0] * 2), true); } }
  }
  for (const a of ALLY) { if (!a || a.tx_ == null) continue; a.x += (a.tx_ - a.x) * k; a.z += (a.tz_ - a.z) * k; a.yaw = lerpA(a.yaw, a.tyaw, k); a.ph += dt * (a.spd || 0) * 2.4; a.shootT = (a.shootT || 0) - dt; if (!a.alive) a.deadT = (a.deadT || 0) + dt; }
  for (const c of CARS) if (c !== P.car && c.tx_ != null) { c.x += (c.tx_ - c.x) * k; c.z += (c.tz_ - c.z) * k; c.yaw = lerpA(c.yaw, c.tyaw, k); }
}
function interpRP(dt) {
  const k = Math.min(1, dt * 10);
  for (const r of RP.values()) {
    if (isClient()) { const ox = r.x, oz = r.z; r.x += (r.tx - r.x) * k; r.z += (r.tz - r.z) * k; r.yaw = lerpA(r.yaw, r.tyaw, k); r.spd = Math.hypot(r.x - ox, r.z - oz) / Math.max(dt, .001); }
    else { r.spd = lerp(r.spd || 0, Math.hypot(r.x - (r.px || r.x), r.z - (r.pz || r.z)) / Math.max(dt, .001), .2); r.px = r.x; r.pz = r.z; }
    r.ph += dt * Math.min(r.spd, 7) * 2.4;
  }
}
function rpPose(r) {
  const p = clearPose();
  if (!r.alive) { p.rx = 1.5; p.aL = .3; return p; }
  const s = clamp(r.spd / 5, 0, 1); poseWalk(p, r.ph, s * .75, s * .7);
  if (r.w !== 'fist' && r.w !== 'axe') { p.aR = 1.4 + clamp(-r.pitch, -.6, .6) * -.6; p.fR = .15; p.aL = 1.3; p.aLz = -.35; p.fL = .35; }
  if (r.cr) { p.lean = -.3; p.kL -= .5; p.kR -= .5; p.lL += .3; p.lR += .3; }
  p.hx = -clamp(r.pitch, -.8, .8) * .6;
  return p;
}

/* ---------- name tags ---------- */
const _tv = new THREE.Vector3();
/* ---------- text chat ---------- */
const CHAT = { log: [], open: false };
function chatAdd(m) {
  const t = performance.now(); CHAT.log.push({ n: m.sys ? '' : m.n, t: m.t, sys: !!m.sys, at: t }); if (CHAT.log.length > 40) CHAT.log.shift();
  const r = m.pid && RP.get(m.pid); if (r) { r.chat = m.t.slice(0, 60); r.chatT = T; }
  if (m.pid && m.pid !== NET.pid && !CHAT.open) AU.ui && AU.ui();
  chatDraw();
}
function chatDraw() {
  const el = $('chatlog'); if (!el) return; const now = performance.now();
  const rows = CHAT.log.filter(x => CHAT.open || now - x.at < 12000).slice(CHAT.open ? -12 : -6);
  el.innerHTML = rows.map(x => `<div class="${x.sys ? 'sys' : ''}" style="opacity:${CHAT.open ? 1 : Math.min(1, (12000 - (now - x.at)) / 2000)}">${x.n ? `<b>${escH(x.n)}:</b> ` : ''}${escH(x.t)}</div>`).join('');
  el.classList.toggle('open', CHAT.open);
}
function chatOpen() {
  if (!NET.on || !NET.sock || !NET.code) { toast('Yazılı sohbet çok oyunculu odalarda', 2); return; }
  CHAT.open = true; const f = $('chatf'); f.hidden = false; try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
  const i = $('chatin'); i.value = ''; setTimeout(() => i.focus(), 30); chatDraw();
}
function chatClose() { CHAT.open = false; $('chatf').hidden = true; $('chatin').blur(); chatDraw(); }
function chatSend() {
  const i = $('chatin'), t = i.value.trim(); if (t && NET.sock) NET.sock.emit('chat', t.slice(0, 140)); chatClose();
}
setInterval(() => { if (CHAT.log.length && !CHAT.open) chatDraw(); }, 1000);
function drawTags() {
  const box = $('tags'); if (!box) return;
  if (!NET.on || S.phase === 'menu') { if (box.innerHTML) box.innerHTML = ''; return; }
  let html = '';
  for (const r of RP.values()) {
    if (r.zone !== P.zone || r.car >= 0) continue;
    const x = r.x, y = 2.05, z = r.z; const d = Math.hypot(x - P.x, z - P.z); if (d > 45) continue;
    _tv.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); if (_tv.z > -.3) continue; _tv.applyMatrix4(camera.projectionMatrix);
    const sx = (_tv.x * .5 + .5) * innerWidth, sy = (1 - (_tv.y * .5 + .5)) * innerHeight;
    html += `<div class="tag${r.alive ? '' : ' dead'}" style="transform:translate(${sx | 0}px,${sy | 0}px)">${r.chat && T - r.chatT < 5 ? `<i class="bub">${escH(r.chat)}</i>` : ''}${r.talk || T - r.talkT < .4 ? '◉ ' : ''}${escH(r.name)}${r.alive ? '' : ' (baygın)'}</div>`;
  }
  if (box.innerHTML !== html) box.innerHTML = html;
}
const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* ---------- lobby UI ---------- */
function mpPanel() {
  if (!S) return;
  const L = NET.lobby;
  if (!NET.code || !L) {
    if (NET.rooms == null && !NET.listing) mpRefresh();
    const R = NET.rooms || [];
    const card = r => `<div class="rm ${r.live ? 'on' : ''}"><div><b>${r.locked ? ic('shield') : ''}${escH(r.name || r.code)}</b><span>${r.live ? `<em class="live">● ${r.players}/${r.max} içeride</em>` : `<em>uyuyor</em>`} · Gün ${r.day || 1} · ${escH(r.owner || '')}</span>${r.names ? `<small>${escH(r.names)}</small>` : ''}</div>
      <div class="rb">${NET.needPass === r.code ? `<input id="rp_${r.code}" type="password" maxlength="32" placeholder="şifre" autocomplete="off">` : ''}<button class="pri" data-a="mpjoinc" data-v="${r.code}">${r.live ? 'Katıl' : 'Uyandır'}</button>${r.mine && !r.live ? `<button class="ghost" data-a="mpdel" data-v="${r.code}">Sil</button>` : ''}</div></div>`;
    panel(`<div class="mp"><h2>Arkadaşlarla oyna</h2>
    <label class="fld">Adın<input id="mpName" maxlength="16" value="${escH(MYNAME)}" placeholder="Takma adın" autocomplete="off"></label>
    <h3>Odalar <button class="ghost sm" data-a="mprefresh">Yenile</button></h3>
    <div class="rooms">${NET.listing && !R.length ? '<p class="dim">Odalar yükleniyor...</p>' : R.length ? R.map(card).join('') : '<p class="dim">Şu an açık ya da kayıtlı oda yok. İlk odayı sen kur!</p>'}</div>
    ${NET.persistent === false && R.length ? '<p class="dim">Not: sunucunun veritabanı kapalı, odalar sunucu yeniden başlayınca silinir.</p>' : ''}
    <h3>Yeni oda kur</h3>
    <label class="fld">Oda adı<input id="mpRoom" maxlength="24" placeholder="${escH(MYNAME)} sığınağı" autocomplete="off"></label>
    <label class="fld">Şifre (isteğe bağlı)<input id="mpPass" type="password" maxlength="32" placeholder="boş bırakırsan herkes girebilir" autocomplete="off"></label>
    <div class="row"><button class="pri" data-a="mpcreate">Oda kur</button></div>
    <h3>Kodla katıl</h3>
    <label class="fld">Oda kodu<input id="mpCode" maxlength="5" placeholder="ÖRN: KX7Q2" autocomplete="off" style="text-transform:uppercase;letter-spacing:.3em"></label>
    ${NET.needPass && !R.some(r => r.code === NET.needPass) ? `<label class="fld">Şifre<input id="mpPass2" type="password" maxlength="32" autocomplete="off"></label>` : ''}
    <div class="row"><button data-a="mpjoin">Odaya katıl</button><button class="ghost" data-a="close">Geri</button></div>
    <p class="dim">Oyundan herkes çıkınca dünya kapanmaz, uyur. Listeden "Uyandır" deyip kaldığınız günden devam edersiniz.</p>
    ${NET.status ? `<p class="dim warn">${escH(NET.status)}</p>` : ''}</div>`); return;
  }
  const me = L.players.find(p => p.pid === NET.pid), host = me && me.host;
  const rows = L.players.map(p => `<li><b>${escH(p.name)}</b><span>${p.host ? 'kurucu' : ''}${p.on ? '' : ' · bağlantı yok'}</span></li>`).join('');
  panel(`<div class="mp"><p class="kick">${L.locked ? ic('shield') + ' ' : ''}${escH(L.name || 'ODA')} · ODA KODU</p><h1 class="code">${L.code}</h1>
  <p class="dim">Bu kodu arkadaşlarına at. Uygulamada "Arkadaşlarla oyna" › kodu yaz › Katıl.</p>
  <ul class="team">${rows}</ul>
  <h3>Yapay zekâ arkadaş</h3>
  <div class="row">${host ? `<button data-a="ai-">−</button><button class="ghost" disabled>${L.ai} kişi</button><button data-a="ai+">+</button>` : `<p class="dim">${L.ai} yapay zekâ arkadaş katılacak.</p>`}</div>
  <div class="row">${host ? `<button class="pri" data-a="mpstart">${L.started ? 'YENİDEN BAŞLAT' : 'BAŞLAT'} (${L.players.length} kişi)</button><button data-a="rules">Kurallar: ${DIFF_N[SET.ng.diff]}${SET.ng.hc ? ' · Hardcore' : ''}${SET.ng.traitor ? ' · Hain' : ''}</button>` : `<p class="dim">${L.started ? 'Oyun sürüyor, katılınıyor...' : 'Kurucunun başlatması bekleniyor...'}</p>`}
  <button class="ghost" data-a="mpcopy">Kodu kopyala</button><button class="ghost" data-a="mpleave">Odadan çık</button></div>
  <p class="dim">Mikrofon: menüden ya da oyunda T tuşu / MİK butonu. Yakınındakiler seni duyar... mutantlar da.</p></div>`);
}
/* name filter (same as the server's) for an instant warning */
const LEET = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '9': 'g', '6': 'g' };
const TR = { 'ş': 's', 'ç': 'c', 'ğ': 'g', 'ö': 'o', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u', 'İ': 'i' };
// kelimenin herhangi bir yerinde geçerse
const ROOTS = ['orospu', 'orspu', 'oruspu', 'orosbu', 'yarrak', 'yarak', 'yarra', 'yarrag', 'amcik', 'amcig', 'amina', 'aminak', 'aminako', 'aminiz', 'amini', 'amk', 'amq', 'pezevenk', 'pezeveng', 'kahpe', 'kaltak', 'fahise', 'gavat', 'ibne', 'yavsak', 'serefsiz', 'dalyarak', 'dalyarrak', 'tasak', 'dassak', 'tassak', 'sakso', 'porno', 'porn', 'seks', 'sex', 'penis', 'vajina', 'vagina', 'klitoris', 'tecavuz', 'pedofil', 'sikis', 'siktir', 'sikti', 'sikik', 'sikiy', 'sikey', 'sikec', 'sikerim', 'sikeri', 'siken', 'sikim', 'sikin', 'sikmek', 'sokuk', 'gotveren', 'gotunu', 'gotun', 'gotlek', 'gotos', 'kancik', 'puşt', 'pust', 'oc', 'ananı', 'anani', 'anasini', 'bacini', 'bacin', 'fuck', 'fuk', 'shit', 'bitch', 'dick', 'cock', 'cunt', 'pussy', 'whore', 'slut', 'nigg', 'nigga', 'faggot', 'rape', 'hitler', 'nazi', 'ocalan', 'pkk', 'isid', 'isis', 'daes', 'feto', 'teror'];
// tek başına bir kelimeyse (başka kelimelerin içinde masum olabilir)
const WORDS = ['aq', 'amq', 'mk', 'sg', 'oc', 'pic', 'got', 'am', 'apo', 'sik', 'sok', 'yarrak', 'meme', 'gay', 'lez', 'ass', 'yarak'];
function norm(s, keepDotless) {
  let t = String(s || '').toLocaleLowerCase('tr');
  t = [...t].map(c => LEET[c] || (keepDotless && c === 'ı' ? 'ı' : c === 'ı' ? 'i' : TR[c] || c)).join('');
  return t;
}
function badName(s) {
  if (!s) return false;
  for (const keep of [false, true]) {
    const t = norm(s, keep);
    const flat = t.replace(/[^a-zı]/g, '').replace(/(.)\1+/g, '$1');
    const words = t.split(/[^a-zı]+/).filter(Boolean).map(w => w.replace(/(.)\1+/g, '$1'));
    // "sik" ailesi yalnızca ı korunmuş halde: "sıkıntı" masum kalsın
    for (const r of ROOTS) { if (r.length <= 2) continue; if (/^sik/.test(r) && !keep) continue; if (flat.includes(r)) return true; }
    for (const w of WORDS) if (words.includes(w) || flat === w) return true;
  }
  return false;
}

// Sohbet: küfürlü kelimeleri yıldızla kapatır (tek tek ve harf harf aralıklı yazılanlar dahil)
function censor(text) {
  const toks = String(text || '').split(/(\s+)/);
  const star = w => w.replace(/[^\s]/g, '*');
  for (let i = 0; i < toks.length; i++) if (toks[i].trim() && badName(toks[i])) toks[i] = star(toks[i]);
  // "o r o s p u" gibi aralıklı yazım
  const idx = []; for (let i = 0; i < toks.length; i++) if (toks[i].trim()) idx.push(i);
  for (let a = 0; a < idx.length; a++) {
    if (toks[idx[a]].replace(/[^\p{L}\d]/gu, '').length > 2) continue;
    let b = a, joined = ''; while (b < idx.length && toks[idx[b]].replace(/[^\p{L}\d]/gu, '').length <= 2) { joined += toks[idx[b]]; b++; }
    if (b - a >= 2 && badName(joined)) for (let k = a; k < b; k++) toks[idx[k]] = star(toks[idx[k]]);
    a = b - 1;
  }
  return toks.join('');
}

async function mpCreate() {
  MYNAME = ($('mpName') && $('mpName').value.trim()) || MYNAME || 'Oyuncu'; try { localStorage.setItem('sn_name', MYNAME); } catch (e) { }
  if (badName(MYNAME)) { NET.status = 'Bu isim kullanılamaz: küfür, +18 ya da hakaret içeren isimler yasak.'; mpPanel(); return; }
  if (badName($('mpRoom') && $('mpRoom').value)) { NET.status = 'Bu oda adı kullanılamaz.'; mpPanel(); return; }
  try { await netConnect(); } catch (e) { NET.status = 'Sunucuya ulaşılamadı. İnternetini kontrol et.'; mpPanel(); return; }
  const room = ($('mpRoom') && $('mpRoom').value.trim()) || '', pass = ($('mpPass') && $('mpPass').value) || '';
  NET.sock.emit('create', { pid: NET.pid, name: MYNAME, ai: 1, room, pass }, r => { if (!r.ok) { NET.status = r.err; mpPanel(); return; } NET.code = r.code; NET.host = true; NET.slot = 0; mpPanel(); });
}
async function mpJoin(codeArg) {
  MYNAME = ($('mpName') && $('mpName').value.trim()) || MYNAME || 'Oyuncu'; try { localStorage.setItem('sn_name', MYNAME); } catch (e) { }
  if (badName(MYNAME)) { NET.status = 'Bu isim kullanılamaz: küfür, +18 ya da hakaret içeren isimler yasak.'; mpPanel(); return; }
  const code = (typeof codeArg === 'string' ? codeArg : ($('mpCode') && $('mpCode').value) || '').toUpperCase().trim(); if (code.length !== 5) { NET.status = 'Kod 5 karakter olmalı.'; mpPanel(); return; }
  const pf = $('rp_' + code) || $('mpPass2'), pass = pf ? pf.value : '';
  try { await netConnect(); } catch (e) { NET.status = 'Sunucuya ulaşılamadı. İnternetini kontrol et.'; mpPanel(); return; }
  NET.status = 'Bağlanılıyor...'; mpPanel();
  NET.sock.emit('join', { code, pid: NET.pid, name: MYNAME, pass }, r => {
    if (!r.ok) { NET.status = r.err; if (r.needPass) NET.needPass = code; mpPanel(); return; }
    NET.status = ''; NET.needPass = null;
    NET.code = r.code; NET.host = r.host; NET.slot = r.slot;
    if (r.started) { NET.on = true; if (r.ck) { closePanel(); loadSnap(r.ck); if (r.host) setTimeout(() => toast('Uyuyan dünyayı uyandırdın: kaldığınız yerden devam. Kurucu sensin.', 6), 800); } else if (r.host) { closePanel(); startNewGame(); } else toast('Oyun sürüyor, kurucudan bilgi bekleniyor...', 4); }
    mpPanel();
  });
}
async function mpRefresh() {
  NET.listing = true; if (S.ui === 'panel' && $('panel').querySelector('.mp')) mpPanel();
  try { await netConnect(); } catch (e) { NET.listing = false; NET.rooms = []; NET.status = 'Sunucuya ulaşılamadı (sunucu uyanıyor olabilir, 30 sn sonra Yenile).'; mpPanel(); return; }
  NET.sock.emit('list', { pid: NET.pid }, r => { NET.listing = false; NET.rooms = (r && r.rooms) || []; NET.persistent = r && r.persistent; if (S.ui === 'panel' && $('panel').querySelector('.mp') && !NET.code) mpPanel(); });
}
function mpDelete(code) {
  if (!NET.sock) return;
  NET.sock.emit('del', { code, pid: NET.pid }, r => { if (!r || !r.ok) { NET.status = (r && r.err) || 'Silinemedi'; } else NET.status = 'Oda silindi.'; mpRefresh(); });
}
function mpLeave() { if (NET.sock) NET.sock.emit('leave'); NET.code = null; NET.lobby = null; NET.rooms = null; NET.on = false; NET.host = true; RP.clear(); if (S.phase !== 'menu') toMenu(); mpPanel(); }
function onStart(d) {
  NET.on = true; NET.host = !!(d.players.find(p => p.pid === NET.pid) || {}).host; NET.ai = d.ai;
  RP.clear(); for (const p of d.players) if (p.pid !== NET.pid) RP.set(p.pid, mkRP(p));
  closePanel(); startNewGame();
}
function mpStart() { if (NET.sock && NET.host) NET.sock.emit('start', { seed: Math.floor(Math.random() * 1e9) }); }

/* ---------- voice ---------- */
const VRATE = 16000, VFRAME = 1600;
function linearToMu(sample) { const BIAS = 0x84, CLIP = 32635; let s = Math.max(-1, Math.min(1, sample)) * 32767; const sign = s < 0 ? 0x80 : 0; if (sign) s = -s; s = Math.min(CLIP, s) + BIAS; let exp = 7; for (let mask = 0x4000; (s & mask) === 0 && exp > 0; exp--, mask >>= 1); const man = (s >> (exp + 3)) & 0x0f; return ~(sign | (exp << 4) | man) & 0xff; }
const MU_TABLE = new Float32Array(256);
for (let i = 0; i < 256; i++) { const u = ~i & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f; let s = ((man << 3) + 0x84) << exp; s -= 0x84; MU_TABLE[i] = (sign ? -s : s) / 32768; }
const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); };
const fromB64 = a => { const s = atob(a), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; };
const VC = {
  enabled: false, speakers: new Map(), range: 42, rms: 0,
  async start() {
    if (this.enabled) return true; AU.init(); const ctx = AU.ctx;
    if (!ctx || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Mikrofon desteklenmiyor');
    // the phone's own echo cancelling and noise removal; its auto-gain is off because it pumps up room noise between words
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1 } });
    this.src = ctx.createMediaStreamSource(this.stream);
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 6500;
    this.hp = ctx.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 140; // cuts hum, wind, table knocks
    this.src.connect(this.hp); this.hp.connect(this.lp);
    // what friends hear: filtered → evened out → noise gate (silent between words) → a little louder
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -30; this.comp.knee.value = 18; this.comp.ratio.value = 5; this.comp.attack.value = .004; this.comp.release.value = .2;
    this.gate = ctx.createGain(); this.gate.gain.value = 0; this.boost = ctx.createGain(); this.boost.gain.value = 2.2;
    this.dest = ctx.createMediaStreamDestination();
    this.lp.connect(this.comp); this.comp.connect(this.gate); this.gate.connect(this.boost); this.boost.connect(this.dest);
    RTC.setTrack(this.dest.stream.getAudioTracks()[0] || this.stream.getAudioTracks()[0] || null);
    this.open = false;
    this.mute = ctx.createGain(); this.mute.gain.value = 0;
    const st = { step: ctx.sampleRate / VRATE, pos: 0, prev: 0, frame: new Float32Array(VFRAME), fi: 0 };
    const feed = (input) => { for (let i = 0; i < input.length; i++) { const cur = input[i]; while (st.pos <= 1) { st.frame[st.fi++] = st.prev + (cur - st.prev) * st.pos; st.pos += st.step; if (st.fi === VFRAME) { this.flush(st.frame); st.frame = new Float32Array(VFRAME); st.fi = 0; } } st.pos -= 1; st.prev = cur; } };
    try {
      if (!ctx.audioWorklet) throw new Error('yok');
      const url = URL.createObjectURL(new Blob(["class C extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('sn-cap',C);"], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      this.node = new AudioWorkletNode(ctx, 'sn-cap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      this.node.port.onmessage = e => this.enabled && feed(e.data);
    } catch (e) { this.node = ctx.createScriptProcessor(2048, 1, 1); this.node.onaudioprocess = e => this.enabled && feed(e.inputBuffer.getChannelData(0)); }
    this.lp.connect(this.node); this.node.connect(this.mute); this.mute.connect(ctx.destination);
    this.agc = 1.5; this.noise = .004; this.hang = 0; this.talking = false; this.enabled = true; return true;
  },
  flush(frame) {
    let sum = 0; for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length); this.rms = rms;
    if (rms < this.noise * 2.5) this.noise = this.noise * .95 + rms * .05;
    const g = SET.micGate || 1, voice = rms > Math.max(.012 * g, this.noise * 3.2 * g), was = this.talking;
    if (voice) this.hang = 7; else if (this.hang > 0) this.hang--;
    const mode = SET.micMode || 'auto';
    this.talking = mode === 'open' ? true : mode === 'ptt' ? !!this.ptt : voice || this.hang > 0;
    MIC.talk = this.talking && (voice || this.hang > 0);
    // noise gate on what is sent: opens fast, closes softly
    const open = this.talking; if (open !== this.open && this.gate) { this.open = open; const t = AU.ctx.currentTime; this.gate.gain.cancelScheduledValues(t); this.gate.gain.setTargetAtTime(open ? 1 : 0, t, open ? .012 : .12); }
    if (!this.talking || !NET.on || !NET.sock || RTC.allUp()) return;
    if (voice) { const want = Math.max(.8, Math.min(2.2, .12 / Math.max(rms, .005))); this.agc += (want - this.agc) * .15; }
    const n = frame.length, fd = 160, bytes = new Uint8Array(n);
    for (let i = 0; i < n; i++) { let v = frame[i] * this.agc; v = Math.tanh(v * 1.2) / 1.2; if (!was && i < fd) v *= i / fd; if (this.hang === 0 && !voice && i > n - fd) v *= (n - i) / fd; bytes[i] = linearToMu(v); }
    NET.sock.emit('voice', RADIO.on ? { a: toB64(bytes), r: 1 } : toB64(bytes));
  },
  stop() {
    if (!this.enabled) return; this.enabled = false; MIC.talk = false; RTC.setTrack(null);
    try { if (this.node.port) this.node.port.onmessage = null; this.src.disconnect(); this.hp.disconnect(); this.lp.disconnect(); this.node.disconnect(); this.mute.disconnect(); this.comp.disconnect(); this.gate.disconnect(); this.boost.disconnect(); } catch (e) { }
    this.ptt = false;
    try { this.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
  },
  receive(id, d, a, pos, mode) {
    const ctx = AU.ctx; if (!ctx || ctx.state !== 'running') return;
    let sp = this.speakers.get(id);
    if (!sp) { const gain = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7200; lp.connect(gain); if (pan) { gain.connect(pan); pan.connect(AU.master); } else gain.connect(AU.master); sp = { gain, pan, lp, next: 0, last: 0 }; this.speakers.set(id, sp); }
    const bytes = fromB64(a), outRate = ctx.sampleRate, ratio = outRate / VRATE, outLen = Math.round(bytes.length * ratio);
    const buf = ctx.createBuffer(1, outLen, outRate), ch = buf.getChannelData(0), prev = sp.last;
    for (let o = 0; o < outLen; o++) { const f = o / ratio - 1, i0 = Math.floor(f), t = f - i0; const s0 = i0 < 0 ? prev : MU_TABLE[bytes[i0]], s1 = MU_TABLE[bytes[Math.min(bytes.length - 1, i0 + 1)]]; ch[o] = s0 + (s1 - s0) * t; }
    if (mode === 'radio' && !sp.radio) { sp.radio = true; sp.lp.type = 'bandpass'; sp.lp.frequency.value = 1700; sp.lp.Q.value = .9; }
    if (!sp.radio) { sp.lp.frequency.setTargetAtTime(mode === 'occ' ? 850 : 7200, ctx.currentTime, .15); }
    sp.gain.gain.setTargetAtTime(sp.radio ? 2.2 : Math.pow(Math.max(0, 1 - d / this.range), 1.3) * 1.6 * (mode === 'occ' ? .5 : 1), ctx.currentTime, .08);
    if (sp.pan && pos) { const dx = pos.x - P.x, dz = pos.z - P.z, l = Math.hypot(dx, dz) || 1; sp.pan.pan.setTargetAtTime(clamp((dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) / l, -.7, .7), ctx.currentTime, .1); }
    const now = ctx.currentTime, ahead = sp.next - now; if (ahead > .7) return;
    if (ahead < .01) { sp.next = now + .25; const f = Math.min(outLen, Math.round(outRate * .008)); for (let i = 0; i < f; i++) ch[i] *= i / f; }
    sp.last = MU_TABLE[bytes[bytes.length - 1]];
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(sp.lp); src.start(sp.next); sp.next += outLen / outRate;
  }
};
function onVoice(pid, a, radio) {
  const r = RP.get(pid); if (!r || typeof a !== 'string' || RTC.ok(pid)) return;
  r.talkT = T;
  const d = r.zone === P.zone ? Math.hypot(r.x - P.x, r.z - P.z) : 999;
  // walkie-talkie: anywhere, through a crackly little speaker
  if (radio && S.inv.walkie && d > 6) { radioRx(); VC.receive(pid + 'r', 6, a, null, 'radio'); return; }
  if (d > VC.range) return;
  // proximity voice: walls muffle it
  let occ = false;
  if (d > 1.5) { const dx = (r.x - P.x) / d, dz = (r.z - P.z) / d, t = rayCol(P.x, 1.6, P.z, dx, 0, dz, d); occ = t != null && isFinite(t) && t < d - .6; }
  VC.receive(pid, d, a, r, occ ? 'occ' : null);
}
async function toggleMic(on) {
  if (on == null) on = !VC.enabled;
  if (on) { try { await VC.start(); SET.mic = true; toast(NET.on ? 'Mikrofon açık: yakındakiler seni duyar. Mutantlar da!' : 'Mikrofon açık: mutantlar sesini duyar!', 4); } catch (e) { SET.mic = false; toast('Mikrofona izin verilmedi. Bağırmak için V tuşunu kullan.', 6); } }
  else { VC.stop(); SET.mic = false; toast('Mikrofon kapalı', 2); }
  saveSet(); try { refreshMenu(); } catch (e) { }
  const b = document.querySelector('[data-k=mic]'); if (b) b.classList.toggle('act', VC.enabled);
}

// ---- 7b_rtc.js
/* ---------- WebRTC voice: direct phone-to-phone Opus audio (clear, low delay, echo cancelled).
   The old socket voice stays as a fallback for anyone a direct link can't reach. ---------- */
const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const RTC = {
  peers: new Map(), t: 0, track: null,
  ok(pid) { const p = this.peers.get(pid); return !!(p && p.up); },
  allUp() { if (!RP.size) return true; for (const pid of RP.keys()) if (!this.ok(pid)) return false; return true; },
  sig(pid, d) { if (NET.sock) NET.sock.emit('rtc', { to: pid, d }); },
  tick(dt) {
    if (!window.RTCPeerConnection) return;
    if (!NET.on || !NET.sock || S.phase === 'menu') { if (this.peers.size) this.closeAll(); return; }
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1;
      for (const pid of [...this.peers.keys()]) if (!RP.has(pid)) this.close(pid);
      for (const pid of RP.keys()) {
        const p = this.peers.get(pid);
        if (!p) { if (NET.pid < pid) this.open(pid, true); }
        else if (!p.up && T - p.t0 > 15) this.close(pid); // stuck: start over (socket voice covers meanwhile)
      }
    }
    for (const [pid, p] of this.peers) this.mix(pid, p, dt);
  },
  open(pid, offer) {
    const pc = new RTCPeerConnection(RTC_CFG), p = { pc, up: false, t0: T, rd: false, q: [], occ: false, occT: 0, lvl: 0 };
    this.peers.set(pid, p);
    if (offer) { p.tr = pc.addTransceiver('audio', { direction: 'sendrecv' }); if (this.track) p.tr.sender.replaceTrack(this.track).catch(() => { }); }
    pc.onicecandidate = e => { if (e.candidate) this.sig(pid, { c: e.candidate.toJSON() }); };
    const st = () => {
      const s = pc.iceConnectionState; p.up = s === 'connected' || s === 'completed';
      if (p.up) p.t0 = T;
      if ((s === 'failed' || s === 'closed') && this.peers.get(pid) === p) this.close(pid);
    };
    pc.oniceconnectionstatechange = st;
    pc.ontrack = e => this.play(p, e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]));
    if (offer) pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => this.sig(pid, { sdp: pc.localDescription.toJSON() })).catch(() => this.close(pid));
    return p;
  },
  async onSig(from, d) {
    if (!window.RTCPeerConnection || !NET.on || !d) return;
    let p = this.peers.get(from);
    try {
      if (d.sdp && d.sdp.type === 'offer') {
        if (p) this.close(from);
        p = this.open(from, false);
        await p.pc.setRemoteDescription(d.sdp);
        p.tr = p.pc.getTransceivers()[0];
        if (p.tr) { p.tr.direction = 'sendrecv'; if (this.track) await p.tr.sender.replaceTrack(this.track); }
        await p.pc.setLocalDescription(await p.pc.createAnswer());
        this.sig(from, { sdp: p.pc.localDescription.toJSON() });
        p.rd = true; for (const c of p.q) p.pc.addIceCandidate(c).catch(() => { }); p.q = [];
      } else if (d.sdp && p) {
        await p.pc.setRemoteDescription(d.sdp);
        p.rd = true; for (const c of p.q) p.pc.addIceCandidate(c).catch(() => { }); p.q = [];
      } else if (d.c && p) { if (p.rd) await p.pc.addIceCandidate(d.c); else p.q.push(d.c); }
    } catch (e) { }
  },
  play(p, stream) {
    const ctx = AU.ctx;
    if (!p.el) { p.el = document.createElement('audio'); p.el.autoplay = true; p.el.setAttribute('playsinline', ''); p.el.volume = 0; }
    p.el.srcObject = stream;
    // iPhone ignores <audio>.volume, so route through WebAudio there (iOS echo-cancels everything it plays)
    if (IS_IOS && ctx && !p.g) { try { const g = ctx.createGain(); g.gain.value = 0; ctx.createMediaStreamSource(stream).connect(g); g.connect(AU.master); p.g = g; p.el.muted = true; } catch (e) { p.g = null; } }
    p.el.play().catch(() => { });
    if (ctx && !p.an) { try { const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an); p.an = an; p.buf = new Float32Array(512); } catch (e) { } }
  },
  mix(pid, p, dt) {
    const r = RP.get(pid); if (!r || !p.el) return;
    let al = 0; if (p.an) { p.an.getFloatTimeDomainData(p.buf); let s = 0; for (let i = 0; i < p.buf.length; i++) s += p.buf[i] * p.buf[i]; al = Math.sqrt(s / p.buf.length); }
    // also read the receiver's own level (works even where WebAudio can't tap a remote stream)
    p.stT = (p.stT || 0) - dt;
    if (p.stT <= 0 && p.up) { p.stT = .25; p.pc.getStats().then(rs => rs.forEach(x => { if (x.type === 'inbound-rtp' && x.kind === 'audio') { const e = x.totalAudioEnergy || 0, du = x.totalSamplesDuration || 0; p.slvl = p.lastE != null && du > p.lastD ? Math.sqrt(Math.max(0, e - p.lastE) / (du - p.lastD)) : (x.audioLevel || 0); p.lastE = e; p.lastD = du; } })).catch(() => { }); }
    p.lvl = Math.max(al, p.slvl || 0);
    const talking = p.lvl > .012; if (talking) r.talkT = T;
    const d = r.zone === P.zone ? Math.hypot(r.x - P.x, r.z - P.z) : 999;
    let v = 0;
    if (r.vr && S.inv.walkie && d > 6) { v = .85; if (talking) radioRx(); }
    else if (d < VC.range) {
      p.occT -= dt;
      if (p.occT <= 0 && d > 1.5) { p.occT = .3; const dx = (r.x - P.x) / d, dz = (r.z - P.z) / d, t = rayCol(P.x, 1.6, P.z, dx, 0, dz, d); p.occ = t != null && isFinite(t) && t < d - .6; }
      if (d <= 1.5) p.occ = false;
      v = Math.pow(Math.max(0, 1 - d / VC.range), 1.2) * (p.occ ? .4 : 1);
      v = Math.min(1, v * 1.25);
    }
    if (p.g) p.g.gain.setTargetAtTime(v * 1.5, AU.ctx.currentTime, .1);
    else p.el.volume = clamp(v * (SET.vol == null ? 1 : SET.vol), 0, 1);
  },
  setTrack(t) { this.track = t; for (const p of this.peers.values()) if (p.tr) p.tr.sender.replaceTrack(t).catch(() => { }); },
  close(pid) {
    const p = this.peers.get(pid); if (!p) return; this.peers.delete(pid);
    try { p.pc.close(); } catch (e) { }
    try { if (p.el) { p.el.pause(); p.el.srcObject = null; } if (p.g) p.g.disconnect(); } catch (e) { }
  },
  closeAll() { for (const pid of [...this.peers.keys()]) this.close(pid); }
};

// ---- 8_dino.js
/* ================= DİNOZOR ÇAĞI: species, models, skins, rendering =================
   Six animated CC0 dinosaurs by Quaternius are the base bodies; every species is a base body
   with its own size, proportions, skin pattern, colours and extra parts (sails, horns, crests, clubs). */
const isDino = () => !!(S && S.flags && S.flags.dino);
const JX = 2600, JZ = 0, JH = 330; // jungle centre and half size (far away from the city)
const DMOD = {}; // base models
const DINO = { ready: false, loading: null, world: false };

// archetypes: how a species behaves
const ARCH = {
  apex: { sight: 55, hear: 1.6, diet: 'c', roar: 1, pack: [1, 1] },
  hunter: { sight: 40, hear: 1.3, diet: 'c', pack: [1, 2] },
  raptor: { sight: 38, hear: 1.5, diet: 'c', pack: [3, 5] },
  swarm: { sight: 20, hear: 1.2, diet: 'c', pack: [5, 9] },
  flyer: { sight: 60, hear: .8, diet: 'c', pack: [1, 3], fly: 1 },
  tank: { sight: 22, hear: 1, diet: 'h', pack: [2, 4] },
  herd: { sight: 34, hear: 1.3, diet: 'h', pack: [4, 8] },
  giant: { sight: 18, hear: .7, diet: 'h', pack: [2, 4] },
  skittish: { sight: 30, hear: 1.4, diet: 'h', pack: [2, 4] }
};
/* [key, name, base, length m, archetype, hp, run m/s, bite dmg, main colour, pattern colour, belly, pattern, extras]
   pattern: 0 plain, 1 stripes, 2 spots, 3 dorsal band, 4 mottled */
const DLIST = [
  ['trex', 'Tyrannosaurus rex', 'trex', 12.3, 'apex', 2600, 8.2, 85, 0x5d5444, 0x3a3226, 0xa89a80, 1, { head: 1.15, armF: .7, period: 'Geç Kretase, 68–66 milyon yıl önce', fact: 'Bilinen en güçlü ısırık: 3,5 ton. Koku alma beyninin yarısı kadar büyük. Kurbanını kilometrelerce öteden koklar.' }],
  ['giga', 'Giganotosaurus', 'trex', 12.8, 'apex', 2700, 8.6, 88, 0x6b5a48, 0x4a3a2c, 0xb4a48a, 3, { head: 1.05, neck: 1.1, period: 'Geç Kretase, 98 milyon yıl önce', fact: 'T-rex kadar uzun ama daha ince yapılı. Dev otçulları yaralayıp kan kaybından ölmelerini bekler.' }],
  ['tarbo', 'Tarbosaurus', 'trex', 10, 'apex', 2000, 8.6, 75, 0x6a604c, 0x46402f, 0xb0a48a, 1, { period: 'Geç Kretase, 70 milyon yıl önce', fact: 'T-rex\'in Asyalı kuzeni. Daha dar bir kafası ve çok güçlü boyun kasları var.' }],
  ['alberto', 'Albertosaurus', 'trex', 9, 'hunter', 1500, 9.5, 60, 0x7a6a52, 0x524634, 0xc0b296, 2, { leg: 1.1, period: 'Geç Kretase, 71 milyon yıl önce', fact: 'Sürü hâlinde avlandığına dair fosil kanıtları var. Gençleri inanılmaz hızlı.' }],
  ['allo', 'Allosaurus', 'trex', 9, 'hunter', 1400, 8.8, 60, 0x8a6a4a, 0x5a3e2a, 0xc4ae8c, 1, { head: .95, armF: 1.2, period: 'Geç Jura, 150 milyon yıl önce', fact: 'Çenesini balta gibi kullanırdı: ağzını açıp kafasıyla aşağı vurur, et koparırdı.' }],
  ['carno', 'Carnotaurus', 'trex', 8, 'hunter', 1100, 10.5, 55, 0x8a4a34, 0x4e2a1e, 0xc29a80, 2, { armF: .4, head: .85, leg: 1.12, acc: ['brow'], period: 'Geç Kretase, 71 milyon yıl önce', fact: 'Kaşlarının üstünde boğa gibi iki boynuz. Kolları neredeyse yok ama bacakları sprint için yapılmış.' }],
  ['cerato', 'Ceratosaurus', 'trex', 6, 'hunter', 800, 8, 45, 0x6a5e46, 0x2e2a22, 0xb8aa8e, 1, { acc: ['nose', 'dorsal'], tail: 1.15, period: 'Geç Jura, 153 milyon yıl önce', fact: 'Burnunda bıçak gibi bir boynuz ve sırtında kemik pulları vardı. Su kenarında balık da avlardı.' }],
  ['dilo', 'Dilophosaurus', 'raptor', 6, 'hunter', 520, 8.6, 35, 0x6e7a4a, 0x2f3a22, 0xc8c49a, 1, { acc: ['crest2'], neck: 1.2, period: 'Erken Jura, 193 milyon yıl önce', fact: 'Kafasında iki ince tepe. Gerçekte zehir tükürmezdi; çevik ve uzun bacaklı bir avcıydı.' }],
  ['spino', 'Spinosaurus', 'trex', 15, 'apex', 3000, 6.8, 85, 0x5a5048, 0x7a3a2a, 0xa8988a, 3, { head: 1.1, armF: 1.4, leg: .85, acc: ['sail'], period: 'Kretase, 99 milyon yıl önce', fact: 'Sırtında 1,6 metrelik yelken. Yarı suda yaşardı; nehir kenarında pusuya yatar.' }],
  ['bary', 'Baryonyx', 'trex', 9, 'hunter', 1200, 7.6, 55, 0x6a6650, 0x3e3c2c, 0xb4b096, 4, { head: .9, armF: 1.6, acc: ['ridge'], period: 'Erken Kretase, 125 milyon yıl önce', fact: 'Başparmağında 30 cm\'lik kanca pençe. Timsah gibi uzun burnu balık avına göreydi.' }],
  ['megalo', 'Megalosaurus', 'trex', 8, 'hunter', 1100, 8, 55, 0x7a5e44, 0x4a3828, 0xbca486, 2, { period: 'Orta Jura, 166 milyon yıl önce', fact: 'Bilime adı verilen ilk dinozor (1824). Güçlü kolları vardı.' }],
  ['torvo', 'Torvosaurus', 'trex', 10, 'apex', 1800, 8, 70, 0x705040, 0x3e2a20, 0xb89a84, 1, { head: 1.1, period: 'Geç Jura, 150 milyon yıl önce', fact: 'Jura döneminin en büyük yırtıcılarından. Adı "vahşi kertenkele" demek.' }],
  ['sucho', 'Suchomimus', 'trex', 10, 'hunter', 1300, 7.4, 55, 0x6e6a58, 0x8a5a3a, 0xb8b4a0, 3, { head: .9, armF: 1.5, acc: ['ridge'], period: 'Erken Kretase, 112 milyon yıl önce', fact: 'Timsah yüzlü yırtıcı. Sırtında alçak bir yelken vardı.' }],
  ['velo', 'Velociraptor', 'raptor', 2, 'raptor', 95, 11, 14, 0x8a6a48, 0x4a3420, 0xd0bc98, 1, { acc: ['feathers'], period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Gerçekte hindi boyunda ve tüylüydü. Ayağındaki orak pençeyle kurbanını yere sabitlerdi.' }],
  ['deino', 'Deinonychus', 'raptor', 3.4, 'raptor', 170, 11, 20, 0x5e5446, 0x2a2420, 0xb4a690, 1, { acc: ['feathers'], period: 'Erken Kretase, 115 milyon yıl önce', fact: 'Filmlerdeki "raptor"ların asıl modeli. Sürü hâlinde kendinden büyükleri avlardı.' }],
  ['utah', 'Utahraptor', 'raptor', 6, 'raptor', 430, 10.4, 32, 0x7a5638, 0x3a2618, 0xc8ac88, 2, { acc: ['feathers'], head: 1.05, period: 'Erken Kretase, 126 milyon yıl önce', fact: 'En büyük raptor: 500 kilo. Ayak pençesi 24 santim.' }],
  ['troodon', 'Troodon', 'raptor', 2.4, 'raptor', 80, 10.5, 12, 0x4a4a44, 0x22221e, 0x9a9a8c, 2, { night: 1, head: 1.1, acc: ['feathers'], period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Büyük gözleri gece görüşüne göre. Vücuduna oranla en büyük beyinli dinozorlardan. GECE avlanır.' }],
  ['compy', 'Compsognathus', 'raptor', 1, 'swarm', 18, 8.5, 5, 0x7a7a52, 0x3a3a22, 0xd0cca4, 1, { neck: 1.15, period: 'Geç Jura, 150 milyon yıl önce', fact: 'Tavuk boyunda. Tek başına zararsız, sürüsü yaralı birini parçalar.' }],
  ['coelo', 'Coelophysis', 'raptor', 3, 'raptor', 110, 10, 14, 0x8a7a56, 0x4e3e2a, 0xd8c8a4, 1, { neck: 1.3, tail: 1.2, head: .85, period: 'Geç Triyas, 203 milyon yıl önce', fact: 'İnce, hafif ve hızlı. Binlercesi aynı yerde fosilleşmiş bulundu.' }],
  ['ovi', 'Oviraptor', 'raptor', 1.8, 'skittish', 60, 9, 8, 0x6a5a6a, 0x2e2630, 0xc4b4c0, 3, { acc: ['casque', 'feathers'], head: 1.15, period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Adı "yumurta hırsızı" ama aslında kendi yumurtalarının başında kuluçkaya yatarken bulundu.' }],
  ['galli', 'Gallimimus', 'raptor', 6, 'herd', 260, 13, 0, 0x8a7e66, 0x5a4e3e, 0xd8ccb4, 0, { neck: 1.5, head: .7, leg: 1.25, period: 'Geç Kretase, 70 milyon yıl önce', fact: 'Devekuşu gibi koşar: saatte 50 km. Tehlikede sürü hâlinde kaçar.' }],
  ['struthio', 'Struthiomimus', 'raptor', 4.3, 'herd', 160, 12, 0, 0x7a7058, 0x4a4234, 0xd0c4aa, 3, { neck: 1.4, head: .7, leg: 1.2, period: 'Geç Kretase, 76 milyon yıl önce', fact: '"Devekuşu taklitçisi". Dişsiz gagasıyla bitki ve böcek yerdi.' }],
  ['trike', 'Triceratops', 'trike', 9, 'tank', 2200, 6.4, 60, 0x6a6048, 0x8a4a2a, 0xb4a88c, 3, { period: 'Geç Kretase, 68 milyon yıl önce', fact: 'Bir metrelik boynuzlar ve kemik yaka. T-rex\'e bile karşı koyardı. Yaklaşma, eğil, geri çekil.' }],
  ['styraco', 'Styracosaurus', 'trike', 5.5, 'tank', 1100, 6.6, 40, 0x7a6a4a, 0x9a5a2a, 0xc0b090, 1, { acc: ['frillspikes'], period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Yakasında altı uzun diken. Burnundaki tek boynuz 60 santim.' }],
  ['centro', 'Centrosaurus', 'trike', 6, 'tank', 1100, 6.2, 40, 0x6a5a40, 0x3a2e20, 0xb4a488, 2, { period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Binlerce kişilik sürülerin fosilleri bulundu. Sel baskınlarında topluca ölmüşler.' }],
  ['pachyrhino', 'Pachyrhinosaurus', 'trike', 6, 'tank', 1000, 6, 38, 0x6e6450, 0x4a3e2e, 0xbab09a, 4, { head: 1.05, period: 'Geç Kretase, 73 milyon yıl önce', fact: 'Boynuz yerine burnunda kalın bir kemik yumru. Kutup bölgelerinde bile yaşadı.' }],
  ['proto', 'Protoceratops', 'trike', 2, 'skittish', 90, 6, 6, 0x9a8a62, 0x6a5a3e, 0xd8ccac, 2, { head: 1.1, period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Koyun boyunda. Bir Velociraptor\'la boğuşurken birlikte fosilleşmiş hâlde bulundu.' }],
  ['chasmo', 'Chasmosaurus', 'trike', 5, 'tank', 900, 6.2, 35, 0x6a6a50, 0xa04a3a, 0xbcb89c, 3, { period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Devasa ama ince yakası muhtemelen rakiplerine ve eşlerine gösteriş içindi.' }],
  ['toro', 'Torosaurus', 'trike', 8.5, 'tank', 1900, 6, 55, 0x5e5848, 0x6a3a2a, 0xaca490, 1, { head: 1.2, period: 'Geç Kretase, 67 milyon yıl önce', fact: 'Bilinen en büyük kafatası: 2,7 metre.' }],
  ['stego', 'Stegosaurus', 'stego', 9, 'tank', 2000, 5, 55, 0x6a6a4a, 0x8a4a2a, 0xb8b498, 2, { period: 'Geç Jura, 155 milyon yıl önce', fact: 'Kuyruğundaki dört diken bir Allosaurus omurunu delebilirdi. Beyni ceviz kadardı.' }],
  ['kentro', 'Kentrosaurus', 'stego', 4.5, 'tank', 600, 5.6, 30, 0x7a6a44, 0x4a3e28, 0xc4b494, 1, { acc: ['tailspikes'], period: 'Geç Jura, 152 milyon yıl önce', fact: 'Sırtındaki plakalar kuyruğa doğru uzun dikenlere dönüşür. Kuyruğunu kamçı gibi savururdu.' }],
  ['ankylo', 'Ankylosaurus', 'stego', 7, 'tank', 2400, 4, 60, 0x6a6048, 0x3e3628, 0xa89c84, 4, { leg: .75, neck: .7, acc: ['club', 'armor'], period: 'Geç Kretase, 68 milyon yıl önce', fact: 'Canlı bir tank: göz kapakları bile zırhlı. Kuyruk topuzu kemik kırabilir.' }],
  ['euoplo', 'Euoplocephalus', 'stego', 6, 'tank', 2000, 4.2, 50, 0x7a6e52, 0x4a4030, 0xb8ac90, 4, { leg: .8, neck: .7, acc: ['club', 'armor'], period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Zırhlı dinozorların en iyi bilineni. Koku alma duyusu çok gelişmişti.' }],
  ['huayang', 'Huayangosaurus', 'stego', 4, 'tank', 450, 5.6, 22, 0x6e7050, 0x3e4030, 0xc0c09c, 1, { period: 'Orta Jura, 165 milyon yıl önce', fact: 'İlk stegozorlardan. Küçük ama dikenli.' }],
  ['apato', 'Apatosaurus', 'apato', 22, 'giant', 6000, 4, 45, 0x7a7060, 0x5a5040, 0xb0a898, 0, { period: 'Geç Jura, 152 milyon yıl önce', fact: '20 tonluk dev. Kuyruğunu kırbaç gibi şaklatıp ses duvarını aşabildiği düşünülüyor.' }],
  ['brachio', 'Brachiosaurus', 'apato', 25, 'giant', 7000, 4, 45, 0x6a6e5e, 0x4a4e40, 0xaab0a0, 3, { neck: 1.55, armF: 1.3, tail: .8, period: 'Geç Jura, 154 milyon yıl önce', fact: 'Başı 13 metre yükseğe ulaşır. Günde 200 kilo bitki yerdi.' }],
  ['diplo', 'Diplodocus', 'apato', 26, 'giant', 5500, 4.6, 40, 0x8a7e66, 0x5e543e, 0xc0b8a0, 1, { neck: 1.15, tail: 1.45, period: 'Geç Jura, 154 milyon yıl önce', fact: 'Bilinen en uzun dinozorlardan. Kuyruğu boyunun neredeyse iki katı.' }],
  ['bronto', 'Brontosaurus', 'apato', 21, 'giant', 5800, 4, 45, 0x6e665a, 0x4e4636, 0xaca492, 2, { period: 'Geç Jura, 155 milyon yıl önce', fact: '"Gök gürültüsü kertenkelesi". Adımları yeri titretir.' }],
  ['mamenchi', 'Mamenchisaurus', 'apato', 24, 'giant', 6000, 4, 45, 0x7a6e56, 0x4e4434, 0xb8ae96, 3, { neck: 1.8, tail: .85, period: 'Geç Jura, 160 milyon yıl önce', fact: 'Boynu 15 metre: vücudunun yarısı. Bilinen en uzun boyun.' }],
  ['cama', 'Camarasaurus', 'apato', 18, 'giant', 4500, 4, 40, 0x7e705a, 0x5a4c3a, 0xb8ac96, 2, { neck: .9, head: 1.2, period: 'Geç Jura, 150 milyon yıl önce', fact: 'Jura döneminin en yaygın dev otçulu. Kısa, kutu gibi bir kafası vardı.' }],
  ['argentino', 'Argentinosaurus', 'apato', 32, 'giant', 9000, 3.4, 60, 0x6a645a, 0x4a463e, 0xa49e94, 4, { period: 'Geç Kretase, 94 milyon yıl önce', fact: 'Belki de yeryüzünde yürümüş en ağır hayvan: 70 ton.' }],
  ['para', 'Parasaurolophus', 'para', 9.5, 'herd', 900, 8, 0, 0x6a7a4a, 0xa06a3a, 0xc8c8a0, 1, { period: 'Geç Kretase, 76 milyon yıl önce', fact: 'Başındaki boru gibi tepe ses çıkarmaya yarardı: sürü, tehlikeyi trompet sesiyle haber verirdi.' }],
  ['edmonto', 'Edmontosaurus', 'para', 11, 'herd', 1200, 7.6, 0, 0x6e6a52, 0x4a4634, 0xbab49a, 2, { acc: ['nocrest'], head: 1.1, period: 'Geç Kretase, 67 milyon yıl önce', fact: 'T-rex\'in en sevdiği av. Kuyruğunda iyileşmiş T-rex ısırığı olan fosil bulundu: kaçmayı başarmış.' }],
  ['corytho', 'Corythosaurus', 'para', 9, 'herd', 850, 8, 0, 0x5e6a4e, 0x8a5a3a, 0xc0c4a4, 3, { acc: ['nocrest', 'roundcrest'], period: 'Geç Kretase, 77 milyon yıl önce', fact: 'Miğfer gibi yuvarlak tepesi içi boş bir ses odasıydı.' }],
  ['lambeo', 'Lambeosaurus', 'para', 9, 'herd', 850, 8, 0, 0x6e5e4a, 0x3e3428, 0xc4b8a0, 1, { acc: ['nocrest', 'hatchet'], period: 'Geç Kretase, 75 milyon yıl önce', fact: 'Kafasında balta biçimli bir tepe vardı.' }],
  ['iguano', 'Iguanodon', 'para', 9, 'tank', 1000, 6.8, 30, 0x5e6a50, 0x3e4434, 0xb4bc9c, 2, { acc: ['nocrest'], armF: 1.2, period: 'Erken Kretase, 125 milyon yıl önce', fact: 'Başparmağında hançer gibi bir diken. İkinci bulunan dinozor.' }],
  ['maia', 'Maiasaura', 'para', 8, 'herd', 800, 7.4, 0, 0x7a6e52, 0x5a4a34, 0xc8bca0, 2, { acc: ['nocrest'], period: 'Geç Kretase, 77 milyon yıl önce', fact: '"İyi anne kertenkele": yavrularını yuvada besler. YUVASINA yaklaşanı ezer.' }],
  ['pachy', 'Pachycephalosaurus', 'para', 4.5, 'tank', 400, 8.4, 28, 0x7a6a56, 0x9a5e3e, 0xccbca4, 2, { acc: ['nocrest', 'dome'], neck: .8, period: 'Geç Kretase, 67 milyon yıl önce', fact: '25 cm kalınlığında kemik bir kubbe. Rakiplerine kafa atardı.' }],
  ['thescelo', 'Thescelosaurus', 'para', 3.5, 'herd', 120, 9.5, 0, 0x6a6650, 0x3e3c2e, 0xc0bca0, 4, { acc: ['nocrest'], leg: 1.1, period: 'Geç Kretase, 66 milyon yıl önce', fact: 'Küçük, çevik bir otçul. Çalılıkta saklanır.' }],
  ['hypsi', 'Hypsilophodon', 'para', 2, 'herd', 50, 11, 0, 0x7a7a5a, 0x4a4a34, 0xd0d0b0, 1, { acc: ['nocrest'], leg: 1.2, period: 'Erken Kretase, 125 milyon yıl önce', fact: 'Ceylan gibi hızlı küçük otçul. Hızı tek savunması.' }],
  ['ptera', 'Pteranodon', 'ptero', 6.5, 'flyer', 140, 12, 15, 0x7a6a5e, 0x9a3a2a, 0xd8d0c0, 0, { period: 'Geç Kretase, 86 milyon yıl önce', fact: 'Dinozor değil, uçan sürüngen. 6 metre kanat açıklığı, dişsiz gaga. Balıkla beslenir ama yaralıya dalar.' }],
  ['quetzal', 'Quetzalcoatlus', 'ptero', 10, 'flyer', 600, 10, 40, 0x8a7e6a, 0xb04a2a, 0xe0d8c8, 3, { period: 'Geç Kretase, 68 milyon yıl önce', fact: 'Zürafa boyunda uçan dev. Yerde yürüyerek küçük hayvanları avlardı.' }],
  ['dimorpho', 'Dimorphodon', 'ptero', 1.4, 'flyer', 30, 12, 6, 0x4a4a3a, 0xc0a030, 0xb8b4a0, 1, { period: 'Erken Jura, 195 milyon yıl önce', fact: 'İri kafalı küçük uçan sürüngen. Sürüler hâlinde gelir.' }]
];
const DINOS = DLIST.map(([k, n, b, L, a, hp, run, dmg, c1, c2, c3, pat, x], i) => Object.assign({ k, n, b, L, a, hp, run, dmg, c1, c2, c3, pat, i, A: ARCH[a] }, x || {}));
const DKEY = Object.fromEntries(DINOS.map(d => [d.k, d]));
// body radius (for hits and collisions) and eye height, from length and body plan
for (const d of DINOS) {
  const tall = { apato: .5, trex: .42, raptor: .38, trike: .33, stego: .38, para: .4, ptero: .25 }[d.b];
  d.rad = Math.max(.25, d.L * ({ apato: .08, trex: .11, raptor: .1, trike: .16, stego: .14, para: .11, ptero: .06 }[d.b]));
  d.eye = d.L * tall * (d.neck ? Math.min(1.6, d.neck) : 1) * (d.b === 'apato' ? (d.k === 'brachio' || d.k === 'mamenchi' ? 1.3 : .9) : 1);
  d.sc = d.rad / .45; // melee reach uses .45 * sc
  d.walk = d.run * .32;
}

/* ---------- loading the base bodies ---------- */
async function loadDinos() {
  if (DINO.ready) return; if (DINO.loading) return DINO.loading;
  DINO.loading = (async () => {
    const L = new GLTFLoader();
    const files = { trex: 'TRex', raptor: 'Velociraptor', trike: 'Triceratops', stego: 'Stegosaurus', apato: 'Apatosaurus', para: 'Parasaurolophus' };
    await Promise.all(Object.entries(files).map(([k, f]) => new Promise(res => { const ok = g => {
      const sc = g.scene; sc.updateMatrixWorld(true);
      const B = {}; sc.traverse(o => { if (o.isBone) B[o.name] = o; if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      const h = B.Head.getWorldPosition(new THREE.Vector3()), t = B.Tail5.getWorldPosition(new THREE.Vector3());
      const box = new THREE.Box3().setFromObject(sc), fwdv = new THREE.Vector3(h.x - t.x, 0, h.z - t.z).normalize();
      const len = Math.abs(fwdv.x) > Math.abs(fwdv.z) ? box.max.x - box.min.x : box.max.z - box.min.z;
      const clips = {}; for (const a of g.animations) clips[a.name.split('_').pop()] = a;
      DMOD[k] = { scene: sc, clips, len, minY: box.min.y, yawFix: Math.atan2(fwdv.x, fwdv.z) + Math.PI };
      res();
    }; L.load('assets/dino/' + f + '.glb', ok, undefined, () => L.load('assets/dino/' + f + '.gltf.json', ok, undefined, () => res())); })));
    DINO.ready = true;
  })();
  return DINO.loading;
}

/* ---------- skin: scales, stripes, spots, countershading ---------- */
const DSKIN_GLSL = `
varying vec3 vOP; varying vec3 vON;
uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform float uPat; uniform float uK; uniform float uSeed;
float dh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float dn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(dh(i), dh(i + vec3(1,0,0)), f.x), mix(dh(i + vec3(0,1,0)), dh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dh(i + vec3(0,0,1)), dh(i + vec3(1,0,1)), f.x), mix(dh(i + vec3(0,1,1)), dh(i + vec3(1,1,1)), f.x), f.y), f.z); }
// cheap cellular scales: distance to the nearest jittered point
float dcell(vec3 p){ vec3 i = floor(p); float m = 9.; for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++){ vec3 c = i + vec3(x,y,z); vec3 o = c + vec3(dh(c), dh(c+7.1), dh(c+3.3)); m = min(m, length(p - o)); } return m; }
`;
function dinoSkinMat(d, part) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: part === 'mouth' ? .35 : part === 'eye' ? .15 : .82, metalness: 0 });
  if (part === 'mouth') { m.color.setHex(0x5a1c1c); return m; }
  if (part === 'eye') { m.color.setHex(0x0a0806); if (d.night || d.A.diet === 'c') { m.emissive = new THREE.Color(d.night ? 0x7a5a10 : 0x2a1a04); } return m; }
  const U = { uC1: { value: new THREE.Color(part === 'belly' ? d.c3 : part === 'accent' ? d.c2 : d.c1) }, uC2: { value: new THREE.Color(d.c2) }, uC3: { value: new THREE.Color(d.c3) }, uPat: { value: part === 'belly' ? -1 : d.pat }, uK: { value: 1 }, uSeed: { value: d.i * 3.7 } };
  m.userData.dskin = U;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + DSKIN_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 p = vOP * uK + uSeed; float n = dn(p * 3.), n2 = dn(p * 9.);
        float sc = smoothstep(.05, .5, dcell(p * 22.)); // scale edges darker
        vec3 c = uC1 * (.82 + .3 * n) * (.86 + .14 * sc);
        float pat = 0.;
        if (uPat > .5 && uPat < 1.5) pat = smoothstep(.55, .7, sin(p.z * 9. + n * 4.) * .5 + .5) * smoothstep(-.2, .5, vON.y);
        else if (uPat > 1.5 && uPat < 2.5) pat = smoothstep(.62, .72, dn(p * 7.));
        else if (uPat > 2.5 && uPat < 3.5) pat = smoothstep(.35, .8, vON.y) * (.7 + .3 * n);
        else if (uPat > 3.5) pat = smoothstep(.45, .75, n2) * .7;
        if (uPat > 0.) c = mix(c, uC2 * (.85 + .3 * n2), pat * .85);
        if (uPat > -.5) c = mix(c, uC3 * (.9 + .15 * n), smoothstep(-.15, -.6, vON.y)); // lighter belly
        diffuseColor.rgb = c; }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= .85 + .25 * dn(vOP * uK * 30. + 2.);');
  };
  m.customProgramCacheKey = () => 'dskin';
  return m;
}

/* ---------- one dinosaur on screen ---------- */
const _dv = new THREE.Vector3(), _dv2 = new THREE.Vector3();
class DinoChar {
  constructor(sp) {
    const d = this.D = DINOS[sp]; this.sp = sp; this.root = new THREE.Group(); this.t = R() * 9; this.state = null; this.deadT = -1;
    if (d.b === 'ptero') { this.buildPtero(d); scene.add(this.root); return; }
    const M = DMOD[d.b]; this.M = M;
    this.model = SkeletonUtils.clone(M.scene); this.root.add(this.model);
    const k = d.L / M.len; this.k = k; this.model.scale.setScalar(k); this.model.position.y = -M.minY * k; this.model.rotation.y = M.yawFix;
    this.B = {}; this.model.traverse(o => { if (o.isBone) this.B[o.name] = o; });
    const mats = {};
    this.model.traverse(o => {
      if (!o.isMesh) return;
      const set = mm => { const n = mm.name || ''; const part = /Red/.test(n) ? 'mouth' : /Black/.test(n) ? 'eye' : /Light|Yellow/.test(n) ? 'belly' : /Dark|Purple/.test(n) ? 'accent' : 'skin'; return mats[part] || (mats[part] = dinoSkinMat(d, part)); };
      o.material = Array.isArray(o.material) ? o.material.map(set) : set(o.material);
    });
    for (const m of Object.values(mats)) if (m.userData.dskin) m.userData.dskin.uK.value = 2.2 / M.len;
    // proportions: scale the first bone of each chain along its length
    const B = this.B, ys = (n, v) => { if (B[n] && v && v !== 1) B[n].scale.y *= v; };
    ys('Neck', d.neck); ys('Tail1', d.tail); if (d.head && B.Head) B.Head.scale.multiplyScalar(d.head);
    for (const s of ['L', 'R']) { ys('FrontUpLeg.' + s, d.armF); ys('BackUpLeg.' + s, d.leg); }
    this.addParts(d);
    this.mixer = new THREE.AnimationMixer(this.model); this.A = {};
    for (const [n, c] of Object.entries(M.clips)) this.A[n] = this.mixer.clipAction(c);
    for (const n of ['Death', 'Attack', 'Jump']) if (this.A[n]) { this.A[n].setLoop(THREE.LoopOnce); this.A[n].clampWhenFinished = true; }
    this.play('Idle', 0);
    scene.add(this.root);
  }
  // extra body parts, placed in the rest pose and attached to the bone that moves them
  addParts(d) {
    if (!d.acc) return;
    const B = this.B, mat = dinoSkinMat(d, 'accent'), bone = new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: .6 }), Lm = d.L;
    this.model.updateMatrixWorld(true);
    const wp = n => B[n] ? B[n].getWorldPosition(new THREE.Vector3()) : null;
    const head = wp('Head'), hips = wp('Hips'), sh = wp('Shoulders') || wp('Torso'), tail = wp('Tail5'), t3 = wp('Tail3');
    const f = new THREE.Vector3().subVectors(head, tail).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(up, f);
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
    // place in model space (rest pose), then hand it to the bone so it moves with the body
    const put = (mesh, pos, boneName, look, quat) => { this.root.add(mesh); mesh.position.copy(pos); if (quat) mesh.quaternion.copy(quat); else if (look) mesh.lookAt(look); mesh.castShadow = true; this.root.updateMatrixWorld(true); (B[boneName] || this.model).attach(mesh); };
    const cone = (r, h, m) => new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), m);
    for (const a of d.acc) {
      if (a === 'sail' || a === 'ridge') { // a skin sail along the back
        const len = hips.distanceTo(sh) * 1.5, H = Lm * (a === 'sail' ? .13 : .04), s = new THREE.Shape(); s.moveTo(-len / 2, 0); for (let i = 0; i <= 10; i++) { const x = -len / 2 + len * i / 10; s.lineTo(x, H * Math.sin(Math.PI * i / 10) * (1 + .15 * Math.sin(i * 2.7))); } s.lineTo(len / 2, 0);
        const g = new THREE.ShapeGeometry(s); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: d.c2, roughness: .8, side: THREE.DoubleSide }));
        const mid = hips.clone().lerp(sh, .5); mid.y += Lm * .06; put(m, mid, 'Back', null, new THREE.Quaternion().setFromUnitVectors(X, f));
      } else if (a === 'brow') { for (const s of [-1, 1]) { const c = cone(Lm * .02, Lm * .06, bone); const p = head.clone().addScaledVector(side, s * Lm * .03); p.y += Lm * .04; c.rotation.z = -s * .6; put(c, p, 'Head'); } }
      else if (a === 'nose') { const c = cone(Lm * .012, Lm * .05, bone); const p = head.clone().addScaledVector(f, Lm * .07); p.y += Lm * .035; put(c, p, 'Head'); }
      else if (a === 'crest2') { for (const s of [-1, 1]) { const g = new THREE.CircleGeometry(Lm * .05, 12, 0, Math.PI); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb04a2a, roughness: .7, side: THREE.DoubleSide })); const p = head.clone().addScaledVector(side, s * Lm * .012); p.y += Lm * .02; put(m, p, 'Head', null, new THREE.Quaternion().setFromUnitVectors(Z, side)); } }
      else if (a === 'roundcrest' || a === 'hatchet' || a === 'casque') { const g = new THREE.CircleGeometry(Lm * (a === 'casque' ? .04 : .07), 14, 0, a === 'hatchet' ? Math.PI * .7 : Math.PI); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: d.c2, roughness: .7, side: THREE.DoubleSide })); const p = head.clone(); p.y += Lm * .03; put(m, p, 'Head', null, new THREE.Quaternion().setFromUnitVectors(Z, side)); }
      else if (a === 'dome') { const m = new THREE.Mesh(new THREE.SphereGeometry(Lm * .045, 12, 8), bone); const p = head.clone(); p.y += Lm * .04; put(m, p, 'Head'); }
      else if (a === 'frillspikes') { for (let i = 0; i < 6; i++) { const c = cone(Lm * .015, Lm * .11, bone); const ang = -1.1 + i * .44; const p = head.clone().addScaledVector(f, -Lm * .05).addScaledVector(side, Math.sin(ang) * Lm * .08); p.y += Lm * .07 + Math.cos(ang) * Lm * .05; c.rotation.set(-.6, 0, -ang * .8); put(c, p, 'Head'); } }
      else if (a === 'club') { const m = new THREE.Mesh(new THREE.SphereGeometry(Lm * .05, 10, 8), mat); m.scale.set(1.5, .7, 1); put(m, tail, 'Tail5'); }
      else if (a === 'tailspikes') { for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, c = cone(Lm * .012, Lm * .1, bone); const p = t3.clone().lerp(tail, i / 6).addScaledVector(side, s * Lm * .03); p.y += Lm * .03; c.rotation.z = -s * 1.1; put(c, p, i < 3 ? 'Tail3' : 'Tail4'); } }
      else if (a === 'armor' || a === 'dorsal') { for (let i = 0; i < (a === 'armor' ? 14 : 8); i++) { const c = cone(Lm * (a === 'armor' ? .02 : .012), Lm * (a === 'armor' ? .03 : .02), bone); const p = hips.clone().lerp(sh, (i % 7) / 7).addScaledVector(side, a === 'armor' ? (i < 7 ? -1 : 1) * Lm * .06 : 0); p.y += Lm * (a === 'armor' ? .1 : .09); put(c, p, 'Back'); } }
      else if (a === 'feathers') { // a fluffy dark ridge down the neck and back, and arm feathers
        for (let i = 0; i < 10; i++) { const c = cone(Lm * .02, Lm * .07, new THREE.MeshStandardMaterial({ color: d.c2, roughness: .95 })); const p = sh.clone().lerp(hips, i / 10); p.y += Lm * .05; c.rotation.x = -1.2; put(c, p, i < 5 ? 'Torso' : 'Back', p.clone().addScaledVector(f, -1).add(new THREE.Vector3(0, .3, 0))); }
      }
    }
  }
  buildPtero(d) { // a simple pterosaur: body, long beak and crest, two membrane wings that flap
    const g = this.root, L = d.L, sk = dinoSkinMat(d, 'skin'), mem = new THREE.MeshStandardMaterial({ color: d.c1, roughness: .9, side: THREE.DoubleSide, transparent: true, opacity: .96 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(L * .05, 10, 8), sk); body.scale.set(1, .8, 2.2); g.add(body);
    const head = new THREE.Group(); head.position.set(0, L * .03, -L * .14); g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(L * .02, L * .16, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8b890, roughness: .6 })); beak.position.z = -L * .08; head.add(beak);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(L * .015, L * .12, 5).rotateX(Math.PI / 2 + .5), new THREE.MeshStandardMaterial({ color: d.c2, roughness: .7 })); crest.position.set(0, L * .02, L * .04); head.add(crest);
    this.wings = [];
    for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * L * .03, L * .01, -L * .02); g.add(w); const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(s * L * .5, -L * .05); sh.lineTo(s * L * .42, -L * .1); sh.lineTo(s * L * .1, -L * .14); sh.lineTo(0, -L * .08); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), mem); m.castShadow = true; w.add(m); this.wings.push(w); }
    this.headG = head; g.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
  }
  play(n, fade) {
    if (!this.A || !this.A[n] || this.cur === n) return;
    const a = this.A[n]; a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (this.cur && this.A[this.cur]) this.A[this.cur].crossFadeTo(a, fade == null ? .25 : fade, false);
    this.cur = n;
  }
  update(dt, s) {
    const d = this.D; this.t += dt; const r = this.root; r.visible = true; this.lastUse = T;
    r.position.set(s.x, s.y || 0, s.z); r.rotation.set(0, s.yaw, 0); r.scale.setScalar(s.g || 1);
    if (s.lod) { this.lodA = (this.lodA || 0) + dt; if (this.lodA < s.lod) return; dt = this.lodA; this.lodA = 0; }
    if (d.b === 'ptero') { // flap or glide
      const fly = (s.y || 0) > .5, f = fly ? (s.state === 'attack' ? 14 : 5) : 0, a = fly ? Math.sin(this.t * f) * .55 : -1.2;
      this.wings[0].rotation.z = a; this.wings[1].rotation.z = -a; r.rotation.x = fly ? (s.state === 'attack' ? .5 : -.05) : 0;
      if (s.dead != null) { r.rotation.z = 1.4; r.position.y = .2; }
      return;
    }
    let want = 'Idle', ts = 1;
    if (s.dead != null) want = 'Death';
    else if ((s.state === 'attack' || s.state === 'roar') && s.atkT > 0) want = 'Attack';
    else if (s.state === 'leap') want = 'Jump';
    else if (s.spd > d.walk * 1.3) { want = 'Run'; ts = clamp(s.spd / (d.L * 1.25), .55, 2.4); }
    else if (s.spd > .15) { want = 'Walk'; ts = clamp(s.spd / (d.L * .42), .45, 2.2); }
    this.play(want, want === 'Death' ? .3 : .25);
    if (this.A[want]) this.A[want].timeScale = want === 'Idle' ? .8 : want === 'Attack' ? 1.3 : ts;
    this.mixer.update(dt);
    // look toward what it's hunting / sniff the air while idle
    if (this.B.Head && s.dead == null && want === 'Idle') this.B.Head.rotation.z += Math.sin(this.t * 1.3) * .004;
  }
  bonePos(n, out) { out = out || new THREE.Vector3(); const b = this.B && (this.B[n] || (n === 'Spine1' ? this.B.Torso : n === 'Hips' ? this.B.Hips : null)); if (b) return b.getWorldPosition(out); return out.set(this.root.position.x, this.root.position.y + this.D.eye * .7, this.root.position.z); }
  dispose() { scene.remove(this.root); }
}
function dinoCharFor(m) { let c = m._ch; if (!c || c.sp !== m.sp || !(c instanceof DinoChar)) { if (c) c.dispose(); c = new DinoChar(m.sp); m._ch = c; CHARS.set(m, c); } return c; }
// where to hit / aim on a dinosaur
function dinoParts(m) {
  const d = DINOS[m.sp], f = fwd(m.yaw), y0 = m.y || 0, L = d.L;
  const nk = d.b === 'apato' ? .3 : d.b === 'raptor' || d.b === 'trex' ? .38 : .42;
  return { head: [m.x + f[0] * L * nk, y0 + d.eye, m.z + f[1] * L * nk], chest: [m.x + f[0] * L * .1, y0 + d.eye * .62, m.z + f[1] * L * .1], hips: [m.x - f[0] * L * .08, y0 + d.eye * .55, m.z - f[1] * L * .08], sacs: null, r: d.rad };
}

// ---- 8b_jungle.js
/* ================= DİNOZOR ÇAĞI: the jungle =================
   A 660 m square of Cretaceous forest far from the city: a winding river, a lake, ferns, giant trees,
   cliffs all around, the broken portal camp, an older expedition's wreck, nests and bones. */
const CAMP = { x: JX, z: JZ + 215 }, OLDCAMP = { x: JX - 215, z: JZ + 105 }, REXNEST = { x: JX + 195, z: JZ - 205 }, LAKE = { x: JX - 170, z: JZ - 165, r: 40 };
const JTREES = [], JBUSH = [], JROCKS = [], JNOTES = [], JNESTS = [], JCHUNKS = [];
const riverZ = x => JZ - 35 + 38 * Math.sin((x - JX) / 80) + 12 * Math.sin((x - JX) / 23);
const riverW = x => 10 + 3 * Math.sin(x / 41);
function inRiver(x, z) { return Math.abs(z - riverZ(x)) < riverW(x) / 2 && Math.abs(x - JX) < JH + 40; }
function inLake(x, z) { return Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r; }
function inWater(x, z) { return inRiver(x, z) || inLake(x, z); }
function inJungle(x, z) { return Math.abs(x - JX) < JH + 60 && Math.abs(z - JZ) < JH + 60; }
let JMAT = null;
function buildJungle() {
  if (DINO.world) return; DINO.world = true;
  const g = G.jungle = new THREE.Group(); scene.add(g); g.visible = false;
  let rnd = mulberry(4242); const rr2 = (a, b) => a + (b - a) * rnd(), pk = a => a[Math.floor(rnd() * a.length)];
  const VC = (geo, col, jit) => { const n = geo.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const j = 1 + (rnd() - .5) * (jit || 0); c[i * 3] = col[0] * j; c[i * 3 + 1] = col[1] * j; c[i * 3 + 2] = col[2] * j; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; };
  const NI = geo => geo.index ? geo.toNonIndexed() : geo;
  const merge = list => BufferGeometryUtils.mergeGeometries(list.map(x => { const q = NI(x); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'color'].includes(k)) q.deleteAttribute(k); return q; }));
  JMAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 });
  const leafM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide });
  // ground: moss, mud near water, dirt clearings
  const GS_ = 2 * JH + 140, gg = new THREE.PlaneGeometry(GS_, GS_, 150, 150).rotateX(-Math.PI / 2); gg.translate(JX, 0, JZ);
  { const p = gg.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), n = (Math.sin(x * .07) * Math.sin(z * .06) + Math.sin(x * .23 + z * .17) * .5) * .5 + .5, nr = rnd();
      let col = [.16 + n * .08, .24 + n * .12, .08 + n * .04];
      const dw = Math.abs(z - riverZ(x)) - riverW(x) / 2; if (dw < 6) { const k = 1 - Math.max(0, dw) / 6; col = [col[0] * (1 - k) + .2 * k, col[1] * (1 - k) + .17 * k, col[2] * (1 - k) + .11 * k]; }
      const dc = Math.hypot(x - CAMP.x, z - CAMP.z); if (dc < 26) { const k = 1 - dc / 26; col = [col[0] * (1 - k) + .3 * k, col[1] * (1 - k) + .25 * k, col[2] * (1 - k) + .16 * k]; }
      c[i * 3] = col[0] * (.9 + nr * .2); c[i * 3 + 1] = col[1] * (.9 + nr * .2); c[i * 3 + 2] = col[2] * (.9 + nr * .2);
      if (!inWater(x, z)) p.setY(i, (Math.sin(x * .05) * Math.cos(z * .04)) * .08); }
    gg.setAttribute('color', new THREE.BufferAttribute(c, 3)); gg.computeVertexNormals(); }
  const ground = new THREE.Mesh(gg, JMAT); ground.receiveShadow = true; g.add(ground);
  // water: river strip + lake
  const wm = new THREE.MeshStandardMaterial({ color: 0x24423a, roughness: .08, metalness: .3, transparent: true, opacity: .88 });
  { const pts = [], idx = []; let n = 0; for (let x = JX - JH - 70; x <= JX + JH + 70; x += 5) { const z = riverZ(x), w = riverW(x) / 2 + .8; pts.push(x, .07, z - w, x, .07, z + w); if (n) idx.push(n * 2 - 2, n * 2 - 1, n * 2, n * 2 - 1, n * 2 + 1, n * 2); n++; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); rg.setIndex(idx); rg.computeVertexNormals(); const rv = new THREE.Mesh(rg, wm); rv.receiveShadow = true; g.add(rv); }
  { const lk = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 1, 40).rotateX(-Math.PI / 2), wm); lk.position.set(LAKE.x, .07, LAKE.z); g.add(lk); }
  // excluded spots for trees
  const clear = (x, z, pad) => inWater(x, z) || Math.abs(z - riverZ(x)) < riverW(x) / 2 + (pad || 2) || Math.hypot(x - CAMP.x, z - CAMP.z) < 26 || Math.hypot(x - OLDCAMP.x, z - OLDCAMP.z) < 14 || Math.hypot(x - REXNEST.x, z - REXNEST.z) < 20 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4;
  // --- tree shapes (one merged geometry each, vertex coloured)
  const brown = [.27, .2, .14], dark = [.2, .15, .1];
  const T_BROAD = merge([VC(new THREE.CylinderGeometry(.32, .55, 9, 7).translate(0, 4.5, 0), brown, .15),
    ...[[0, 9.5, 0, 3.6], [1.8, 8.6, .9, 2.8], [-1.6, 8.8, -1.1, 3], [.4, 11, -.6, 2.6], [-.6, 10.4, 1.7, 2.6]].map(([x, y, z, r]) => VC(new THREE.IcosahedronGeometry(r, 1).scale(1, .72, 1).translate(x, y, z), [.12 + rnd() * .05, .24 + rnd() * .08, .08], .3))]);
  const T_CONI = merge([VC(new THREE.CylinderGeometry(.28, .5, 15, 7).translate(0, 7.5, 0), dark, .1),
    ...[[13.5, 3.2], [15, 2.6], [16.2, 1.8], [11.8, 3.6]].map(([y, r]) => VC(new THREE.ConeGeometry(r, 1.6, 9).translate(0, y, 0), [.09, .19, .1], .25))]);
  const frond = (a, l) => { const p = new THREE.PlaneGeometry(.9, l, 1, 3); const ps = p.attributes.position; for (let i = 0; i < ps.count; i++) { const y = ps.getY(i) + l / 2; ps.setZ(i, -y * y * .06); ps.setY(i, y); } p.computeVertexNormals(); return VC(p.rotateX(-1.1).rotateY(a).translate(0, 0, 0), [.16, .32, .1], .3); };
  const T_PALM = merge([VC(new THREE.CylinderGeometry(.2, .32, 6, 6).translate(0, 3, 0), [.32, .26, .17], .2), ...Array.from({ length: 9 }, (_, i) => frond(i * TAU / 9, 3.4).translate(0, 6, 0))]);
  const T_GIANT = merge([VC(new THREE.CylinderGeometry(1.1, 2, 24, 9).translate(0, 12, 0), [.24, .18, .12], .15), ...Array.from({ length: 4 }, (_, i) => VC(new THREE.CylinderGeometry(.25, .7, 6, 5).rotateZ(1).rotateY(i * TAU / 4).translate(Math.cos(i * TAU / 4) * 1.6, 1.2, -Math.sin(i * TAU / 4) * 1.6), [.24, .18, .12], .1)),
    ...[[0, 24, 0, 7], [4, 21.5, 2, 5], [-4, 22, -2, 5.5], [1, 26.5, -3, 4.5], [-2, 25, 3.5, 4.5]].map(([x, y, z, r]) => VC(new THREE.IcosahedronGeometry(r, 1).scale(1, .65, 1).translate(x, y, z), [.1, .22, .08], .3))]);
  const FERN = merge(Array.from({ length: 7 }, (_, i) => frond(i * TAU / 7 + .3, 1.3)));
  const BUSH = VC(new THREE.IcosahedronGeometry(1, 1).scale(1.2, .75, 1.2).translate(0, .55, 0), [.12, .25, .09], .35);
  const BERRY = merge([VC(new THREE.IcosahedronGeometry(1, 1).scale(1.1, .7, 1.1).translate(0, .5, 0), [.11, .23, .1], .3), ...Array.from({ length: 10 }, () => VC(new THREE.IcosahedronGeometry(.09, 0).translate(rr2(-.8, .8), rr2(.6, 1.05), rr2(-.8, .8)), [.6, .08, .1], .2))]);
  const ROCK = (() => { const r = new THREE.DodecahedronGeometry(1, 1); const p = r.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + (rnd() - .5) * .3), p.getY(i) * .7 * (1 + (rnd() - .5) * .3), p.getZ(i) * (1 + (rnd() - .5) * .3)); r.computeVertexNormals(); return VC(r, [.34, .33, .3], .2); })();
  // instanced, in 64 m chunks so whole chunks get culled
  const CH = 64, buckets = new Map();
  const place = (kind, geo, mat, x, z, s, rot, extra) => { const key = kind + '|' + Math.floor((x - JX + 400) / CH) + ',' + Math.floor((z - JZ + 400) / CH); let b = buckets.get(key); if (!b) { b = { kind, geo, mat, list: [] }; buckets.set(key, b); } b.list.push([x, z, s, rot, extra]); return { b, i: b.list.length - 1 }; };
  for (let i = 0, nT = Q().lite ? 1400 : 2300; i < nT; i++) {
    const x = JX + rr2(-JH + 10, JH - 10), z = JZ + rr2(-JH + 10, JH - 10); if (clear(x, z)) continue;
    const nearW = Math.abs(z - riverZ(x)) < riverW(x) / 2 + 14 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 18, north = z < JZ - 120;
    const kind = rnd() < .012 ? 'giant' : nearW ? (rnd() < .65 ? 'palm' : 'broad') : north ? (rnd() < .6 ? 'coni' : 'broad') : (rnd() < .78 ? 'broad' : rnd() < .5 ? 'palm' : 'coni');
    const s = kind === 'giant' ? rr2(.9, 1.2) : rr2(.7, 1.35), rot = rnd() * TAU;
    const geo = { broad: T_BROAD, coni: T_CONI, palm: T_PALM, giant: T_GIANT }[kind];
    const ref = place('tree:' + kind, geo, JMAT, x, z, s, rot);
    const r = (kind === 'giant' ? 1.6 : kind === 'palm' ? .3 : .45) * s;
    const t = { id: 'jt' + JTREES.length, x, z, hp: kind === 'giant' ? 99 : 4, r, kind, ref, jungle: 1 }; t.col = colAdd(x - r, z - r, x + r, z + r, 12); JTREES.push(t);
  }
  rnd = mulberry(5151); for (let i = 0, nF = Q().lite ? 2800 : 6500; i < nF; i++) { const x = JX + rr2(-JH, JH), z = JZ + rr2(-JH, JH); if (inWater(x, z) || Math.hypot(x - CAMP.x, z - CAMP.z) < 12) continue; place('fern', FERN, leafM, x, z, rr2(.7, 1.6), rnd() * TAU); }
  rnd = mulberry(6161); for (let i = 0; i < 1300; i++) { const x = JX + rr2(-JH, JH), z = JZ + rr2(-JH, JH); if (clear(x, z, 1)) continue; const berry = rnd() < .1; const s = rr2(.8, 1.8); place(berry ? 'berry' : 'bush', berry ? BERRY : BUSH, JMAT, x, z, s, rnd() * TAU); JBUSH.push({ x, z, r: s * 1.1, berry, id: 'jb' + i }); }
  rnd = mulberry(7171); for (let i = 0; i < 320; i++) { const x = JX + rr2(-JH, JH), z = JZ + rr2(-JH, JH); if (clear(x, z, 1)) continue; const s = rnd() < .75 ? rr2(.35, .9) : rr2(1.4, 3.4); place('rock', ROCK, JMAT, x, z, s, rnd() * TAU); const rk = { x, z, s, id: 'jr' + i }; if (s > 1.1) rk.col = colAdd(x - s * .8, z - s * .8, x + s * .8, z + s * .8, s * 1.2); JROCKS.push(rk); }
  // cliffs all around (and the colliders that keep everyone in)
  for (let k = 0; k < 4; k++) for (let t = -JH - 40; t <= JH + 40; t += 14) {
    const s = rr2(9, 16), off = JH + 14 + rr2(0, 10); const x = k < 2 ? JX + t : JX + (k === 2 ? -off : off), z = k < 2 ? JZ + (k === 0 ? -off : off) : JZ + t;
    place('cliff', ROCK, JMAT, x, z, s, rnd() * TAU, [1, 1.9, 1]);
  }
  colAdd(JX - JH - 20, JZ - JH - 30, JX + JH + 20, JZ - JH - 12, 30); colAdd(JX - JH - 20, JZ + JH + 12, JX + JH + 20, JZ + JH + 30, 30);
  colAdd(JX - JH - 30, JZ - JH - 20, JX - JH - 12, JZ + JH + 20, 30); colAdd(JX + JH + 12, JZ - JH - 20, JX + JH + 30, JZ + JH + 20, 30);
  // build the chunk meshes
  const M4_ = new THREE.Matrix4(), Q_ = new THREE.Quaternion(), YV = new THREE.Vector3(0, 1, 0), SV = new THREE.Vector3(), PV = new THREE.Vector3();
  for (const b of buckets.values()) {
    const im = new THREE.InstancedMesh(b.geo, b.mat, b.list.length);
    b.list.forEach(([x, z, s, rot, ex], i) => { PV.set(x, b.kind === 'cliff' ? s * .4 : 0, z); Q_.setFromAxisAngle(YV, rot); SV.set(s * (ex ? ex[0] : 1), s * (ex ? ex[1] : 1), s * (ex ? ex[2] : 1)); M4_.compose(PV, Q_, SV); im.setMatrixAt(i, M4_); });
    im.castShadow = /tree|rock|cliff/.test(b.kind); im.receiveShadow = true; im.computeBoundingSphere(); g.add(im);
    b.im = im; JCHUNKS.push({ im, kind: b.kind, x: b.list[0][0], z: b.list[0][1], near: b.kind === 'fern' || b.kind === 'bush' || b.kind === 'berry' ? 110 : 0 });
  }
  for (const t of JTREES) { t.im = t.ref.b.im; t.ii = t.ref.i; }
  // volcano on the northern horizon
  { const v = new THREE.Mesh(new THREE.ConeGeometry(150, 170, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 1 })); v.position.set(JX + 60, 70, JZ - JH - 120); g.add(v);
    const lava = new THREE.Mesh(new THREE.CircleGeometry(24, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a1a })); lava.position.set(JX + 60, 150, JZ - JH - 120); g.add(lava); DINO.lava = lava; }
  buildCamp(g); buildOldCamp(g); buildNests(g);
}
function jChunkVis() { // hide small plants far away; trees use the far plane
  const lite = Q().lite, nr = lite ? 55 : 110;
  for (const c of JCHUNKS) if (c.near) c.im.visible = Math.abs(c.x - P.x) < nr + 64 && Math.abs(c.z - P.z) < nr + 64;
}
function hideJTree(t) { if (!t.im) return; const m = new THREE.Matrix4(); t.im.getMatrixAt(t.ii, m); m.scale(new THREE.Vector3(.0001, .0001, .0001)); t.im.setMatrixAt(t.ii, m); t.im.instanceMatrix.needsUpdate = true; t.hidden = 1; }

/* ---------- the portal camp ---------- */
const PORTAL = { x: CAMP.x, z: CAMP.z - 9, on: 0, disc: null, ring: null, light: null };
const TENT = { x: CAMP.x + 8, z: CAMP.z + 4 }, CFIRE = { x: CAMP.x + 2, z: CAMP.z + 2, lit: 0 };
function portalMat() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uOn: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform float uT; uniform float uOn; varying vec2 vU;
      void main(){ vec2 p = vU - .5; float r = length(p) * 2., a = atan(p.y, p.x);
        float sw = sin(a * 5. + r * 14. - uT * 5.) * .5 + .5, sw2 = sin(a * 3. - r * 9. + uT * 3.) * .5 + .5;
        vec3 c = mix(vec3(.2,.55,1.), vec3(.8,.95,1.), sw * sw2) * (1.4 - r) + vec3(1.) * smoothstep(.25, 0., r);
        float al = smoothstep(1., .85, r) * uOn; gl_FragColor = vec4(c * (1. + uOn), al); }` });
}
function buildCamp(g) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x5a5e64, roughness: .35, metalness: .8 }), dark = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: .5, metalness: .6 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0x3aa0ff, emissiveIntensity: .6, roughness: .3 });
  const P0 = PORTAL; const grp = new THREE.Group(); grp.position.set(P0.x, 0, P0.z); g.add(grp);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, .38, 12, 40), metal); ring.position.y = 3.6; ring.castShadow = true; grp.add(ring); P0.ring = ring;
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, l = new THREE.Mesh(new THREE.BoxGeometry(.25, .25, .25), glow); l.position.set(Math.cos(a) * 3.2, 3.6 + Math.sin(a) * 3.2, .35); grp.add(l); }
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, .5, 24), dark); base.position.y = .25; base.receiveShadow = true; grp.add(base);
  for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(.6, 1.4, 1.2), dark); leg.position.set(s * 3.2, .9, 0); grp.add(leg); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3, 48), portalMat()); disc.position.y = 3.6; grp.add(disc); P0.disc = disc; disc.visible = false;
  // broken consoles, cables, crates
  for (const [x, z, r] of [[-5.5, 2, .4], [5.4, 1.6, -.5]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, .8), dark); c.position.set(x, .55, z); c.rotation.y = r; c.castShadow = true; grp.add(c); const s = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .6), new THREE.MeshStandardMaterial({ color: 0x112233, emissive: 0x2288ff, emissiveIntensity: .4 })); s.position.set(x, 1.12, z); s.rotation.set(-1.1, r, 0); grp.add(s); colAdd(P0.x + x - .9, P0.z + z - .6, P0.x + x + .9, P0.z + z + .6, 1.2); }
  for (let i = 0; i < 8; i++) { const cab = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, rr(3, 6), 5), dark); cab.rotation.z = Math.PI / 2; cab.rotation.y = R() * TAU; cab.position.set(rr(-5, 5), .06, rr(-2, 4)); grp.add(cab); }
  colAdd(P0.x - 3.6, P0.z - .7, P0.x - 2.8, P0.z + .7, 7); colAdd(P0.x + 2.8, P0.z - .7, P0.x + 3.6, P0.z + .7, 7);
  const crateM = new THREE.MeshStandardMaterial({ color: 0x4a5a3a, roughness: .7 });
  for (const [x, z] of [[-6, 7], [-4.6, 8.4], [6.8, 9.5]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(1.1, .8, .8), crateM); c.position.set(CAMP.x + x, .4, CAMP.z + z); c.rotation.y = x; c.castShadow = true; g.add(c); colAdd(CAMP.x + x - .6, CAMP.z + z - .5, CAMP.x + x + .6, CAMP.z + z + .5, .9); }
  // tent (sleep) and fire ring
  const tent = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.3, 4, 1, true), new THREE.MeshStandardMaterial({ color: 0x5e6a46, roughness: .9, side: THREE.DoubleSide })); tent.position.set(TENT.x, 1.15, TENT.z); tent.rotation.y = Math.PI / 4; tent.castShadow = true; g.add(tent);
  const stoneM = new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: .95 });
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, st = new THREE.Mesh(new THREE.DodecahedronGeometry(.22, 0), stoneM); st.position.set(CFIRE.x + Math.cos(a) * .7, .12, CFIRE.z + Math.sin(a) * .7); g.add(st); }
  const logs = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 1, 5).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a1c12 })); logs.position.set(CFIRE.x, .1, CFIRE.z); g.add(logs);
  CFIRE.L = { x: CFIRE.x, y: .8, z: CFIRE.z, on: false, fl: .4, c: [1.8, .8, .3], zone: 'out' }; LIGHTS.push(CFIRE.L);
  P0.light = { x: P0.x, y: 3.6, z: P0.z + .5, on: false, fl: .1, c: [.6, 1.2, 2.4], zone: 'out' }; LIGHTS.push(P0.light);
}
function buildOldCamp(g) {
  const cl = new THREE.MeshStandardMaterial({ color: 0x6a5a40, roughness: 1, side: THREE.DoubleSide }), bone = new THREE.MeshStandardMaterial({ color: 0xd0c4a8, roughness: .7 }), met = new THREE.MeshStandardMaterial({ color: 0x6a6e72, roughness: .4, metalness: .7 });
  const t = new THREE.Mesh(new THREE.ConeGeometry(2, 1.4, 4, 1, true), cl); t.position.set(OLDCAMP.x, .5, OLDCAMP.z); t.rotation.set(.4, .5, .2); g.add(t);
  const probe = new THREE.Group(); probe.position.set(OLDCAMP.x + 5, .6, OLDCAMP.z - 3); probe.rotation.set(.3, 1, .5); g.add(probe);
  probe.add(new THREE.Mesh(new THREE.CylinderGeometry(.6, .8, 2.2, 10), met)); const ant = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.6, 4), met); ant.position.y = 1.6; probe.add(ant);
  colAdd(OLDCAMP.x + 4, OLDCAMP.z - 4, OLDCAMP.x + 6, OLDCAMP.z - 2, 1.2);
  for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.04, .05, .5, 5), bone); b.position.set(OLDCAMP.x + rr(-3, 3), .05, OLDCAMP.z + rr(-3, 3)); b.rotation.set(Math.PI / 2, R() * 3, 0); g.add(b); }
  const skull = new THREE.Mesh(new THREE.SphereGeometry(.11, 8, 6), bone); skull.position.set(OLDCAMP.x - 1, .1, OLDCAMP.z + 1.5); g.add(skull);
}
function buildNests(g) {
  const egg = new THREE.MeshStandardMaterial({ color: 0xd8d0b8, roughness: .5 }), nest = new THREE.MeshStandardMaterial({ color: 0x3a2e1e, roughness: 1 }), bone = new THREE.MeshStandardMaterial({ color: 0xd4c8aa, roughness: .7 });
  const mk = (x, z, sp, n, big) => { const r = new THREE.Mesh(new THREE.TorusGeometry(big ? 2.2 : 1.1, big ? .5 : .28, 6, 14).rotateX(Math.PI / 2), nest); r.position.set(x, .2, z); g.add(r); const eggs = []; for (let i = 0; i < n; i++) { const e = new THREE.Mesh(new THREE.SphereGeometry(big ? .3 : .16, 8, 6), egg); e.scale.y = 1.3; e.position.set(x + rr(-.6, .6) * (big ? 2 : 1), big ? .35 : .2, z + rr(-.6, .6) * (big ? 2 : 1)); g.add(e); eggs.push(e); } JNESTS.push({ x, z, sp, eggs, id: 'nest' + JNESTS.length }); };
  mk(REXNEST.x, REXNEST.z, DKEY.trex.i, 4, 1);
  mk(JX - 60, riverZ(JX - 60) - 22, DKEY.maia.i, 6); mk(JX + 80, riverZ(JX + 80) + 26, DKEY.para.i, 5); mk(JX - 120, JZ + 160, DKEY.ovi.i, 6);
  // a long dead giant's rib cage by the T-rex nest
  for (let i = 0; i < 9; i++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(2.6 - Math.abs(i - 4) * .2, .14, 5, 12, Math.PI), bone); rib.position.set(REXNEST.x - 10 + i * 1.6, 0, REXNEST.z + 9); rib.rotation.y = Math.PI / 2; g.add(rib); }
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, 16, 6).rotateZ(Math.PI / 2), bone); spine.position.set(REXNEST.x - 3.6, 2.5, REXNEST.z + 9); g.add(spine);
  // notes from the first expedition
  const paper = new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: .9 });
  for (const [x, z] of [[OLDCAMP.x + 1, OLDCAMP.z - 1], [OLDCAMP.x + 5.5, OLDCAMP.z - 1.5], [LAKE.x + LAKE.r + 4, LAKE.z], [REXNEST.x - 14, REXNEST.z + 14], [JX + 40, riverZ(JX + 40) - 9], [JX - 250, JZ - 240]]) {
    const n = new THREE.Mesh(new THREE.PlaneGeometry(.28, .38).rotateX(-Math.PI / 2), paper); n.position.set(x, .03, z); n.rotation.y = R() * 3; g.add(n); JNOTES.push({ x, z, id: 'dn' + JNOTES.length, mesh: n });
  }
}

// ---- 8c_dino_game.js
/* ================= DİNOZOR ÇAĞI: behaviour, ecosystem, survival ================= */
const DRES_N = { wood: 'odun', metal: 'taş', cloth: 'lif', hide: 'deri', bone: 'kemik', meat: 'çiğ et', dirty: 'kirli su', food: 'yiyecek', water: 'su', chem: 'reçine' };
const dinoTargets = () => { const L = humansOut(); for (const a of ALLY) if (a.alive && a.zone === 'out') L.push(a); return L; };
const isPredator = d => d.A.diet === 'c';
const nearFire = (x, z, r) => (CFIRE.lit && Math.hypot(x - CFIRE.x, z - CFIRE.z) < r) || CAMPF.some(f => Math.hypot(x - f.x, z - f.z) < r) || FLARES.some(f => Math.hypot(x - f.x, z - f.z) < r * .8);

function spawnDino(sp, x, z, o) {
  if (isClient()) return null;
  const d = DINOS[sp]; if (blocked(x, z, Math.min(1.2, d.rad))) return null; if (inWater(x, z) && !d.A.fly) return null;
  const k = (1 + Math.max(0, S.day - 3) * .006) * DK(.75, 1, 1.35);
  const m = Object.assign({ type: 'dino', dino: 1, sp, x, z, y: d.A.fly ? rr(14, 26) : 0, yaw: R() * TAU, hp: d.hp * k, maxhp: d.hp * k, alive: true, state: 'wander', tx: x, tz: z, t: rr(1, 5), ph: R() * 9, atkT: 0, stun: 0, sc: d.sc, spd: 0, voice: rr(2, 9), dead: 0, stuck: 0, src: null, heardT: -9, atkCd: 0, hunger: R(), alertT: 0, home: { x, z }, k }, o || {});
  m.id = ++MID; MONS.push(m);
  if (!o && isPredator(d) && S.day > 3 && R() < .05) makeAlpha(m);
  return m;
}
function dinoHear(m, x, z, r, src, loud) {
  const d = DINOS[m.sp]; if (m.state === 'eat' && !loud) return;
  const asleep = m.state === 'sleep'; if (asleep && !loud) return;
  if (d.A.diet === 'h') { // herbivores: big or close noise = run
    if (d.a === 'giant') return;
    if (d.a === 'tank') { if (Math.hypot(x - m.x, z - m.z) < 14) { m.state = 'alert'; m.t = 3; m.src = src; m.tx = x; m.tz = z; } return; }
    m.state = 'flee'; m.t = rr(4, 8); m.fx = x; m.fz = z; return;
  }
  // predators: come and look (or come straight in when it was loud)
  if (m.state === 'chase' || m.state === 'attack') return;
  if (src && src !== m && (src === P || src.isRemote || ALLY.includes(src)) && loud && d.a !== 'swarm') { m.target = src; m.state = d.A.roar && !m.roared ? 'roar' : 'chase'; m.t = d.A.roar ? 1.6 : 0; return; }
  m.state = 'invest'; m.tx = x + rr(-3, 3); m.tz = z + rr(-3, 3); m.t = rr(6, 12); m.heardT = T;
}
// can it see this target? (daylight, crouching, bushes, trees in the way)
function dinoSees(m, h) {
  const d = DINOS[m.sp], dx = h.x - m.x, dz = h.z - m.z, dist = Math.hypot(dx, dz);
  let R_ = d.A.sight * (dayK() < .35 ? (d.night ? 1.3 : .45) : 1); if (h === P && P.crouch) R_ *= .6; if ((h === P ? P.flOn : h.fl) && dayK() < .35) R_ *= 1.6;
  if (h === P && P.crouch && JBUSH.some(b => Math.abs(b.x - P.x) < b.r && Math.abs(b.z - P.z) < b.r)) R_ *= .35;
  if (dist > R_) return false;
  const f = fwd(m.yaw); if ((dx * f[0] + dz * f[1]) / Math.max(.01, dist) < -.2 && dist > 6) return false;
  const ey = (m.y || 0) + d.eye, hit = rayCol(m.x, Math.min(ey, 3), m.z, dx / dist, 0, dz / dist, dist); return !(hit != null && isFinite(hit) && hit < dist - 1);
}
function dinoVoice(m, kind) {
  const d = DINOS[m.sp], s = spat(m.x, m.z), big = clamp(d.L / 12, .15, 2.4), v = Math.min(1.5, s[0] * (.6 + big * .5));
  if (v < .02) return;
  const rate = clamp(1.4 - big * .45, .45, 2.2);
  if (kind === 'roar') { if (big > 1) { AU.roar(Math.min(1.6, v * 1.2)); shake(Math.min(1.2, v)); } else AU.play('growl', v, s[1], rate); }
  else if (kind === 'call') { if (d.A.diet === 'h') AU.play('growl', v * .55, s[1], rate * 1.9); else AU.play('growl', v * .8, s[1], rate); }
  else if (kind === 'hiss') AU.play('alert', v, s[1], rate * 1.2);
  else if (kind === 'step' && big > .9) { AU.thud(Math.min(1.2, v * .8), s[1]); if (s[0] > .35) shake(Math.min(.5, (s[0] - .3) * big * .5)); }
}
function updateDino(m, dt) {
  const d = DINOS[m.sp], A = d.A;
  if (!m.alive) { m.dead += dt; return; }
  if (arkDino(m, dt)) return;
  m.t -= dt; m.atkCd -= dt; m.voice -= dt; m.hunger = Math.min(1, m.hunger + dt / 300);
  if (m.atkT > 0) m.atkT -= dt;
  const night = dayK() < .35, H = dinoTargets();
  let sp = 0, tx = m.tx, tz = m.tz;
  // the nearest person it can see
  let seen = null, sd = 1e9; for (const h of H) { const dd = Math.hypot(h.x - m.x, h.z - m.z); if (dd < sd && dd < A.sight * 1.4 && dinoSees(m, h)) { seen = h; sd = dd; } }
  // sleeping animals (day species at night)
  if (night && !d.night && A.diet === 'h' && m.state === 'wander' && R() < dt * .1) { m.state = 'sleep'; m.t = rr(30, 90); }
  if (m.state === 'sleep') { if (m.t <= 0 || (seen && sd < 8)) m.state = 'wander'; m.spd = 0; return; }
  // fire keeps most of them away
  if (A.diet === 'c' && d.a !== 'swarm' && nearFire(m.x, m.z, d.a === 'apex' ? 14 : 10) && m.state !== 'flee') { m.state = 'flee'; m.fx = CFIRE.x; m.fz = CFIRE.z; m.t = 3; }
  switch (m.state) {
    case 'wander': case 'graze': {
      if (A.diet === 'h') {
        if (seen && (d.a === 'herd' || d.a === 'skittish') && sd < A.sight * .6) { m.state = 'flee'; m.fx = seen.x; m.fz = seen.z; m.t = rr(5, 9); alertHerd(m, seen.x, seen.z); break; }
        if (seen && d.a === 'tank' && sd < 14) { m.state = 'alert'; m.target = seen; m.t = 2.5; dinoVoice(m, 'call'); break; }
      } else if (seen && (A.diet === 'c')) {
        const brave = d.a === 'apex' || d.a === 'hunter' || d.a === 'raptor' || d.a === 'swarm' || d.a === 'flyer';
        if (brave && (m.hunger > .25 || d.a === 'apex' || sd < 14)) { m.target = seen; m.state = d.a === 'raptor' ? 'stalk' : A.roar && !m.roared ? 'roar' : 'chase'; m.t = A.roar ? 1.8 : rr(4, 7); if (d.a === 'raptor') packCall(m, seen); break; }
      }
      // carnivores also hunt animals
      if (A.diet === 'c' && m.hunger > .55 && d.a !== 'flyer' && R() < dt * .2) { const prey = MONS.find(o => o.alive && o.dino && o !== m && DINOS[o.sp].A.diet === 'h' && DINOS[o.sp].L < d.L * 1.3 && Math.hypot(o.x - m.x, o.z - m.z) < 60); if (prey) { m.prey = prey; m.state = 'hunt'; m.t = 25; break; } }
      if (m.t <= 0) { // pick a new spot nearby
        const a = R() * TAU, r = d.a === 'giant' ? rr(10, 30) : rr(6, 22); m.tx = m.home.x + Math.cos(a) * r + rr(-10, 10); m.tz = m.home.z + Math.sin(a) * r + rr(-10, 10); m.t = rr(6, 16); m.state = R() < .5 && A.diet === 'h' ? 'graze' : 'wander';
        if (m.voice <= 0) { m.voice = rr(8, 25); dinoVoice(m, 'call'); }
      }
      sp = m.state === 'graze' ? (Math.hypot(m.tx - m.x, m.tz - m.z) > 2 ? d.walk * .7 : 0) : d.walk; tx = m.tx; tz = m.tz;
      break;
    }
    case 'alert': { // tanks: stare, stomp, then charge if you stay close
      const t = m.target; if (!t || !t.alive || Math.hypot(t.x - m.x, t.z - m.z) > 22) { m.state = 'wander'; break; }
      m.yaw = lerpA(m.yaw, Math.atan2(-(t.x - m.x), -(t.z - m.z)), dt * 4);
      const dd = Math.hypot(t.x - m.x, t.z - m.z), calm = t === P && P.crouch && P.spd < 1.5;
      if (m.t <= 0) { if (dd < 9 && !calm) { m.state = 'chase'; m.t = 4; dinoVoice(m, 'roar'); } else if (calm || dd > 13) { m.state = 'wander'; m.t = 2; } else m.t = 1.5; }
      break;
    }
    case 'roar': { // big carnivores announce themselves
      const t = m.target; if (t) m.yaw = lerpA(m.yaw, Math.atan2(-(t.x - m.x), -(t.z - m.z)), dt * 5);
      if (!m.roared) { m.roared = 1; dinoVoice(m, 'roar'); noise(m.x, m.z, 60, m); m.atkT = 1.2; }
      if (m.t <= 0) { m.state = 'chase'; m.t = rr(14, 22); }
      break;
    }
    case 'stalk': { // raptors: come in slowly around the target, then all rush together
      const t = m.target; if (!t || !t.alive) { m.state = 'wander'; break; }
      const dd = Math.hypot(t.x - m.x, t.z - m.z), ang = Math.atan2(m.z - t.z, m.x - t.x) + (m.flank || 0) * dt * .4;
      tx = t.x + Math.cos(ang) * 13; tz = t.z + Math.sin(ang) * 13; sp = d.walk * 1.4;
      if (m.voice <= 0) { m.voice = rr(2, 4); dinoVoice(m, 'hiss'); }
      if (m.t <= 0 || dd < 9 || (seen === t && sd < 11)) { m.state = 'chase'; m.t = rr(8, 14); for (const o of MONS) if (o.pack === m.pack && o.alive && o.state === 'stalk') { o.state = 'chase'; o.t = rr(8, 14); } }
      break;
    }
    case 'chase': {
      const t = m.target; if (!t || !t.alive || (t === P && P.zone !== 'out')) { m.state = 'wander'; m.t = 2; break; }
      const dd = Math.hypot(t.x - m.x, t.z - m.z);
      if (seen === t) m.lost = 0; else m.lost = (m.lost || 0) + dt;
      if (m.lost > (d.a === 'apex' ? 9 : 6) || m.t <= -20) { m.state = 'invest'; m.tx = t.x; m.tz = t.z; m.t = 8; m.roared = 0; break; }
      tx = t.x; tz = t.z; sp = d.run * m.k * (m.hp < m.maxhp * .25 ? .7 : 1) * (inWater(m.x, m.z) ? .6 : 1);
      if (d.a === 'raptor' && dd < 9 && dd > 4 && m.atkCd <= 0 && R() < dt * 2) { m.state = 'leap'; m.lp = { t: 0, d: .5, x0: m.x, z0: m.z, x1: t.x, z1: t.z, h: 1.6, tg: t }; break; }
      if (dd < d.rad + 1.4 + (d.a === 'flyer' ? 2 : 0)) { m.state = 'attack'; m.atkT = .55; m.atkCd = rr(.9, 1.6) * (d.a === 'apex' ? 1.3 : 1); }
      if (m.voice <= 0) { m.voice = rr(3, 6); dinoVoice(m, d.a === 'raptor' ? 'hiss' : 'roar'); }
      // big ones break walls
      if ((d.a === 'apex' || d.a === 'tank') && m.stuck > .6) for (const st of [...STRUCTS]) if (Math.hypot(st.x - m.x, st.z - m.z) < d.rad + 2.5) { damageStruct(st, 400 * dt); }
      // retreat when badly hurt (not the apex)
      if (m.hp < m.maxhp * .2 && d.a !== 'apex') { m.state = 'flee'; m.fx = t.x; m.fz = t.z; m.t = 10; }
      break;
    }
    case 'attack': {
      const t = m.target; if (!t) { m.state = 'wander'; break; }
      m.yaw = lerpA(m.yaw, Math.atan2(-(t.x - m.x), -(t.z - m.z)), dt * 8);
      if (m.atkT > 0 && m.atkT - dt <= .25) { const dd = Math.hypot(t.x - m.x, t.z - m.z); if (dd < d.rad + 2) { hurtAny(t, d.dmg * m.k * (d.a === 'apex' && t === P ? 1 : 1), m); if (t === P) shake(Math.min(1.5, d.dmg / 40)); const s = spat(m.x, m.z); AU.mhit(s[0], s[1]); } }
      if (m.atkT <= 0) m.state = 'chase';
      break;
    }
    case 'leap': {
      const L = m.lp; L.t += dt; const k = Math.min(1, L.t / L.d);
      m.x = L.x0 + (L.x1 - L.x0) * k; m.z = L.z0 + (L.z1 - L.z0) * k; m.y = 4 * L.h * k * (1 - k);
      if (k >= 1) { m.y = 0; collide(m.x, m.z, .4); m.x = CX; m.z = CZ; m.state = 'chase'; m.atkCd = 1.4; if (L.tg && Math.hypot(L.tg.x - m.x, L.tg.z - m.z) < 2) { hurtAny(L.tg, d.dmg * 1.4 * m.k, m); if (L.tg === P) { shake(1); screenBlood(); } } }
      m.spd = 6; return;
    }
    case 'invest': {
      tx = m.tx; tz = m.tz; sp = d.walk * 1.3;
      if (Math.hypot(tx - m.x, tz - m.z) < 2 || m.t <= 0) { m.state = 'wander'; m.t = rr(3, 8); }
      if (m.voice <= 0) { m.voice = rr(4, 9); dinoVoice(m, 'hiss'); }
      break;
    }
    case 'hunt': { // chasing another animal
      const p = m.prey; if (!p || !p.alive) { if (p && !p.alive && Math.hypot(p.x - m.x, p.z - m.z) < 6) { m.state = 'eat'; m.t = rr(20, 40); m.food = p; } else m.state = 'wander'; break; }
      tx = p.x; tz = p.z; sp = d.run * .9;
      if (p.state !== 'flee') { p.state = 'flee'; p.fx = m.x; p.fz = m.z; p.t = 8; }
      if (Math.hypot(p.x - m.x, p.z - m.z) < d.rad + DINOS[p.sp].rad + .8 && m.atkCd <= 0) { m.atkT = .55; m.atkCd = 1.2; p.hp -= d.dmg * 2.2; const s = spat(p.x, p.z); AU.splat(s[0], s[1]); blood(p.x, DINOS[p.sp].eye * .6, p.z, 10); if (p.hp <= 0) { killMon(p); dinoVoice(m, 'roar'); } }
      if (m.t <= 0) m.state = 'wander';
      break;
    }
    case 'eat': { m.spd = 0; m.hunger = Math.max(0, m.hunger - dt / 20); if (R() < dt * .5) { const s = spat(m.x, m.z); AU.splat(s[0] * .6, s[1]); } if (m.t <= 0 || (seen && sd < 9)) { m.state = seen && sd < 9 ? 'chase' : 'wander'; m.target = seen; } return; }
    case 'flee': {
      const ax = m.x - (m.fx != null ? m.fx : m.x), az = m.z - (m.fz != null ? m.fz : m.z), al = Math.hypot(ax, az) || 1;
      tx = m.x + ax / al * 20; tz = m.z + az / al * 20; sp = d.run * .95; if (m.t <= 0) { m.state = 'wander'; m.t = 2; }
      break;
    }
  }
  if (d.A.fly) { // flyers circle high and dive
    const tgt = m.state === 'chase' || m.state === 'attack' ? 1.5 : 18 + Math.sin(m.ph + T * .3) * 6; m.y += (tgt - (m.y || 0)) * Math.min(1, dt * (m.state === 'chase' ? 1.4 : .5));
    if (m.state === 'wander') { const a = T * .25 + m.ph; tx = m.home.x + Math.cos(a) * 40; tz = m.home.z + Math.sin(a) * 40; sp = d.run * .6; }
    if (sp > 0) { const dx = tx - m.x, dz = tz - m.z, dl = Math.hypot(dx, dz) || 1; m.x += dx / dl * Math.min(dl, sp * dt); m.z += dz / dl * Math.min(dl, sp * dt); m.yaw = lerpA(m.yaw, Math.atan2(-dx, -dz), dt * 3); }
    m.spd = sp; return;
  }
  if (m.state === 'attack' || m.state === 'alert' || m.state === 'roar') { m.spd = 0; return; }
  if (sp > 0) { moveEnt(m, tx, tz, sp, dt, Math.min(.6, d.rad * .35)); if (m.stuck > 2.5 && m.state !== 'chase') { m.t = 0; m.stuck = 0; } }
  m.spd = sp;
  // footsteps of the big ones
  m.stepT = (m.stepT || 0) - dt * sp / Math.max(1, d.L * .2); if (m.stepT <= 0 && sp > .3) { m.stepT = 1; dinoVoice(m, 'step'); }
}
function alertHerd(m, x, z) { for (const o of MONS) if (o.alive && o.dino && o.sp === m.sp && o !== m && Math.hypot(o.x - m.x, o.z - m.z) < 40) { o.state = 'flee'; o.fx = x; o.fz = z; o.t = rr(5, 9); } if (m.sp === DKEY.para.i) dinoVoice(m, 'call'); }
function packCall(m, t) { let i = 0; for (const o of MONS) if (o.alive && o.pack && o.pack === m.pack) { o.target = t; o.state = 'stalk'; o.flank = (i++ % 2 ? 1 : -1) * rr(.5, 1.5); o.t = rr(4, 8); } }

/* ---------- who lives where, and when ---------- */
function dinoDirector(dt) {
  if (isClient() || S.phase !== 'day') return;
  S.dspawnT = (S.dspawnT || 0) - dt; if (S.dspawnT > 0) return; S.dspawnT = 2;
  const H = dinoTargets(); if (!H.length) return;
  // forget far away ones
  for (let i = MONS.length - 1; i >= 0; i--) { const m = MONS[i]; if (!m.dino) continue; const near = H.some(h => Math.hypot(h.x - m.x, h.z - m.z) < (m.alive ? 230 : 140)); if (!near && !m.boss && !m.tamed && !m.ko && !(m.alive && m.state === 'chase')) MONS.splice(i, 1); }
  const night = dayK() < .35, alive = MONS.filter(m => m.alive && m.dino && !m.tamed), cap = Q().lite ? 9 : night ? 15 : 18;
  if (alive.length >= cap) return;
  const h = pick(H), a = R() * TAU, r = rr(75, 125), x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r;
  if (!inJungle(x, z) || Math.abs(x - JX) > JH - 15 || Math.abs(z - JZ) > JH - 15 || Math.hypot(x - CAMP.x, z - CAMP.z) < 40) return;
  // which species: herbivores most of the time, predators more at night and later on
  const day = S.day, pool = DINOS.filter(d => {
    if (d.a === 'apex') return day >= 3 && !alive.some(m => DINOS[m.sp].a === 'apex') && R() < (night ? .3 : .15) + day * .002;
    if (d.night) return night; if (d.a === 'flyer') return !night && R() < .5;
    if (d.a === 'raptor') return day >= 2 && R() < (night ? .7 : .35);
    if (d.a === 'hunter') return day >= 2 && R() < (night ? .45 : .3);
    if (d.a === 'giant') return Math.abs(z - riverZ(x)) < 80 || R() < .3;
    return true; });
  if (!pool.length) return;
  const d = pick(pool), [n0, n1] = d.A.pack, n = Math.max(1, Math.round(rr(n0, n1 + .99) * (d.L > 15 ? .6 : 1)));
  const pack = d.a === 'raptor' || d.a === 'swarm' ? ++MID : 0;
  for (let i = 0; i < n && alive.length + i < cap + 3; i++) spawnDino(d.i, x + rr(-6, 6) * Math.max(1, d.L / 6), z + rr(-6, 6) * Math.max(1, d.L / 6), { pack, home: { x, z } });
}

/* ---------- survival: food, water, fire, trees, stone, butchering ---------- */
const DCRAFT = [
  { g: 'Ateş ve yemek', ic: 'campfire', l: [
    { id: 'cook', n: 'Et pişir', ic: 'meat', c: { meat: 2, wood: 1 }, d: '+2 yiyecek (çiğ et hastalık yapar)', f: i => i.food += 2 },
    { id: 'boil', n: 'Su kaynat', ic: 'droplet', c: { dirty: 2, wood: 1 }, d: '+2 temiz su', f: i => i.water += 2 },
    { id: 'jerky', n: 'Kurutulmuş et', ic: 'flame', c: { meat: 4, wood: 2, cloth: 1 }, d: '+5 yiyecek', f: i => i.food += 5 },
    { id: 'fire', n: 'Taşınabilir ateş', ic: 'campfire', c: { wood: 4, metal: 2 }, d: 'Envanterden yak. Yırtıcıların çoğu ateşe yaklaşmaz', f: i => i.fires = (i.fires || 0) + 1 },
    { id: 'torch', n: 'Meşale ×2', ic: 'flame', c: { wood: 1, cloth: 2 }, d: 'X: at. Işık verir, yırtıcıları ürkütür', f: i => i.flares += 2 }] },
  { g: 'Aletler ve silahlar', ic: 'sword', l: [
    { id: 'saxe', n: 'Taş balta', ic: 'axe', c: { wood: 2, metal: 2, cloth: 1 }, d: 'Ağaç keser, sessiz yakın dövüş', f: i => i.w.axe = 1, ok: i => !i.w.axe },
    { id: 'spear', n: 'Taş mızrak', ic: 'sword', c: { wood: 2, metal: 1, cloth: 1 }, d: 'Uzun menzilli yakın dövüş', f: i => i.w.spear = 1, ok: i => !i.w.spear },
    { id: 'bow', n: 'Yay', ic: 'target', c: { wood: 3, cloth: 3 }, d: 'Sessiz uzak menzil. Ok gerekir', f: i => { i.w.bow = 1; i.mag.bow = 0; }, ok: i => !i.w.bow },
    { id: 'arrows', n: 'Ok ×6', ic: 'target', c: { wood: 1, metal: 1, cloth: 1 }, d: 'Taş uçlu', f: i => i.ammo.a += 6 },
    { id: 'axe2', n: 'Kemik balta (yükseltme)', ic: 'axe', c: { bone: 3, hide: 1, wood: 1 }, d: 'Balta hasarı +%50, ağaçlar daha hızlı', f: () => { dflag('t_axe', 1); dinoWeapons(); }, ok: i => i.w.axe && !S.flags.t_axe },
    { id: 'spear2', n: 'Kemik mızrak (yükseltme)', ic: 'sword', c: { bone: 3, hide: 1 }, d: 'Mızrak hasarı +%60', f: () => { dflag('t_spear', 1); dinoWeapons(); }, ok: i => i.w.spear && !S.flags.t_spear },
    { id: 'bow2', n: 'Kompozit yay (yükseltme)', ic: 'target', c: { bone: 4, hide: 2, wood: 2 }, d: 'Ok hasarı +%50, daha hızlı germe', f: () => { dflag('t_bow', 1); dinoWeapons(); }, ok: i => i.w.bow && !S.flags.t_bow }] },
  { g: 'Koruma ve tıp', ic: 'shield', l: [
    { id: 'armor1', n: 'Deri zırh', ic: 'shield', c: { hide: 4, cloth: 2 }, d: 'Alınan hasar -%25', f: () => dflag('armor', 1), ok: () => !S.flags.armor },
    { id: 'armor2', n: 'Kemik plakalı zırh', ic: 'shield', c: { hide: 3, bone: 6, cloth: 2 }, d: 'Alınan hasar -%45', f: () => dflag('armor', 2), ok: () => S.flags.armor === 1 },
    { id: 'band', n: 'Bitkisel sargı', ic: 'first-aid-kit', c: { cloth: 3, hide: 1 }, d: '+1 ilk yardım', f: i => i.med += 1 }] }];
function dinoWeapons() { // tool tiers
  WEAP.axe.dmg = S.flags.t_axe ? 70 : 46; WEAP.axe.name = S.flags.t_axe ? 'Kemik balta' : 'Taş balta';
  WEAP.spear.dmg = S.flags.t_spear ? 88 : 55; WEAP.spear.name = S.flags.t_spear ? 'Kemik mızrak' : 'Taş mızrak';
  WEAP.bow.dmg = S.flags.t_bow ? 75 : 50; WEAP.bow.rate = S.flags.t_bow ? .8 : 1.05; WEAP.bow.name = S.flags.t_bow ? 'Kompozit yay' : 'Yay';
}
function zombieWeapons() { WEAP.axe.dmg = 48; WEAP.axe.name = 'Balta'; }
// butchering a carcass
function harvest(m) {
  const d = DINOS[m.sp], L = d.L, i = S.inv; m.cut = (m.cut || 0) + 1; arkXP(6);
  const meat = Math.max(1, Math.round(L * .9)), hide = Math.max(1, Math.round(L * .35)), bone = Math.max(1, Math.round(L * .4));
  const k = m.cut === 1 ? 1 : .5; i.meat += Math.round(meat * k); i.hide = (i.hide || 0) + Math.round(hide * k); i.bone = (i.bone || 0) + Math.round(bone * k);
  blood(m.x, .4, m.z, 14); AU.splat(1, 0); noise(m.x, m.z, 10, P);
  toast(`${d.n}: +${Math.round(meat * k)} et, +${Math.round(hide * k)} deri, +${Math.round(bone * k)} kemik`, 3);
  if (m.cut >= 2) m.gone = 1; NET.dirty = true;
  if (!S.flags['dex_' + d.k]) dexAdd(d);
}
const DINT = { id: 'dint', hold: 0, label: () => DINT.l, fn: () => DINT.f && DINT.f() };
function dinoInteract(f, bd) {
  if (!isDino() || P.zone !== 'out') return null;
  let best = null, label = '', fn = null;
  var tryIt = (x, z, r, l, h, fnc) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); if (d > r) return; const dot = d > .01 ? (dx * f[0] + dz * f[1]) / d : 1; if (dot < .2 && d > 1.2) return; const sc = d * (1.7 - dot); if (sc < bd) { bd = sc; best = 1; label = l; fn = fnc; DINT.hold = h; } };
  arkInteract(tryIt, f);
  if (P.ride) { if (!best) return null; DINT.l = label; DINT.f = fn; DINT.id = 'dint:' + label; return { it: DINT, sc: bd }; }
  for (const m of MONS) if (m.dino && !m.alive && !m.gone && Math.hypot(m.x - P.x, m.z - P.z) < DINOS[m.sp].rad + 3) tryIt(m.x, m.z, DINOS[m.sp].rad + 3, 'Kes: ' + DINOS[m.sp].n + ' (et, deri, kemik)', 2.2, () => harvest(m));
  if (inWater(P.x + f[0] * 1.5, P.z + f[1] * 1.5) || inWater(P.x, P.z)) tryIt(P.x + f[0], P.z + f[1], 3, 'Su doldur (+2 kirli su)', .8, () => { S.inv.dirty += 2; AU.noise(.6, .4, 0, 800, 300, 1, 'lowpass', .05, .3); noise(P.x, P.z, 6, P); toast('+2 kirli su · kaynatmadan içme', 2); });
  for (const b of JBUSH) if (Math.abs(b.x - P.x) < 3 && Math.abs(b.z - P.z) < 3) { if (b.berry && !S.taken[b.id]) tryIt(b.x, b.z, b.r + 1.4, 'Meyve topla', .8, () => { S.taken[b.id] = 1; S.inv.food += 1; S.inv.cloth += 1; S.inv.berry = (S.inv.berry || 0) + 3; const sd = R() < .35; if (sd) S.inv.seed = (S.inv.seed || 0) + 1; NET.dirty = true; arkXP(2); toast('+1 yiyecek, +3 meyve, +1 lif' + (sd ? ', +1 tohum' : ''), 2); }); else if (!S.taken[b.id]) tryIt(b.x, b.z, b.r + 1.2, 'Lif topla (sarmaşık)', 1.2, () => { S.taken[b.id] = 1; S.inv.cloth += 2; NET.dirty = true; noise(P.x, P.z, 4, P); toast('+2 lif', 1.5); }); }
  for (const r of JROCKS) if (r.s < 1.1 && Math.abs(r.x - P.x) < 3 && Math.abs(r.z - P.z) < 3 && (S.taken[r.id] || 0) < 3) tryIt(r.x, r.z, r.s + 1.4, 'Taş topla', .7, () => { S.taken[r.id] = (S.taken[r.id] || 0) + 1; S.inv.metal += 2; NET.dirty = true; AU.click(); toast('+2 taş', 1.5); });
  for (const n of JNOTES) if (!S.taken[n.id] && Math.abs(n.x - P.x) < 3 && Math.abs(n.z - P.z) < 3) tryIt(n.x, n.z, 2.2, 'Notu oku', .3, () => readDinoNote(n));
  for (const c of (S.dcaps || [])) if (!c.open) tryIt(c.x, c.z, 2.6, 'Zaman kapsülünü aç', 1, () => openCapsule(c));
  for (const ne of JNESTS) if (ne.eggs.some(e => e.visible) && Math.abs(ne.x - P.x) < 5 && Math.abs(ne.z - P.z) < 5) tryIt(ne.x, ne.z, 3.5, 'Yumurta al (+2 yiyecek) · anne yakındaysa…', 1.5, () => takeEgg(ne));
  tryIt(TENT.x, TENT.z, 3.4, 'Uyu (günü bitir)', .5, () => dinoSleepAsk());
  tryIt(CFIRE.x, CFIRE.z, 2.4, CFIRE.lit ? 'Ateşe odun at (1 odun)' : 'Kamp ateşini yak (2 odun)', .6, () => { const n = CFIRE.lit ? 1 : 2; if (S.inv.wood < n) { toast('Odun lazım: ağaç kes ya da yerden topla', 2); return; } S.inv.wood -= n; CFIRE.lit = Math.min(240, (CFIRE.lit || 0) + (n === 2 ? 120 : 60)); NET.dirty = true; AU.noise(.8, .5, 0, 3000, 900, 1, 'bandpass', .05, .5); toast('Ateş yanıyor. Yırtıcılar yaklaşmaz.', 2); });
  tryIt(PORTAL.x, PORTAL.z, 4.5, PORTAL.on ? 'PORTALA GİR' : 'Portal (durum)', PORTAL.on ? .3 : .2, () => PORTAL.on ? enterPortal() : portalPanel());
  // a tree to cut
  if (!best || bd > 1.5) for (const t of JTREES) if (!S.cut[t.id] && t.kind !== 'giant' && Math.abs(t.x - P.x) < 2.6 && Math.abs(t.z - P.z) < 2.6) { tryIt(t.x, t.z, 2.4, S.inv.w.axe ? 'Ağacı kes (baltayla vur)' : 'Ağaç (balta lazım: Üretim → Taş balta)', 0, () => { if (S.inv.w.axe) { selectWeapon('axe'); } }); break; }
  if (!best) return null;
  DINT.l = label; DINT.f = fn; DINT.id = 'dint:' + label; return { it: DINT, sc: bd };
}
function takeEgg(ne) {
  const e = ne.eggs.find(e => e.visible); if (!e) return; e.visible = false; S.inv.food += 2; S.taken[ne.id + ':' + ne.eggs.indexOf(e)] = 1; NET.dirty = true; toast('+2 yiyecek (yumurta)', 2);
  // the parents come
  if (!isClient()) { const d = DINOS[ne.sp]; let par = MONS.find(m => m.alive && m.sp === ne.sp && Math.hypot(m.x - ne.x, m.z - ne.z) < 70); if (!par) { const a = R() * TAU; par = spawnDino(ne.sp, ne.x + Math.cos(a) * 40, ne.z + Math.sin(a) * 40); } if (par) { par.target = P; par.state = DINOS[ne.sp].A.diet === 'c' ? 'roar' : 'chase'; par.t = 1.5; dinoVoice(par, 'roar'); } }
  setTimeout(() => toast('Bir şey seni duydu. KOŞ.', 2.5), 600);
}

/* ---------- the day ---------- */
function dinoSleepAsk() {
  if (S.clock < 18 && S.day < 100) { panel(`<h2>Uyu</h2><p>Daha akşam olmadı (saat ${Math.floor(S.clock)}:00). Şimdi uyursan günün geri kalanı boşa gider.</p><div class="row"><button data-a="dsleep">Yine de uyu</button><button class="ghost" data-a="close">Vazgeç</button></div>`); return; }
  dinoSleep();
}
function dinoSleep() {
  closePanel(); if (isClient()) { hostDo('dsleep'); return; }
  const n = 1 + aliveAllies().length + RP.size, i = S.inv;
  const ate = Math.min(n, i.food), drank = Math.min(n, i.water); i.food -= ate; i.water -= drank;
  let msg = `${n} kişi: ${ate} yiyecek, ${drank} su tüketildi.`;
  if (ate < n || drank < n) { P.hp -= 25 * ((n - ate) + (n - drank)) / n; msg += ' Aç ve susuz uyudunuz: güçsüzsünüz.'; for (const a of ALLY) if (a.alive) a.hp -= 15; }
  // a cold camp at night invites visitors
  const fire = CFIRE.lit > 0 || CAMPF.length, walls = STRUCTS.filter(s => Math.hypot(s.x - CAMP.x, s.z - CAMP.z) < 30).length;
  S.dnightRaid = !fire && walls < 4 && S.day > 2 && R() < .55;
  $('fade').style.transition = 'opacity 1s'; $('fade').style.opacity = 1;
  setTimeout(() => { if (P.hp <= 0) { ending('d_starve'); return; } S.day++; dinoMorning(msg); $('fade').style.opacity = 0; }, 1300);
}
function dinoMorning(msg) {
  S.phase = 'day'; S.clock = 7; P.st = 100; P.hp = Math.min(100, P.hp + 20); CFIRE.lit = 0;
  for (const m of MONS) if (m.dino && !m.alive) m.gone = 1;
  MONS = MONS.filter(m => m.alive && (m.tamed || Math.hypot(m.x - CAMP.x, m.z - CAMP.z) > 60));
  if (!isClient()) { arkMorning(); checkpoint(); }
  if (isMP()) hev('dday', { day: S.day }); NET.dirty = true;
  locBig('GÜN ' + S.day + ' / 100');
  if (msg) setTimeout(() => toast(msg, 5), 1500);
  setTimeout(() => scientistMsg(S.day), 4200);
  if (S.day % 3 === 0 || S.day === 2) dropCapsule();
  if (S.dnightRaid) { S.dnightRaid = 0; setTimeout(() => { if (isClient()) return; const sp = S.day < 8 ? DKEY.compy.i : DKEY.deino.i, pk = ++MID; for (let i = 0; i < (S.day < 8 ? 7 : 4); i++) { const a = R() * TAU; const m = spawnDino(sp, CAMP.x + Math.cos(a) * 30, CAMP.z + Math.sin(a) * 30, { pack: pk }); if (m) { m.target = P; m.state = 'chase'; m.t = 12; } } btoast('Gece kampta ateş yoktu. Bir şeyler kokunuzu aldı. GELİYORLAR!', 5); }, 5000); }
  if (S.day >= 100) portalOpen();
}
function dinoTick(dt) {
  if (!isDino()) return;
  if (!DINO.world) { if (!DINO.loading) ensureDino(); return; }
  jChunkVis();
  // portal swirl, camp fire light
  if (PORTAL.disc) { PORTAL.disc.material.uniforms.uT.value = T; PORTAL.disc.material.uniforms.uOn.value += ((PORTAL.on ? 1 : 0) - PORTAL.disc.material.uniforms.uOn.value) * Math.min(1, dt * 2); PORTAL.disc.visible = PORTAL.disc.material.uniforms.uOn.value > .02; PORTAL.light.on = PORTAL.disc.visible; }
  if (CFIRE.lit > 0) { CFIRE.lit -= dt * (S.phase === 'day' ? 1 : 0) / 45 * 60; CFIRE.L.on = true; if (P.zone === 'out' && Math.hypot(P.x - CFIRE.x, P.z - CFIRE.z) < 40 && R() < .5) part(CFIRE.x + rr(-.2, .2), .3, CFIRE.z + rr(-.2, .2), rr(-.2, .2), rr(.8, 1.6), rr(-.2, .2), .6, [1, .45, .15], 6, -1, true); } else CFIRE.L.on = false;
  // water slows you and splashes
  if (P.zone === 'out' && inWater(P.x, P.z)) { P.vx *= .93; P.vz *= .93; if (P.spd > 1.5 && R() < dt * 6) { part(P.x, .1, P.z, rr(-.5, .5), rr(1, 2), rr(-.5, .5), .4, [.6, .7, .7], 3, 9.8); if (R() < .3) noise(P.x, P.z, 8, P); } }
  // cut trees disappear for everyone
  const nc = Object.keys(S.cut).length; if (nc !== DINO.nCut) { DINO.nCut = nc; for (const t of JTREES) if (S.cut[t.id] && !t.hidden) { hideJTree(t); if (t.col) t.col.dead = true; } }
  // jungle sounds: birds by day, insects and far roars at night
  DINO.amb = (DINO.amb || 0) - dt; if (DINO.amb <= 0 && P.zone === 'out') { DINO.amb = rr(4, 11); const night = dayK() < .35, pan = rr(-1, 1);
    if (night) { if (R() < .35) AU.play('growl', rr(.08, .22), pan, rr(.35, .6)); else AU.noise(rr(1, 2.5), .05, pan, 4200, 3600, 8, 'bandpass', .3, .5); }
    else AU.play('alert', rr(.05, .14), pan, rr(2.2, 3.2)); }
  if (DINO.lava) DINO.lava.material.color.setRGB(1, .3 + Math.sin(T * 2) * .05, .08);
  // first big meat-eater you meet gets its own scene
  if (!isClient() && !CS.on && !S.flags.d_apex && S.phase === 'day') { const ap = MONS.find(m => m.alive && m.dino && DINOS[m.sp].a === 'apex' && dinoTargets().some(h => Math.hypot(h.x - m.x, h.z - m.z) < 60)); if (ap) { S.flags.d_apex = 1; cineStart('d_apex', { id: ap.id, x: r2(ap.x), z: r2(ap.z), sp: ap.sp }); } }
  // field guide: a species you see for the first time
  DINO.dexT = (DINO.dexT || 0) - dt; if (DINO.dexT <= 0) { DINO.dexT = .7; for (const m of MONS) if (m.dino && m.alive && !S.flags['dex_' + DINOS[m.sp].k] && Math.hypot(m.x - P.x, m.z - P.z) < 35) { const d = DINOS[m.sp], dx = m.x - P.x, dz = m.z - P.z, f = fwd(P.yaw), dl = Math.hypot(dx, dz); if ((dx * f[0] + dz * f[1]) / dl > .75) { dexAdd(d); break; } } }
}
function dexAdd(d) {
  S.flags['dex_' + d.k] = 1; const n = DINOS.filter(x => S.flags['dex_' + x.k]).length;
  toast(`Saha defteri (${n}/${DINOS.length}): ${d.n} · ${d.A.diet === 'c' ? 'ETÇİL' : 'otçul'} · ${d.L} m`, 4);
  setTimeout(() => toast(d.fact, 7), 900);
}
function dexPanel() {
  const L = DINOS.map(d => S.flags['dex_' + d.k] ? `<div class="ic"><b>${ic(d.A.diet === 'c' ? 'skull' : 'trees')}${d.n}</b><span>${d.L} m · ${d.A.diet === 'c' ? 'etçil' : 'otçul'} · ${d.period}</span><span class="dim">${d.fact}</span></div>` : `<div class="ic off"><b>${ic('bone')}???</b><span>Henüz görmedin</span></div>`).join('');
  panel(`<h2>Saha defteri · ${DINOS.filter(x => S.flags['dex_' + x.k]).length}/${DINOS.length}</h2><div class="igrid">${L}</div><div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}

// ---- 8d_dino_story.js
/* ================= DİNOZOR ÇAĞI: story =================
   Kronos-1: a six-hour observation trip to the Late Cretaceous. The portal overloads behind the team and dies.
   Back in 2026, Dr. Elif Arslan's team needs 100 days to recharge the core. Little things can slip through:
   radio bursts every morning and supply capsules. An earlier probe crew (Ekip 0) left notes behind. */
const LAB = { x: JX, z: JZ + JH + 190 };
async function ensureDino() { await loadDinos(); buildJungle(); buildLab(); }
function buildLab() {
  if (DINO.lab) return; DINO.lab = true;
  const g = G.jungle, wall = new THREE.MeshStandardMaterial({ color: 0xd8dadc, roughness: .6 }), floor = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: .4, metalness: .2 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a2e34, roughness: .4, metalness: .5 });
  const box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(LAB.x + x, y, LAB.z + z); b.receiveShadow = true; g.add(b); return b; };
  box(24, .2, 18, 0, -.05, 0, floor); box(24, 6, .3, 0, 3, -9, wall); box(24, 6, .3, 0, 3, 9, wall); box(.3, 6, 18, -12, 3, 0, wall); box(.3, 6, 18, 12, 3, 0, wall); box(24, .3, 18, 0, 6, 0, wall);
  for (const [x, z] of [[-7, 3], [-4, 5], [4, 5], [7, 3]]) { box(1.8, 1, .8, x, .5, z, dark); const s = box(1.4, .7, .05, x, 1.4, z - .2, new THREE.MeshStandardMaterial({ color: 0x0a1a2a, emissive: 0x2a9aff, emissiveIntensity: .8 })); s.rotation.x = -.3; }
  for (let i = -2; i <= 2; i++) { const l = box(3, .1, .6, i * 4.5, 5.9, 0, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2 })); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, .38, 12, 40), new THREE.MeshStandardMaterial({ color: 0x5a5e64, roughness: .35, metalness: .8 })); ring.position.set(LAB.x, 3.6, LAB.z - 6); g.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3, 48), portalMat()); disc.position.set(LAB.x, 3.6, LAB.z - 6); g.add(disc); DINO.labDisc = disc; disc.visible = false;
  DINO.labLight = { x: LAB.x, y: 3, z: LAB.z, on: false, fl: 0, c: [1.4, 1.4, 1.5], zone: 'out' }; LIGHTS.push(DINO.labLight);
}
// radio bursts from the lab, one for most mornings
const DMSG = {
  1: 'Ekip, beni duyuyor musunuz? Ben Dr. Elif Arslan. Portal çekirdeği aşırı yüklendi ve çöktü. Hepiniz geçtiniz, sonra kapı kapandı. Sizi geri alacağız. Hesaplara göre çekirdeği yeniden şarj etmek 100 gün sürecek. Lütfen hayatta kalın.',
  2: 'Portal her sabah birkaç saniyeliğine titreşiyor. Küçük nesneler geçebiliyor. Size kapsül gönderiyoruz, kampın yakınına düşecek.',
  3: 'Uyarı: sensörler kampın kuzeydoğusunda dev bir ısı izi gösteriyor. 8 ton civarı. Yuvası olabilir. Oraya gitmeyin.',
  4: 'Bulunduğunuz yer Geç Kretase, 68 milyon yıl önce. Etçillerin çoğu sesle ve kokuyla avlanıyor. Çömelerek yürüyün, çalılık sizi gizler.',
  6: 'Kamp ateşi büyük yırtıcıları uzak tutar. Gece ateşi söndürmeyin. Ateşsiz geçen gece, misafir demek.',
  8: 'Ekip 0\'ın sondası nehrin batısına, eski kamplarına düşmüştü. Kayıtlarını bulursanız bize çok yardımı olur.',
  10: 'Çekirdek yüzde 10. Her şey planlandığı gibi gidiyor. Annen sana selam söylüyor, Kaan da. Dayanın.',
  13: 'Triceratops ve Stegosaurus\'lara yaklaşmayın. Otçullar ama tehdit görünce saldırıyorlar. Eğilip yavaşça geri çekilin.',
  16: 'Raptorlar sürüyle avlanıyor ve sizi kuşatmaya çalışacaklar. Sırtınızı bir duvara, ağaca ya da ateşe verin.',
  20: 'Çekirdek yüzde 20. Bir aksilik: soğutma hattı patladı, iki gün kaybettik. Ama yetişeceğiz. Söz.',
  24: 'Ekip 0\'ın son kaydını çözdük: "Nehir kokumuzu siliyor." Takip ediliyorsanız suya girin.',
  28: 'Hava değişiyor. Volkanın aktivitesi artıyor, gece ışığı oradan. Endişelenmeyin, size ulaşmaz.',
  33: 'Üçte bir! Burada herkes tahta duvarınızı merak ediyor. Kampı güçlendirin: dev etçiller duvar yıkabiliyor ama yavaşlıyor.',
  40: 'Çekirdek yüzde 40. Hükümet projeyi kapatmak istedi. Kapatmadılar. Sizi bırakmayacağız.',
  47: 'Kapsüllerde ilaç var. Yaraları temiz tutun: 68 milyon yıl önce antibiyotik yok.',
  50: 'YARI YOL. Bu gece laboratuvarda pasta kesiyoruz, sizin için de bir dilim ayırdık.',
  57: 'Sensörler kampın etrafında çok fazla hareket gösteriyor. Bir şey sizi gözlüyor olabilir. Geceleri ateşi büyük tutun.',
  64: 'Kronos çekirdeği kararsızlaştı, bir süre kapsül gönderemeyebiliriz. Erzak biriktirin.',
  70: 'Çekirdek yüzde 70! Kararsızlığı çözdük. Kaan üç gündür uyumuyor.',
  77: 'Ekip 0\'ın kayıtlarındaki "büyük olan" Spinosaurus olabilir. Nehrin derin kısımlarından uzak durun.',
  84: 'Son düzlük. Lütfen fazla risk almayın. Yüzüncü gün portal yalnızca birkaç dakika açık kalabilecek.',
  90: 'On gün. Portalın açılışı büyük bir enerji dalgası yapacak. Ses ve ışık... her şeyi kampa çekecek. Hazırlanın.',
  95: 'Beş gün. Kampın etrafını temizleyin, portala giden yolu açık tutun.',
  98: 'İki gün. Elif burada. Lütfen dayanın.',
  99: 'Yarın sabah. Portal açılınca koşun. Arkanıza bakmayın.'
};
function scientistMsg(day) {
  const t = DMSG[day]; if (!t) return;
  AU.noise(1.2, .25, 0, 2500, 1800, 1, 'bandpass', .02, .2);
  say('Dr. Elif Arslan (portal paraziti)', t, Math.max(6, t.length * .055), 'radio');
  if (SET.voice !== false) AU.speak(t, { pitch: 1.1, rate: 1 });
  (S.dlog = S.dlog || []).push([day, t]);
}
// notes from Ekip 0 (the probe crew that never came back)
const DNOTES = [
  'EKİP 0 · GÜN 3\nSonda düştü, telsiz ölü. Burası Kretase. Gece kampın etrafında bir şey dolaştı, ayak izleri insan boyu kadar.',
  'EKİP 0 · GÜN 9\nKüçükler (tavuk boyunda olanlar) tek tek zararsız. Ama asla tek gelmiyorlar. Murat\'ın bacağını sürü hâlinde açtılar.',
  'EKİP 0 · GÜN 14\nGölde bir şey var. Su içmeye giden boynu uzunlar bile kenarda durmuyor. Suyu nehirden alın ve KAYNATIN.',
  'EKİP 0 · GÜN 21\nBüyük olanın yuvasını bulduk. Yumurtalardan birini aldık. Hata. İki gece boyunca peşimizi bırakmadı. Murat\'ı...',
  'EKİP 0 · GÜN 30\nNehir kokumuzu siliyor. Peşimizdeyken suya girip karşıya geçtik, bıraktı. Ateş de işe yarıyor, ama sadece büyüklerde.',
  'EKİP 0 · GÜN 41\nBen kaldım. Sonda pili bitiyor. Bunu bulan olursa: Kronos geri gelecek. Elif söz verdi. Yüzüncü günü bekleyin. Ben bekleyemedim.'
];
function readDinoNote(n) {
  S.taken[n.id] = 1; n.mesh.visible = false; NET.dirty = true; const i = JNOTES.indexOf(n), t = DNOTES[i % DNOTES.length];
  (S.dlog = S.dlog || []).push(['not', t]);
  panel(`<h2>Bulunan not</h2><p style="white-space:pre-line;font-family:Georgia,serif">${escH(t)}</p><div class="row"><button data-a="close">Kapat</button></div>`);
  if (i === 5) setTimeout(() => toast('Ekip 0\'ın bütün notlarını buldun.', 3), 500);
}
// supply capsules through the flickering portal
function dropCapsule() {
  if (isClient()) return; const a = R() * TAU, r = rr(8, 22);
  const c = { x: CAMP.x + Math.cos(a) * r, z: CAMP.z + Math.sin(a) * r, open: 0, id: 'cap' + S.day }; (S.dcaps = S.dcaps || []).push(c);
  if (!c.mesh) { c.mesh = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .9, 12), new THREE.MeshStandardMaterial({ color: 0xc0c4c8, metalness: .8, roughness: .3, emissive: 0x113355, emissiveIntensity: .4 })); c.mesh.position.set(c.x, .45, c.z); c.mesh.rotation.z = 1.2; G.jungle.add(c.mesh); }
  PORTAL.flash = 1; setTimeout(() => btoast('Portal titredi ve bir ZAMAN KAPSÜLÜ düştü. Kampın yakınında.', 4), 600); NET.dirty = true;
}
function openCapsule(c) {
  c.open = 1; if (c.mesh) c.mesh.visible = false; NET.dirty = true; const i = S.inv, pick_ = R();
  const loot = pick_ < .25 ? (i.med += 2, '2 ilk yardım') : pick_ < .45 ? (i.ammo.a += 8, '8 ok') : pick_ < .6 ? (i.flares += 3, '3 işaret fişeği') : pick_ < .75 ? (i.food += 4, i.water += 4, '4 yiyecek, 4 su') : pick_ < .85 ? (i.ammo.p += 6, '6 tabanca mermisi') : (i.batt += 2, i.med += 1, '2 pil, 1 ilk yardım');
  const notes = ['"Kaan çizdi: kampın çevresine 4 duvar, ortada ateş. Gece öyle uyuyun."', '"Elif: Sizi düşünmeden geçen bir saatim yok."', '"Laboratuvardan: Pilleri idareli kullanın, ışık sizi görünür yapar."', '"Not: Yumurtalara dokunmayın! Ekip 0 bunu çok pahalı öğrendi."', '"Çocuklar sizin için resim çizdi. Bir dinozor ve gülen bir güneş."'];
  toast('Kapsül: ' + loot, 4); setTimeout(() => toast(pick(notes), 6), 1600);
}
function portalPanel() {
  const pct = Math.min(100, S.day), log = (S.dlog || []).slice(-6).reverse().map(([d, t]) => `<p class="dim"><b>${d === 'not' ? 'Not' : 'Gün ' + d}:</b> ${escH(t).slice(0, 220)}${t.length > 220 ? '…' : ''}</p>`).join('');
  panel(`<h2>Kronos-1 portalı</h2><p>Çekirdek şarjı: <b>%${pct}</b> · Kurtarmaya <b>${Math.max(0, 100 - S.day)} gün</b>.</p><div style="height:8px;background:#0006;border-radius:4px"><div style="height:8px;width:${pct}%;background:#3aa0ff;border-radius:4px"></div></div>
  <h3>Son mesajlar</h3>${log || '<p class="dim">Henüz mesaj yok.</p>'}<div class="row"><button data-a="ddex">Saha defteri</button><button data-a="close">Kapat</button></div>`, 'invp');
}
function portalOpen() {
  if (PORTAL.on) return; PORTAL.on = 1; S.flags.portalOpen = 1; NET.dirty = true;
  setTimeout(() => { say('Dr. Elif Arslan', 'ÇEKİRDEK YÜZDE YÜZ! PORTAL AÇIK! KAMPA KOŞUN, DAKİKALARINIZ VAR!', 6, 'radio'); AU.speak('Çekirdek yüzde yüz. Portal açık. Kampa koşun.', { pitch: 1.1, rate: 1.1 }); }, 1500);
  locBig('PORTAL AÇIK');
  if (!isClient()) setTimeout(() => { const d = DKEY.trex; let m = null; for (let k = 0; k < 40 && !m; k++) { const a = R() * TAU, r = 55 + k; m = spawnDino(d.i, CAMP.x + Math.cos(a) * r, CAMP.z + Math.sin(a) * r); } if (m) { m.boss = 1; makeAlpha(m); } if (m) { m.target = P; m.state = 'roar'; m.t = 2; } noise(CAMP.x, CAMP.z, 120, null, 1); btoast('Portalın uğultusu her şeyi uyandırdı. Bir şey geliyor!', 4); }, 9000);
}
function enterPortal() {
  if (!PORTAL.on) return;
  if (isClient()) { hostDo('dhome'); P.zone = 'house'; toast('Portaldan geçtin! Diğerlerini bekle…', 4); return; }
  S.flags.home = (S.flags.home || 0) + 1; P.zone = 'house';
  const left = humansOut().length; if (left === 0) dinoEnd(); else btoast('Biri portaldan geçti! Kalanlar: ' + left, 3);
}
function dinoEnd() { ending(aliveAllies().length + RP.size > 0 ? 'd_home' : 'd_alone'); }

/* ---------- cutscenes ---------- */
CINES.dino_intro = {
  dur: 25, noLight: 1,
  init() {
    S.flags.dino = 1; CS.me = false; DINO.labLight.on = true; DINO.labDisc.visible = false; PORTAL.on = 0;
    CS.fogD = .004; CS.fogC = [.75, .78, .8];
    CS.eli = cAct(RIG.doctor || RIG.woman, LAB.x - 4, LAB.z + 4.4, Math.PI * .85); CS.kaan = cAct(Object.assign({}, RIG.man, { cloth: 0xe8e8e8 }), LAB.x + 4, LAB.z + 4.6, -Math.PI * .85);
    P.zone = 'out'; P.x = LAB.x; P.z = LAB.z + 1.5; P.yaw = 0;
    placeAllies([[LAB.x - 1.6, LAB.z], [LAB.x + 1.6, LAB.z], [LAB.x - .8, LAB.z + 1.2], [LAB.x + .8, LAB.z + 1.2], [LAB.x, LAB.z + .5]]);
    for (const a of ALLY) { a.zone = 'out'; a.yaw = 0; }
    $('fade').style.opacity = 0; locBig('DİNOZOR ÇAĞI');
  },
  cues: [
    [.8, () => cline('Dr. Elif Arslan', 'Kronos-1 kalibrasyon tamam. Hedef: 68 milyon yıl önce. Sadece gözlem, altı saat.', 4)],
    [4.8, () => cline('Dr. Kaan Yıldız', 'Çekirdek yüzde yüz. Portal açılıyor!', 2.4)],
    [5.4, () => { DINO.labDisc.visible = true; AU.noise(4, .5, 0, 180, 60, 1, 'lowpass', 1, 1); }],
    [7.6, () => cline('Dr. Elif Arslan', 'Hiçbir şeye dokunmayın. Altı saat sonra kapıyı yeniden açıyoruz. İyi yolculuklar.', 3.6)],
    [11.6, () => { $('flash').style.transition = 'none'; $('flash').style.opacity = 1; setTimeout(() => { $('flash').style.transition = 'opacity 1.2s'; $('flash').style.opacity = 0; }, 120); AU.boom(); }, 1],
    [11.8, () => { P.x = PORTAL.x; P.z = PORTAL.z + 4; P.yaw = 0; placeAllies([[PORTAL.x - 2, PORTAL.z + 3], [PORTAL.x + 2, PORTAL.z + 3], [PORTAL.x - 1, PORTAL.z + 5], [PORTAL.x + 1, PORTAL.z + 5], [PORTAL.x, PORTAL.z + 6]]); for (const a of ALLY) a.yaw = Math.PI; PORTAL.on = 1; DINO.labLight.on = false; CS.fogD = null; CS.eli.hide = CS.kaan.hide = true; }, 1],
    [13.5, () => cline(nm(0, 'Kerem'), 'İnanılmaz... Gerçekten başardık. Şu ağaçlara bakın!', 3)],
    [15.2, () => { AU.roar(.5); }],
    [16.4, () => cline(nm(1, 'Selin'), 'Bu ses... ne kadar uzaktaydı?', 2.4)],
    [18.2, () => { AU.noise(.5, .7, 0, 6000, 2000, 1, 'highpass', .01, .3); shake(.4); for (let i = 0; i < 30; i++) part(PORTAL.x + rr(-3, 3), 3.6 + rr(-3, 3), PORTAL.z, rr(-4, 4), rr(0, 5), rr(-1, 4), .8, [.6, .85, 1], 4, 9.8, true); }],
    [19.4, () => { AU.boom(); shake(1); PORTAL.on = 0; for (let i = 0; i < 40; i++) part(PORTAL.x + rr(-2, 2), 3.6 + rr(-2, 2), PORTAL.z, rr(-6, 6), rr(0, 6), rr(-2, 6), 1, [1, .7, .3], 6, 9.8, true); dust(PORTAL.x, .5, PORTAL.z, 30); }, 1],
    [20.2, () => { say('Dr. Elif Arslan (parazit)', '...ekip... çekirdek... aşırı yük... kapan... sizi geri... yüz gün... dayanın...', 4, 'radio'); AU.noise(3, .3, 0, 2500, 1800, 1, 'bandpass', .02, .4); }],
    [24.4, () => locBig('GÜN 1 / 100'), 1],
  ],
  tick(d, t, dt) { if (DINO.labDisc) { DINO.labDisc.material.uniforms.uT.value = T; DINO.labDisc.material.uniforms.uOn.value = t > 5.4 && t < 11.8 ? Math.min(1, (t - 5.4) * .8) : 0; } },
  cam(o, t) {
    const L = LAB, Pp = PORTAL;
    shotCam(o, [
      [0, 5, [L.x + 7, 2.6, L.z + 7.5], [L.x + 5.5, 2.4, L.z + 7], [L.x, 2, L.z - 3], [L.x, 2.2, L.z - 4], 55, 50],
      [5, 9.5, [L.x + 1.5, 2.2, L.z + 3], [L.x + 1, 2.4, L.z + 1.5], [L.x, 3.4, L.z - 6], [L.x, 3.6, L.z - 6], 50, 42, .3],
      [9.5, 11.8, [L.x, 1.7, L.z + 1.5], [L.x, 3.4, L.z - 5.6], [L.x, 3.5, L.z - 8], [L.x, 3.6, L.z - 9], 60, 80],
      [11.8, 15, [Pp.x, 3.4, Pp.z + .6], [Pp.x, 1.8, Pp.z + 7], [Pp.x, 3, Pp.z + 30], [Pp.x + 8, 4, Pp.z + 40], 75, 62],
      [15, 18.2, [Pp.x - 4, 1.8, Pp.z + 9], [Pp.x - 4.5, 2, Pp.z + 10], [Pp.x + 30, 8, Pp.z - 60], [Pp.x + 60, 10, Pp.z - 80], 50, 44, .3],
      [18.2, 25, [Pp.x + 3, 2.2, Pp.z + 9], [Pp.x + 4, 2.6, Pp.z + 12], [Pp.x, 3.4, Pp.z], [Pp.x, 3.2, Pp.z], 48, 55, .8],
    ], t);
  },
  end() {
    PORTAL.on = 0; if (DINO.labDisc) DINO.labDisc.visible = false; DINO.labLight.on = false;
    P.zone = 'out'; P.x = PORTAL.x; P.z = PORTAL.z + 5; P.yaw = Math.PI; for (const a of ALLY) { a.zone = 'out'; a.mode = 'follow'; }
    if (S.phase === 'intro') { S.phase = 'day'; S.clock = 9; setLetterbox(false); }
    setTimeout(() => toast('Kamp: çadırda UYU, ateşi odunla YAK. Tab: envanter, Üretim: taş balta, mızrak, yay.', 8), 1200);
    setTimeout(() => toast('Etçiller sesi ve kokuyu takip eder. Çömel (C), çalılıkta saklan, suya gir.', 8), 9500);
    setTimeout(() => scientistMsg(1), 17000);
  }
};
CINES.d_apex = {
  dur: 8.5, freeze: 1,
  init(d) { CS.m = MONS.find(m => m.id === d.id) || { x: d.x, z: d.z, yaw: 0, sp: d.sp }; CS.view = { x: P.x, z: P.z }; },
  cues: [
    [.6, d => { const m = CS.m; m.state = 'roar'; m.atkT = 2; dinoVoice(m, 'roar'); shake(1.2); }],
    [3.4, d => cline(nm(0, 'İç ses'), 'Kıpırdama... Bu bir ' + DINOS[d.sp].n + '.', 2.6, { pitch: .7, rate: .85, cls: 'whisper' })],
    [6, d => cline(nm(1, 'İç ses'), 'Seni duyarsa koşmanın faydası yok. Ateşe ya da suya.', 2.6, { pitch: .7, rate: .85, cls: 'whisper' })],
  ],
  cam(o, t, d) {
    const m = CS.m, D = DINOS[d.sp], hx = m.x - Math.sin(m.yaw) * D.L * .4, hz = m.z - Math.cos(m.yaw) * D.L * .4, V = CS.view;
    shotCam(o, [
      [0, 3.4, [V.x, 1.6, V.z], [V.x, 1.6, V.z], [hx, D.eye * .9, hz], [hx, D.eye, hz], 55, 30, .4],
      [3.4, 8.5, () => [m.x + Math.cos(m.yaw) * D.L * .9, 1, m.z - Math.sin(m.yaw) * D.L * .9], null, () => [hx, D.eye * .95, hz], null, 50, 46, .6],
    ], t);
  },
  end(d) { const m = CS.m; if (m && m.alive) { m.state = 'wander'; m.t = 4; m.roared = 1; } }
};

/* ---------- starting a Cretaceous game ---------- */
function dinoNewGame() {
  S.flags.dino = 1; P.ride = 0; arkS(); setModeNames(true); dinoWeapons();
  const i = S.inv; Object.assign(i, { food: 6, water: 6, med: 2, flares: 2, batt: 2, cloth: 2, wood: 0, metal: 0, hide: 0, bone: 0, meat: 0, dirty: 0 });
  i.w.pistol = 1; i.mag.pistol = 12; i.ammo.p = 6; i.w.axe = 0; Object.assign(i, { berry: 0, narko: 0, seed: 2, saddle: 0 }); Object.assign(i.w, { club: 0, tbow: 0, bola: 0 }); Object.assign(i.mag, { tbow: 0, bola: 0 }); Object.assign(i.ammo, { a: 0, t: 0, b: 0 });
  S.phase = 'intro'; CARS = []; MONS = []; CAMPF.length = 0;
  toast('Kretase yükleniyor…', 3);
  ensureDino().then(() => { if (S.phase !== 'intro') return; cineStart('dino_intro'); });
}
function dinoMapDraw(g, W, H) {
  const x0 = JX - JH - 20, z0 = JZ - JH - 20, sz = 2 * JH + 40, sx = W / sz, szz = H / sz, X = x => (x - x0) * sx, Z = z => (z - z0) * szz;
  g.fillStyle = '#16200f'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#2b5a6a'; g.lineCap = 'round'; g.beginPath(); for (let x = x0; x <= x0 + sz; x += 5) { const z = riverZ(x); x === x0 ? g.moveTo(X(x), Z(z)) : g.lineTo(X(x), Z(z)); } g.lineWidth = 10 * sx; g.stroke();
  g.fillStyle = '#2b5a6a'; g.beginPath(); g.arc(X(LAKE.x), Z(LAKE.z), LAKE.r * sx, 0, TAU); g.fill();
  const pin = (x, z, c, t) => { g.fillStyle = c; g.beginPath(); g.arc(X(x), Z(z), 6 * devicePixelRatio, 0, TAU); g.fill(); g.fillStyle = '#e6e1d7'; g.font = `${12 * devicePixelRatio}px system-ui`; g.fillText(t, X(x) + 9 * devicePixelRatio, Z(z) + 4 * devicePixelRatio); };
  for (const b of (S.flags.bags || [])) pin(b.x, b.z, '#ff5040', '☠ çanta');
  for (const m of MONS) if (m.tamed && m.alive) { g.fillStyle = '#40ff80'; g.fillRect(X(m.x) - 3, Z(m.z) - 3, 6, 6); }
  if (S.day >= 50) for (const m of MONS) if (m.bossN && m.alive) pin(m.x, m.z, '#ff2020', m.bossN);
  pin(CAMP.x, CAMP.z, '#3aa0ff', 'Kamp · Portal'); pin(OLDCAMP.x, OLDCAMP.z, '#c9a23a', 'Ekip 0 kampı');
  if (S.flags.dex_trex || S.day >= 3) pin(REXNEST.x, REXNEST.z, '#c0392b', 'Büyük yuva (UZAK DUR)');
  for (const c of (S.dcaps || [])) if (!c.open) pin(c.x, c.z, '#9ad0ff', 'Kapsül');
  const me = (x, z, yaw, c) => { g.save(); g.translate(X(x), Z(z)); g.rotate(-yaw); g.fillStyle = c; g.beginPath(); g.moveTo(0, -9 * devicePixelRatio); g.lineTo(6 * devicePixelRatio, 7 * devicePixelRatio); g.lineTo(-6 * devicePixelRatio, 7 * devicePixelRatio); g.fill(); g.restore(); };
  for (const r of RP.values()) if (r.zone === 'out') me(r.x, r.z, r.yaw, '#7ad07a'); me(P.x, P.z, P.yaw, '#ebbe28');
}

// ---- 8e_ark.js
/* ================= ARK-style survival systems for Dinozor Çağı =================
   taming (torpor + narcotics + feeding), tamed orders, riding (incl. flyers), breeding + incubation,
   levels / XP / stat points / engrams, weight, temperature, base pieces (door, chest, bed, crop plot),
   farming, death bag + respawn, alpha dinos and a mid-game boss. */
const ORDS = ['follow', 'stay', 'agg', 'pas'], ORD_N = { follow: 'Takip', stay: 'Bekle', agg: 'Saldırgan', pas: 'Pasif' };
const myRid = () => NET.pid || 'H';
const ridOf = pid => pid || 'H';
const riderEnt = id => id === myRid() ? P : [...RP.values()].find(r => r.pid === id) || (id === 'H' ? null : RP.get(id));
const tameFood = sp => DINOS[sp].A.diet === 'c' ? 'meat' : 'berry';
const rideable = d => d.L >= 2.6 && d.a !== 'swarm';
const tameNeed = d => Math.round(clamp(d.L * .8, 3, 24));
const dGrow = m => m.g || 1;
const gHours = () => S.day * 24 + S.clock;
function dflag(k, v) { S.flags[k] = v; if (isClient()) hostDo('dflag', { k, v }); }

/* ---------- weapons for taming ---------- */
Object.assign(WEAP, {
  club: { name: 'Sopa', melee: 1, dmg: 22, range: 2.3, rate: .75, noise: 4, torp: 3.2, tdmg: .35 },
  tbow: { name: 'Yay (uyuşturucu ok)', dmg: 34, range: 70, rate: 1.05, mag: 1, ammo: 't', noise: 4, spread: .006, rel: .6, kick: .01, torp: 4.5, tdmg: .2 },
  bola: { name: 'Bola', dmg: 2, range: 26, rate: 1.1, mag: 1, ammo: 'b', noise: 2, spread: .012, rel: .7, kick: 0, bola: 1 }
});
WLIST.splice(WLIST.indexOf('bow') + 1, 0, 'club', 'tbow', 'bola');
const VMAP = { club: 'axe', tbow: 'bow', bola: 'fist' };

/* ---------- engrams: recipes unlock with level and engram points ---------- */
const ENG = {
  cook: [1, 0], boil: [1, 0], torch: [1, 0], saxe: [1, 0], spear: [1, 0], arrows: [3, 0], band: [3, 2], club: [2, 2], fire: [2, 2],
  bow: [3, 4], jerky: [5, 3], narko: [5, 3], bola: [6, 3], tarrows: [7, 4], saddle: [8, 6], armor1: [5, 4], fur: [9, 5],
  axe2: [10, 6], spear2: [10, 6], armor2: [13, 8], bow2: [15, 8], pchest: [4, 2], pdoor: [6, 3], pcrop: [6, 3], pbed: [8, 4]
};
const ENG_N = { pchest: 'Depo sandığı (inşa)', pdoor: 'Kalkan kapı (inşa)', pcrop: 'Tarla (inşa)', pbed: 'Saman yatak (inşa)' };
function arkS() { const f = S.flags; if (!f.ark) f.ark = { lv: 1, xp: 0, sp: 0, ep: 0, st: { hp: 0, sta: 0, wt: 0, dmg: 0, fort: 0 }, eng: { cook: 1, boil: 1, torch: 1, saxe: 1, spear: 1 } }; return f.ark; }
const engKnown = id => !isDino() || !ENG[id] || !!arkS().eng[id];
const xpNeed = lv => Math.round(60 * Math.pow(lv, 1.45));
function arkXP(n) { if (!isDino() || !(n > 0)) return; if (isClient()) { hostDo('dxp', { n }); return; } gainXP(n); }
function gainXP(n) {
  const a = arkS(); if (a.lv >= 60) return; a.xp += n; let up = 0;
  while (a.xp >= xpNeed(a.lv) && a.lv < 60) { a.xp -= xpNeed(a.lv); a.lv++; a.sp++; a.ep += 4 + Math.floor(a.lv / 5) * 2; up = 1; }
  if (up) { btoast('SEVİYE ' + a.lv + '! Karakter (L): stat puanı ve engram puanı harca', 5); hev('lvup', { lv: a.lv }); arkLvFx(a.lv); }
  NET.dirty = true;
}
function arkLvFx(lv) { locBig('SEVİYE ' + lv); AU.noise(.5, .3, 0, 1800, 2600, 1, 'bandpass', .02, .6); }
const stK = k => (isDino() && S.flags.ark ? S.flags.ark.st[k] || 0 : 0);
const plDmgK = () => 1 + stK('dmg') * .06;

/* ---------- extra recipes ---------- */
DCRAFT[0].l.push({ id: 'narko', n: 'Narkotik ×2', ic: 'flask', c: { berry: 6, bone: 1 }, d: 'Meyve + kemik tozu. Bayılmış dinoyu uyutur, uyuşturucu ok yapımında', f: i => i.narko = (i.narko || 0) + 2 });
DCRAFT[1].l.push(
  { id: 'club', n: 'Sopa', ic: 'axe', c: { wood: 4, cloth: 1 }, d: 'Öldürmez, bayıltır (uyku hasarı). Küçük dinoları evcilleştirmek için', f: i => i.w.club = 1, ok: i => !i.w.club },
  { id: 'tarrows', n: 'Uyuşturucu ok ×3', ic: 'target', c: { wood: 1, metal: 1, cloth: 1, narko: 1 }, d: 'Yayla atılır: az hasar, çok uyku. Büyükleri bayıltmanın yolu', f: i => { i.ammo.t = (i.ammo.t || 0) + 3; if (i.w.bow) i.w.tbow = 1; } },
  { id: 'bola', n: 'Bola ×2', ic: 'target', c: { cloth: 4, metal: 2 }, d: 'Fırlat: küçük ve orta boy dinoları birkaç saniye bağlar', f: i => { i.w.bola = 1; i.ammo.b = (i.ammo.b || 0) + 2; } },
  { id: 'saddle', n: 'Eyer', ic: 'shield', c: { hide: 8, cloth: 6, bone: 2 }, d: 'Evcil dinoya tak, sonra bin', f: i => i.saddle = (i.saddle || 0) + 1 });
DCRAFT[2].l.push({ id: 'fur', n: 'Kürk pelerin', ic: 'shield', c: { hide: 6, cloth: 3 }, d: 'Gece soğuğuna karşı +8° koruma', f: () => dflag('fur', 1), ok: () => !S.flags.fur });

/* ---------- base pieces ---------- */
function arkMeshes() {
  if (MESH.dchest) return;
  MESH.dchest = mkf(g => { box(g, null, 0, .35, 0, 1.2, .7, .7, C('#6b4a2a')); box(g, null, 0, .72, 0, 1.24, .1, .74, C('#4f351c')); box(g, null, 0, .45, .36, .16, .2, .04, C('#9a8a70')); });
  MESH.ddoor = mkf(g => { for (let i = 0; i < 5; i++) box(g, null, -.8 + i * .4, 1.2, 0, .36, 2.4, .16, mix3(C('#6e5233'), C('#57401f'), R())); box(g, null, 0, .5, .1, 2, .16, .06, C('#3e2c18')); box(g, null, 0, 1.9, .1, 2, .16, .06, C('#3e2c18')); });
  MESH.dcrop = mkf(g => { box(g, null, 0, .12, 0, 2, .24, 2, C('#4a3322')); for (let i = 0; i < 4; i++) box(g, null, -.95 + (i % 2) * 1.9, .2, -.95 + (i >> 1) * 1.9, .12, .4, .12, C('#6b4a2a')); });
  MESH.dbed = mkf(g => { box(g, null, 0, .15, 0, 1, .3, 2, C('#7a6a3a')); box(g, null, 0, .34, -.75, .8, .12, .4, C('#b8a878')); });
}
BT.push(
  { n: 'Depo sandığı', m: 'dchest', cost: { wood: 8, hide: 2 }, hp: 200, w: 1.2, d: .7, h: .8, dino: 1, eng: 'pchest' },
  { n: 'Kalkan kapı', m: 'ddoor', cost: { wood: 6, metal: 2 }, hp: 260, w: 2, d: .3, h: 2.4, dino: 1, eng: 'pdoor' },
  { n: 'Tarla', m: 'dcrop', cost: { wood: 3, metal: 2 }, hp: 90, w: 2, d: 2, h: .25, dino: 1, eng: 'pcrop' },
  { n: 'Saman yatak (doğma noktası)', m: 'dbed', cost: { wood: 3, cloth: 8, hide: 2 }, hp: 90, w: 1, d: 2, h: .35, dino: 1, eng: 'pbed' });
const BTI = n => BT.findIndex(b => b.m === n);
function btNext(dir) { const N = isDino() ? BT.length : 4; return ((BUILD.type + dir) % N + N) % N; }
const btLocked = b => b.dino && (!isDino() || !engKnown(b.eng));

/* ---------- torpor / KO / taming (host) ---------- */
function dinoTorp(m, dmg, W) {
  const d = DINOS[m.sp]; if (m.tamed || !W) return dmg;
  if (!m.maxTorp) m.maxTorp = d.hp * (m.alpha ? 1.3 : .5) + 30;
  if (W.bola) { if (d.L < 8 && !d.A.fly && !m.ko) { m.bola = d.L < 4 ? 7 : 4.5; btoast(d.n + ' bolayla bağlandı!', 2); } return 0; }
  if (!W.torp) return dmg;
  m.torp = Math.min(m.maxTorp, (m.torp || 0) + dmg * W.torp * plDmgK());
  if (m.torp >= m.maxTorp && !m.ko) knockOut(m);
  return dmg * W.tdmg;
}
function knockOut(m) {
  const d = DINOS[m.sp]; m.ko = 1; m.state = 'sleep'; m.t = 1e9; m.spd = 0; m.atkT = 0; m.tame = m.tame || 0; m.bola = 0;
  if (d.A.fly) m.y = 0;
  btoast(`${d.n} BAYILDI! Yanına git ve ${tameFood(m.sp) === 'meat' ? 'çiğ et' : 'meyve'} yedir (${tameNeed(d)} kez). Uyanmaya yaklaşırsa narkotik ver.`, 7);
  AU.thud(1, 0); NET.dirty = true;
}
function arkFeed(m, kind, n) { // host
  const d = DINOS[m.sp];
  if (kind === 'narko') { m.torp = Math.min(m.maxTorp, m.torp + m.maxTorp * .3); return; }
  if (m.tamed) { m.hp = Math.min(m.maxhp, m.hp + m.maxhp * .12 * n); m.hunger = 0; return; }
  if (!m.ko) return;
  m.tame = Math.min(100, (m.tame || 0) + 100 / tameNeed(d) * n * (m.alpha ? .6 : 1));
  if (m.tame >= 100) tameDone(m);
  NET.dirty = true;
}
function tameDone(m) {
  const d = DINOS[m.sp]; m.ko = 0; m.tamed = 1; m.tame = 100; m.torp = 0; m.ord = 'follow'; m.state = 'wander'; m.name = d.n; m.hp = m.maxhp;
  m.sex = m.sex || (R() < .5 ? 1 : 2); m.lvl = m.lvl || Math.max(1, Math.round(rr(1, 6) + S.day / 4)); m.alpha = 0; m.boss = 0;
  if (d.A.fly) m.y = 0;
  btoast(`EVCİLLEŞTİRİLDİ: ${d.n} (Sv ${m.lvl}, ${m.sex === 1 ? 'erkek' : 'dişi'}). Ona bakarak E: emir ver, eyer tak, bin.`, 7);
  gainXP(60 + Math.round(d.L * 6)); dinoVoice(m, 'call'); if (!S.flags['dex_' + d.k]) dexAdd(d); NET.dirty = true;
}
function wakeUp(m) { m.ko = 0; m.torp = 0; m.tame = Math.max(0, (m.tame || 0) - 40); m.state = 'chase'; m.t = 6; const H = dinoTargets(); m.target = H.sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0] || null; if (DINOS[m.sp].A.diet === 'h') { m.state = 'flee'; m.fx = P.x; m.fz = P.z; } btoast(DINOS[m.sp].n + ' UYANDI!', 3); dinoVoice(m, 'roar'); NET.dirty = true; }

/* ---------- per-frame for KO / bola / tamed (host). returns true if handled ---------- */
function arkDino(m, dt) {
  if (m.ko) { m.spd = 0; m.state = 'sleep'; m.torp -= dt * m.maxTorp / 170; if (m.torp <= 0) wakeUp(m); return true; }
  if (m.bola > 0) { m.bola -= dt; m.spd = 0; m.atkT = 0; if (m.state === 'chase' || m.state === 'attack') m.state = 'alert'; return true; }
  if (m.tamed) { updateTamed(m, dt); return true; }
  return false;
}
function tameEnemy(m, r) {
  let best = null, bd = r;
  for (const o of MONS) if (o.alive && o.dino && !o.tamed && !o.ko && o !== m) { const dd = Math.hypot(o.x - m.x, o.z - m.z); if (dd < bd && (m.ord === 'agg' || isPredator(DINOS[o.sp]) && (o.state === 'chase' || o.state === 'attack' || o.state === 'stalk') || o.target === m)) { bd = dd; best = o; } }
  return best;
}
function updateTamed(m, dt) {
  const d = DINOS[m.sp]; m.atkCd -= dt; if (m.atkT > 0) m.atkT -= dt;
  // babies grow over ~3 days
  if (m.born != null) { m.g = clamp(.3 + (gHours() - m.born) / 72 * .7, .3, 1); m.maxhp = d.hp * (.4 + m.g * .6) * (1 + m.lvl * .02); if (m.g >= 1) m.born = null; }
  if (m.rider) {
    const r = riderEnt(m.rider);
    if (!r || !r.alive || r.zone !== 'out') { m.rider = 0; NET.dirty = true; }
    else { const dl = Math.hypot(r.x - m.x, r.z - m.z); m.spd = lerp(m.spd || 0, Math.min(d.run * 1.3, dl / Math.max(dt, .001)), Math.min(1, dt * 8)); m.x = r.x; m.z = r.z; m.yaw = r === P ? P.yaw : (r.yaw != null ? r.yaw : r.tyaw || 0); if (d.A.fly) m.y = r === P ? (P.y || 0) : (r.ry || 0); m.state = 'wander'; return; }
  }
  if (d.A.fly) m.y = Math.max(0, (m.y || 0) - dt * 6);
  let tx = m.x, tz = m.z, sp = 0;
  // fight
  if (m.ord !== 'pas') {
    const e = m.foe && m.foe.alive && Math.hypot(m.foe.x - m.x, m.foe.z - m.z) < 40 ? m.foe : (m.foe = tameEnemy(m, m.ord === 'agg' ? 28 : 16));
    if (e && (m.ord !== 'stay' || Math.hypot(e.x - m.x, e.z - m.z) < d.rad + 6)) {
      const reach = d.rad + DINOS[e.sp].rad + 1.2, dd = Math.hypot(e.x - m.x, e.z - m.z);
      m.state = 'chase'; tx = e.x; tz = e.z; sp = dd > reach ? d.run * .95 : 0;
      if (dd < reach + .4) { m.yaw = lerpA(m.yaw, Math.atan2(-(e.x - m.x), -(e.z - m.z)), dt * 6); if (m.atkCd <= 0) { m.atkT = .55; m.atkCd = 1.15; m.state = 'attack'; tameBite(m, e, d.dmg * 1.5 * (1 + m.lvl * .03) * dGrow(m)); } }
      if (sp > 0) moveEnt(m, tx, tz, sp, dt, Math.min(.6, d.rad * .35)); m.spd = sp; return;
    }
  }
  m.state = 'wander';
  if (m.ord === 'follow') {
    const H = humansOut(); let L = null, ld = 1e9; for (const h of H) { const dd = Math.hypot(h.x - m.x, h.z - m.z); if (dd < ld) { ld = dd; L = h; } }
    const keep = 3 + d.rad * 1.5;
    if (L && ld > 160) { m.x = L.x - Math.sin(L.yaw || 0) * -keep; m.z = L.z + Math.cos(L.yaw || 0) * keep; } // got lost: catch up
    else if (L && ld > keep) { tx = L.x; tz = L.z; sp = ld > keep + 12 ? d.run * 1.05 : d.walk * 1.3; }
  }
  if (sp > 0) { moveEnt(m, tx, tz, sp, dt, Math.min(.6, d.rad * .35)); m.stepT = (m.stepT || 0) - dt * sp / Math.max(1, d.L * .2); if (m.stepT <= 0) { m.stepT = 1; dinoVoice(m, 'step'); } }
  m.spd = sp;
}
function tameBite(m, e, dmg) {
  e.hp -= dmg; e.target = m; if (e.state !== 'flee') { e.state = 'chase'; e.t = 5; }
  const s = spat(e.x, e.z); AU.splat(s[0], s[1]); AU.mhit(s[0], s[1]); blood(e.x, DINOS[e.sp].eye * .6, e.z, 10);
  if (e.hp <= 0) { killMon(e); m.foe = null; dinoVoice(m, 'roar'); }
}
function tamedHurt(t, dmg, src) { // a wild animal hits a tamed one
  t.hp -= dmg * (t.rider ? .8 : 1); if (src && src.dino && !src.tamed && t.ord !== 'pas') t.foe = src;
  blood(t.x, DINOS[t.sp].eye * .6, t.z, 8);
  if (t.hp <= 0) { killMon(t); btoast('Evcil ' + (t.name || DINOS[t.sp].n) + ' öldü!', 4); }
}

/* ---------- riding (local player) ---------- */
function rideMon() { return P.ride ? MONS.find(m => m.id === P.ride) : null; }
function mountDino(m) {
  const d = DINOS[m.sp]; closePanel();
  if (!m.tamed || !m.saddle) { toast('Önce eyer tak', 2); return; }
  if (m.rider && m.rider !== myRid()) { toast('Başkası biniyor', 2); return; }
  if ((m.g || 1) < .9) { toast('Daha yavru, binilemez', 2); return; }
  P.ride = m.id; P.prevW = P.w; P.w = 'fist'; BUILD.on = false; P.x = m.x; P.z = m.z; P.y = d.A.fly ? (m.y || 0) : 0; P.vy = 0; P.fyT = P.y;
  hostDo('dride', { id: m.id, on: 1 }); dinoVoice(m, 'call');
  toast(`${m.name || d.n} üzerindesin · ${IS_TOUCH ? 'ETKİLEŞ' : 'E'}: in · ${IS_TOUCH ? 'ATEŞ' : 'Sol tık'}: ısır/vur${d.A.fly ? ' · Zıpla: yüksel · Çömel: alçal' : ''}`, 6);
}
function dismount() {
  const m = rideMon(); hostDo('dride', { id: P.ride, on: 0 }); P.ride = 0; P.w = P.prevW && S.inv.w[P.prevW] ? P.prevW : 'fist';
  if (m) { const d = DINOS[m.sp], a = P.yaw + Math.PI / 2; collide(m.x + Math.cos(a) * (d.rad + 1), m.z - Math.sin(a) * (d.rad + 1), .32); P.x = CX; P.z = CZ; }
  P.y = Math.max(0, P.y || 0); P.vy = 0; P.eye = 1.65;
}
function rideUpdate(dt) { // replaces updatePlayer movement while mounted
  const m = rideMon(); if (!m || !m.alive || !m.tamed) { P.ride = 0; P.y = 0; P.eye = 1.65; return false; }
  const d = DINOS[m.sp], k = INP.k; let mx = 0, mz = 0;
  if (k.KeyW || k.ArrowUp) mz += 1; if (k.KeyS || k.ArrowDown) mz -= 1; if (k.KeyA || k.ArrowLeft) mx -= 1; if (k.KeyD || k.ArrowRight) mx += 1;
  mx += INP.jx; mz += INP.jy; const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
  const run = (INP.sprint || k.ShiftLeft || k.ShiftRight) && mz > .3;
  const spd = (run ? d.run * 1.1 : d.walk * 1.6 + 1) * (1 + m.lvl * .01) * (isOver() ? .6 : 1);
  const f = fwd(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  const a = Math.min(1, dt * 4); P.vx = lerp(P.vx || 0, (f[0] * mz + rx * mx * .6) * spd, a); P.vz = lerp(P.vz || 0, (f[1] * mz + rz * mx * .6) * spd, a);
  if (d.A.fly) {
    if (INP.jump) { INP.jump = false; P.fyT = Math.min(45, (P.fyT || 0) + 6); }
    if (k.Space) P.fyT = Math.min(45, (P.fyT || 0) + dt * 12);
    if (INP.crouch) P.fyT = Math.max(0, (P.fyT || 0) - dt * 14);
    P.y = lerp(P.y || 0, P.fyT || 0, Math.min(1, dt * 2.5));
  } else { INP.jump = false; P.y = 0; }
  const nx = P.x + P.vx * dt, nz = P.z + P.vz * dt;
  if ((P.y || 0) > 6) { P.x = nx; P.z = nz; } else { collide(nx, nz, Math.min(1.1, d.rad * .45), 0); P.x = CX; P.z = CZ; }
  P.x = clamp(P.x, JX - JH + 4, JX + JH - 4); P.z = clamp(P.z, JZ - JH + 4, JZ + JH + 220);
  P.crouch = false; P.sprint = false; P.st = Math.min(100, P.st + dt * 8);
  P.eye = d.eye * dGrow(m) + .4;
  const sp = Math.hypot(P.vx, P.vz);
  if (!isClient()) { m.x = P.x; m.z = P.z; m.yaw = P.yaw; m.spd = sp; if (d.A.fly) m.y = P.y; }
  P.stepT = (P.stepT || 0) + sp * dt; if (P.stepT > Math.max(2, d.L * .4)) { P.stepT = 0; if ((P.y || 0) < 1) { AU.step(Math.min(1.6, .6 + d.L * .05), true); shake(Math.min(.3, d.L * .012)); } noise(P.x, P.z, Math.min(30, 6 + d.L * 1.2), P); }
  return true;
}
function rideBite() {
  const m = rideMon(); if (!m || P.cd > 0) return; const d = DINOS[m.sp], f = fwd(P.yaw);
  P.cd = 1.05; if (isClient()) hostDo('datk', { id: m.id }); else { m.atkT = .55; }
  dinoVoice(m, R() < .3 ? 'roar' : 'call');
  let best = null, bd = 1e9;
  for (const o of MONS) if (o.alive && !o.tamed && o !== m && !o.hideCh) {
    const orad = o.dino ? DINOS[o.sp].rad : .6, dx = o.x - m.x, dz = o.z - m.z, dd = Math.hypot(dx, dz);
    if (dd < d.rad + orad + 3.6 && (dx * f[0] + dz * f[1]) / (dd || 1) > .2 && dd < bd && Math.abs((o.y || 0) - (P.y || 0)) < 8) { bd = dd; best = o; }
  }
  if (best) { hitMon(best, d.dmg * 1.6 * (1 + m.lvl * .03) * plDmgK(), m.x, m.z, m, best.x, (best.dino ? DINOS[best.sp].eye * .6 : 1.2), best.z); shake(.25); }
}
function rideCam() {
  const m = rideMon(); if (!m) return null; const d = DINOS[m.sp], g = dGrow(m), f = fwd(P.yaw);
  const back = Math.max(3.5, d.L * .85 * g + 3), up = d.eye * g * 1.5 + 1.8 + (P.y || 0);
  return [P.x - f[0] * back, up - Math.sin(P.pitch) * back * .5, P.z - f[1] * back];
}

/* ---------- weight + temperature ---------- */
const WGT = { wood: .5, metal: 1, cloth: .1, hide: .5, bone: .5, meat: .3, berry: .05, food: .3, water: .5, dirty: .5, med: .2, narko: .1, seed: .02, saddle: 6 };
function invWeight() { const i = S.inv; let w = 0; for (const k in WGT) w += (i[k] || 0) * WGT[k]; return Math.round(w); }
function weightCap() {
  let c = 140 + stK('wt') * 20 + STRUCTS.filter(s => BT[s.type].m === 'dchest').slice(0, 5).length * 80;
  for (const m of MONS) if (m.tamed && m.alive && m.ord === 'follow' && Math.hypot(m.x - P.x, m.z - P.z) < 30) c += Math.round(DINOS[m.sp].L * 12 * dGrow(m));
  return c;
}
let WCACHE = { t: -9, w: 0, c: 140 };
function wInfo() { if (T - WCACHE.t > .5) WCACHE = { t: T, w: invWeight(), c: weightCap() }; return WCACHE; }
const isOver = () => isDino() && wInfo().w > wInfo().c;
function weightK() { if (!isDino()) return 1; const w = wInfo(); return w.w <= w.c ? 1 : w.w > w.c * 1.5 ? .25 : .6; }
function updateTemp(dt) {
  if (!isDino() || P.zone !== 'out') { P.temp = 37; return; }
  let amb = 31 - (1 - dayK()) * 16;
  if (inWater(P.x, P.z)) amb -= 7; else if (inRiver(P.x, P.z + 8) || inLake(P.x, P.z)) amb -= 3;
  if (nearFire(P.x, P.z, 7)) amb += 16;
  if (STRUCTS.filter(s => Math.abs(s.x - P.x) < 4 && Math.abs(s.z - P.z) < 4).length >= 3) amb += 5;
  const ins = (S.flags.fur ? 8 : 0) + (S.flags.armor ? 3 : 0) + stK('fort') * 2;
  P.feel = amb + ins; P.temp = lerp(P.temp || 37, 37 + clamp((P.feel - 22) * .12, -4, 3), dt * .05);
  if (P.feel < 12) { P.st = Math.max(0, P.st - dt * (12 - P.feel) * .3); if (P.feel < 6 && P.hp > 15) P.hp -= dt * .25; if (R() < dt * .03) toast('Üşüyorsun. Ateş yak, kürk pelerin giy, sığınak kur.', 3); }
  if (P.feel > 38) { P.st = Math.max(0, P.st - dt * 2); }
}

/* ---------- alpha dinos + boss ---------- */
function makeAlpha(m, boss) {
  const d = DINOS[m.sp]; m.alpha = 1; m.hp *= boss ? 6 : 2.6; m.maxhp = m.hp; m.k *= boss ? 2.2 : 1.7; m.maxTorp = d.hp * 1.6 + 60;
  if (boss) { m.boss = 1; m.bossN = boss; }
}
function arkKill(m) { // host, after killMon
  const d = DINOS[m.sp]; if (m.tamed) return;
  gainXP(Math.round(8 + d.hp / 10 + (m.alpha ? 220 : 0) + (m.bossN ? 900 : 0)));
  if (m.alpha) { const i = S.inv; i.bone = (i.bone || 0) + 6; i.hide = (i.hide || 0) + 6; arkS().ep += m.bossN ? 12 : 3; btoast((m.bossN || 'Alfa ' + d.n) + ' ÖLDÜ! +kemik, +deri, +' + (m.bossN ? 12 : 3) + ' engram puanı', 6); }
}
function spawnBoss() {
  const d = DKEY.spino || DKEY.trex; let m = null;
  for (let k = 0; k < 40 && !m; k++) { const a = R() * TAU; m = spawnDino(d.i, LAKE.x + Math.cos(a) * (LAKE.r + 8 + k), LAKE.z + Math.sin(a) * (LAKE.r + 8 + k)); }
  if (!m) return; makeAlpha(m, 'Göl Canavarı'); m.state = 'wander'; m.home = { x: LAKE.x, z: LAKE.z };
  btoast('GÖL CANAVARI UYANDI: Alfa ' + d.n + ' gölün kıyısında. Öldürene büyük ödül.', 7);
  say('Dr. Elif Arslan', 'Sensörler gölün yanında devasa bir ısı izi gösteriyor. Ondan uzak durun... ya da hazırlanın.', 6, 'radio');
}

/* ---------- breeding + eggs (host) ---------- */
function mateFind(m) {
  return MONS.find(o => o !== m && o.alive && o.tamed && o.sp === m.sp && o.sex && o.sex !== m.sex && (o.g || 1) >= 1 && Math.hypot(o.x - m.x, o.z - m.z) < 20);
}
function arkMate(m) {
  const p = mateFind(m); if (!p) return 'Yakında karşı cinsten yetişkin bir ' + DINOS[m.sp].n + ' yok';
  if ((m.mateD || 0) > S.day || (p.mateD || 0) > S.day) return 'Henüz hazır değiller (2 günde bir)';
  m.mateD = p.mateD = S.day + 2; const mom = m.sex === 2 ? m : p;
  const e = { id: 'e' + (++MID), sp: m.sp, x: mom.x + rr(-1.5, 1.5), z: mom.z + rr(-1.5, 1.5), inc: 0, lv: Math.round((m.lvl + p.lvl) / 2 + rr(0, 3)) };
  (S.flags.eggs = S.flags.eggs || []).push(e); NET.dirty = true; dinoVoice(m, 'call');
  btoast('Döllenmiş ' + DINOS[m.sp].n + ' yumurtası! Yanında ateş yak (kuluçka), yoksa soğur.', 6); return null;
}
function eggTick(dt) { // host
  const L = S.flags.eggs; if (!L || !L.length) return;
  for (let i = L.length - 1; i >= 0; i--) {
    const e = L[i], warm = nearFire(e.x, e.z, 6) || STRUCTS.some(s => s.type === 3 && Math.hypot(s.x - e.x, s.z - e.z) < 5);
    e.inc = clamp(e.inc + dt / 150 * (warm ? 1 : -.25), 0, 1); e.w = warm ? 1 : 0;
    if (e.inc >= 1) {
      L.splice(i, 1); const m = spawnDino(e.sp, e.x, e.z) || spawnDino(e.sp, e.x + 2, e.z);
      if (m) { Object.assign(m, { tamed: 1, ord: 'follow', name: 'Yavru ' + DINOS[e.sp].n, sex: R() < .5 ? 1 : 2, lvl: e.lv, born: gHours(), g: .3 }); m.hp = m.maxhp = DINOS[e.sp].hp * .5; if (DINOS[e.sp].A.fly) m.y = 0; }
      btoast('Yumurta çatladı: yavru ' + DINOS[e.sp].n + '! 3 günde büyür.', 6); gainXP(80); NET.dirty = true;
    }
  }
}

/* ---------- farming ---------- */
function cropOf(st) { const c = S.flags.crop; return c && c[st.id]; }
function cropProg(c) { return c && c.w ? clamp((gHours() - c.p) / 30, 0, 1) : 0; }

/* ---------- death bag + respawn ---------- */
const BAGK = ['wood', 'metal', 'cloth', 'hide', 'bone', 'meat', 'berry', 'food', 'water', 'narko'];
function dinoDie() {
  if (P.ride) dismount();
  hostDo('dbag', { x: r2(P.x), z: r2(P.z) });
  P.down = false; P.downT = 0; $('downed').hidden = true; P.alive = true; P.hp = 0.1; BUILD.on = false;
  $('fade').style.transition = 'opacity .6s'; $('fade').style.opacity = 1; S.slowmo = 1.4; AU.stinger && AU.stinger();
  setTimeout(() => {
    const beds = STRUCTS.filter(s => BT[s.type].m === 'dbed'); const b = beds.sort((a, c) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(c.x - P.x, c.z - P.z))[0];
    P.x = b ? b.x + 1.2 : TENT.x + 2; P.z = b ? b.z : TENT.z + 2; P.hp = 50; P.st = 60; P.y = 0; P.vy = 0; P.zone = 'out'; $('blood').style.opacity = 0;
    $('fade').style.opacity = 0; S.slowmo = 0;
    toast('Öldün ve ' + (b ? 'yatağında' : 'kampta') + ' uyandın. Eşyaların ölüm yerindeki çantada (haritada ☠). Gidip al!', 7);
  }, 1600);
}
function hostBag(o) {
  const i = S.inv, c = {}; let any = 0;
  for (const k of BAGK) { const n = Math.floor((i[k] || 0) * .4); if (n > 0) { c[k] = n; i[k] -= n; any = 1; } }
  if (!any) return; (S.flags.bags = S.flags.bags || []).push({ id: 'b' + (++MID), x: o.x, z: o.z, c }); if (S.flags.bags.length > 6) S.flags.bags.shift(); NET.dirty = true;
}

/* ---------- host actions ---------- */
function arkHost(a, o, pid) {
  const M = () => MONS.find(m => m.id === o.id);
  switch (a) {
    case 'dxp': gainXP(o.n | 0); return true;
    case 'dflag': if (['t_axe', 't_spear', 't_bow', 'armor', 'fur'].includes(o.k)) S.flags[o.k] = o.v; NET.dirty = true; return true;
    case 'dfeed': { const m = M(); if (m) arkFeed(m, o.k, o.n || 1); return true; }
    case 'dride': { const m = M(); if (m && m.tamed) { m.rider = o.on ? ridOf(pid) : (m.rider === ridOf(pid) ? 0 : m.rider); NET.dirty = true; } return true; }
    case 'datk': { const m = M(); if (m) m.atkT = .55; return true; }
    case 'dhit': { const m = M(); if (m && m.alive) tamedHurt(m, o.d || 0, null); return true; }
    case 'dord': { const L = o.id === 'all' ? MONS.filter(m => m.tamed && m.alive) : [M()].filter(Boolean); for (const m of L) { m.ord = ORDS.includes(o.o) ? o.o : 'follow'; m.foe = null; } NET.dirty = true; return true; }
    case 'dsad': { const m = M(); if (m && m.tamed && !m.saddle) { m.saddle = 1; NET.dirty = true; } return true; }
    case 'dname': { const m = M(); if (m && m.tamed) { m.name = String(o.n || '').slice(0, 14); NET.dirty = true; } return true; }
    case 'dfree': { const m = M(); if (m && m.tamed) { m.tamed = 0; m.rider = 0; m.ord = null; m.state = 'wander'; m.home = { x: m.x, z: m.z }; NET.dirty = true; } return true; }
    case 'dmate': { const m = M(); if (m) { const err = arkMate(m); if (err) btoast(err, 3); } return true; }
    case 'dlearn': { const A = arkS(), e = ENG[o.k]; if (e && !A.eng[o.k] && A.lv >= e[0] && A.ep >= e[1]) { A.ep -= e[1]; A.eng[o.k] = 1; NET.dirty = true; } return true; }
    case 'dstat': { const A = arkS(); if (A.sp > 0 && o.k in A.st && A.st[o.k] < 15) { A.sp--; A.st[o.k]++; NET.dirty = true; } return true; }
    case 'dbag': hostBag(o); return true;
    case 'dbagt': { const L = S.flags.bags || [], k = L.findIndex(b => b.id === o.id); if (k >= 0) { const b = L[k]; L.splice(k, 1); for (const q in b.c) S.inv[q] = (S.inv[q] || 0) + b.c[q]; NET.dirty = true; } return true; }
    case 'ddoor': { const D = S.flags.door = S.flags.door || {}; D[o.id] = D[o.id] ? 0 : 1; NET.dirty = true; return true; }
    case 'dcrop': { const C = S.flags.crop = S.flags.crop || {}, c = C[o.id];
      if (o.k === 'plant' && !c) C[o.id] = { p: gHours(), w: 0 };
      else if (o.k === 'water' && c) { if (!c.w) c.p = gHours(); c.w = 1; }
      else if (o.k === 'harvest' && c && cropProg(c) >= 1) { delete C[o.id]; S.inv.food += 4; S.inv.berry = (S.inv.berry || 0) + 5; S.inv.seed = (S.inv.seed || 0) + (R() < .6 ? 2 : 1); gainXP(15); }
      NET.dirty = true; return true; }
  }
  return false;
}

/* ---------- interaction (called from dinoInteract) ---------- */
function arkInteract(tryIt, f) {
  if (P.ride) { tryIt(P.x + f[0] * .5, P.z + f[1] * .5, 9, 'İn (' + (rideMon() ? rideMon().name || DINOS[rideMon().sp].n : 'dino') + ')', 0, () => dismount()); return true; }
  for (const m of MONS) {
    if (!m.dino || !m.alive) continue; const d = DINOS[m.sp], r = d.rad * dGrow(m) + 2.6; if (Math.abs(m.x - P.x) > r + 1 || Math.abs(m.z - P.z) > r + 1 || Math.abs((m.y || 0) - (P.y || 0)) > 4) continue;
    if (m.tamed) tryIt(m.x, m.z, r, `${m.name || d.n} · Sv ${m.lvl || 1} · ${ORD_N[m.ord] || 'Takip'} — emir/bin`, .25, () => tamePanel(m));
    else if (m.ko) {
      const fk = tameFood(m.sp), have = S.inv[fk] || 0, pct = Math.round(m.tame || 0), tp = Math.round((m.torpP != null ? m.torpP : m.torp / m.maxTorp * 100) || 0);
      if (tp < 30 && (S.inv.narko || 0) > 0) tryIt(m.x, m.z, r, `Narkotik ver (uyku %${tp}) · evcil %${pct}`, .4, () => { S.inv.narko--; hostDo('dfeed', { id: m.id, k: 'narko' }); toast('Narkotik verildi', 1.2); });
      else tryIt(m.x, m.z, r, have ? `${fk === 'meat' ? 'Çiğ et' : 'Meyve'} yedir (${have}) · evcil %${pct} · uyku %${tp}` : `Bayılmış ${d.n}: ${fk === 'meat' ? 'çiğ et' : 'meyve'} lazım · evcil %${pct} · uyku %${tp}`, .4, () => {
        if (!have) { toast(fk === 'meat' ? 'Çiğ et yok: avla ve kes' : 'Meyve yok: meyveli çalılardan topla', 2); return; }
        S.inv[fk]--; hostDo('dfeed', { id: m.id, k: fk, n: 1 }); AU.splat(.4, 0); if (pct + 100 / tameNeed(d) < 100) toast('Yedi. Evcilleşme %' + Math.min(99, Math.round(pct + 100 / tameNeed(d))), 1.2);
      });
    }
  }
  for (const b of (S.flags.bags || [])) tryIt(b.x, b.z, 2.6, 'Ölüm çantası: eşyaları al', .6, () => { hostDo('dbagt', { id: b.id }); toast('Eşyalar geri alındı', 2); });
  for (const e of (S.flags.eggs || [])) tryIt(e.x, e.z, 2, `${DINOS[e.sp].n} yumurtası · kuluçka %${Math.round(e.inc * 100)} · ${e.w ? 'sıcak' : 'SOĞUK: yanına ateş yak'}`, 99, () => { });
  for (const st of STRUCTS) {
    const m = BT[st.type].m; if (Math.abs(st.x - P.x) > 3.2 || Math.abs(st.z - P.z) > 3.2) continue;
    if (m === 'ddoor') tryIt(st.x, st.z, 2.6, (S.flags.door && S.flags.door[st.id] ? 'Kapıyı kapat' : 'Kapıyı aç'), .1, () => { hostDo('ddoor', { id: st.id }); AU.thud(.5, 0); });
    if (m === 'dcrop') { const c = cropOf(st), p = cropProg(c);
      if (!c) tryIt(st.x, st.z, 2.6, (S.inv.seed || 0) > 0 ? `Tohum ek (${S.inv.seed} tohum)` : 'Tarla: tohum yok (meyveli çalılardan bulunur)', .5, () => { if ((S.inv.seed || 0) < 1) return; S.inv.seed--; hostDo('dcrop', { id: st.id, k: 'plant' }); toast('Ekildi. Şimdi sula.', 2); });
      else if (!c.w) tryIt(st.x, st.z, 2.6, 'Sula (1 su ya da kirli su)', .5, () => { const k = S.inv.dirty > 0 ? 'dirty' : S.inv.water > 0 ? 'water' : null; if (!k) { toast('Su yok: nehirden doldur', 2); return; } S.inv[k]--; hostDo('dcrop', { id: st.id, k: 'water' }); toast('Sulandı. ~30 saatte büyür.', 2); });
      else if (p < 1) tryIt(st.x, st.z, 2.6, 'Tarla büyüyor: %' + Math.round(p * 100), 99, () => { });
      else tryIt(st.x, st.z, 2.6, 'Hasat et (+4 yiyecek, +5 meyve, tohum)', .6, () => { hostDo('dcrop', { id: st.id, k: 'harvest' }); toast('Hasat!', 2); arkXP(0); });
    }
    if (m === 'dbed') tryIt(st.x, st.z, 2, 'Yatakta uyu (günü bitir) · burada doğarsın', .5, () => dinoSleepAsk());
    if (m === 'dchest') tryIt(st.x, st.z, 2, 'Depo sandığı (+80 taşıma kapasitesi) · Yük ' + wInfo().w + '/' + wInfo().c, 99, () => { });
  }
  return false;
}

/* ---------- panels ---------- */
let TSEL = null;
function tamePanel(m) {
  const d = DINOS[m.sp]; TSEL = m.id; const hp = Math.round(m.hpP != null ? m.hpP : m.hp / m.maxhp * 100), partner = MONS.some(o => o !== m && o.alive && o.tamed && o.sp === m.sp && o.sex && o.sex !== m.sex && (o.g || 1) >= 1 && Math.hypot(o.x - m.x, o.z - m.z) < 20);
  const fk = tameFood(m.sp), B = (a, v, t, on = 1) => `<button data-a="${a}" data-v="${v}" ${on ? '' : 'disabled'}>${t}</button>`;
  panel(`<h2>${esc(m.name || d.n)} <small class="dim">· ${d.n} · Sv ${m.lvl || 1} · ${m.sex === 1 ? '♂' : '♀'}</small></h2>
  <p>Can %${hp}${(m.g || 1) < 1 ? ' · Büyüme %' + Math.round(m.g * 100) : ''} · Emir: <b>${ORD_N[m.ord] || 'Takip'}</b> · ${m.saddle ? 'Eyerli' : rideable(d) ? 'Eyer yok' : 'Binilemez'} · Taşır: +${Math.round(d.L * 12 * (m.g || 1))} yük</p>
  <div class="row">${ORDS.map(o => B('tord', o, ORD_N[o])).join('')}</div>
  <div class="row">${rideable(d) && !m.saddle ? B('tsad', '', 'Eyer tak (' + (S.inv.saddle || 0) + ')', S.inv.saddle > 0) : ''}${m.saddle ? B('tride', '', 'BİN', (m.g || 1) >= .9) : ''}
  ${B('tfeed', '', (fk === 'meat' ? 'Et' : 'Meyve') + ' yedir (+can) · ' + (S.inv[fk] || 0), S.inv[fk] > 0)}${B('tmate', '', 'Çiftleştir', partner && (m.g || 1) >= 1)}</div>
  <div class="row"><input id="tname" maxlength="14" value="${esc(m.name || '')}" placeholder="İsim" style="flex:1;min-width:0">${B('tnm', '', 'İsim ver')}</div>
  <div class="row">${B('tall', 'follow', 'Hepsi takip')}${B('tall', 'stay', 'Hepsi bekle')}${B('tfree', '', 'Serbest bırak')}${B('close', '', 'Kapat')}</div>`, 'invp');
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TSM = () => MONS.find(m => m.id === TSEL);
Object.assign(ACT, {
  tord: v => { const m = TSM(); if (!m) return; hostDo('dord', { id: m.id, o: v }); m.ord = v; tamePanel(m); },
  tall: v => { hostDo('dord', { id: 'all', o: v }); for (const m of MONS) if (m.tamed) m.ord = v; toast('Tüm evciller: ' + ORD_N[v], 2); closePanel(); },
  tsad: () => { const m = TSM(); if (!m || !(S.inv.saddle > 0)) return; S.inv.saddle--; hostDo('dsad', { id: m.id }); m.saddle = 1; toast('Eyer takıldı', 2); tamePanel(m); },
  tride: () => { const m = TSM(); if (m) mountDino(m); },
  tfeed: () => { const m = TSM(); if (!m) return; const k = tameFood(m.sp); if (!(S.inv[k] > 0)) return; S.inv[k]--; hostDo('dfeed', { id: m.id, k, n: 1 }); toast('Yedi (+can)', 1.2); },
  tmate: () => { const m = TSM(); if (m) hostDo('dmate', { id: m.id }); closePanel(); },
  tnm: () => { const m = TSM(), el = $('tname'); if (!m || !el) return; let n = el.value.trim().slice(0, 14); if (typeof badName === 'function' && badName(n)) { toast('Bu isim olmaz', 2); return; } hostDo('dname', { id: m.id, n }); m.name = n; toast('İsim: ' + n, 1.5); },
  tfree: () => { const m = TSM(); if (m) hostDo('dfree', { id: m.id }); closePanel(); },
  dark: () => arkPanel(), dtames: () => tamesPanel(),
  dlearn: v => { hostDo('dlearn', { k: v }); const A = arkS(), e = ENG[v]; if (e && A.lv >= e[0] && A.ep >= e[1] && !A.eng[v]) { A.ep -= e[1]; A.eng[v] = 1; } setTimeout(() => S.ui === 'panel' && ($('panel').querySelector('.engp') ? arkPanel() : craftPanel()), 120); },
  dstat: v => { hostDo('dstat', { k: v }); const A = arkS(); if (A.sp > 0 && A.st[v] < 15) { A.sp--; A.st[v]++; } setTimeout(arkPanel, 120); }
});
function arkPanel() {
  if (!isDino()) return; const A = arkS(), need = xpNeed(A.lv), w = wInfo();
  const STN = { hp: ['Dayanıklılık', 'Alınan hasar -%4'], sta: ['Kondisyon', 'Koşu yorgunluğu -%8'], wt: ['Taşıma', '+20 yük'], dmg: ['Hasar', '+%6 hasar'], fort: ['Direnç', '+2° soğuk koruması'] };
  panel(`<h2>Karakter <small class="dim">· Seviye ${A.lv}</small></h2>
  <div class="bar"><i style="width:${Math.round(A.xp / need * 100)}%"></i></div><p class="dim">XP ${A.xp}/${need} · Stat puanı: <b>${A.sp}</b> · Engram puanı: <b>${A.ep}</b> · Yük ${w.w}/${w.c} · Sıcaklık ${Math.round(P.feel || 25)}°</p>
  <h3>Statlar</h3><div class="igrid">${Object.keys(STN).map(k => `<div class="ic"><b>${STN[k][0]} <em>${A.st[k]}</em></b><span>${STN[k][1]}</span><button data-a="dstat" data-v="${k}" ${A.sp > 0 && A.st[k] < 15 ? '' : 'disabled'}>+1</button></div>`).join('')}</div>
  <h3>Engramlar (tarifler)</h3><div class="igrid engp">${Object.entries(ENG).sort((a, b) => a[1][0] - b[1][0]).map(([k, e]) => { const r = DCRAFT.flatMap(g => g.l).find(x => x.id === k), n = r ? r.n : ENG_N[k] || k, kn = A.eng[k]; return `<div class="ic ${kn ? '' : 'off'}"><b>${n}</b><span>${kn ? 'Öğrenildi' : 'Sv ' + e[0] + ' · ' + e[1] + ' EP'}</span>${kn ? '' : `<button data-a="dlearn" data-v="${k}" ${A.lv >= e[0] && A.ep >= e[1] ? '' : 'disabled'}>Öğren</button>`}</div>`; }).join('')}</div>
  <div class="row"><button data-a="dtames">Evciller</button><button data-a="close">Kapat (L)</button></div>`, 'invp craftp');
}
function tamesPanel() {
  const L = MONS.filter(m => m.tamed && m.alive);
  panel(`<h2>Evciller <small class="dim">· ${L.length}</small></h2>${L.length ? '<div class="igrid">' + L.map(m => `<div class="ic"><b>${esc(m.name || DINOS[m.sp].n)}</b><span>${DINOS[m.sp].n} · Sv ${m.lvl || 1} · ${ORD_N[m.ord] || ''} · ${Math.round(Math.hypot(m.x - P.x, m.z - P.z))} m</span></div>`).join('') + '</div>' : '<p class="dim">Henüz evcil yok. Sopa/uyuşturucu okla bayılt, et ya da meyve yedir.</p>'}
  <div class="row"><button data-a="tall" data-v="follow">Hepsi takip</button><button data-a="tall" data-v="stay">Hepsi bekle</button><button data-a="tall" data-v="agg">Hepsi saldırgan</button><button data-a="close">Kapat</button></div>`, 'invp');
}

/* ---------- per-frame (all machines) ---------- */
const EGGM = new Map(), BAGM = new Map(), CROPM = new Map();
function arkTick(dt) {
  if (!isDino()) return;
  updateTemp(dt);
  if (!isClient()) eggTick(dt);
  arkMeshes();
  // doors
  const D = S.flags.door || {};
  for (const st of STRUCTS) { const b = BT[st.type]; if (b.m === 'ddoor') { const open = !!D[st.id]; if (st.col) st.col.dead = open; const mm = SMESH.get(st); if (mm) mm.position.y = lerp(mm.position.y, open ? 2.3 : 0, Math.min(1, dt * 5)); } }
  // eggs, bags, crops visuals
  syncSet(EGGM, S.flags.eggs || [], e => { const m = new THREE.Mesh(EGGGEO(), new THREE.MeshStandardMaterial({ color: DINOS[e.sp].c1 || 0xd8ccb0, roughness: .6, emissive: 0x331100 })); m.scale.set(.32, .42, .32); return m; }, (m, e) => { m.position.set(e.x, .4, e.z); m.material.emissiveIntensity = e.w ? .8 + Math.sin(T * 3) * .3 : 0; });
  syncSet(BAGM, S.flags.bags || [], () => { const g = new THREE.Group(); const b = new THREE.Mesh(MESH.dchest, new THREE.MeshStandardMaterial({ color: 0x5a3a2a })); b.scale.setScalar(.5); g.add(b); const beam = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 30, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending })); beam.position.y = 15; g.add(beam); return g; }, (m, b) => m.position.set(b.x, 0, b.z));
  const crops = STRUCTS.filter(s => BT[s.type].m === 'dcrop' && cropOf(s)).map(s => ({ id: 'c' + s.id, s }));
  syncSet(CROPM, crops, () => { const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x4f8a2a, roughness: .8 }); for (let i = 0; i < 9; i++) { const p = new THREE.Mesh(new THREE.ConeGeometry(.12, 1, 5), mat); p.position.set(-.6 + (i % 3) * .6, .5, -.6 + Math.floor(i / 3) * .6); g.add(p); } return g; }, (m, c) => { const p = cropProg(cropOf(c.s)); m.position.set(c.s.x, .2, c.s.z); m.scale.set(1, .1 + p * .9, 1); m.children.forEach(ch => ch.material.color.setHex(p >= 1 ? 0xc9a23a : 0x4f8a2a)); });
  // remote riders sit up high
  for (const r of RP.values()) { const m = MONS.find(o => o.alive && o.rider && o.rider === r.pid); r.rideY = m ? DINOS[m.sp].eye * dGrow(m) * .72 + (m.y || 0) : 0; }
}
let _eggG = null; const EGGGEO = () => _eggG || (_eggG = new THREE.SphereGeometry(1, 12, 9));
function syncSet(map, list, mk, upd) {
  const want = new Set();
  for (const o of list) { want.add(o.id); let m = map.get(o.id); if (!m) { m = mk(o); G.jungle.add(m); map.set(o.id, m); } upd(m, o); }
  for (const [k, m] of map) if (!want.has(k)) { G.jungle.remove(m); map.delete(k); }
}
// rings under special dinos + growth scale, called from the renderer
const RINGG = () => RINGG.g || (RINGG.g = new THREE.RingGeometry(.86, 1, 40).rotateX(-Math.PI / 2));
function arkFx(m, dc) {
  const want = m.alpha ? 0xff2020 : m.ko ? 0x8a6aff : m.tamed ? 0x40ff80 : 0;
  if (want && !dc.ring) { dc.ring = new THREE.Mesh(RINGG(), new THREE.MeshBasicMaterial({ color: want, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending })); dc.ring.position.y = .06; dc.root.add(dc.ring); }
  if (dc.ring) { dc.ring.visible = !!want; if (want) { dc.ring.material.color.setHex(want); const r = DINOS[m.sp].rad * 1.5 + .5; dc.ring.scale.set(r, 1, r); dc.ring.material.opacity = m.alpha ? .55 + Math.sin(T * 4) * .25 : m.tamed ? .28 : .45; } }
}
function arkSnap() { return MONS.filter(m => m.tamed && m.alive).map(m => ({ sp: m.sp, x: r2(m.x), z: r2(m.z), hp: Math.round(m.hp), name: m.name, sex: m.sex, lvl: m.lvl, ord: m.ord, saddle: m.saddle || 0, born: m.born, g: m.g })); }
function arkMorning() { // host, after a night: tamed animals eat from the stash
  const i = S.inv; let hungry = 0;
  for (const m of MONS) if (m.tamed && m.alive) { const k = tameFood(m.sp), n = Math.max(1, Math.ceil(DINOS[m.sp].L / 6 * dGrow(m))); if ((i[k] || 0) >= n) i[k] -= n; else { i[k] = 0; m.hp -= m.maxhp * .2; hungry++; if (m.hp <= 0) killMon(m); } }
  if (hungry) setTimeout(() => toast(hungry + ' evcil aç kaldı ve zayıfladı: depoda et/meyve bulundur', 5), 6000);
  gainXP(25);
  if (S.day === 50) setTimeout(spawnBoss, 9000);
}
function dinoLoad(d) {
  setModeNames(true); dinoWeapons(); S.phase = 'intro'; arkS(); toast('Kretase yükleniyor…', 3);
  ensureDino().then(() => {
    P.zone = 'out'; P.x = TENT.x + 2; P.z = TENT.z + 2; P.yaw = Math.PI; for (const a of ALLY) { a.zone = 'out'; a.x = CAMP.x + rr(-4, 4); a.z = CAMP.z + rr(-4, 4); a.mode = 'follow'; }
    for (const t of (d.DT || [])) { const m = spawnDino(t.sp, t.x, t.z) || spawnDino(t.sp, t.x + 3, t.z + 3); if (m) Object.assign(m, { tamed: 1, hp: t.hp, name: t.name, sex: t.sex, lvl: t.lvl, ord: t.ord || 'follow', saddle: t.saddle, born: t.born, g: t.g, y: 0 }); }
    if (S.flags.portalOpen) PORTAL.on = 1;
    S.phase = 'day'; S.clock = 7; setLetterbox(false); locBig('GÜN ' + S.day + ' / 100');
  });
}
// phones can drop the GPU context when memory runs out: say so instead of a silent frozen picture
addEventListener('webglcontextlost', e => { e.preventDefault(); toast('Grafik belleği doldu (telefon). Ayarlar → Grafik: Aşırı düşük seç, sonra oyunu yeniden aç.', 12); }, true);
addEventListener('webglcontextrestored', () => toast('Grafik geri geldi', 3), true);

boot();
