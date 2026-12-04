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
