/* ================= DİNOZOR ÇAĞI: behaviour, ecosystem, survival ================= */
const DRES_N = { wood: 'odun', metal: 'taş', cloth: 'lif', hide: 'deri', bone: 'kemik', meat: 'çiğ et', dirty: 'kirli su', food: 'yiyecek', water: 'su', chem: 'reçine' };
const dinoTargets = () => { const L = humansOut(); for (const a of ALLY) if (a.alive && a.zone === 'out') L.push(a); return L; };
const isPredator = d => d.A.diet === 'c';
const nearFire = (x, z, r) => (CFIRE.lit && Math.hypot(x - CFIRE.x, z - CFIRE.z) < r) || CAMPF.some(f => Math.hypot(x - f.x, z - f.z) < r) || FLARES.some(f => Math.hypot(x - f.x, z - f.z) < r * .8);

function spawnDino(sp, x, z, o) {
  if (isClient()) return null;
  const d = DINOS[sp]; if (blocked(x, z, Math.min(1.2, d.rad))) return null; if (inWater(x, z) && !d.A.fly) return null;
  const k = (1 + Math.max(0, S.day - 3) * .006) * DK(.75, 1, 1.35);
  const m = Object.assign({ type: 'dino', dino: 1, sp, x, z, y: d.A.fly ? rr(14, 26) : 0, yaw: R() * TAU, hp: d.hp * k, maxhp: d.hp * k, alive: true, state: 'wander', tx: x, tz: z, t: rr(1, 5), ph: R() * 9, atkT: 0, stun: 0, sc: d.sc, spd: 0, voice: rr(2, 9), dead: 0, stuck: 0, src: null, heardT: -9, atkCd: 0, hunger: R(), alertT: 0, home: { x, z }, k }, o || {});
  m.id = ++MID; MONS.push(m);
  if (!o && isPredator(d) && S.day > 3 && R() < .05) makeAlpha(m);
  return m;
}
function dinoHear(m, x, z, r, src, loud) {
  const d = DINOS[m.sp]; if (m.state === 'eat' && !loud) return;
  const asleep = m.state === 'sleep'; if (asleep && !loud) return;
  if (d.A.diet === 'h') { // herbivores: big or close noise = run
    if (d.a === 'giant') return;
    if (d.a === 'tank') { if (Math.hypot(x - m.x, z - m.z) < 14) { m.state = 'alert'; m.t = 3; m.src = src; m.tx = x; m.tz = z; } return; }
    m.state = 'flee'; m.t = rr(4, 8); m.fx = x; m.fz = z; return;
  }
  // predators: come and look (or come straight in when it was loud)
  if (m.state === 'chase' || m.state === 'attack') return;
  if (src && src !== m && (src === P || src.isRemote || ALLY.includes(src)) && loud && d.a !== 'swarm') { m.target = src; m.state = d.A.roar && !m.roared ? 'roar' : 'chase'; m.t = d.A.roar ? 1.6 : 0; return; }
  m.state = 'invest'; m.tx = x + rr(-3, 3); m.tz = z + rr(-3, 3); m.t = rr(6, 12); m.heardT = T;
}
// can it see this target? (daylight, crouching, bushes, trees in the way)
function dinoSees(m, h) {
  const d = DINOS[m.sp], dx = h.x - m.x, dz = h.z - m.z, dist = Math.hypot(dx, dz);
  let R_ = d.A.sight * (dayK() < .35 ? (d.night ? 1.3 : .45) : 1); if (h === P && P.crouch) R_ *= .6; if ((h === P ? P.flOn : h.fl) && dayK() < .35) R_ *= 1.6;
  if (h === P && P.crouch && JBUSH.some(b => Math.abs(b.x - P.x) < b.r && Math.abs(b.z - P.z) < b.r)) R_ *= .35;
  if (dist > R_) return false;
  const f = fwd(m.yaw); if ((dx * f[0] + dz * f[1]) / Math.max(.01, dist) < -.2 && dist > 6) return false;
  const ey = (m.y || 0) + d.eye, hit = rayCol(m.x, Math.min(ey, 3), m.z, dx / dist, 0, dz / dist, dist); return !(hit != null && isFinite(hit) && hit < dist - 1);
}
function dinoVoice(m, kind) {
  const d = DINOS[m.sp], s = spat(m.x, m.z), big = clamp(d.L / 12, .15, 2.4), v = Math.min(1.5, s[0] * (.6 + big * .5));
  if (v < .02) return;
  const rate = clamp(1.4 - big * .45, .45, 2.2);
  if (kind === 'roar') { if (big > 1) { AU.roar(Math.min(1.6, v * 1.2)); shake(Math.min(1.2, v)); } else AU.play('growl', v, s[1], rate); }
  else if (kind === 'call') { if (d.A.diet === 'h') AU.play(R() < .5 ? 'groan' : 'moans', v * .7, s[1], rate * 1.3); else AU.play('growl', v * .8, s[1], rate); }
  else if (kind === 'hiss') AU.play('alert', v, s[1], rate * 1.2);
  else if (kind === 'step' && big > .9) { AU.thud(Math.min(1.2, v * .8), s[1]); if (s[0] > .35) shake(Math.min(.5, (s[0] - .3) * big * .5)); }
}
function updateDino(m, dt) {
  const d = DINOS[m.sp], A = d.A;
  if (!m.alive) { m.dead += dt; return; }
  if (arkDino(m, dt)) return;
  m.t -= dt; m.atkCd -= dt; m.voice -= dt; m.hunger = Math.min(1, m.hunger + dt / 300);
  if (m.atkT > 0) m.atkT -= dt;
  const night = dayK() < .35, H = dinoTargets();
  let sp = 0, tx = m.tx, tz = m.tz;
  // the nearest person it can see
  let seen = null, sd = 1e9; for (const h of H) { const dd = Math.hypot(h.x - m.x, h.z - m.z); if (dd < sd && dd < A.sight * 1.4 && dinoSees(m, h)) { seen = h; sd = dd; } }
  // sleeping animals (day species at night)
  if (night && !d.night && A.diet === 'h' && m.state === 'wander' && R() < dt * .1) { m.state = 'sleep'; m.t = rr(30, 90); }
  if (m.state === 'sleep') { if (m.t <= 0 || (seen && sd < 8)) m.state = 'wander'; m.spd = 0; return; }
  // fire keeps most of them away
  if (A.diet === 'c' && d.a !== 'swarm' && nearFire(m.x, m.z, d.a === 'apex' ? 14 : 10) && m.state !== 'flee') { m.state = 'flee'; m.fx = CFIRE.x; m.fz = CFIRE.z; m.t = 3; }
  switch (m.state) {
    case 'wander': case 'graze': {
      if (A.diet === 'h') {
        if (seen && (d.a === 'herd' || d.a === 'skittish') && sd < A.sight * .6) { m.state = 'flee'; m.fx = seen.x; m.fz = seen.z; m.t = rr(5, 9); alertHerd(m, seen.x, seen.z); break; }
        if (seen && d.a === 'tank' && sd < 14) { m.state = 'alert'; m.target = seen; m.t = 2.5; dinoVoice(m, 'call'); break; }
      } else if (seen && (A.diet === 'c')) {
        const brave = d.a === 'apex' || d.a === 'hunter' || d.a === 'raptor' || d.a === 'swarm' || d.a === 'flyer';
        if (brave && (m.hunger > .25 || d.a === 'apex' || sd < 14)) { m.target = seen; m.state = d.a === 'raptor' ? 'stalk' : A.roar && !m.roared ? 'roar' : 'chase'; m.t = A.roar ? 1.8 : rr(4, 7); if (d.a === 'raptor') packCall(m, seen); break; }
      }
      // carnivores also hunt animals
      if (A.diet === 'c' && m.hunger > .55 && d.a !== 'flyer' && R() < dt * .2) { const prey = MONS.find(o => o.alive && o.dino && o !== m && DINOS[o.sp].A.diet === 'h' && DINOS[o.sp].L < d.L * 1.3 && Math.hypot(o.x - m.x, o.z - m.z) < 60); if (prey) { m.prey = prey; m.state = 'hunt'; m.t = 25; break; } }
      if (m.t <= 0) { // pick a new spot nearby
        const a = R() * TAU, r = d.a === 'giant' ? rr(10, 30) : rr(6, 22); m.tx = m.home.x + Math.cos(a) * r + rr(-10, 10); m.tz = m.home.z + Math.sin(a) * r + rr(-10, 10); m.t = rr(6, 16); m.state = R() < .5 && A.diet === 'h' ? 'graze' : 'wander';
        if (m.voice <= 0) { m.voice = rr(8, 25); dinoVoice(m, 'call'); }
      }
      sp = m.state === 'graze' ? (Math.hypot(m.tx - m.x, m.tz - m.z) > 2 ? d.walk * .7 : 0) : d.walk; tx = m.tx; tz = m.tz;
      break;
    }
    case 'alert': { // tanks: stare, stomp, then charge if you stay close
      const t = m.target; if (!t || !t.alive || Math.hypot(t.x - m.x, t.z - m.z) > 22) { m.state = 'wander'; break; }
      m.yaw = lerpA(m.yaw, Math.atan2(-(t.x - m.x), -(t.z - m.z)), dt * 4);
      const dd = Math.hypot(t.x - m.x, t.z - m.z), calm = t === P && P.crouch && P.spd < 1.5;
      if (m.t <= 0) { if (dd < 9 && !calm) { m.state = 'chase'; m.t = 4; dinoVoice(m, 'roar'); } else if (calm || dd > 13) { m.state = 'wander'; m.t = 2; } else m.t = 1.5; }
      break;
    }
    case 'roar': { // big carnivores announce themselves
      const t = m.target; if (t) m.yaw = lerpA(m.yaw, Math.atan2(-(t.x - m.x), -(t.z - m.z)), dt * 5);
      if (!m.roared) { m.roared = 1; dinoVoice(m, 'roar'); noise(m.x, m.z, 60, m); m.atkT = 1.2; }
      if (m.t <= 0) { m.state = 'chase'; m.t = rr(14, 22); }
      break;
    }
    case 'stalk': { // raptors: come in slowly around the target, then all rush together
      const t = m.target; if (!t || !t.alive) { m.state = 'wander'; break; }
      const dd = Math.hypot(t.x - m.x, t.z - m.z), ang = Math.atan2(m.z - t.z, m.x - t.x) + (m.flank || 0) * dt * .4;
      tx = t.x + Math.cos(ang) * 13; tz = t.z + Math.sin(ang) * 13; sp = d.walk * 1.4;
      if (m.voice <= 0) { m.voice = rr(2, 4); dinoVoice(m, 'hiss'); }
      if (m.t <= 0 || dd < 9 || (seen === t && sd < 11)) { m.state = 'chase'; m.t = rr(8, 14); for (const o of MONS) if (o.pack === m.pack && o.alive && o.state === 'stalk') { o.state = 'chase'; o.t = rr(8, 14); } }
      break;
    }
    case 'chase': {
      const t = m.target; if (!t || !t.alive || (t === P && P.zone !== 'out')) { m.state = 'wander'; m.t = 2; break; }
      const dd = Math.hypot(t.x - m.x, t.z - m.z);
      if (seen === t) m.lost = 0; else m.lost = (m.lost || 0) + dt;
      if (m.lost > (d.a === 'apex' ? 9 : 6) || m.t <= -20) { m.state = 'invest'; m.tx = t.x; m.tz = t.z; m.t = 8; m.roared = 0; break; }
      tx = t.x; tz = t.z; sp = d.run * m.k * (m.hp < m.maxhp * .25 ? .7 : 1) * (inWater(m.x, m.z) ? .6 : 1);
      if (d.a === 'raptor' && dd < 9 && dd > 4 && m.atkCd <= 0 && R() < dt * 2) { m.state = 'leap'; m.lp = { t: 0, d: .5, x0: m.x, z0: m.z, x1: t.x, z1: t.z, h: 1.6, tg: t }; break; }
      if (dd < d.rad + 1.4 + (d.a === 'flyer' ? 2 : 0)) { m.state = 'attack'; m.atkT = .55; m.atkCd = rr(.9, 1.6) * (d.a === 'apex' ? 1.3 : 1); }
      if (m.voice <= 0) { m.voice = rr(3, 6); dinoVoice(m, d.a === 'raptor' ? 'hiss' : 'roar'); }
      // big ones break walls
      if ((d.a === 'apex' || d.a === 'tank') && m.stuck > .6) for (const st of [...STRUCTS]) if (Math.hypot(st.x - m.x, st.z - m.z) < d.rad + 2.5) { damageStruct(st, 400 * dt); }
      // retreat when badly hurt (not the apex)
      if (m.hp < m.maxhp * .2 && d.a !== 'apex') { m.state = 'flee'; m.fx = t.x; m.fz = t.z; m.t = 10; }
      break;
    }
    case 'attack': {
      const t = m.target; if (!t) { m.state = 'wander'; break; }
      m.yaw = lerpA(m.yaw, Math.atan2(-(t.x - m.x), -(t.z - m.z)), dt * 8);
      if (m.atkT > 0 && m.atkT - dt <= .25) { const dd = Math.hypot(t.x - m.x, t.z - m.z); if (dd < d.rad + 2) { hurtAny(t, d.dmg * m.k * (d.a === 'apex' && t === P ? 1 : 1), m); if (t === P) shake(Math.min(1.5, d.dmg / 40)); const s = spat(m.x, m.z); AU.mhit(s[0], s[1]); } }
      if (m.atkT <= 0) m.state = 'chase';
      break;
    }
    case 'leap': {
      const L = m.lp; L.t += dt; const k = Math.min(1, L.t / L.d);
      m.x = L.x0 + (L.x1 - L.x0) * k; m.z = L.z0 + (L.z1 - L.z0) * k; m.y = 4 * L.h * k * (1 - k);
      if (k >= 1) { m.y = 0; collide(m.x, m.z, .4); m.x = CX; m.z = CZ; m.state = 'chase'; m.atkCd = 1.4; if (L.tg && Math.hypot(L.tg.x - m.x, L.tg.z - m.z) < 2) { hurtAny(L.tg, d.dmg * 1.4 * m.k, m); if (L.tg === P) { shake(1); screenBlood(); } } }
      m.spd = 6; return;
    }
    case 'invest': {
      tx = m.tx; tz = m.tz; sp = d.walk * 1.3;
      if (Math.hypot(tx - m.x, tz - m.z) < 2 || m.t <= 0) { m.state = 'wander'; m.t = rr(3, 8); }
      if (m.voice <= 0) { m.voice = rr(4, 9); dinoVoice(m, 'hiss'); }
      break;
    }
    case 'hunt': { // chasing another animal
      const p = m.prey; if (!p || !p.alive) { if (p && !p.alive && Math.hypot(p.x - m.x, p.z - m.z) < 6) { m.state = 'eat'; m.t = rr(20, 40); m.food = p; } else m.state = 'wander'; break; }
      tx = p.x; tz = p.z; sp = d.run * .9;
      if (p.state !== 'flee') { p.state = 'flee'; p.fx = m.x; p.fz = m.z; p.t = 8; }
      if (Math.hypot(p.x - m.x, p.z - m.z) < d.rad + DINOS[p.sp].rad + .8 && m.atkCd <= 0) { m.atkT = .55; m.atkCd = 1.2; p.hp -= d.dmg * 2.2; const s = spat(p.x, p.z); AU.splat(s[0], s[1]); blood(p.x, DINOS[p.sp].eye * .6, p.z, 10); if (p.hp <= 0) { killMon(p); dinoVoice(m, 'roar'); } }
      if (m.t <= 0) m.state = 'wander';
      break;
    }
    case 'eat': { m.spd = 0; m.hunger = Math.max(0, m.hunger - dt / 20); if (R() < dt * .5) { const s = spat(m.x, m.z); AU.splat(s[0] * .6, s[1]); } if (m.t <= 0 || (seen && sd < 9)) { m.state = seen && sd < 9 ? 'chase' : 'wander'; m.target = seen; } return; }
    case 'flee': {
      const ax = m.x - (m.fx != null ? m.fx : m.x), az = m.z - (m.fz != null ? m.fz : m.z), al = Math.hypot(ax, az) || 1;
      tx = m.x + ax / al * 20; tz = m.z + az / al * 20; sp = d.run * .95; if (m.t <= 0) { m.state = 'wander'; m.t = 2; }
      break;
    }
  }
  if (d.A.fly) { // flyers circle high and dive
    const tgt = m.state === 'chase' || m.state === 'attack' ? 1.5 : 18 + Math.sin(m.ph + T * .3) * 6; m.y += (tgt - (m.y || 0)) * Math.min(1, dt * (m.state === 'chase' ? 1.4 : .5));
    if (m.state === 'wander') { const a = T * .25 + m.ph; tx = m.home.x + Math.cos(a) * 40; tz = m.home.z + Math.sin(a) * 40; sp = d.run * .6; }
    if (sp > 0) { const dx = tx - m.x, dz = tz - m.z, dl = Math.hypot(dx, dz) || 1; m.x += dx / dl * Math.min(dl, sp * dt); m.z += dz / dl * Math.min(dl, sp * dt); m.yaw = lerpA(m.yaw, Math.atan2(-dx, -dz), dt * 3); }
    m.spd = sp; return;
  }
  if (m.state === 'attack' || m.state === 'alert' || m.state === 'roar') { m.spd = 0; return; }
  if (sp > 0) { moveEnt(m, tx, tz, sp, dt, Math.min(.6, d.rad * .35)); if (m.stuck > 2.5 && m.state !== 'chase') { m.t = 0; m.stuck = 0; } }
  m.spd = sp;
  // footsteps of the big ones
  m.stepT = (m.stepT || 0) - dt * sp / Math.max(1, d.L * .2); if (m.stepT <= 0 && sp > .3) { m.stepT = 1; dinoVoice(m, 'step'); }
}
function alertHerd(m, x, z) { for (const o of MONS) if (o.alive && o.dino && o.sp === m.sp && o !== m && Math.hypot(o.x - m.x, o.z - m.z) < 40) { o.state = 'flee'; o.fx = x; o.fz = z; o.t = rr(5, 9); } if (m.sp === DKEY.para.i) dinoVoice(m, 'call'); }
function packCall(m, t) { let i = 0; for (const o of MONS) if (o.alive && o.pack && o.pack === m.pack) { o.target = t; o.state = 'stalk'; o.flank = (i++ % 2 ? 1 : -1) * rr(.5, 1.5); o.t = rr(4, 8); } }

