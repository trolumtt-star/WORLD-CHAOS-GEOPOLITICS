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
