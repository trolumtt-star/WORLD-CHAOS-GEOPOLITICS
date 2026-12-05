/* ================= EXTRA FEATURES =================
   downed/revive · walkie-talkie · night events · strangers · quests
   bunker upgrades + CCTV · night vision · flares
   Host-authoritative: anything that changes the shared world goes through hostDo(). */

function hostDo(a, o) { if (isClient()) csend(Object.assign({ t: 'act', a }, o || {})); else hostAct2(a, o || {}, null); }
// called on the host, for its own actions and for clients' 'act' messages (see 7_net)
function hostAct2(a, o, pid) {
  if (a[0] === 'd' && arkHost(a, o, pid)) return true;
  if (a === 'turn') { const m = spawnMon('helper', o.x, o.z); if (m) { m.state = 'chase'; m.turned = o.n || 'oyuncu'; } btoast((o.n || 'Biri') + ' kan kaybından öldü... ve AYAĞA KALKTI.', 5); return true; }
  if (a === 'rev') { if (o.pid === NET.pid) reviveMe(o.by); else if (NET.sock) NET.sock.emit('to', { pid: o.pid, m: { t: 'e', k: 'revive', by: o.by } }); return true; }
  if (a === 'zatk') { if (o.pid === NET.pid) hurtPlayer(o.d | 0, { type: 'x' }); else if (NET.sock) NET.sock.emit('to', { pid: o.pid, m: { t: 'e', k: 'hurt', d: o.d | 0 } }); return true; }
  if (a === 'zatka') { const al = ALLY[o.i | 0]; if (al && al.alive) hurtAlly(al, o.d | 0); return true; }
  if (a === 'pzhit') { if (o.pid === NET.pid) zmbHurt(o.d | 0); else if (NET.sock) NET.sock.emit('to', { pid: o.pid, m: { t: 'e', k: 'zhurt', d: o.d | 0 } }); return true; }
  if (a === 'tturn') { btoast((o.n || 'Biri') + ' HAİNMİŞ! Gözlerinin önünde dönüştü!', 6); return true; }
  if (a === 'sab') { sabotageHost(o.k); return true; }
  if (a === 'vote') { voteHost(pid || NET.pid, o.v); return true; }
  if (a === 'dsleep') { dinoSleep(); return true; }
  if (a === 'dhome') { const r = RP.get(pid); if (r) { r.zone = 'house'; } S.flags.home = (S.flags.home || 0) + 1; if (humansOut().length === 0) dinoEnd(); else btoast((r ? r.name : 'Biri') + ' portaldan geçti!', 3); return true; }
  if (a === 'order') { teamOrder(o.o, pid); return true; }
  if (a === 'exitcine') { if (!S.flags.exitCine && !CS.on) cineStart('exit'); return true; }
  if (a === 'dogtame') { if (DOG) { DOG.st = 'follow'; DOG.owner = o.pid || pid || NET.pid; S.flags.dogTame = 1; S.flags.dogOwner = DOG.owner; NET.dirty = true; } return true; }
  if (a === 'cup') { const c = CARS[o.i | 0]; if (c) { c.up = (c.up || 0) | (o.b | 0); NET.dirty = true; } return true; }
  if (a === 'qacc') { questAccept(o.i | 0); return true; }
  if (a === 'qpick') { const q = S.flags.q; if (q && !q.have) { q.have = 1; NET.dirty = true; btoast(q.k === 'child' ? 'Elif bulundu! Onu sığınağa götür.' : q.item + ' alındı. Sığınağa götür!', 4); AU.pickup(); } return true; }
  if (a === 'qdrop') { if (S.flags.q) { S.flags.q = null; NET.dirty = true; btoast('Görev bırakıldı.', 2); } return true; }
  if (a === 'upg') { upgradeDo(o.k); return true; }
  if (a === 'sgr') { strangerResolve(o.id, o.give, pid); return true; }
  return false;
}

