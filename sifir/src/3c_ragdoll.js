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