/* ---------- who lives where, and when ---------- */
function dinoDirector(dt) {
  if (isClient() || S.phase !== 'day') return;
  S.dspawnT = (S.dspawnT || 0) - dt; if (S.dspawnT > 0) return; S.dspawnT = 2;
  const H = dinoTargets(); if (!H.length) return;
  // forget far away ones
  for (let i = MONS.length - 1; i >= 0; i--) { const m = MONS[i]; if (!m.dino) continue; const near = H.some(h => Math.hypot(h.x - m.x, h.z - m.z) < (m.alive ? 230 : 140)); if (!near && !m.boss && !m.tamed && !m.ko && !(m.alive && m.state === 'chase')) MONS.splice(i, 1); }
  const night = dayK() < .35, alive = MONS.filter(m => m.alive && m.dino && !m.tamed), cap = Q().lite ? 9 : night ? 15 : 18;
  if (alive.length >= cap) return;
  const h = pick(H), a = R() * TAU, r = rr(75, 125), x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r;
  if (!inJungle(x, z) || Math.abs(x - JX) > JH - 15 || Math.abs(z - JZ) > JH - 15 || Math.hypot(x - CAMP.x, z - CAMP.z) < 40) return;
  // which species: herbivores most of the time, predators more at night and later on
  const day = S.day, pool = DINOS.filter(d => {
    if (d.a === 'apex') return day >= 3 && !alive.some(m => DINOS[m.sp].a === 'apex') && R() < (night ? .3 : .15) + day * .002;
    if (d.night) return night; if (d.a === 'flyer') return !night && R() < .5;
    if (d.a === 'raptor') return day >= 2 && R() < (night ? .7 : .35);
    if (d.a === 'hunter') return day >= 2 && R() < (night ? .45 : .3);
    if (d.a === 'giant') return Math.abs(z - riverZ(x)) < 80 || R() < .3;
    return true; });
  if (!pool.length) return;
  const d = pick(pool), [n0, n1] = d.A.pack, n = Math.max(1, Math.round(rr(n0, n1 + .99) * (d.L > 15 ? .6 : 1)));
  const pack = d.a === 'raptor' || d.a === 'swarm' ? ++MID : 0;
  for (let i = 0; i < n && alive.length + i < cap + 3; i++) spawnDino(d.i, x + rr(-6, 6) * Math.max(1, d.L / 6), z + rr(-6, 6) * Math.max(1, d.L / 6), { pack, home: { x, z } });
}