/* ---------- 1. DOWNED / REVIVE / TURNING ---------- */
const BLEED = 45;
function goDown() {
  if (P.down || !P.alive) return;
  if (P.car) exitCar();
  P.down = true; P.downT = BLEED + (S.flags.up_med ? 15 : 0); P.hp = 1; P.selfRev = 0; BUILD.on = false; P.flOn = P.flOn && P.batt > 0;
  AU.screech(1, 0); AU.hurt(); shake(1.2); $('downed').hidden = false; $('blood').style.opacity = .85;
  if (S.inv.w.pistol) P.w = 'pistol'; else P.w = 'fist';
  say('Sen', 'Ahh... vuruldum... yardım edin!', 3);
  relay({ k: 'down' });
}
function reviveMe(by) {
  if (!P.down) return;
  P.down = false; P.hp = 30; P.selfRev = 0; $('downed').hidden = true; $('blood').style.opacity = 0;
  AU.pickup(); toast(by ? by + ' seni ayağa kaldırdı! (+30 can)' : 'Kendini toparladın. (+25 can)', 3);
  if (!by) P.hp = 25;
}
function updateDowned(dt) {
  if (!P.down) { if (!$('downed').hidden) $('downed').hidden = true; return; }
  P.downT -= dt;
  if (P.selfRev > 0) { P.selfRev -= dt; if (P.selfRev <= 0) { if (S.inv.med > 0) { S.inv.med--; reviveMe(null); return; } } }
  $('downT').textContent = Math.max(0, Math.ceil(P.downT)) + ' sn' + (P.selfRev > 0 ? ' · kendini sarıyorsun... ' + Math.ceil(P.selfRev) : '');
  $('blood').style.opacity = .55 + .3 * Math.sin(T * 3);
  if (P.downT <= 0) {
    P.down = false; $('downed').hidden = true;
    if (isMP()) hostDo('turn', { x: r2(P.x), z: r2(P.z), n: (MYNAME || 'Oyuncu') });
    die();
  }
}
// who on the team is lying on the ground and near me (for the E prompt)
const REVINT = { id: 'rev', hold: 3, label: () => 'Ayağa kaldır: ' + (REVINT.r ? REVINT.r.name : ''), fn: () => { const r = REVINT.r; if (!r) return; hostDo('rev', { pid: r.pid, by: MYNAME || 'Takım arkadaşın' }); unlock('kurtar'); r.down = false; AU.pickup(); toast(r.name + ' ayağa kalktı!', 2); } };
// AI teammates come and pick you up
function allyRevive(a, dt) {
  if (!P.down || P.zone !== 'out' || a.mode === 'hold') return false;
  const d = Math.hypot(P.x - a.x, P.z - a.z);
  if (d > 1.4) { moveEnt(a, P.x, P.z, 5, dt, .3); a.spd = 5; a.ph += dt * 12; return true; }
  a.spd = 0; a.yaw = lerpA(a.yaw, Math.atan2(-(P.x - a.x), -(P.z - a.z)), dt * 6);
  a.revT = (a.revT || 0) + dt;
  if (a.revT > 4) { a.revT = 0; reviveMe(a.name); say(a.name, pick(['Kalk! Kalk hadi, buradan gidiyoruz!', 'Seni bırakmam. Tut elimi!', 'Kanaman var ama yaşayacaksın. Yürü!']), 3); }
  return true;
}

/* ---------- 2. WALKIE-TALKIE ---------- */
const RADIO = { on: false, lastRx: 0, noiseT: 0 };
function radioPTT(on) {
  if (on && !S.inv.walkie) { toast('Telsizin yok. Üretim (K) menüsünden yapabilirsin.', 2.5); return; }
  if (on && !VC.enabled) { toggleMic(true); }
  if (RADIO.on === on) return; RADIO.on = on; relay({ k: 'vr', on: on ? 1 : 0 });
  AU.noise(.12, .25, 0, 2500, 1800, 1, 'bandpass', .01, .05);
  const b = document.querySelector('[data-k=radio]'); if (b) b.classList.toggle('act', on);
  if (on) toast('TELSİZ: konuşuyorsun... herkes duyuyor (zombiler de)', 1.5);
}
function radioRx() {
  if (T - RADIO.lastRx > .8) AU.play('static', .22, 0, 1.4);
  RADIO.lastRx = T;
  // the receiver crackles out loud: mutants nearby hear it
  if (P.zone === 'out' && T - RADIO.noiseT > 1.2) { RADIO.noiseT = T; noise(P.x, P.z, 9, P); }
}

