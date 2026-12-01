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