/* ---------- survival: food, water, fire, trees, stone, butchering ---------- */
const DCRAFT = [
  { g: 'Ateş ve yemek', ic: 'campfire', l: [
    { id: 'cook', n: 'Et pişir', ic: 'meat', c: { meat: 2, wood: 1 }, d: '+2 yiyecek (çiğ et hastalık yapar)', f: i => i.food += 2 },
    { id: 'boil', n: 'Su kaynat', ic: 'droplet', c: { dirty: 2, wood: 1 }, d: '+2 temiz su', f: i => i.water += 2 },
    { id: 'jerky', n: 'Kurutulmuş et', ic: 'flame', c: { meat: 4, wood: 2, cloth: 1 }, d: '+5 yiyecek', f: i => i.food += 5 },
    { id: 'fire', n: 'Taşınabilir ateş', ic: 'campfire', c: { wood: 4, metal: 2 }, d: 'Envanterden yak. Yırtıcıların çoğu ateşe yaklaşmaz', f: i => i.fires = (i.fires || 0) + 1 },
    { id: 'torch', n: 'Meşale ×2', ic: 'flame', c: { wood: 1, cloth: 2 }, d: 'X: at. Işık verir, yırtıcıları ürkütür', f: i => i.flares += 2 }] },
  { g: 'Aletler ve silahlar', ic: 'sword', l: [
    { id: 'saxe', n: 'Taş balta', ic: 'axe', c: { wood: 2, metal: 2, cloth: 1 }, d: 'Ağaç keser, sessiz yakın dövüş', f: i => i.w.axe = 1, ok: i => !i.w.axe },
    { id: 'spear', n: 'Taş mızrak', ic: 'sword', c: { wood: 2, metal: 1, cloth: 1 }, d: 'Uzun menzilli yakın dövüş', f: i => i.w.spear = 1, ok: i => !i.w.spear },
    { id: 'bow', n: 'Yay', ic: 'target', c: { wood: 3, cloth: 3 }, d: 'Sessiz uzak menzil. Ok gerekir', f: i => { i.w.bow = 1; i.mag.bow = 0; }, ok: i => !i.w.bow },
    { id: 'arrows', n: 'Ok ×6', ic: 'target', c: { wood: 1, metal: 1, cloth: 1 }, d: 'Taş uçlu', f: i => i.ammo.a += 6 },
    { id: 'axe2', n: 'Kemik balta (yükseltme)', ic: 'axe', c: { bone: 3, hide: 1, wood: 1 }, d: 'Balta hasarı +%50, ağaçlar daha hızlı', f: () => { dflag('t_axe', 1); dinoWeapons(); }, ok: i => i.w.axe && !S.flags.t_axe },
    { id: 'spear2', n: 'Kemik mızrak (yükseltme)', ic: 'sword', c: { bone: 3, hide: 1 }, d: 'Mızrak hasarı +%60', f: () => { dflag('t_spear', 1); dinoWeapons(); }, ok: i => i.w.spear && !S.flags.t_spear },
    { id: 'bow2', n: 'Kompozit yay (yükseltme)', ic: 'target', c: { bone: 4, hide: 2, wood: 2 }, d: 'Ok hasarı +%50, daha hızlı germe', f: () => { dflag('t_bow', 1); dinoWeapons(); }, ok: i => i.w.bow && !S.flags.t_bow }] },
  { g: 'Koruma ve tıp', ic: 'shield', l: [
    { id: 'armor1', n: 'Deri zırh', ic: 'shield', c: { hide: 4, cloth: 2 }, d: 'Alınan hasar -%25', f: () => dflag('armor', 1), ok: () => !S.flags.armor },
    { id: 'armor2', n: 'Kemik plakalı zırh', ic: 'shield', c: { hide: 3, bone: 6, cloth: 2 }, d: 'Alınan hasar -%45', f: () => dflag('armor', 2), ok: () => S.flags.armor === 1 },
    { id: 'band', n: 'Bitkisel sargı', ic: 'first-aid-kit', c: { cloth: 3, hide: 1 }, d: '+1 ilk yardım', f: i => i.med += 1 }] }];