/* ---------- 3. NIGHT EVENTS ---------- */
const NEV = {
  fog: { n: 'ÖLÜ SİS', d: 'Yoğun bir sis çöktü. Göz gözü görmüyor... onlar seni koklayarak bulur.' },
  blackout: { n: 'KARARTMA', d: 'Bütün ışıklar söndü. Sığınağın jeneratörü bile tekliyor.' },
  rain: { n: 'RADYOAKTİF YAĞMUR', d: 'Gökten zehir yağıyor: maskesiz dışarıda kalma. Yağmur sesleri seni de gizler.' },
  knock: { n: 'KAPIDAKİ DEV', d: 'Bir dev sığınağın kapısını yumrukluyor. Çelik kapın yoksa bütün gece uyuyamayacaksın.' },
  swarm: { n: 'SÜRÜ GÖÇÜ', d: 'Yüzlercesi şehrin içinden geçiyor. Saklan ve ses çıkarma.' }
};
const nevOn = k => S.flags.nevD === S.day && S.flags.nev === k && (S.clock > 19.5 || S.phase === 'siege');
function nightEventsHost() {
  if (isClient() || S.phase !== 'day' || S.day < 6) return;
  if (S.clock > 19.5 && S.flags.nevD !== S.day) {
    S.flags.nevD = S.day; S.flags.nev = R() < .2 ? null : pick(Object.keys(NEV)); NET.dirty = true;
    if (S.flags.nev === 'knock') { const m = spawnMon('brute', rr(-6, 6), -26); if (m) { m.state = 'invest'; m.tx = 0; m.tz = -6; m.knock = 1; } }
    if (S.flags.nev === 'swarm') { const a = R() * TAU; for (let i = 0; i < 16; i++) { const x = Math.cos(a) * 160 + rr(-14, 14) + 40, z = Math.sin(a) * 160 + rr(-14, 14) + 40, m = spawnMon(R() < .6 ? 'stalker' : 'crawler', x, z); if (m) { m.state = 'invest'; m.tx = 40 - Math.cos(a) * 160; m.tz = 40 - Math.sin(a) * 160; } } }
  }
}
function nightEventsClient(dt) {
  if (S.flags.nevD === S.day && S.flags.nev && S.nevShown !== S.day && S.clock > 19.5) { S.nevShown = S.day; const e = NEV[S.flags.nev]; AU.play('static', .4); setTimeout(() => { locBig(e.n); toast(e.d, 7); AU.stinger(); }, 600); }
  // rain: radiation outside, unless masked
  if (nevOn('rain') && !isDino() && P.zone === 'out' && !P.maskOn) P.rad = (P.rad || 0) + dt * 1.6;
  // knocking at the door while you are in the bunker
  if (nevOn('knock') && P.zone === 'bunker' && S.phase === 'day') { S.knockT = (S.knockT || 0) - dt; if (S.knockT <= 0) { S.knockT = rr(3, 8); const n = 1 + (R() * 3 | 0); for (let i = 0; i < n; i++) setTimeout(() => { AU.bang(); AU.play('thud', .9); shake(.5); S.flicker = .3; }, i * 380); if (R() < .3) setTimeout(() => AU.roar(.5), 1300); } }
}

