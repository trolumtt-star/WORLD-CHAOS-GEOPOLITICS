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
