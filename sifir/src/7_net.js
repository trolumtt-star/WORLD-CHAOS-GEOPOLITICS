/* ================= MULTIPLAYER (Socket.io "/sn") ================= */
// Kurucu (host) dünyayı simüle eder; diğerleri kendi karakterini oynatır, gerisini kurucudan alır.
const NET = { on: false, host: true, pid: null, code: null, sock: null, slot: 0, ai: 1, lobby: null, sendT: 0, slowT: 0, dirty: true, base: null, known: null, stid: 0, ckSent: '', status: '' };
const RP = new Map(); // uzaktaki insan oyuncular
let MID = 0;
const isClient = () => NET.on && !NET.host;
const isMP = () => NET.on;
try { NET.pid = localStorage.getItem('sn_pid'); } catch (e) { }
if (!NET.pid) { NET.pid = 'p' + Math.random().toString(36).slice(2, 10); try { localStorage.setItem('sn_pid', NET.pid); } catch (e) { } }
let MYNAME = ''; try { MYNAME = localStorage.getItem('sn_name') || ''; } catch (e) { }
const r2 = v => Math.round(v * 100) / 100;

function serverUrl() {
  if (window.SN_SERVER) return window.SN_SERVER;
  const h = location.hostname;
  if (/^https?:/.test(location.protocol) && (/onrender\.com$/.test(h) || location.port === '3000')) return location.origin;
  return 'https://world-chaos-geopolitics.onrender.com';
}
function loadIO(url) {
  return new Promise((res, rej) => {
    if (window.__SN_FAKE_IO) return res(window.__SN_FAKE_IO);
    if (window.io) return res(window.io);
    const s = document.createElement('script'); s.src = url + '/vendor/socket.io.min.js';
    s.onload = () => window.io ? res(window.io) : rej(new Error('yok')); s.onerror = () => rej(new Error('Sunucuya ulaşılamadı'));
    document.head.appendChild(s);
  });
}
async function netConnect() {
  if (NET.sock) return NET.sock;
  const url = serverUrl();
  NET.status = 'Sunucuya bağlanılıyor... (sunucu uyuyorsa 1 dakika sürebilir)'; mpPanel();
  const ioF = await loadIO(url);
  const s = ioF(url + '/sn', { transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 800 });
  NET.sock = s;
  s.on('connect', () => { NET.status = ''; if (NET.code) s.emit('join', { code: NET.code, pid: NET.pid, name: MYNAME }, r => { if (!r.ok) netLost(r.err); }); });
  s.on('disconnect', () => { if (NET.on) toast('Bağlantı koptu, yeniden bağlanılıyor...', 3); });
  s.on('lobby', d => { NET.lobby = d; NET.ai = d.ai; for (const p of d.players) if (p.pid === NET.pid) { NET.host = p.host; NET.slot = p.slot; } if (S.ui === 'panel' && $('panel').querySelector('.mp')) mpPanel(); });
  s.on('start', d => onStart(d));
  s.on('h', m => onHostMsg(m));
  s.on('c', ({ pid, m }) => onClientMsg(pid, m));
  s.on('r', ({ pid, m }) => onRelay(pid, m));
  s.on('voice', ({ pid, a, r }) => onVoice(pid, a, r));
  s.on('rtc', ({ from, d }) => RTC.onSig(from, d));
  s.on('chat', m => chatAdd(m));
  s.on('pjoin', d => { RP.set(d.pid, mkRP(d)); btoast(d.name + ' oyuna katıldı', 3); netSendFull(d.pid); });
  s.on('pleave', d => { const p = RP.get(d.pid); RP.delete(d.pid); if (p) btoast(p.name + ' oyundan ayrıldı', 3); });
  s.on('handover', () => { if (NET.host && S.phase !== 'menu') NET.sock.emit('handed', snapshot()); });
  s.on('unhost', () => { NET.host = false; toast('Odanın kurucusu geri döndü, oyunu o yönetiyor.', 5); });
  s.on('host', d => { NET.host = true; toast(d.owner ? 'Kurucu olarak geri döndün. Oyunu sen yönetiyorsun.' : 'Kurucu ayrıldı. Oyunu sen devraldın!', 5); if (d.ck) { loadSnap(d.ck); } else if (d.started && S.phase !== 'menu') { startDay(false); } });
  return new Promise((res, rej) => { if (s.connected) return res(s); s.once('connect', () => res(s)); s.once('connect_error', e => { NET.status = 'Bağlanamadı: ' + (e && e.message || 'sunucu kapalı'); mpPanel(); }); });
}
function netLost(err) { toast(err || 'Odadan düşüldü', 4); NET.code = null; NET.on = false; mpPanel(); }
function mkRP(p) { return { pid: p.pid, name: p.name || 'Oyuncu', slot: p.slot || 0, x: 0, z: 0, tx: 0, tz: 0, yaw: 0, tyaw: 0, pitch: 0, zone: 'house', cr: 0, w: 'fist', fl: 0, hp: 100, alive: true, isRemote: true, lastNoiseT: -9, spd: 0, ph: 0, car: -1, talkT: -9, shotT: -9 }; }
const humansOut = () => { const L = []; if (P.zone === 'out' && P.alive && !P.zmb) L.push(P); for (const r of RP.values()) if (r.zone === 'out' && r.alive && !r.zmb) L.push(r); return L; };
function nearestHumanDist(x, z) { let d = 1e9; for (const h of humansOut()) d = Math.min(d, Math.hypot(h.x - x, h.z - z)); return d; }
const humansAlive = () => (P.alive && !P.zmb ? 1 : 0) + [...RP.values()].filter(r => r.alive && !r.zmb).length;

/* ---------- broadcast helpers ---------- */
function hsend(m, vol) { if (NET.on && NET.host && NET.sock) NET.sock.emit(vol ? 'hv' : 'h', m); }
function csend(m, vol) { if (NET.on && !NET.host && NET.sock) NET.sock.emit(vol ? 'cv' : 'c', m); }
function relay(m) { if (NET.on && NET.sock) NET.sock.emit('r', m); }
function bsay(who, txt, d, cls) { say(who, txt, d, cls); hsend({ t: 'e', k: 'say', who, txt, d, cls }); }
function btoast(t, d) { toast(t, d); hsend({ t: 'e', k: 'toast', txt: t, d }); }
function blocBig(t) { locBig(t); hsend({ t: 'e', k: 'loc', txt: t }); }
function hev(k, o) { hsend(Object.assign({ t: 'e', k }, o || {})); }