/* ---------- 4. STRANGERS ---------- */
const STRANGERS = []; let SGID = 0;
const SG_LINES = {
  good: ['Lütfen... iki gündür bir şey yemedim...', 'Ateş etme! İnsanım! Sadece biraz yiyecek...', 'Kızım hasta... bir ilk yardım çantan var mı?'],
  trap: ['Arkadaşım yaralı, şurada! Yardım et, lütfen!', 'Gel, gel... sana bir şey göstereceğim...', 'Yiyeceğin varsa paylaşalım, ben de sana mermi veririm...'],
  mimic: ['Y-y-yardım... et... yardım et bana...', 'Lütfen... lüt... lütfen... gel... yakına gel...', 'Bana... bak... ben... insanım... insa-nım...']
};
function strangersHost(dt) {
  if (isClient()) return;
  for (let i = STRANGERS.length - 1; i >= 0; i--) {
    const s = STRANGERS[i]; s.life -= dt;
    const near = nearestHumanDist(s.x, s.z);
    if (s.st === 'leave') { const f = fwd(s.yaw); s.x -= f[0] * 4 * dt; s.z -= f[1] * 4 * dt; s.spd = 4; if (near > 60 || s.life < -20) { STRANGERS.splice(i, 1); NET.dirty = true; } continue; }
    if (s.life <= 0 || near > 140) { STRANGERS.splice(i, 1); NET.dirty = true; continue; }
    if (s.kind === 'mimic' && near < 3.4) { mimicReveal(s); STRANGERS.splice(i, 1); NET.dirty = true; continue; }
  }
  if (S.phase !== 'day' || S.day < 6 || STRANGERS.length) return;
  S.sgT = (S.sgT == null ? rr(40, 80) : S.sgT) - dt; if (S.sgT > 0) return; S.sgT = rr(90, 170);
  const hs = humansOut(); if (!hs.length) return; const h = pick(hs);
  for (let k = 0; k < 10; k++) {
    const a = R() * TAU, d = rr(28, 50), x = h.x + Math.sin(a) * d, z = h.z + Math.cos(a) * d;
    if (x < WX0 + 20 || x > WX1 - 20 || z < WX0 + 20 || z > WX1 - 20 || blocked(x, z, .6)) continue;
    const r = R(), kind = r < .45 ? 'good' : r < .72 ? 'trap' : 'mimic';
    STRANGERS.push({ id: ++SGID, x, z, yaw: Math.atan2(-(h.x - x), -(h.z - z)) + (kind === 'mimic' ? Math.PI * .8 : 0), kind, model: R() * 6 | 0, st: 'idle', life: 360, spd: 0 });
    NET.dirty = true; return;
  }
}
function mimicReveal(s) {
  const m = spawnMon('helper', s.x, s.z); if (m) { m.state = 'chase'; m.yaw = s.yaw; }
  AU.scream(1.4, 0); shake(1); hev('jump'); jumpscare();
  bsay('???', 'İnsan değildi... ONLARDAN BİRİYDİ!', 3, 'creepy');
}
function strangerResolve(id, give, pid) {
  const s = STRANGERS.find(q => q.id === id); if (!s || s.st === 'leave') return;
  const i = S.inv;
  if (s.kind === 'mimic') { mimicReveal(s); STRANGERS.splice(STRANGERS.indexOf(s), 1); NET.dirty = true; return; }
  if (give === 'none') { s.st = 'leave'; bsay('Yabancı', s.kind === 'trap' ? 'Pişman olacaksın...' : 'Anladım... Allah yardımcın olsun.', 2.5); NET.dirty = true; return; }
  if (s.kind === 'good') {
    const r = R(); let txt;
    if (r < .35) { const c = 60 + (R() * 120 | 0); i.cash += c; txt = c + '₺'; }
    else if (r < .6) { i.ammo.r += 15; i.ammo.p += 12; txt = '15 tüfek + 12 tabanca mermisi'; }
    else if (r < .8) { i.med += 2; i.filters += 2; txt = '2 ilk yardım ve 2 filtre'; }
    else if (!i.nvg) { i.nvg = 1; txt = 'GECE GÖRÜŞ GÖZLÜĞÜ'; } else { i.flares += 4; txt = '4 işaret fişeği'; }
    bsay('Yabancı', 'Sağ ol... Bunu al, bana artık lazım değil.', 3); btoast('Yabancı teşekkür etti: +' + txt, 4);
  } else {
    const st = Math.round(i.cash * .25); i.cash -= st;
    bsay('Yabancı', 'Teşekkürler, ENAYİ! GELİN BURAYA, YEMEK BURADA!', 3);
    noise(s.x, s.z, 80, null, true); AU.tone('sawtooth', 260, 180, .7, .5, 0, .6, .03, 0, [6, 8]);
    for (let k = 0; k < 4; k++) { const a = R() * TAU, m = spawnMon('stalker', s.x + Math.sin(a) * 22, s.z + Math.cos(a) * 22); if (m) { m.state = 'invest'; m.tx = s.x; m.tz = s.z; } }
    btoast('Tuzaktı! Yabancı bağırıp zombileri çağırdı' + (st ? ' ve ' + st + '₺ çalıp kaçtı!' : '!'), 5);
  }
  s.st = 'leave'; s.yaw += Math.PI; NET.dirty = true;
}
function strangerTalk(s) {
  if (s.kind === 'mimic' && !isClient()) { mimicReveal(s); STRANGERS.splice(STRANGERS.indexOf(s), 1); NET.dirty = true; return; }
  const line = pick(SG_LINES[s.kind || 'good'] || SG_LINES.good);
  panel(`<h2>Yabancı</h2><p class="${(s.kind === 'mimic') ? 'creepy' : ''}">"${line}"</p><p class="dim">Bazıları gerçekten yardım ister. Bazıları tuzak kurar. Bazıları da... insan değildir. Gözlerine bak: göz kırpıyor mu?</p>
  <div class="row"><button data-a="sgr" data-v="${s.id}:food" ${S.inv.food ? '' : 'disabled'}>1 yiyecek ver</button><button data-a="sgr" data-v="${s.id}:med" ${S.inv.med ? '' : 'disabled'}>İlk yardım ver</button><button data-a="sgr" data-v="${s.id}:none">Uzaklaş</button></div>`);
}
function strangerGive(v) {
  const [id, g] = v.split(':'); closePanel();
  if (g === 'food') { if (!S.inv.food) return; S.inv.food--; } else if (g === 'med') { if (!S.inv.med) return; S.inv.med--; }
  NET.dirty = true; hostDo('sgr', { id: +id, give: g });
}
const SGINT = { id: 'sg', hold: 0, label: () => 'Yabancıyla konuş', fn: () => { if (SGINT.s) strangerTalk(SGINT.s); } };

