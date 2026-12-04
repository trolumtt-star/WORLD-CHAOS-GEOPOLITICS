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