/* ---------- inventory / world diffs (client -> host) ---------- */
const NUMK = ['food', 'water', 'med', 'filters', 'batt', 'wood', 'metal', 'cash', 'cloth', 'chem', 'meat', 'dirty', 'flares', 'hide', 'bone', 'berry', 'narko', 'seed', 'saddle', 'fires'], FLAGK = ['mask', 'radio', 'flash', 'cards', 'walkie', 'nvg'], AMK = ['p', 's', 'r', 'a', 't', 'b'];
function invSnap(i) { return { n: NUMK.map(k => i[k] || 0), a: AMK.map(k => i.ammo[k] || 0), f: FLAGK.map(k => i[k]), w: Object.assign({}, i.w), notes: i.notes.slice() }; }
function resetBase() { NET.base = invSnap(S.inv); NET.known = { taken: Object.assign({}, S.taken), looted: Object.assign({}, S.looted), cut: Object.assign({}, S.cut), scrap: Object.assign({}, S.scrap) }; }
function clientDiff() {
  if (!NET.base) resetBase();
  const c = invSnap(S.inv), b = NET.base, d = {}; let any = false;
  NUMK.forEach((k, j) => { const v = c.n[j] - b.n[j]; if (v) { d[k] = v; any = true; } });
  AMK.forEach((k, j) => { const v = c.a[j] - b.a[j]; if (v) { (d.ammo = d.ammo || {})[k] = v; any = true; } });
  FLAGK.forEach((k, j) => { if (c.f[j] && !b.f[j]) { (d.set = d.set || {})[k] = 1; any = true; } });
  for (const w in c.w) if (c.w[w] && !b.w[w]) { (d.w = d.w || {})[w] = 1; any = true; }
  for (const n of c.notes) if (!b.notes.includes(n)) { (d.notes = d.notes || []).push(n); any = true; }
  for (const key of ['taken', 'looted', 'cut']) for (const k in S[key]) if (!NET.known[key][k]) { (d[key] = d[key] || []).push(k); NET.known[key][k] = 1; any = true; }
  for (const k in S.scrap) if (S.scrap[k] !== NET.known.scrap[k]) { (d.scrap = d.scrap || {})[k] = S.scrap[k]; NET.known.scrap[k] = S.scrap[k]; any = true; }
  NET.base = c;
  return any ? d : null;
}
function applyDiff(d) {
  const i = S.inv;
  for (const k of NUMK) if (d[k]) i[k] = Math.max(0, (i[k] || 0) + d[k]);
  if (d.ammo) for (const k of AMK) if (d.ammo[k]) i.ammo[k] = Math.max(0, (i.ammo[k] || 0) + d.ammo[k]);
  if (d.set) for (const k in d.set) if (FLAGK.includes(k)) i[k] = 1;
  if (d.w) for (const k in d.w) if (k in i.w) i.w[k] = 1;
  if (d.notes) for (const n of d.notes) if (!i.notes.includes(n) && n >= 1 && n <= 3) i.notes.push(n);
  for (const key of ['taken', 'looted', 'cut']) if (d[key]) for (const k of d[key]) { S[key][k] = 1; if (key === 'cut') { const t = TREES.find(t => t.id === k); if (t && t.col) t.col.dead = true; } }
  if (d.scrap) for (const k in d.scrap) S.scrap[k] = Math.min(S.scrap[k] == null ? 99 : S.scrap[k], +d.scrap[k]);
  NET.dirty = true;
}

/* ---------- host: snapshots ---------- */
const MTYPES = ['stalker', 'crawler', 'screamer', 'boss', 'brute', 'helper', 'butcher', 'jumper', 'dino'], MSTATES = ['idle', 'invest', 'sniff', 'chase', 'attack', 'slam', 'flee', 'leap', 'wander', 'graze', 'alert', 'roar', 'stalk', 'hunt', 'eat', 'sleep'];
function myState() { const c = P.car; return [NET.pid, r2(c ? c.x : P.x), r2(c ? c.z : P.z), r2(c ? c.yaw + P.lookYaw : P.yaw), r2(P.pitch), P.zone, P.crouch ? 1 : 0, P.w, P.flOn ? 1 : 0, P.alive ? (P.zmb ? 3 : P.down ? 2 : 1) : 0, Math.round(P.hp), c ? CARS.indexOf(c) : -1, MIC.talk ? 1 : 0, P.hidden ? 1 : 0, P.zmb === 2 ? 1 : 0]; }
function hostSnap() {
  const pl = [myState()];
  for (const r of RP.values()) pl.push([r.pid, r2(r.x), r2(r.z), r2(r.yaw), r2(r.pitch), r.zone, r.cr, r.w, r.fl, r.alive ? (r.zmb ? 3 : r.down ? 2 : 1) : 0, r.hp, r.car, r.talk ? 1 : 0, r.hd ? 1 : 0, r.trz ? 1 : 0]);
  return {
    t: 's', ph: S.phase, cnt: S.count != null ? r2(S.count) : null, day: S.day, clk: r2(S.clock), sg: S.siege ? r2(S.siege.t) : null, pl,
    m: MONS.map(m => [m.id, MTYPES.indexOf(m.type), r2(m.x), r2(m.z), r2(m.yaw), MSTATES.indexOf(m.state), m.alive ? 1 : 0, r2(m.spd), m.stun > 0 ? 1 : 0, m.sacs ? m.sacs.map(v => Math.max(0, Math.round(v))) : 0, r2(m.atkT || 0), r2(m.y || 0), m.dino ? m.sp : -1, ...(m.dino && (m.tamed || m.ko || m.alpha || m.bola > 0) ? [(m.tamed ? 1 : 0) | (m.ko ? 2 : 0) | (m.alpha ? 4 : 0) | (m.saddle ? 8 : 0), m.rider || 0, m.name || 0, r2(m.g || 1), Math.round(m.tame || 0), m.ko ? Math.round(m.torp / m.maxTorp * 100) : 0, Math.max(0, ORDS.indexOf(m.ord)), m.sex || 0, m.lvl || 0, Math.round(m.hp / m.maxhp * 100)] : [])]),
    a: ALLY.map((a, i) => [i, a.sold ? -1 : RIG.friends.indexOf(a.rig), r2(a.x), r2(a.z), r2(a.yaw), a.alive ? 1 : 0, Math.round(a.hp), a.zone, r2(a.spd || 0), a.shots || 0, a.inCar ? 1 : 0, a.inside ? 1 : 0, a.name, a.maxhp]),
    c: CARS.map(c => [c.type, r2(c.x), r2(c.z), r2(c.yaw), c.dead ? 1 : 0, Math.round(c.hp), r2(c.spd), c.driver || ''])
  };
}
function hostSlow() {
  return { t: 'w', drops: S.drops || [], inv: S.inv, taken: S.taken, looted: S.looted, cut: S.cut, scrap: S.scrap, flags: S.flags, heard: S.heard, morale: S.morale, kills: S.kills, st: STRUCTS.map(s => [s.id, s.type, s.x, s.z, s.rot, Math.round(s.hp)]), heli: HELI ? 1 : 0, sgr: STRANGERS.map(s => [s.id, r2(s.x), r2(s.z), r2(s.yaw), s.model, s.st === 'leave' ? 1 : 0, s.kind]), dog: DOG ? [r2(DOG.x), r2(DOG.z), r2(DOG.yaw), DOG.st === 'follow' ? 1 : 0, DOG.zone, r2(DOG.spd || 0)] : 0, cup: CARS.map(c => c.up || 0) };
}
function netSendFull(pid) { if (!NET.sock || !NET.host) return; NET.sock.emit('to', { pid, m: { t: 'full', ph: S.phase, ck: snapshot() } }); NET.dirty = true; }
function netHost(dt) {
  if (!NET.on || !NET.host || !NET.sock || S.phase === 'menu') return;
  NET.sendT -= dt; NET.slowT -= dt;
  if (NET.sendT <= 0) { NET.sendT = 1 / 12; hsend(hostSnap(), true); }
  if (NET.slowT <= 0 || (NET.dirty && NET.slowT < .75)) { NET.slowT = 1; NET.dirty = false; hsend(hostSlow()); }
  // herkes bayıldıysa
  if (S.phase !== 'ending' && humansAlive() === 0) { NET.allDeadT = (NET.allDeadT || 0) + dt; if (NET.allDeadT > 3) { NET.allDeadT = 0; ending('olum'); } } else NET.allDeadT = 0;
}
function onClientMsg(pid, m) {
  if (!NET.host || !m) return;
  let r = RP.get(pid);
  if (!r) { const lp = NET.lobby && NET.lobby.players.find(p => p.pid === pid); r = mkRP(lp || { pid }); RP.set(pid, r); }
  switch (m.t) {
    case 'p':
      r.x = m.x; r.z = m.z; r.yaw = m.yaw; r.pitch = m.pi; r.zone = m.zone; r.cr = m.cr; r.w = m.w; r.fl = m.fl; r.hp = m.hp; r.alive = !!m.al; r.down = m.al === 2; r.zmb = m.al === 3; r.hd = !!m.hd; r.trz = !!m.trz; r.talk = m.tk; r.car = m.car; r.ry = m.ry || 0;
      if (m.car >= 0 && CARS[m.car]) { const c = CARS[m.car]; c.x = m.x; c.z = m.z; c.yaw = m.cy; c.hp = m.chp; c.spd = m.cs; c.dead = !!m.cd; c.driver = pid; }
      break;
    case 'd': applyDiff(m.d); break;
    case 'n': if (S.phase !== 'menu') noise(m.x, m.z, Math.min(70, m.r), r, !!m.l); break;
    case 'hit': {
      const mon = MONS.find(x => x.id === m.id); if (!mon || !mon.alive) break;
      if (m.sac >= 0 && mon.sacs) { mon.sacs[m.sac] -= m.d; if (mon.sacs[m.sac] <= 0) { AU.roar(1); btoast('Kese patladı! (' + mon.sacs.filter(v => v > 0).length + ' kaldı)', 3); } if (mon.sacs.every(v => v <= 0)) killMon(mon); else { mon.state = 'chase'; mon.src = r; } }
      else if (mon.type !== 'boss') hitMon(mon, m.d, r.x, r.z, r, m.hx, m.hy, m.hz);
      break;
    }
    case 'act': hostAct(r, m); break;
  }
}
function hostAct(r, m) {
  if (hostAct2(m.a, m, r.pid)) return;
  if (m.a === 'radio') { if (P.zone === 'bunker' || r.zone === 'bunker') playRadio(); }
  else if (m.a === 'craftw') { craftWorld(m.k === 'armored' ? 'armored' : m.k === 'fix' ? 'fix' : 'pickup'); }
  else if (m.a === 'unbuild') { const st = STRUCTS.find(s => s.id === m.id); if (st) removeStruct(st); }
  else if (m.a === 'build') { placeStruct(m.type | 0, +m.x, +m.z, m.rot ? 1 : 0); NET.dirty = true; noise(m.x, m.z, 12, r); }
  else if (m.a === 'buy') { const it = SHOP[m.who] && SHOP[m.who].items[m.i]; if (it && (!it.c || it.c())) it.g(S.inv); NET.dirty = true; }
  else if (m.a === 'car') { const c = CARS[m.i]; if (c) c.driver = m.on ? r.pid : null; }
  else if (m.a === 'sleep') { if (P.zmb && S.phase === 'day') { btoast(r.name + ' günü bitirdi.', 3); sleep('full'); } else toast(r.name + ' yatmak istiyor. Günü bitirmek için yatağa yat.', 4); }
  else if (m.a === 'final') toast(r.name + ' helikopterin yanında. Kararı sen ver!', 4);
  else if (m.a === 'shut' && S.phase === 'scramble' && S.count > 3) { S.count = .01; btoast(r.name + ' kapıyı kilitledi!', 3); }
}
function hurtAny(t, dmg, m) {
  if (t === P) hurtPlayer(dmg, m);
  else if (t.isRemote) { if (NET.sock) NET.sock.emit('to', { pid: t.pid, m: { t: 'e', k: 'hurt', d: dmg, boss: m && m.type === 'boss' ? 1 : 0 } }); const s = spat(t.x, t.z); AU.hurt(); blood(t.x, 1.3, t.z, 8); }
  else if (t.dino) tamedHurt(t, dmg, m);
  else hurtAlly(t, dmg);
}