/* ---------- 5. QUESTS ---------- */
const Q_FETCH = [['hosp', 'insülin kutusu', 'Doktor Nesrin: "Hastaneden insülin kutusunu getirin, bir çocuk ölüyor."'], ['police', 'cephane kasası', 'Komiser Ali: "Karakolun arka odasında mühürlü bir cephane kasası var."'], ['super', 'bebek maması', 'Telsizden bir anne: "Süpermarkette bebek maması kalmış olmalı..."'], ['gas', 'jeneratör yakıtı', 'Rıza: "Benzinlikten bir bidon yakıt getir, pazar karanlıkta kalmasın."'], ['base', 'askeri harita', 'Kuzey Tahliye: "Üsteki harekat haritasını kurtarın. Ana\'nın yuvası işaretli."'], ['mall', 'pil kolisi', 'Rıza: "AVM\'nin deposunda bir koli pil var. İyi para veririm."'], ['farm', 'tohum çuvalı', 'Yaşlı çiftçi: "Çiftlikteki tohumlar... yeniden ekmeye başlamalıyız."'], ['church', 'kilise defteri', 'Ahmet: "Kilisedeki defterde hayatta kalanların listesi var."']];
function questOffers(day) {
  let seed = day * 9301 + 49297; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const L = [];
  const f = Q_FETCH[Math.floor(rnd() * Q_FETCH.length)];
  L.push({ k: 'fetch', lm: f[0], item: f[1], t: f[2], rw: 70 + Math.round(day * 2.5) });
  const r = rnd();
  if (r < .34) { const lm = ['mall', 'church', 'camp', 'metro', 'farm'][Math.floor(rnd() * 5)]; L.push({ k: 'child', lm, item: 'Elif', t: 'Kayıp çocuk: "Elif, 8 yaşında. En son ' + LANDMARKS.find(l => l.id === lm).name + ' civarında görüldü."', rw: 150 + day * 3 }); }
  else if (r < .7) { const n = 10 + Math.round(day / 4); L.push({ k: 'hunt', n, t: 'Rıza: "Pazarın yolunu temizle: ' + n + ' zombi öldür."', rw: 60 + n * 6 }); }
  else L.push({ k: 'giant', n: 1, t: 'Kuzey Tahliye: "Bir dev öldürün. Kalbini getirin, araştıracağız."', rw: 220 + day * 3 });
  return L;
}
function questAccept(i) {
  if (S.flags.q) return; const o = questOffers(S.day)[i]; if (!o) return;
  const q = Object.assign({ have: 0, d: S.day }, o);
  if (o.lm) { const l = LANDMARKS.find(x => x.id === o.lm); const a = R() * TAU, r = l.r * rr(.3, .6); collide(l.x + Math.sin(a) * r, l.z + Math.cos(a) * r, .8); q.x = r2(CX); q.z = r2(CZ); }
  S.flags.q = q; NET.dirty = true; btoast('Yeni görev: ' + questName(q), 4);
}
function questName(q) { return q.k === 'fetch' ? q.item + ' getir (' + LANDMARKS.find(l => l.id === q.lm).name + ')' : q.k === 'child' ? 'Kayıp Elif\'i bul' : q.k === 'hunt' ? q.n + ' zombi öldür (' + (q.have || 0) + '/' + q.n + ')' : 'Bir dev öldür'; }
function questKill(m) { const q = S.flags.q; if (!q) return; if (q.k === 'hunt') { q.have = (q.have || 0) + 1; NET.dirty = true; if (q.have >= q.n) questDone(); } else if (q.k === 'giant' && m.type === 'brute') questDone(); }
function questDone() {
  const q = S.flags.q; if (!q) return; S.flags.q = null; const i = S.inv;
  i.cash += q.rw; const extra = pick([['ammo', () => { i.ammo.r += 10; i.ammo.p += 12; }, '10 tüfek + 12 tabanca mermisi'], ['med', () => i.med += 2, '2 ilk yardım'], ['filt', () => i.filters += 2, '2 filtre'], ['fl', () => i.flares += 3, '3 işaret fişeği']]);
  extra[1](); S.morale = Math.min(100, S.morale + 8); NET.dirty = true;
  btoast('GÖREV TAMAMLANDI: +' + q.rw + '₺, ' + extra[2], 5); AU.stinger();
}
function questsHost() {
  if (isClient()) return; const q = S.flags.q; if (!q || !q.have || (q.k !== 'fetch' && q.k !== 'child')) return;
  if (P.zone === 'bunker' || [...RP.values()].some(r => r.zone === 'bunker')) questDone();
}
function questBoard() {
  const q = S.flags.q, offers = questOffers(S.day);
  panel(`<h2>Görev panosu <small class="dim">· Gün ${S.day}</small></h2>
  ${q ? `<h3>Aktif görev</h3><div class="ic"><b>${ic('target')}${questName(q)}</b><span>${q.t}</span><span>${q.have && (q.k === 'fetch' || q.k === 'child') ? 'ELİNDE! Sığınağa getir.' : 'Ödül: ' + q.rw + '₺ + ekstra'}</span><button data-a="qdrop">Görevi bırak</button></div>`
      : `<h3>Bugünün görevleri</h3><div class="igrid">${offers.map((o, k) => `<div class="ic"><b>${ic(o.k === 'hunt' || o.k === 'giant' ? 'skull' : o.k === 'child' ? 'user' : 'package')}${o.k === 'fetch' ? o.item : o.k === 'child' ? 'Kayıp çocuk' : o.k === 'hunt' ? o.n + ' zombi' : 'Dev avı'}</b><span>${o.t}</span><span class="cost"><em>${o.rw}₺ + ekstra</em></span><button data-a="qacc" data-v="${k}">Kabul et</button></div>`).join('')}</div>`}
  <p class="dim">Görevler her sabah yenilenir. Konum haritada sarı hedefle işaretlenir.</p><div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}
const QINT = { id: 'qi', hold: 1, label: () => S.flags.q && S.flags.q.k === 'child' ? 'Elif\'i kucağına al' : 'Al: ' + (S.flags.q ? S.flags.q.item : ''), fn: () => hostDo('qpick') };

/* ---------- 6. BUNKER UPGRADES + CCTV ---------- */
const UPG = [
  { k: 'bed', n: 'Ranzalar', ic: 'home', c: { wood: 8, cloth: 4 }, d: 'Uyurken +20 ekstra can, moral daha az düşer' },
  { k: 'med', n: 'Revir', ic: 'first-aid-kit', c: { metal: 6, cloth: 6, chem: 4 }, d: 'Her 3 günde 1 ilk yardım üretir, yerde kanama süresi +15 sn' },
  { k: 'shop', n: 'Atölye', ic: 'tools', c: { metal: 10, wood: 6 }, d: 'Bütün üretim tarifleri %25 daha ucuz' },
  { k: 'door', n: 'Çelik kapı', ic: 'shield', c: { metal: 14, chem: 2 }, d: 'Kapıdaki dev seni uyutmamazlık edemez, kuşatmada 2 zombi daha az' },
  { k: 'cam', n: 'Güvenlik kamerası', ic: 'target', c: { metal: 4, chem: 2, batt: 3 }, d: 'Sığınaktan dışarıyı izle: gelen sürüyü önceden gör' }
];
function upgradePanel() {
  panel(`<h2>Sığınağı geliştir</h2><div class="igrid">${UPG.map(u => { const has = !!S.flags['up_' + u.k], can = !has && Object.entries(u.c).every(([k, v]) => crafty(k, v));
    return `<div class="ic cr ${has ? 'sel' : can ? '' : 'off'}"><b>${ic(u.ic)}${u.n}</b><span>${u.d}</span><span class="cost">${has ? '<em>KURULDU</em>' : Object.entries(u.c).map(([k, v]) => `<em class="${crafty(k, v) ? '' : 'no'}">${v} ${RES_N[k]}</em>`).join(' ')}</span>${has ? '' : `<button data-a="upg" data-v="${u.k}" ${can ? '' : 'disabled'}>Kur</button>`}</div>`; }).join('')}</div>
  <div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}
function upgradeBuy(k) {
  const u = UPG.find(x => x.k === k); if (!u || S.flags['up_' + k]) return;
  if (!Object.entries(u.c).every(([kk, v]) => crafty(kk, v))) { toast('Malzeme yetersiz', 1.5); return; }
  for (const [kk, v] of Object.entries(u.c)) S.inv[kk] -= v; NET.dirty = true;
  AU.chop(); setTimeout(() => AU.metal(), 300); hostDo('upg', { k }); closePanel(); toast(u.n + ' kuruldu!', 3);
}
function upgradeDo(k) { if (UPG.some(u => u.k === k)) { S.flags['up_' + k] = 1; NET.dirty = true; } }
const CCTV = { on: false };
function cctvToggle(on) {
  CCTV.on = on; S.cctv = on; document.body.classList.toggle('cctv', on); $('cctvo').hidden = !on;
  if (on) { AU.play('static', .3); toast('Kamera 1 · çıkmak için E / dokun', 2); }
}
let UPGM = null;
function upgradeMeshes() {
  if (!UPGM && typeof G !== 'undefined' && G.bunker) {
    UPGM = {};
    const mk = (w, h, d, col, em, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: col, roughness: .7, emissive: em || 0, emissiveIntensity: em ? 1.4 : 0 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.bunker.add(m); m.visible = false; return m; };
    UPGM.cam = mk(.7, .45, .08, 0x111111, 0x4a8a5a, 503.4, 1.55, -4.85);
    UPGM.shop = mk(1.6, .9, .7, 0x5a4a3a, 0, 503.4, .45, 4.2);
    UPGM.med = mk(1.2, .5, .6, 0xdedad0, 0, 497.2, .3, 3.9);
    UPGM.door = mk(.12, 2.3, 1.6, 0x6a7078, 0, 494.1, 1.15, 0);
    UPGM.board = mk(1.2, .9, .05, 0x8a6a4a, 0, 497.4, 1.5, -4.86);
    UPGM.board.visible = true;
  }
  if (UPGM) for (const k of ['cam', 'shop', 'med', 'door']) UPGM[k].visible = !!S.flags['up_' + k];
}

/* ---------- 7. NIGHT VISION ---------- */
function toggleNV() {
  if (!S.inv.nvg) { toast('Gece görüş gözlüğün yok. Üretim (K) ya da askeri üs.', 2.5); return; }
  if (!P.nv && P.batt <= 0) { if (S.inv.batt > 0) { S.inv.batt--; P.batt = 100; } else { toast('Pil bitti', 1.5); return; } }
  P.nv = !P.nv; AU.tone('sine', 1800, 2600, .25, .12, 0, .05, .2, 0);
  document.body.classList.toggle('nv', P.nv);
  const b = document.querySelector('[data-k=nv]'); if (b) b.classList.toggle('act', P.nv);
}
function updateNV(dt) {
  if (!P.nv) return; P.batt -= dt * .55;
  if (P.batt <= 0) { P.batt = 0; P.nv = false; document.body.classList.remove('nv'); toast('Gece görüşün pili bitti', 2); }
}

/* ---------- 8. FLARES ---------- */
const FLARES = [];
function throwFlare() {
  if (!S.inv.flares) { toast('İşaret fişeğin yok. Üretim (K): kimyasal + kumaş.', 2.5); return; }
  if (!canAct() || P.car || P.down) return;
  S.inv.flares--; NET.dirty = true;
  const cp = Math.cos(P.pitch), f = fwd(P.yaw), sp = 15;
  const m = { x: r2(P.x + f[0] * .6), y: P.eye - .2, z: r2(P.z + f[1] * .6), vx: r2(f[0] * cp * sp), vy: r2(Math.sin(P.pitch) * sp + 4), vz: r2(f[1] * cp * sp) };
  flareSpawn(m, true); relay(Object.assign({ k: 'flare' }, m)); vmAction('swing', .4); AU.swing && AU.swing();
}
function flareSpawn(m, mine) {
  const L = { x: m.x, y: m.y, z: m.z, c: [3.2, .35, .18], fl: .35, on: true, zone: 'out' }; LIGHTS.push(L);
  FLARES.push({ x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, t: 0, L, nT: 0 });
  AU.noise(2.2, .35, 0, 4200, 2600, 1, 'highpass', .05, .6);
}
function updateFlares(dt) {
  for (let i = FLARES.length - 1; i >= 0; i--) {
    const f = FLARES[i]; f.t += dt;
    if (f.y > .06 || f.vy > 0) { f.vy -= 14 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; collide(f.x, f.z, .1); if (Math.abs(CX - f.x) + Math.abs(CZ - f.z) > .001) { f.vx *= -.3; f.vz *= -.3; f.x = CX; f.z = CZ; } if (f.y < .06) { f.y = .06; f.vy = Math.abs(f.vy) > 3 ? -f.vy * .3 : 0; f.vx *= .5; f.vz *= .5; } }
    f.L.x = f.x; f.L.y = f.y + .5; f.L.z = f.z;
    if (P.zone === 'out' && R() < .7) part(f.x, f.y + .05, f.z, rr(-.6, .6), rr(1, 2.5), rr(-.6, .6), .45, [1, .25, .12], 10, 5, true);
    if (P.zone === 'out' && R() < .25) part(f.x, f.y + .2, f.z, rr(-.2, .2), rr(.6, 1.2), rr(-.2, .2), 2.2, [.45, .25, .25], 36, -.3, false, 1.5);
    // mutants are drawn to the hiss and light
    f.nT -= dt; if (f.nT <= 0 && !isClient()) { f.nT = 1.5; for (const m of MONS) if (m.alive && m.type !== 'boss' && Math.hypot(m.x - f.x, m.z - f.z) < 45 && m.state !== 'attack') { m.state = 'invest'; m.tx = f.x + rr(-1, 1); m.tz = f.z + rr(-1, 1); m.alertT = 8; } }
    if (f.t > 32) { f.L.on = false; const k = LIGHTS.indexOf(f.L); if (k >= 0) LIGHTS.splice(k, 1); FLARES.splice(i, 1); }
  }
}

/* ---------- dynamic interactions ---------- */
function dynInteract(f, bd) {
  let best = null;
  const tryIt = (it, x, z, r) => { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); if (d > r) return; const dot = d > .01 ? (dx * f[0] + dz * f[1]) / d : 1; if (dot < .2 && d > 1) return; const sc = d * (1.7 - dot); if (sc < bd) { bd = sc; best = it; } };
  if (P.zone === 'out') {
    for (const r of RP.values()) if (r.down && r.zone === 'out') { REVINT.r = r; tryIt(REVINT, r.x, r.z, 2.2); }
    for (const s of STRANGERS) if (s.st !== 'leave') { const save = best; tryIt(SGINT, s.x, s.z, 2.6); if (best === SGINT && save !== SGINT) SGINT.s = s; }
    const q = S.flags.q; if (q && q.x != null && !q.have && (q.k === 'fetch' || q.k === 'child')) tryIt(QINT, q.x, q.z, 2.4);
    for (const h of HIDES) if (Math.abs(h.x - P.x) < 2.2 && Math.abs(h.z - P.z) < 2.2) { const save = best; tryIt(HIDEINT, h.x, h.z, 2); if (best === HIDEINT && save !== HIDEINT) HIDEINT.h = h; }
  }
  if (DOG && DOG.zone === P.zone) { tryIt(DOGINT, DOG.x, DOG.z, 2.8);
  }
  const dn = dinoInteract(f, bd); if (dn) return dn;
  return best ? { it: best, sc: bd } : null;
}