function dinoWeapons() { // tool tiers
  WEAP.axe.dmg = S.flags.t_axe ? 70 : 46; WEAP.axe.name = S.flags.t_axe ? 'Kemik balta' : 'Taş balta';
  WEAP.spear.dmg = S.flags.t_spear ? 88 : 55; WEAP.spear.name = S.flags.t_spear ? 'Kemik mızrak' : 'Taş mızrak';
  WEAP.bow.dmg = S.flags.t_bow ? 75 : 50; WEAP.bow.rate = S.flags.t_bow ? .8 : 1.05; WEAP.bow.name = S.flags.t_bow ? 'Kompozit yay' : 'Yay';
}
function zombieWeapons() { WEAP.axe.dmg = 48; WEAP.axe.name = 'Balta'; }
// butchering a carcass
function harvest(m) {
  const d = DINOS[m.sp], L = d.L, i = S.inv; m.cut = (m.cut || 0) + 1; arkXP(6);
  const meat = Math.max(1, Math.round(L * .9)), hide = Math.max(1, Math.round(L * .35)), bone = Math.max(1, Math.round(L * .4));
  const k = m.cut === 1 ? 1 : .5; i.meat += Math.round(meat * k); i.hide = (i.hide || 0) + Math.round(hide * k); i.bone = (i.bone || 0) + Math.round(bone * k);
  blood(m.x, .4, m.z, 14); AU.splat(1, 0); noise(m.x, m.z, 10, P);
  toast(`${d.n}: +${Math.round(meat * k)} et, +${Math.round(hide * k)} deri, +${Math.round(bone * k)} kemik`, 3);
  if (m.cut >= 2) m.gone = 1; NET.dirty = true;
  if (!S.flags['dex_' + d.k]) dexAdd(d);
}
const DINT = { id: 'dint', hold: 0, label: () => DINT.l, fn: () => DINT.f && DINT.f() };
function dinoInteract(f, bd) {
  if (!isDino() || P.zone !== 'out') return null;
  let best = null, label = '', fn = null;
  var tryIt = (x, z, r, l, h, fnc) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); if (d > r) return; const dot = d > .01 ? (dx * f[0] + dz * f[1]) / d : 1; if (dot < .2 && d > 1.2) return; const sc = d * (1.7 - dot); if (sc < bd) { bd = sc; best = 1; label = l; fn = fnc; DINT.hold = h; } };
  arkInteract(tryIt, f);
  if (P.ride) { if (!best) return null; DINT.l = label; DINT.f = fn; DINT.id = 'dint:' + label; return { it: DINT, sc: bd }; }
  for (const m of MONS) if (m.dino && !m.alive && !m.gone && Math.hypot(m.x - P.x, m.z - P.z) < DINOS[m.sp].rad + 3) tryIt(m.x, m.z, DINOS[m.sp].rad + 3, 'Kes: ' + DINOS[m.sp].n + ' (et, deri, kemik)', 2.2, () => harvest(m));
  if (inWater(P.x + f[0] * 1.5, P.z + f[1] * 1.5) || inWater(P.x, P.z)) tryIt(P.x + f[0], P.z + f[1], 3, 'Su doldur (+2 kirli su)', .8, () => { S.inv.dirty += 2; AU.noise(.6, .4, 0, 800, 300, 1, 'lowpass', .05, .3); noise(P.x, P.z, 6, P); toast('+2 kirli su · kaynatmadan içme', 2); });
  for (const b of JBUSH) if (Math.abs(b.x - P.x) < 3 && Math.abs(b.z - P.z) < 3) { if (b.berry && !S.taken[b.id]) tryIt(b.x, b.z, b.r + 1.4, 'Meyve topla', .8, () => { S.taken[b.id] = 1; S.inv.food += 1; S.inv.cloth += 1; S.inv.berry = (S.inv.berry || 0) + 3; const sd = R() < .35; if (sd) S.inv.seed = (S.inv.seed || 0) + 1; NET.dirty = true; arkXP(2); toast('+1 yiyecek, +3 meyve, +1 lif' + (sd ? ', +1 tohum' : ''), 2); }); else if (!S.taken[b.id]) tryIt(b.x, b.z, b.r + 1.2, 'Lif topla (sarmaşık)', 1.2, () => { S.taken[b.id] = 1; S.inv.cloth += 2; NET.dirty = true; noise(P.x, P.z, 4, P); toast('+2 lif', 1.5); }); }
  for (const r of JROCKS) if (r.s < 1.1 && Math.abs(r.x - P.x) < 3 && Math.abs(r.z - P.z) < 3 && (S.taken[r.id] || 0) < 3) tryIt(r.x, r.z, r.s + 1.4, 'Taş topla', .7, () => { S.taken[r.id] = (S.taken[r.id] || 0) + 1; S.inv.metal += 2; NET.dirty = true; AU.click(); toast('+2 taş', 1.5); });
  for (const n of JNOTES) if (!S.taken[n.id] && Math.abs(n.x - P.x) < 3 && Math.abs(n.z - P.z) < 3) tryIt(n.x, n.z, 2.2, 'Notu oku', .3, () => readDinoNote(n));
  for (const c of (S.dcaps || [])) if (!c.open) tryIt(c.x, c.z, 2.6, 'Zaman kapsülünü aç', 1, () => openCapsule(c));
  for (const ne of JNESTS) if (ne.eggs.some(e => e.visible) && Math.abs(ne.x - P.x) < 5 && Math.abs(ne.z - P.z) < 5) tryIt(ne.x, ne.z, 3.5, 'Yumurta al (+2 yiyecek) · anne yakındaysa…', 1.5, () => takeEgg(ne));
  tryIt(TENT.x, TENT.z, 3.4, 'Uyu (günü bitir)', .5, () => dinoSleepAsk());
  tryIt(CFIRE.x, CFIRE.z, 2.4, CFIRE.lit ? 'Ateşe odun at (1 odun)' : 'Kamp ateşini yak (2 odun)', .6, () => { const n = CFIRE.lit ? 1 : 2; if (S.inv.wood < n) { toast('Odun lazım: ağaç kes ya da yerden topla', 2); return; } S.inv.wood -= n; CFIRE.lit = Math.min(240, (CFIRE.lit || 0) + (n === 2 ? 120 : 60)); NET.dirty = true; AU.noise(.8, .5, 0, 3000, 900, 1, 'bandpass', .05, .5); toast('Ateş yanıyor. Yırtıcılar yaklaşmaz.', 2); });
  tryIt(PORTAL.x, PORTAL.z, 4.5, PORTAL.on ? 'PORTALA GİR' : 'Portal (durum)', PORTAL.on ? .3 : .2, () => PORTAL.on ? enterPortal() : portalPanel());
  // a tree to cut
  if (!best || bd > 1.5) for (const t of JTREES) if (!S.cut[t.id] && t.kind !== 'giant' && Math.abs(t.x - P.x) < 2.6 && Math.abs(t.z - P.z) < 2.6) { tryIt(t.x, t.z, 2.4, S.inv.w.axe ? 'Ağacı kes (baltayla vur)' : 'Ağaç (balta lazım: Üretim → Taş balta)', 0, () => { if (S.inv.w.axe) { selectWeapon('axe'); } }); break; }
  if (!best) return null;
  DINT.l = label; DINT.f = fn; DINT.id = 'dint:' + label; return { it: DINT, sc: bd };
}
function takeEgg(ne) {
  const e = ne.eggs.find(e => e.visible); if (!e) return; e.visible = false; S.inv.food += 2; S.taken[ne.id + ':' + ne.eggs.indexOf(e)] = 1; NET.dirty = true; toast('+2 yiyecek (yumurta)', 2);
  // the parents come
  if (!isClient()) { const d = DINOS[ne.sp]; let par = MONS.find(m => m.alive && m.sp === ne.sp && Math.hypot(m.x - ne.x, m.z - ne.z) < 70); if (!par) { const a = R() * TAU; par = spawnDino(ne.sp, ne.x + Math.cos(a) * 40, ne.z + Math.sin(a) * 40); } if (par) { par.target = P; par.state = DINOS[ne.sp].A.diet === 'c' ? 'roar' : 'chase'; par.t = 1.5; dinoVoice(par, 'roar'); } }
  setTimeout(() => toast('Bir şey seni duydu. KOŞ.', 2.5), 600);
}

