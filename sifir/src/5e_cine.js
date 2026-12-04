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