/* ---------- per-frame ---------- */
let SGCH = [], QCH = null;
function updateFeatures(dt) {
  updateDowned(dt); updateNV(dt); updateFlares(dt);
  nightEventsHost(); nightEventsClient(dt); strangersHost(dt); questsHost();
  upgradeMeshes();
  if (CCTV.on && (P.zone !== 'bunker' || S.ui)) cctvToggle(false);
  if (CCTV.on) $('cctvt').textContent = 'KAMERA 1 · GÜN ' + S.day + ' · ' + String(Math.floor(S.clock % 24)).padStart(2, '0') + ':' + String(Math.floor((S.clock % 1) * 60)).padStart(2, '0') + ' · ' + MONS.filter(m => m.alive && Math.hypot(m.x, m.z + 10) < 50).length + ' HAREKET';
}
function renderFeatures(zone) {
  if (zone !== 'out') return;
  for (const s of STRANGERS) { const ch = charFor(s, RIG.players[s.model % RIG.players.length]); ch.setGun(null); ch.update(DT, { x: s.x, z: s.z, yaw: s.yaw, spd: s.spd || 0, crouch: false, stun: s.kind === 'mimic' ? .15 + .15 * Math.sin(T * 13) : 0, blood: s.kind === 'good' ? .2 : 0 }); }
  const q = S.flags.q;
  if (q && q.x != null && !q.have && q.k === 'child') { if (!QCH) QCH = { s: 1 }; const ch = charFor(QCH, RIG.child); ch.setGun(null); ch.update(DT, { x: q.x, z: q.z, yaw: T * .2, spd: 0, crouch: true }); }
  if (q && q.x != null && !q.have && q.k === 'fetch') { if (!S._qm) { S._qm = new THREE.Mesh(MESH.crate, worldMat({ rough: .6, glow: true })); G.town.add(S._qm); } S._qm.visible = true; S._qm.position.set(q.x, 0, q.z); S._qm.material.userData.glow.value = .5 + .4 * Math.sin(T * 4); }
  else if (S._qm) S._qm.visible = false;
}