/* ---------- the day ---------- */
function dinoSleepAsk() {
  if (S.clock < 18 && S.day < 100) { panel(`<h2>Uyu</h2><p>Daha akşam olmadı (saat ${Math.floor(S.clock)}:00). Şimdi uyursan günün geri kalanı boşa gider.</p><div class="row"><button data-a="dsleep">Yine de uyu</button><button class="ghost" data-a="close">Vazgeç</button></div>`); return; }
  dinoSleep();
}
function dinoSleep() {
  closePanel(); if (isClient()) { hostDo('dsleep'); return; }
  const n = 1 + aliveAllies().length + RP.size, i = S.inv;
  const ate = Math.min(n, i.food), drank = Math.min(n, i.water); i.food -= ate; i.water -= drank;
  let msg = `${n} kişi: ${ate} yiyecek, ${drank} su tüketildi.`;
  if (ate < n || drank < n) { P.hp -= 25 * ((n - ate) + (n - drank)) / n; msg += ' Aç ve susuz uyudunuz: güçsüzsünüz.'; for (const a of ALLY) if (a.alive) a.hp -= 15; }
  // a cold camp at night invites visitors
  const fire = CFIRE.lit > 0 || CAMPF.length, walls = STRUCTS.filter(s => Math.hypot(s.x - CAMP.x, s.z - CAMP.z) < 30).length;
  S.dnightRaid = !fire && walls < 4 && S.day > 2 && R() < .55;
  $('fade').style.transition = 'opacity 1s'; $('fade').style.opacity = 1;
  setTimeout(() => { if (P.hp <= 0) { ending('d_starve'); return; } S.day++; dinoMorning(msg); $('fade').style.opacity = 0; }, 1300);
}
function dinoMorning(msg) {
  S.phase = 'day'; S.clock = 7; P.st = 100; P.hp = Math.min(100, P.hp + 20); CFIRE.lit = 0;
  for (const m of MONS) if (m.dino && !m.alive) m.gone = 1;
  MONS = MONS.filter(m => m.alive && (m.tamed || Math.hypot(m.x - CAMP.x, m.z - CAMP.z) > 60));
  if (!isClient()) { arkMorning(); checkpoint(); }
  if (isMP()) hev('dday', { day: S.day }); NET.dirty = true;
  locBig('GÜN ' + S.day + ' / 100');
  if (msg) setTimeout(() => toast(msg, 5), 1500);
  setTimeout(() => scientistMsg(S.day), 4200);
  if (S.day % 3 === 0 || S.day === 2) dropCapsule();
  if (S.dnightRaid) { S.dnightRaid = 0; setTimeout(() => { if (isClient()) return; const sp = S.day < 8 ? DKEY.compy.i : DKEY.deino.i, pk = ++MID; for (let i = 0; i < (S.day < 8 ? 7 : 4); i++) { const a = R() * TAU; const m = spawnDino(sp, CAMP.x + Math.cos(a) * 30, CAMP.z + Math.sin(a) * 30, { pack: pk }); if (m) { m.target = P; m.state = 'chase'; m.t = 12; } } btoast('Gece kampta ateş yoktu. Bir şeyler kokunuzu aldı. GELİYORLAR!', 5); }, 5000); }
  if (S.day >= 100) portalOpen();
}
function dinoTick(dt) {
  if (!isDino()) return;
  if (!DINO.world) { if (!DINO.loading) ensureDino(); return; }
  jChunkVis();
  // portal swirl, camp fire light
  if (PORTAL.disc) { PORTAL.disc.material.uniforms.uT.value = T; PORTAL.disc.material.uniforms.uOn.value += ((PORTAL.on ? 1 : 0) - PORTAL.disc.material.uniforms.uOn.value) * Math.min(1, dt * 2); PORTAL.disc.visible = PORTAL.disc.material.uniforms.uOn.value > .02; PORTAL.light.on = PORTAL.disc.visible; }
  if (CFIRE.lit > 0) { CFIRE.lit -= dt * (S.phase === 'day' ? 1 : 0) / 45 * 60; CFIRE.L.on = true; if (P.zone === 'out' && Math.hypot(P.x - CFIRE.x, P.z - CFIRE.z) < 40 && R() < .5) part(CFIRE.x + rr(-.2, .2), .3, CFIRE.z + rr(-.2, .2), rr(-.2, .2), rr(.8, 1.6), rr(-.2, .2), .6, [1, .45, .15], 6, -1, true); } else CFIRE.L.on = false;
  // water slows you and splashes
  if (P.zone === 'out' && inWater(P.x, P.z)) { P.vx *= .93; P.vz *= .93; if (P.spd > 1.5 && R() < dt * 6) { part(P.x, .1, P.z, rr(-.5, .5), rr(1, 2), rr(-.5, .5), .4, [.6, .7, .7], 3, 9.8); if (R() < .3) noise(P.x, P.z, 8, P); } }
  // cut trees disappear for everyone
  const nc = Object.keys(S.cut).length; if (nc !== DINO.nCut) { DINO.nCut = nc; for (const t of JTREES) if (S.cut[t.id] && !t.hidden) { hideJTree(t); if (t.col) t.col.dead = true; } }
  // jungle sounds: birds by day, insects and far roars at night
  DINO.amb = (DINO.amb || 0) - dt; if (DINO.amb <= 0 && P.zone === 'out') { DINO.amb = rr(4, 11); const night = dayK() < .35, pan = rr(-1, 1);
    if (night) { if (R() < .35) AU.play(R() < .5 ? 'growl' : 'groan', rr(.08, .22), pan, rr(.35, .6)); else AU.noise(rr(1, 2.5), .05, pan, 4200, 3600, 8, 'bandpass', .3, .5); }
    else AU.play('alert', rr(.05, .14), pan, rr(2.2, 3.2)); }
  if (DINO.lava) DINO.lava.material.color.setRGB(1, .3 + Math.sin(T * 2) * .05, .08);
  // first big meat-eater you meet gets its own scene
  if (!isClient() && !CS.on && !S.flags.d_apex && S.phase === 'day') { const ap = MONS.find(m => m.alive && m.dino && DINOS[m.sp].a === 'apex' && dinoTargets().some(h => Math.hypot(h.x - m.x, h.z - m.z) < 60)); if (ap) { S.flags.d_apex = 1; cineStart('d_apex', { id: ap.id, x: r2(ap.x), z: r2(ap.z), sp: ap.sp }); } }
  // field guide: a species you see for the first time
  DINO.dexT = (DINO.dexT || 0) - dt; if (DINO.dexT <= 0) { DINO.dexT = .7; for (const m of MONS) if (m.dino && m.alive && !S.flags['dex_' + DINOS[m.sp].k] && Math.hypot(m.x - P.x, m.z - P.z) < 35) { const d = DINOS[m.sp], dx = m.x - P.x, dz = m.z - P.z, f = fwd(P.yaw), dl = Math.hypot(dx, dz); if ((dx * f[0] + dz * f[1]) / dl > .75) { dexAdd(d); break; } } }
}
function dexAdd(d) {
  S.flags['dex_' + d.k] = 1; const n = DINOS.filter(x => S.flags['dex_' + x.k]).length;
  toast(`Saha defteri (${n}/${DINOS.length}): ${d.n} · ${d.A.diet === 'c' ? 'ETÇİL' : 'otçul'} · ${d.L} m`, 4);
  setTimeout(() => toast(d.fact, 7), 900);
}
function dexPanel() {
  const L = DINOS.map(d => S.flags['dex_' + d.k] ? `<div class="ic"><b>${ic(d.A.diet === 'c' ? 'skull' : 'trees')}${d.n}</b><span>${d.L} m · ${d.A.diet === 'c' ? 'etçil' : 'otçul'} · ${d.period}</span><span class="dim">${d.fact}</span></div>` : `<div class="ic off"><b>${ic('bone')}???</b><span>Henüz görmedin</span></div>`).join('');
  panel(`<h2>Saha defteri · ${DINOS.filter(x => S.flags['dex_' + x.k]).length}/${DINOS.length}</h2><div class="igrid">${L}</div><div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}
