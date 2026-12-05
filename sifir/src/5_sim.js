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
