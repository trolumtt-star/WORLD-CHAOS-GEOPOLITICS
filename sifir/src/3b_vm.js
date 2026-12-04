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