/* ---------- client ---------- */
function netClient(dt) {
  if (!isClient() || !NET.sock) return;
  NET.sendT -= dt; NET.slowT -= dt;
  if (NET.sendT <= 0) {
    NET.sendT = 1 / 12; const c = P.car;
    csend({ t: 'p', x: r2(c ? c.x : P.x), z: r2(c ? c.z : P.z), yaw: r2(c ? c.yaw + P.lookYaw : P.yaw), pi: r2(P.pitch), zone: P.zone, cr: P.crouch ? 1 : 0, w: P.w, fl: P.flOn ? 1 : 0, hp: Math.round(P.hp), al: P.alive ? (P.zmb ? 3 : P.down ? 2 : 1) : 0, hd: P.hidden ? 1 : 0, trz: P.zmb === 2 ? 1 : 0, tk: MIC.talk ? 1 : 0, car: c ? CARS.indexOf(c) : -1, cy: c ? r2(c.yaw) : 0, chp: c ? Math.round(c.hp) : 0, cs: c ? r2(c.spd) : 0, cd: c && c.dead ? 1 : 0, ry: r2(P.y || 0) }, true);
  }
  if (NET.slowT <= 0) { NET.slowT = .25; const d = clientDiff(); if (d) csend({ t: 'd', d }); }
}
function applyPlayers(pl) {
  const seen = new Set();
  for (const a of pl) {
    if (a[0] === NET.pid) continue; seen.add(a[0]);
    let r = RP.get(a[0]); if (!r) { const lp = NET.lobby && NET.lobby.players.find(p => p.pid === a[0]); r = mkRP(lp || { pid: a[0] }); r.x = a[1]; r.z = a[2]; RP.set(a[0], r); }
    r.tx = a[1]; r.tz = a[2]; r.tyaw = a[3]; r.pitch = a[4]; r.zone = a[5]; r.cr = a[6]; r.w = a[7]; r.fl = a[8]; r.alive = !!a[9]; r.down = a[9] === 2; r.zmb = a[9] === 3; r.hp = a[10]; r.car = a[11]; r.talk = a[12]; r.hd = !!a[13]; r.trz = !!a[14];
  }
  for (const k of RP.keys()) if (!seen.has(k)) RP.delete(k);
}
function onHostMsg(m) {
  if (!m || NET.host) return;
  if (m.t === 's') {
    if (S.phase === 'menu' || S.phase === 'ending') return;
    if (m.cnt != null) S.count = m.cnt; S.day = m.day; if (Math.abs(S.clock - m.clk) > .1) S.clock = m.clk; if (m.sg != null && S.siege) S.siege.t = m.sg;
    applyPlayers(m.pl);
    // monsters
    const byId = new Map(MONS.map(x => [x.id, x])), next = [];
    for (const a of m.m) {
      let x = byId.get(a[0]);
      const type = MTYPES[a[1]];
      if (!x) { x = { id: a[0], type, x: a[2], z: a[3], yaw: a[4], hp: 1, alive: true, hitN: 0, state: 'idle', ph: R() * 9, sc: MDEF[type] ? MDEF[type].sc : 1, spd: 0, dead: 0, voice: rr(1, 5), leanX: 0, stun: 0 }; }
      const prevState = x.state, prevAlive = x.alive;
      x.tx_ = a[2]; x.tz_ = a[3]; x.tyaw = a[4]; x.state = MSTATES[a[5]]; x.alive = !!a[6]; x.spd = a[7]; x.stun = a[8] ? .1 : 0; if (a[9]) x.sacs = a[9]; x.atkT = a[10]; x.y = a[11] || 0; if (a[12] >= 0 && type === 'dino') { x.dino = 1; x.sp = a[12]; x.sc = DINOS[x.sp].sc; if (a.length > 13) { const f = a[13]; x.tamed = f & 1; x.ko = f & 2 ? 1 : 0; x.alpha = f & 4 ? 1 : 0; x.saddle = f & 8 ? 1 : 0; x.rider = a[14]; x.name = a[15] || ''; x.g = a[16]; x.tame = a[17]; x.torpP = a[18]; x.ord = ORDS[a[19]]; x.sex = a[20]; x.lvl = a[21]; x.hpP = a[22]; } else { x.tamed = x.ko = x.alpha = x.saddle = 0; x.rider = 0; x.g = 1; } }
      if (x.alive && prevState !== x.state) { const s = spat(x.x, x.z); if (x.state === 'attack') AU.screech(s[0] * .8, s[1]); else if (x.state === 'chase' && prevState !== 'attack') { if (x.type === 'boss') AU.roar(.5 + s[0] * .5); else if (s[2] < 40) { AU.scream(Math.min(1.2, s[0] * 1.4 + .25), s[1]); x.voice = rr(.8, 1.6); } else AU.growl(s[0] * .9, s[1], x.type === 'crawler' ? 1.5 : 1); } }
      if (prevAlive && !x.alive) { const s = spat(x.x, x.z); AU.die(s[0] * 1.1, s[1]); blood(x.x, 1 * x.sc, x.z, 18); x.dead = 0; }
      next.push(x);
    }
    MONS = next;
    // allies
    for (const a of m.a) {
      let al = ALLY[a[0]];
      if (!al) { al = mkAlly(a[1] < 0 ? 0 : a[1], a[1] < 0, a[2], a[3]); ALLY[a[0]] = al; al.shots = a[9]; }
      al.name = a[12]; al.maxhp = a[13]; al.rig = a[1] < 0 ? RIG.soldier : RIG.friends[a[1]];
      al.tx_ = a[2]; al.tz_ = a[3]; al.tyaw = a[4]; al.zone = a[7]; al.spd = a[8]; al.inCar = !!a[10]; al.inside = !!a[11]; al.hp = a[6];
      if (al.alive && !a[5]) { al.deadT = 0; } al.alive = !!a[5];
      if (a[9] > (al.shots || 0)) { al.shots = a[9]; al.shootT = .6; if (al.zone === P.zone) { const s = spat(al.x, al.z); AU.shot(al.sold ? 'r' : 'p', s[0] * .75, s[1]); } }
    }
    ALLY.length = m.a.length;
    // cars
    m.c.forEach((a, i) => {
      let c = CARS[i]; if (!c) { c = mkCar(a[0], a[1], a[2], a[3]); CARS[i] = c; }
      c.dead = !!a[4]; c.driver = a[7];
      if (c !== P.car) { c.tx_ = a[1]; c.tz_ = a[2]; c.tyaw = a[3]; c.hp = a[5]; c.spd = a[6]; }
    });
    return;
  }
  if (m.t === 'w') {
    const pend = clientDiff(); if (pend) csend({ t: 'd', d: pend }); // bekleyen değişiklikleri önce gönder
    const mag = S.inv.mag; S.inv = m.inv; S.inv.mag = mag;
    if (m.dog) { if (!DOG) DOG = {}; if (DOG.x == null) { DOG.x = m.dog[0]; DOG.z = m.dog[1]; } Object.assign(DOG, { tx: m.dog[0], tz: m.dog[1], yaw: m.dog[2], st: m.dog[3] ? 'follow' : 'stray', zone: m.dog[4], spd: m.dog[5] }); } else if (m.dog === 0) DOG = null;
    if (m.cup) m.cup.forEach((u, i) => { if (CARS[i]) CARS[i].up = u; });
    if (m.sgr) { const keep = new Map(STRANGERS.map(s => [s.id, s])); STRANGERS.length = 0; for (const a of m.sgr) { const s = keep.get(a[0]) || { id: a[0] }; Object.assign(s, { x: a[1], z: a[2], yaw: a[3], model: a[4], st: a[5] ? 'leave' : 'idle', spd: a[5] ? 4 : 0, kind: a[6] }); STRANGERS.push(s); } }
    for (const key of ['taken', 'looted', 'cut']) S[key] = Object.assign({}, S[key], m[key]);
    for (const k in m.scrap) S.scrap[k] = Math.min(S.scrap[k] == null ? 99 : S.scrap[k], m.scrap[k]);
    resetBase();
    for (const t of TREES) if (t.col) t.col.dead = !!S.cut[t.id];
    S.drops = m.drops || []; S.flags = m.flags; S.heard = m.heard; S.morale = m.morale; S.kills = m.kills;
    if (m.heli && !HELI) HELI = { t: 0 };
    // yapılar
    const want = new Map(m.st.map(a => [a[0], a]));
    for (let i = STRUCTS.length - 1; i >= 0; i--) { const s = STRUCTS[i]; const a = want.get(s.id); if (!a) { s.col.dead = true; if (s.light) s.light.on = false; STRUCTS.splice(i, 1); } else { s.hp = a[5]; want.delete(s.id); } }
    for (const a of want.values()) placeStruct(a[1], a[2], a[3], a[4], a[5], a[0]);
    return;
  }
  if (m.t === 'full') { if (m.ph === 'intro' || m.ph === 'scramble') { startNewGame(); } else { loadSnap(m.ck); } return; }
  if (m.t === 'e') onEvent(m);
}
function onEvent(m) {
  switch (m.k) {
    case 'say': say(m.who, m.txt, m.d, m.cls); break;
    case 'toast': toast(m.txt, m.d); break;
    case 'loc': locBig(m.txt); break;
    case 'cine': if (S.phase !== 'menu') { if (/^d/.test(m.id)) { S.flags.dino = 1; setModeNames(true); ensureDino().then(() => cinePlay(m.id, m.d || {})); } else cinePlay(m.id, m.d || {}); } break;
    case 'lvup': arkLvFx(m.lv); break;
    case 'dday': S.day = m.day; S.clock = 7; S.phase = 'day'; locBig('GÜN ' + S.day + ' / 100'); setTimeout(() => scientistMsg(S.day), 4200); break;
    case 'cineskip': cineEnd(true); break;
    case 'scr': if (CS.on && CS.id === 'intro') cineEnd(true); if (S.phase === 'intro') { SUBQ.length = 0; subCur = null; startScramble(); } break;
    case 'blast': if (S.phase === 'scramble') blast(); break;
    case 'day': closePanel(); fade(() => startDay(m.first), m.txt || ''); break;
    case 'night': panel(`<h2>Gece</h2>${m.log.map(l => `<p>${l}</p>`).join('')}<p class="dim">Kurucu sabahı bekliyor...</p>`); P.hp = clamp(P.hp + m.dh, 5, 100); P.rad = Math.max(0, P.rad - 45); break;
    case 'radio': radioRun(m.b, m.lines); break;
    case 'siege': startSiege(true); break;
    case 'siegeEnd': toast('ŞAFAK SÖKTÜ. Dayanabildin!', 5); setTimeout(() => toBunker(), 2500); break;
    case 'end': ending(m.end); break;
    case 'hurt': if (P.alive) hurtPlayer(m.d, m.boss ? null : { type: 'x' }); break;
    case 'revive': reviveMe(m.by); break;
    case 'traitor': becomeTraitor(m.d); break;
    case 'exile': exileMe(); break;
    case 'zhurt': zmbHurt(m.d); break;
    case 'ach': unlock(m.id); break;
    case 'dog': if (m.k === 'growl') dogGrowl(m.x, m.z); else if (m.k === 'dead') toast('Karabaş öldü...', 5); break;
    case 'jump': jumpscare(); break;
    case 'snd': { const s = spat(m.x, m.z); if (m.s === 'roar') AU.roar(m.v || 1); else if (m.s === 'boom') AU.boom(); shake(m.sh || 0); break; }
  }
}
function onRelay(pid, m) {
  if (!m) return; const r = RP.get(pid); if (r && m.k === 'vr') { r.vr = !!m.on; return; } if (!r || r.zone !== P.zone) return;
  const s = spat(r.x, r.z);
  if (m.k === 'shot') { AU.shot(m.a, s[0] * .9, s[1]); r.shotT = T; part(r.x - Math.sin(r.yaw) * .7, 1.45, r.z - Math.cos(r.yaw) * .7, 0, 0, 0, .06, [1, .85, .5], 14, 0, true); }
  else if (m.k === 'flare') flareSpawn(m, false);
  else if (m.k === 'fire') fireSpawn(m);
  else if (m.k === 'zswing') { r.atkT = T; AU.snarl(s[0], s[1]); }
  else if (m.k === 'down') { say(r.name, 'Vuruldum! Yerdeyim, kaldırın beni!', 3); AU.hurt(); }
  else if (m.k === 'shout') { AU.tone('sawtooth', 220, 160, .5, .4 * s[0], s[1], .5, .03, 0, [6, 8]); say(r.name, 'HEEEEY!', 1.2); }
  else if (m.k === 'swing') AU.swing();
}

