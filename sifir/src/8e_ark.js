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
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); toast('Grafik belleği doldu (telefon). Ayarlar → Grafik: Aşırı düşük seç, sonra oyunu yeniden aç.', 12); });
renderer.domElement.addEventListener('webglcontextrestored', () => toast('Grafik geri geldi', 3));