/* ---------- client: interpolation ---------- */
function interpWorld(dt) {
  const k = Math.min(1, dt * 10);
  for (const m of MONS) {
    if (m.tx_ != null) { m.x += (m.tx_ - m.x) * k; m.z += (m.tz_ - m.z) * k; m.yaw = lerpA(m.yaw, m.tyaw, k); }
    if (!m.alive) { m.dead += dt; continue; }
    m.ph += dt * Math.max(m.spd, .3) * (m.type === 'crawler' ? 3.4 : 2.3);
    m.voice -= dt;
    if (m.voice <= 0) { const ch = m.state === 'chase'; m.voice = ch ? rr(1.1, 2.4) : rr(2.5, 6); const s = spat(m.x, m.z); if (s[2] < 50 && P.zone === 'out') { if (m.type === 'helper') AU.helpz(s, ch); else if (m.type === 'boss') AU.roar(s[0] * .6); else if (ch) { if (R() < .55) AU.scream(Math.min(1.2, s[0] * 1.3 + .15), s[1]); else AU.snarl(s[0] * 1.2 + .1, s[1]); } else if (R() < .25) AU.growl(s[0] * .8, s[1], m.type === 'crawler' ? 1.5 : 1); else AU.clicks(s[0] * 1.1, s[1]); } }
    if (m.state === 'chase' && m.spd > 3) { m.stepT2 = (m.stepT2 || 0) + dt * m.spd * .55; if (m.stepT2 > 1) { m.stepT2 = 0; const s = spat(m.x, m.z); if (s[2] < 25) AU.step(Math.min(1.4, s[0] * 2), true); } }
  }
  for (const a of ALLY) { if (!a || a.tx_ == null) continue; a.x += (a.tx_ - a.x) * k; a.z += (a.tz_ - a.z) * k; a.yaw = lerpA(a.yaw, a.tyaw, k); a.ph += dt * (a.spd || 0) * 2.4; a.shootT = (a.shootT || 0) - dt; if (!a.alive) a.deadT = (a.deadT || 0) + dt; }
  for (const c of CARS) if (c !== P.car && c.tx_ != null) { c.x += (c.tx_ - c.x) * k; c.z += (c.tz_ - c.z) * k; c.yaw = lerpA(c.yaw, c.tyaw, k); }
}
function interpRP(dt) {
  const k = Math.min(1, dt * 10);
  for (const r of RP.values()) {
    if (isClient()) { const ox = r.x, oz = r.z; r.x += (r.tx - r.x) * k; r.z += (r.tz - r.z) * k; r.yaw = lerpA(r.yaw, r.tyaw, k); r.spd = Math.hypot(r.x - ox, r.z - oz) / Math.max(dt, .001); }
    else { r.spd = lerp(r.spd || 0, Math.hypot(r.x - (r.px || r.x), r.z - (r.pz || r.z)) / Math.max(dt, .001), .2); r.px = r.x; r.pz = r.z; }
    r.ph += dt * Math.min(r.spd, 7) * 2.4;
  }
}
function rpPose(r) {
  const p = clearPose();
  if (!r.alive) { p.rx = 1.5; p.aL = .3; return p; }
  const s = clamp(r.spd / 5, 0, 1); poseWalk(p, r.ph, s * .75, s * .7);
  if (r.w !== 'fist' && r.w !== 'axe') { p.aR = 1.4 + clamp(-r.pitch, -.6, .6) * -.6; p.fR = .15; p.aL = 1.3; p.aLz = -.35; p.fL = .35; }
  if (r.cr) { p.lean = -.3; p.kL -= .5; p.kR -= .5; p.lL += .3; p.lR += .3; }
  p.hx = -clamp(r.pitch, -.8, .8) * .6;
  return p;
}

/* ---------- name tags ---------- */
const _tv = new THREE.Vector3();
/* ---------- text chat ---------- */
const CHAT = { log: [], open: false };
function chatAdd(m) {
  const t = performance.now(); CHAT.log.push({ n: m.sys ? '' : m.n, t: m.t, sys: !!m.sys, at: t }); if (CHAT.log.length > 40) CHAT.log.shift();
  const r = m.pid && RP.get(m.pid); if (r) { r.chat = m.t.slice(0, 60); r.chatT = T; }
  if (m.pid && m.pid !== NET.pid && !CHAT.open) AU.ui && AU.ui();
  chatDraw();
}
function chatDraw() {
  const el = $('chatlog'); if (!el) return; const now = performance.now();
  const rows = CHAT.log.filter(x => CHAT.open || now - x.at < 12000).slice(CHAT.open ? -12 : -6);
  el.innerHTML = rows.map(x => `<div class="${x.sys ? 'sys' : ''}" style="opacity:${CHAT.open ? 1 : Math.min(1, (12000 - (now - x.at)) / 2000)}">${x.n ? `<b>${escH(x.n)}:</b> ` : ''}${escH(x.t)}</div>`).join('');
  el.classList.toggle('open', CHAT.open);
}
function chatOpen() {
  if (!NET.on || !NET.sock || !NET.code) { toast('Yazılı sohbet çok oyunculu odalarda', 2); return; }
  CHAT.open = true; const f = $('chatf'); f.hidden = false; try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
  const i = $('chatin'); i.value = ''; setTimeout(() => i.focus(), 30); chatDraw();
}
function chatClose() { CHAT.open = false; $('chatf').hidden = true; $('chatin').blur(); chatDraw(); }
function chatSend() {
  const i = $('chatin'), t = i.value.trim(); if (t && NET.sock) NET.sock.emit('chat', t.slice(0, 140)); chatClose();
}
setInterval(() => { if (CHAT.log.length && !CHAT.open) chatDraw(); }, 1000);
function drawTags() {
  const box = $('tags'); if (!box) return;
  if (!NET.on || S.phase === 'menu') { if (box.innerHTML) box.innerHTML = ''; return; }
  let html = '';
  for (const r of RP.values()) {
    if (r.zone !== P.zone || r.car >= 0) continue;
    const x = r.x, y = 2.05, z = r.z; const d = Math.hypot(x - P.x, z - P.z); if (d > 45) continue;
    _tv.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); if (_tv.z > -.3) continue; _tv.applyMatrix4(camera.projectionMatrix);
    const sx = (_tv.x * .5 + .5) * innerWidth, sy = (1 - (_tv.y * .5 + .5)) * innerHeight;
    html += `<div class="tag${r.alive ? '' : ' dead'}" style="transform:translate(${sx | 0}px,${sy | 0}px)">${r.chat && T - r.chatT < 5 ? `<i class="bub">${escH(r.chat)}</i>` : ''}${r.talk || T - r.talkT < .4 ? '◉ ' : ''}${escH(r.name)}${r.alive ? '' : ' (baygın)'}</div>`;
  }
  if (box.innerHTML !== html) box.innerHTML = html;
}
const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* ---------- lobby UI ---------- */
function mpPanel() {
  if (!S) return;
  const L = NET.lobby;
  if (!NET.code || !L) {
    if (NET.rooms == null && !NET.listing) mpRefresh();
    const R = NET.rooms || [];
    const card = r => `<div class="rm ${r.live ? 'on' : ''}"><div><b>${r.locked ? ic('shield') : ''}${escH(r.name || r.code)}</b><span>${r.live ? `<em class="live">● ${r.players}/${r.max} içeride</em>` : `<em>uyuyor</em>`} · Gün ${r.day || 1} · ${escH(r.owner || '')}</span>${r.names ? `<small>${escH(r.names)}</small>` : ''}</div>
      <div class="rb">${NET.needPass === r.code ? `<input id="rp_${r.code}" type="password" maxlength="32" placeholder="şifre" autocomplete="off">` : ''}<button class="pri" data-a="mpjoinc" data-v="${r.code}">${r.live ? 'Katıl' : 'Uyandır'}</button>${r.mine && !r.live ? `<button class="ghost" data-a="mpdel" data-v="${r.code}">Sil</button>` : ''}</div></div>`;
    panel(`<div class="mp"><h2>Arkadaşlarla oyna</h2>
    <label class="fld">Adın<input id="mpName" maxlength="16" value="${escH(MYNAME)}" placeholder="Takma adın" autocomplete="off"></label>
    <h3>Odalar <button class="ghost sm" data-a="mprefresh">Yenile</button></h3>
    <div class="rooms">${NET.listing && !R.length ? '<p class="dim">Odalar yükleniyor...</p>' : R.length ? R.map(card).join('') : '<p class="dim">Şu an açık ya da kayıtlı oda yok. İlk odayı sen kur!</p>'}</div>
    ${NET.persistent === false && R.length ? '<p class="dim">Not: sunucunun veritabanı kapalı, odalar sunucu yeniden başlayınca silinir.</p>' : ''}
    <h3>Yeni oda kur</h3>
    <label class="fld">Oda adı<input id="mpRoom" maxlength="24" placeholder="${escH(MYNAME)} sığınağı" autocomplete="off"></label>
    <label class="fld">Şifre (isteğe bağlı)<input id="mpPass" type="password" maxlength="32" placeholder="boş bırakırsan herkes girebilir" autocomplete="off"></label>
    <div class="row"><button class="pri" data-a="mpcreate">Oda kur</button></div>
    <h3>Kodla katıl</h3>
    <label class="fld">Oda kodu<input id="mpCode" maxlength="5" placeholder="ÖRN: KX7Q2" autocomplete="off" style="text-transform:uppercase;letter-spacing:.3em"></label>
    ${NET.needPass && !R.some(r => r.code === NET.needPass) ? `<label class="fld">Şifre<input id="mpPass2" type="password" maxlength="32" autocomplete="off"></label>` : ''}
    <div class="row"><button data-a="mpjoin">Odaya katıl</button><button class="ghost" data-a="close">Geri</button></div>
    <p class="dim">Oyundan herkes çıkınca dünya kapanmaz, uyur. Listeden "Uyandır" deyip kaldığınız günden devam edersiniz.</p>
    ${NET.status ? `<p class="dim warn">${escH(NET.status)}</p>` : ''}</div>`); return;
  }
  const me = L.players.find(p => p.pid === NET.pid), host = me && me.host;
  const rows = L.players.map(p => `<li><b>${escH(p.name)}</b><span>${p.host ? 'kurucu' : ''}${p.on ? '' : ' · bağlantı yok'}</span></li>`).join('');
  panel(`<div class="mp"><p class="kick">${L.locked ? ic('shield') + ' ' : ''}${escH(L.name || 'ODA')} · ODA KODU</p><h1 class="code">${L.code}</h1>
  <p class="dim">Bu kodu arkadaşlarına at. Uygulamada "Arkadaşlarla oyna" › kodu yaz › Katıl.</p>
  <ul class="team">${rows}</ul>
  <h3>Yapay zekâ arkadaş</h3>
  <div class="row">${host ? `<button data-a="ai-">−</button><button class="ghost" disabled>${L.ai} kişi</button><button data-a="ai+">+</button>` : `<p class="dim">${L.ai} yapay zekâ arkadaş katılacak.</p>`}</div>
  <div class="row">${host ? `<button class="pri" data-a="mpstart">${L.started ? 'YENİDEN BAŞLAT' : 'BAŞLAT'} (${L.players.length} kişi)</button><button data-a="rules">Kurallar: ${DIFF_N[SET.ng.diff]}${SET.ng.hc ? ' · Hardcore' : ''}${SET.ng.traitor ? ' · Hain' : ''}</button>` : `<p class="dim">${L.started ? 'Oyun sürüyor, katılınıyor...' : 'Kurucunun başlatması bekleniyor...'}</p>`}
  <button class="ghost" data-a="mpcopy">Kodu kopyala</button><button class="ghost" data-a="mpleave">Odadan çık</button></div>
  <p class="dim">Mikrofon: menüden ya da oyunda T tuşu / MİK butonu. Yakınındakiler seni duyar... mutantlar da.</p></div>`);
}
/* name filter (same as the server's) for an instant warning */
const LEET = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '9': 'g', '6': 'g' };
const TR = { 'ş': 's', 'ç': 'c', 'ğ': 'g', 'ö': 'o', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u', 'İ': 'i' };
// kelimenin herhangi bir yerinde geçerse
const ROOTS = ['orospu', 'orspu', 'oruspu', 'orosbu', 'yarrak', 'yarak', 'yarra', 'yarrag', 'amcik', 'amcig', 'amina', 'aminak', 'aminako', 'aminiz', 'amini', 'amk', 'amq', 'pezevenk', 'pezeveng', 'kahpe', 'kaltak', 'fahise', 'gavat', 'ibne', 'yavsak', 'serefsiz', 'dalyarak', 'dalyarrak', 'tasak', 'dassak', 'tassak', 'sakso', 'porno', 'porn', 'seks', 'sex', 'penis', 'vajina', 'vagina', 'klitoris', 'tecavuz', 'pedofil', 'sikis', 'siktir', 'sikti', 'sikik', 'sikiy', 'sikey', 'sikec', 'sikerim', 'sikeri', 'siken', 'sikim', 'sikin', 'sikmek', 'sokuk', 'gotveren', 'gotunu', 'gotun', 'gotlek', 'gotos', 'kancik', 'puşt', 'pust', 'oc', 'ananı', 'anani', 'anasini', 'bacini', 'bacin', 'fuck', 'fuk', 'shit', 'bitch', 'dick', 'cock', 'cunt', 'pussy', 'whore', 'slut', 'nigg', 'nigga', 'faggot', 'rape', 'hitler', 'nazi', 'ocalan', 'pkk', 'isid', 'isis', 'daes', 'feto', 'teror'];
// tek başına bir kelimeyse (başka kelimelerin içinde masum olabilir)
const WORDS = ['aq', 'amq', 'mk', 'sg', 'oc', 'pic', 'got', 'am', 'apo', 'sik', 'sok', 'yarrak', 'meme', 'gay', 'lez', 'ass', 'yarak'];
function norm(s, keepDotless) {
  let t = String(s || '').toLocaleLowerCase('tr');
  t = [...t].map(c => LEET[c] || (keepDotless && c === 'ı' ? 'ı' : c === 'ı' ? 'i' : TR[c] || c)).join('');
  return t;
}
function badName(s) {
  if (!s) return false;
  for (const keep of [false, true]) {
    const t = norm(s, keep);
    const flat = t.replace(/[^a-zı]/g, '').replace(/(.)\1+/g, '$1');
    const words = t.split(/[^a-zı]+/).filter(Boolean).map(w => w.replace(/(.)\1+/g, '$1'));
    // "sik" ailesi yalnızca ı korunmuş halde: "sıkıntı" masum kalsın
    for (const r of ROOTS) { if (r.length <= 2) continue; if (/^sik/.test(r) && !keep) continue; if (flat.includes(r)) return true; }
    for (const w of WORDS) if (words.includes(w) || flat === w) return true;
  }
  return false;
}

// Sohbet: küfürlü kelimeleri yıldızla kapatır (tek tek ve harf harf aralıklı yazılanlar dahil)
function censor(text) {
  const toks = String(text || '').split(/(\s+)/);
  const star = w => w.replace(/[^\s]/g, '*');
  for (let i = 0; i < toks.length; i++) if (toks[i].trim() && badName(toks[i])) toks[i] = star(toks[i]);
  // "o r o s p u" gibi aralıklı yazım
  const idx = []; for (let i = 0; i < toks.length; i++) if (toks[i].trim()) idx.push(i);
  for (let a = 0; a < idx.length; a++) {
    if (toks[idx[a]].replace(/[^\p{L}\d]/gu, '').length > 2) continue;
    let b = a, joined = ''; while (b < idx.length && toks[idx[b]].replace(/[^\p{L}\d]/gu, '').length <= 2) { joined += toks[idx[b]]; b++; }
    if (b - a >= 2 && badName(joined)) for (let k = a; k < b; k++) toks[idx[k]] = star(toks[idx[k]]);
    a = b - 1;
  }
  return toks.join('');
}

async function mpCreate() {
  MYNAME = ($('mpName') && $('mpName').value.trim()) || MYNAME || 'Oyuncu'; try { localStorage.setItem('sn_name', MYNAME); } catch (e) { }
  if (badName(MYNAME)) { NET.status = 'Bu isim kullanılamaz: küfür, +18 ya da hakaret içeren isimler yasak.'; mpPanel(); return; }
  if (badName($('mpRoom') && $('mpRoom').value)) { NET.status = 'Bu oda adı kullanılamaz.'; mpPanel(); return; }
  try { await netConnect(); } catch (e) { NET.status = 'Sunucuya ulaşılamadı. İnternetini kontrol et.'; mpPanel(); return; }
  const room = ($('mpRoom') && $('mpRoom').value.trim()) || '', pass = ($('mpPass') && $('mpPass').value) || '';
  NET.sock.emit('create', { pid: NET.pid, name: MYNAME, ai: 1, room, pass }, r => { if (!r.ok) { NET.status = r.err; mpPanel(); return; } NET.code = r.code; NET.host = true; NET.slot = 0; mpPanel(); });
}
async function mpJoin(codeArg) {
  MYNAME = ($('mpName') && $('mpName').value.trim()) || MYNAME || 'Oyuncu'; try { localStorage.setItem('sn_name', MYNAME); } catch (e) { }
  if (badName(MYNAME)) { NET.status = 'Bu isim kullanılamaz: küfür, +18 ya da hakaret içeren isimler yasak.'; mpPanel(); return; }
  const code = (typeof codeArg === 'string' ? codeArg : ($('mpCode') && $('mpCode').value) || '').toUpperCase().trim(); if (code.length !== 5) { NET.status = 'Kod 5 karakter olmalı.'; mpPanel(); return; }
  const pf = $('rp_' + code) || $('mpPass2'), pass = pf ? pf.value : '';
  try { await netConnect(); } catch (e) { NET.status = 'Sunucuya ulaşılamadı. İnternetini kontrol et.'; mpPanel(); return; }
  NET.status = 'Bağlanılıyor...'; mpPanel();
  NET.sock.emit('join', { code, pid: NET.pid, name: MYNAME, pass }, r => {
    if (!r.ok) { NET.status = r.err; if (r.needPass) NET.needPass = code; mpPanel(); return; }
    NET.status = ''; NET.needPass = null;
    NET.code = r.code; NET.host = r.host; NET.slot = r.slot;
    if (r.started) { NET.on = true; if (r.ck) { closePanel(); loadSnap(r.ck); if (r.host) setTimeout(() => toast('Uyuyan dünyayı uyandırdın: kaldığınız yerden devam. Kurucu sensin.', 6), 800); } else if (r.host) { closePanel(); startNewGame(); } else toast('Oyun sürüyor, kurucudan bilgi bekleniyor...', 4); }
    mpPanel();
  });
}
async function mpRefresh() {
  NET.listing = true; if (S.ui === 'panel' && $('panel').querySelector('.mp')) mpPanel();
  try { await netConnect(); } catch (e) { NET.listing = false; NET.rooms = []; NET.status = 'Sunucuya ulaşılamadı (sunucu uyanıyor olabilir, 30 sn sonra Yenile).'; mpPanel(); return; }
  NET.sock.emit('list', { pid: NET.pid }, r => { NET.listing = false; NET.rooms = (r && r.rooms) || []; NET.persistent = r && r.persistent; if (S.ui === 'panel' && $('panel').querySelector('.mp') && !NET.code) mpPanel(); });
}
function mpDelete(code) {
  if (!NET.sock) return;
  NET.sock.emit('del', { code, pid: NET.pid }, r => { if (!r || !r.ok) { NET.status = (r && r.err) || 'Silinemedi'; } else NET.status = 'Oda silindi.'; mpRefresh(); });
}
function mpLeave() { if (NET.sock) NET.sock.emit('leave'); NET.code = null; NET.lobby = null; NET.rooms = null; NET.on = false; NET.host = true; RP.clear(); if (S.phase !== 'menu') toMenu(); mpPanel(); }
function onStart(d) {
  NET.on = true; NET.host = !!(d.players.find(p => p.pid === NET.pid) || {}).host; NET.ai = d.ai;
  RP.clear(); for (const p of d.players) if (p.pid !== NET.pid) RP.set(p.pid, mkRP(p));
  closePanel(); startNewGame();
}
function mpStart() { if (NET.sock && NET.host) NET.sock.emit('start', { seed: Math.floor(Math.random() * 1e9) }); }

/* ---------- voice ---------- */
const VRATE = 16000, VFRAME = 1600;
function linearToMu(sample) { const BIAS = 0x84, CLIP = 32635; let s = Math.max(-1, Math.min(1, sample)) * 32767; const sign = s < 0 ? 0x80 : 0; if (sign) s = -s; s = Math.min(CLIP, s) + BIAS; let exp = 7; for (let mask = 0x4000; (s & mask) === 0 && exp > 0; exp--, mask >>= 1); const man = (s >> (exp + 3)) & 0x0f; return ~(sign | (exp << 4) | man) & 0xff; }
const MU_TABLE = new Float32Array(256);
for (let i = 0; i < 256; i++) { const u = ~i & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f; let s = ((man << 3) + 0x84) << exp; s -= 0x84; MU_TABLE[i] = (sign ? -s : s) / 32768; }
const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); };
const fromB64 = a => { const s = atob(a), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; };
const VC = {
  enabled: false, speakers: new Map(), range: 42, rms: 0,
  async start() {
    if (this.enabled) return true; AU.init(); const ctx = AU.ctx;
    if (!ctx || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Mikrofon desteklenmiyor');
    // the phone's own echo cancelling and noise removal; its auto-gain is off because it pumps up room noise between words
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1 } });
    this.src = ctx.createMediaStreamSource(this.stream);
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 6500;
    this.hp = ctx.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 140; // cuts hum, wind, table knocks
    this.src.connect(this.hp); this.hp.connect(this.lp);
    // what friends hear: filtered → evened out → noise gate (silent between words) → a little louder
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -30; this.comp.knee.value = 18; this.comp.ratio.value = 5; this.comp.attack.value = .004; this.comp.release.value = .2;
    this.gate = ctx.createGain(); this.gate.gain.value = 0; this.boost = ctx.createGain(); this.boost.gain.value = 2.2;
    this.dest = ctx.createMediaStreamDestination();
    this.lp.connect(this.comp); this.comp.connect(this.gate); this.gate.connect(this.boost); this.boost.connect(this.dest);
    RTC.setTrack(this.dest.stream.getAudioTracks()[0] || this.stream.getAudioTracks()[0] || null);
    this.open = false;
    this.mute = ctx.createGain(); this.mute.gain.value = 0;
    const st = { step: ctx.sampleRate / VRATE, pos: 0, prev: 0, frame: new Float32Array(VFRAME), fi: 0 };
    const feed = (input) => { for (let i = 0; i < input.length; i++) { const cur = input[i]; while (st.pos <= 1) { st.frame[st.fi++] = st.prev + (cur - st.prev) * st.pos; st.pos += st.step; if (st.fi === VFRAME) { this.flush(st.frame); st.frame = new Float32Array(VFRAME); st.fi = 0; } } st.pos -= 1; st.prev = cur; } };
    try {
      if (!ctx.audioWorklet) throw new Error('yok');
      const url = URL.createObjectURL(new Blob(["class C extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('sn-cap',C);"], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      this.node = new AudioWorkletNode(ctx, 'sn-cap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      this.node.port.onmessage = e => this.enabled && feed(e.data);
    } catch (e) { this.node = ctx.createScriptProcessor(2048, 1, 1); this.node.onaudioprocess = e => this.enabled && feed(e.inputBuffer.getChannelData(0)); }
    this.lp.connect(this.node); this.node.connect(this.mute); this.mute.connect(ctx.destination);
    this.agc = 1.5; this.noise = .004; this.hang = 0; this.talking = false; this.enabled = true; return true;
  },
  flush(frame) {
    let sum = 0; for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length); this.rms = rms;
    if (rms < this.noise * 2.5) this.noise = this.noise * .95 + rms * .05;
    const g = SET.micGate || 1, voice = rms > Math.max(.012 * g, this.noise * 3.2 * g), was = this.talking;
    if (voice) this.hang = 7; else if (this.hang > 0) this.hang--;
    const mode = SET.micMode || 'auto';
    this.talking = mode === 'open' ? true : mode === 'ptt' ? !!this.ptt : voice || this.hang > 0;
    MIC.talk = this.talking && (voice || this.hang > 0);
    // noise gate on what is sent: opens fast, closes softly
    const open = this.talking; if (open !== this.open && this.gate) { this.open = open; const t = AU.ctx.currentTime; this.gate.gain.cancelScheduledValues(t); this.gate.gain.setTargetAtTime(open ? 1 : 0, t, open ? .012 : .12); }
    if (!this.talking || !NET.on || !NET.sock || RTC.allUp()) return;
    if (voice) { const want = Math.max(.8, Math.min(2.2, .12 / Math.max(rms, .005))); this.agc += (want - this.agc) * .15; }
    const n = frame.length, fd = 160, bytes = new Uint8Array(n);
    for (let i = 0; i < n; i++) { let v = frame[i] * this.agc; v = Math.tanh(v * 1.2) / 1.2; if (!was && i < fd) v *= i / fd; if (this.hang === 0 && !voice && i > n - fd) v *= (n - i) / fd; bytes[i] = linearToMu(v); }
    NET.sock.emit('voice', RADIO.on ? { a: toB64(bytes), r: 1 } : toB64(bytes));
  },
  stop() {
    if (!this.enabled) return; this.enabled = false; MIC.talk = false; RTC.setTrack(null);
    try { if (this.node.port) this.node.port.onmessage = null; this.src.disconnect(); this.hp.disconnect(); this.lp.disconnect(); this.node.disconnect(); this.mute.disconnect(); this.comp.disconnect(); this.gate.disconnect(); this.boost.disconnect(); } catch (e) { }
    this.ptt = false;
    try { this.stream.getTracks().forEach(t => t.stop()); } catch (e) { }
  },
  receive(id, d, a, pos, mode) {
    const ctx = AU.ctx; if (!ctx || ctx.state !== 'running') return;
    let sp = this.speakers.get(id);
    if (!sp) { const gain = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7200; lp.connect(gain); if (pan) { gain.connect(pan); pan.connect(AU.master); } else gain.connect(AU.master); sp = { gain, pan, lp, next: 0, last: 0 }; this.speakers.set(id, sp); }
    const bytes = fromB64(a), outRate = ctx.sampleRate, ratio = outRate / VRATE, outLen = Math.round(bytes.length * ratio);
    const buf = ctx.createBuffer(1, outLen, outRate), ch = buf.getChannelData(0), prev = sp.last;
    for (let o = 0; o < outLen; o++) { const f = o / ratio - 1, i0 = Math.floor(f), t = f - i0; const s0 = i0 < 0 ? prev : MU_TABLE[bytes[i0]], s1 = MU_TABLE[bytes[Math.min(bytes.length - 1, i0 + 1)]]; ch[o] = s0 + (s1 - s0) * t; }
    if (mode === 'radio' && !sp.radio) { sp.radio = true; sp.lp.type = 'bandpass'; sp.lp.frequency.value = 1700; sp.lp.Q.value = .9; }
    if (!sp.radio) { sp.lp.frequency.setTargetAtTime(mode === 'occ' ? 850 : 7200, ctx.currentTime, .15); }
    sp.gain.gain.setTargetAtTime(sp.radio ? 2.2 : Math.pow(Math.max(0, 1 - d / this.range), 1.3) * 1.6 * (mode === 'occ' ? .5 : 1), ctx.currentTime, .08);
    if (sp.pan && pos) { const dx = pos.x - P.x, dz = pos.z - P.z, l = Math.hypot(dx, dz) || 1; sp.pan.pan.setTargetAtTime(clamp((dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) / l, -.7, .7), ctx.currentTime, .1); }
    const now = ctx.currentTime, ahead = sp.next - now; if (ahead > .7) return;
    if (ahead < .01) { sp.next = now + .25; const f = Math.min(outLen, Math.round(outRate * .008)); for (let i = 0; i < f; i++) ch[i] *= i / f; }
    sp.last = MU_TABLE[bytes[bytes.length - 1]];
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(sp.lp); src.start(sp.next); sp.next += outLen / outRate;
  }
};
function onVoice(pid, a, radio) {
  const r = RP.get(pid); if (!r || typeof a !== 'string' || RTC.ok(pid)) return;
  r.talkT = T;
  const d = r.zone === P.zone ? Math.hypot(r.x - P.x, r.z - P.z) : 999;
  // walkie-talkie: anywhere, through a crackly little speaker
  if (radio && S.inv.walkie && d > 6) { radioRx(); VC.receive(pid + 'r', 6, a, null, 'radio'); return; }
  if (d > VC.range) return;
  // proximity voice: walls muffle it
  let occ = false;
  if (d > 1.5) { const dx = (r.x - P.x) / d, dz = (r.z - P.z) / d, t = rayCol(P.x, 1.6, P.z, dx, 0, dz, d); occ = t != null && isFinite(t) && t < d - .6; }
  VC.receive(pid, d, a, r, occ ? 'occ' : null);
}
async function toggleMic(on) {
  if (on == null) on = !VC.enabled;
  if (on) { try { await VC.start(); SET.mic = true; toast(NET.on ? 'Mikrofon açık: yakındakiler seni duyar. Mutantlar da!' : 'Mikrofon açık: mutantlar sesini duyar!', 4); } catch (e) { SET.mic = false; toast('Mikrofona izin verilmedi. Bağırmak için V tuşunu kullan.', 6); } }
  else { VC.stop(); SET.mic = false; toast('Mikrofon kapalı', 2); }
  saveSet(); try { refreshMenu(); } catch (e) { }
  const b = document.querySelector('[data-k=mic]'); if (b) b.classList.toggle('act', VC.enabled);
}
