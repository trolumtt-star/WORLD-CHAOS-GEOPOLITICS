/* ================= GAME MODES =================
   difficulty · hardcore · custom rules · secret traitor · playing as a zombie
   leaderboard · achievements · death camera · photo mode */

/* ---------- new-game options ---------- */
SET.ng = Object.assign({ diff: 1, hc: 0, traitor: 0, melee: 0, nolight: 0, halffood: 0 }, SET.ng || {});
const DIFF_N = ['Kolay', 'Normal', 'Kabus'];
const DIFF = () => (S && S.flags && S.flags.diff != null ? S.flags.diff : 1);
const DK = (a, b, c) => [a, b, c][DIFF()];
function newGamePanel(lobby) {
  const g = SET.ng, tg = (k, n, d) => `<div class="setrow"><span>${n}<small>${d}</small></span><button data-a="ngopt" data-v="${k}">${g[k] ? 'Açık' : 'Kapalı'}</button></div>`;
  panel(`<h2>${lobby ? 'Oyun kuralları' : 'Yeni oyun'}</h2>
  <div class="setrow"><span>Evren<small>${g.world === 'dino' ? 'Zaman makinesi bozuldu: 68 milyon yıl önce, dinozorlarla dolu bir ormanda 100 gün.' : 'Nükleer kıyamet, kör zombiler, 100 gün.'}</small></span><button data-a="ngopt" data-v="world">${g.world === 'dino' ? 'Dinozor Çağı' : 'Zombi Kıyameti'}</button></div>
  <div class="setrow"><span>Zorluk<small>${['Daha az ve zayıf zombi, kısa geceler.', 'Dengeli.', 'Zombiler %50 daha çok ve güçlü, geceler uzun. Önerilmez.'][g.diff]}</small></span><button data-a="ngopt" data-v="diff">${DIFF_N[g.diff]}</button></div>
  ${tg('hc', 'Hardcore', 'Ölürsen kayıt silinir, en baştan başlarsın. Ekipte ölen herkes zombi olarak kalır.')}
  ${tg('traitor', 'Gizli hain', 'Biri gizlice enfekte. Sabotaj yapar, sonra dönüşür. Tek kişilikte bir ekip arkadaşın enfekte olur.')}
  <h3>Özel kurallar</h3>
  ${tg('melee', 'Sadece yakın dövüş', 'Ateşli silah kullanılamaz.')}${tg('nolight', 'Fener yok', 'El feneri ve gece görüş çalışmaz.')}${tg('halffood', 'Kıtlık', 'Her gece 1,5 kat yemek ve su gerekir.')}
  <div class="row">${lobby ? '<button data-a="rulesok">Kaydet</button>' : '<button data-a="ngstart">Başla</button><button class="ghost" data-a="close">Geri</button>'}</div>`, 'invp');
}
function ngOpt(k) { const g = SET.ng; if (k === 'world') g.world = g.world === 'dino' ? 'zombie' : 'dino'; else if (k === 'diff') g.diff = (g.diff + 1) % 3; else g[k] = g[k] ? 0 : 1; saveSet(); newGamePanel($('panel').dataset.lobby === '1'); }
function applyGameOpts() {
  const g = SET.ng; Object.assign(S.flags, { dino: !isClient() && g.world === 'dino' ? 1 : 0, diff: g.diff, hc: g.hc, traitor: g.traitor, r_melee: g.melee, r_nolight: g.nolight, r_half: g.halffood });
  if (g.traitor && !isMP()) { S.flags.aiTr = Math.floor(Math.random() * Math.max(1, ALLY.length)); S.flags.aiTurn = 9 + Math.floor(Math.random() * 6); }
  if (g.traitor && isMP() && NET.host) setTimeout(pickTraitor, 4000);
}

/* ---------- hardcore + leaderboard ---------- */
function hardcoreWipe() { CKPT = null; try { localStorage.removeItem('sn_save'); } catch (e) { } }
function recordRun(end) {
  let L = []; try { L = JSON.parse(localStorage.getItem('sn_lb') || '[]'); } catch (e) { }
  L.push({ d: S.day, k: S.kills, df: DIFF(), hc: S.flags.hc ? 1 : 0, mp: isMP() ? 1 : 0, e: end, t: Date.now() });
  L.sort((a, b) => b.d - a.d || b.k - a.k); L = L.slice(0, 15); try { localStorage.setItem('sn_lb', JSON.stringify(L)); } catch (e) { }
}
function recordsPanel() {
  let L = [], A = {}; try { L = JSON.parse(localStorage.getItem('sn_lb') || '[]'); A = JSON.parse(localStorage.getItem('sn_ach') || '{}'); } catch (e) { }
  const nA = Object.keys(A).length;
  panel(`<h2>Rekorlar</h2>
  <div class="lb">${L.length ? L.map((r, i) => `<div><b>${i + 1}.</b><span>${r.d} gün</span><span>${r.k} zombi</span><span>${DIFF_N[r.df] || ''}${r.hc ? ' · Hardcore' : ''}${r.mp ? ' · Ekip' : ''}</span><span class="dim">${(ENDINGS[r.e] && ENDINGS[r.e].t) || ''}</span></div>`).join('') : '<p class="dim">Henüz kayıt yok. Bir oyunu bitirince burada görünür.</p>'}</div>
  <h3>Başarımlar ${nA}/${ACH.length}</h3><div class="igrid">${ACH.map(a => `<div class="ic ${A[a.id] ? 'sel' : 'off'}"><b>${ic(A[a.id] ? 'target' : 'skull')}${a.n}</b><span>${a.d}</span></div>`).join('')}</div>
  <div class="row"><button data-a="close">Kapat</button></div>`, 'invp');
}

/* ---------- achievements ---------- */
const ACH = [
  { id: 'kan', n: 'İlk kan', d: 'İlk zombini öldür.' }, { id: 'yuz', n: 'Kasap çırağı', d: '100 zombi öldür.' }, { id: 'bin', n: 'Katliam', d: '1000 zombi öldür.' },
  { id: 'g10', n: 'Hâlâ buradayız', d: '10. güne ulaş.' }, { id: 'g50', n: 'Yarı yol', d: '50. güne ulaş.' }, { id: 'g100', n: 'Yüz gün', d: '100. güne ulaş.' },
  { id: 'dev', n: 'Dev avcısı', d: 'Bir dev öldür.' }, { id: 'kasap', n: 'Kasabın kasabı', d: 'Kasap\'ı öldür.' }, { id: 'ana', n: 'Ana\'nın sonu', d: 'Ana\'yı öldür.' },
  { id: 'kurtar', n: 'Kimseyi geride bırakma', d: 'Yerdeki bir arkadaşını kaldır.' }, { id: 'sakla', n: 'Saklambaç', d: 'Kasap 3 metre yakınındayken saklanıp kurtul.' },
  { id: 'kopek', n: 'Sadık dost', d: 'Bir köpek evcilleştir.' }, { id: 'hain', n: 'Hain avcısı', d: 'Oylamayla gerçek haini sığınaktan at.' },
  { id: 'gece', n: 'Gece kuşu', d: 'Bir geceyi sabaha kadar dışarıda geçir.' }, { id: 'sessiz', n: 'Sessiz ölüm', d: '5 gün boyunca hiç ateş etme (ama zombi öldür).' },
  { id: 'tahliye', n: 'Tahliye', d: 'Helikoptere bin.' }, { id: 'hc100', n: 'Efsane', d: 'Hardcore modda 100. güne ulaş.' }, { id: 'kafa', n: 'Kafa avcısı', d: 'Bir zombinin kafasını kopar.' }
];
function unlock(id) {
  let A = {}; try { A = JSON.parse(localStorage.getItem('sn_ach') || '{}'); } catch (e) { }
  if (A[id]) return; A[id] = Date.now(); try { localStorage.setItem('sn_ach', JSON.stringify(A)); } catch (e) { }
  const a = ACH.find(x => x.id === id); if (!a) return;
  const el = $('ach'); el.innerHTML = `${ic('target')}<div><small>BAŞARIM</small><b>${a.n}</b><span>${a.d}</span></div>`; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  AU.tone('sine', 660, 990, .35, .25, 0, .02, .3, 0); setTimeout(() => AU.tone('sine', 990, 1320, .4, .2, 0, .02, .3, 0), 180);
}
function achTick() {
  if (!S || S.phase === 'menu') return;
  if (S.lastShotDay == null) { S.lastShotDay = S.day; S.killsAtShot = S.kills; }
  if (S.kills >= 1) unlock('kan'); if (S.kills >= 100) unlock('yuz'); if (S.kills >= 1000) unlock('bin');
  if (S.day >= 10) unlock('g10'); if (S.day >= 50) unlock('g50'); if (S.day >= 100) { unlock('g100'); if (S.flags.hc) unlock('hc100'); }
  if (S.flags.bossDead) unlock('ana');
  if (P.zone === 'out' && S.clock >= 29 && S.phase === 'day') unlock('gece');
  if (S.day - (S.lastShotDay || 0) >= 5 && S.kills > (S.killsAtShot || 0)) unlock('sessiz');
}
function onMonsterKilled(m) {
  if (m.type === 'brute') unlock('dev'); if (m.type === 'butcher') unlock('kasap');
  if (m.lastHit && m.lastHit.gore === 'Head' && T - m.lastHit.t < 1 && Q().gore) unlock('kafa');
}

/* ---------- playing as a zombie (multiplayer) ---------- */
function becomeZombie(traitor) {
  if (P.car) exitCar();
  P.zmb = traitor ? 2 : 1; P.zdead = 0; P.alive = true; P.down = false; P.hp = traitor ? 340 : 170; P.flOn = false; P.nv = false; P.hidden = null; BUILD.on = false;
  document.body.classList.remove('nv'); document.body.classList.add('zmb'); $('downed').hidden = true; $('blood').style.opacity = 0;
  if (P.zone !== 'out') { P.zone = 'out'; AU.ambience('out'); }
  const a = R() * TAU; collide(Math.sin(a) * 70, -20 + Math.cos(a) * 70, .5); P.x = CX; P.z = CZ; P.w = 'fist';
  locBig(traitor ? 'HAİN ORTAYA ÇIKTI' : 'ARTIK ONLARDANSIN'); AU.scream(1.2, 0); AU.stinger();
  toast(traitor ? 'Dönüştün! Eski ekibini avla. Güçlüsün ama öldürülebilirsin.' : 'Öldün... ve kalktın. Eski ekibini avla. Her ölümde yeniden doğarsın.' + (S.flags.hc ? '' : ' Sabah tedavi olacaksın.'), 7);
}
function zmbHurt(d) {
  if (!P.zmb || P.zdead) return;
  P.hp -= d; P.hurtT = 1; AU.snarl(1, 0); blood(P.x, 1.3, P.z, 6); shake(.4);
  if (P.hp <= 0) { P.zdead = 4; S.slowmo = 1.5; toast('Vuruldun. Birazdan başka bir yerde kalkacaksın...', 3); }
}
function updateZombiePlayer(dt) {
  if (!P.zmb) return;
  if (P.zdead) { P.zdead -= dt; if (P.zdead <= 0) { P.zdead = 0; becomeZombie(P.zmb === 2); } return; }
  P.zcd = (P.zcd || 0) - dt;
  if ((INP.firePressed || INP.fire) && P.zcd <= 0) {
    INP.firePressed = false; P.zcd = .75; vmAction('swing', .4); AU.snarl(.9, 0); relay({ k: 'zswing' });
    const f = fwd(P.yaw), dmg = P.zmb === 2 ? 34 : 24;
    let hit = null;
    for (const r of RP.values()) if (r.alive && !r.zmb && r.zone === 'out' && !r.hd) { const dx = r.x - P.x, dz = r.z - P.z, d = Math.hypot(dx, dz); if (d < 2 && (dx * f[0] + dz * f[1]) / Math.max(.01, d) > .3) { hit = r; break; } }
    if (hit) { hostDo('zatk', { pid: hit.pid, d: dmg }); blood(hit.x, 1.3, hit.z, 10); }
    else ALLY.forEach((a, i) => { if (!hit && a.alive && a.zone === 'out') { const dx = a.x - P.x, dz = a.z - P.z, d = Math.hypot(dx, dz); if (d < 2 && (dx * f[0] + dz * f[1]) / Math.max(.01, d) > .3) { hit = a; hostDo('zatka', { i, d: dmg }); blood(a.x, 1.3, a.z, 10); } } });
  }
  INP.firePressed = false;
}

/* ---------- secret traitor ---------- */
function pickTraitor() {
  if (!NET.host || !S.flags.traitor) return;
  const ids = [NET.pid, ...RP.keys()]; const pid = pick(ids); S.trP = pid; const turn = S.day + 3 + Math.floor(Math.random() * 3);
  if (pid === NET.pid) becomeTraitor(turn); else if (NET.sock) NET.sock.emit('to', { pid, m: { t: 'e', k: 'traitor', d: turn } });
}
function becomeTraitor(turn) {
  P.traitor = { turn, used: {} };
  panel(`<h2 class="creepy">Sen enfektesin.</h2><p>Kolundaki ısırığı kimse görmedi. Kimseye söyleme.</p><p>Gizlice sabotaj yap: yiyecekleri çürüt, suyu zehirle, radyoyu boz, gece kapıyı açık bırak. <b>${turn}. günden</b> sonra istediğin an dönüşebilirsin.</p><p class="dim">Hain menüsü: J tuşu ya da duraklat menüsü. Ekip seni oylayıp sığınaktan atabilir.</p><div class="row"><button data-a="close">Anlaşıldı</button></div>`);
}
function traitorPanel() {
  const t = P.traitor; if (!t) return; const inB = P.zone === 'bunker', d = S.day;
  const b = (k, n, c) => `<button data-a="sab" data-v="${k}" ${c && t.used[k] !== d ? '' : 'disabled'}>${n}</button>`;
  panel(`<h2 class="creepy">Hain menüsü</h2><p class="dim">Her sabotaj günde bir kez. Sığınakta olman gerekir. Kimse kim yaptığını bilmez.</p>
  <div class="row">${b('food', 'Yiyecekleri çürüt', inB)}${b('water', 'Suyu zehirle', inB)}${b('radio', 'Radyoyu boz', inB)}${b('door', 'Gece kapıyı açık bırak', inB)}</div>
  <div class="row"><button data-a="sab" data-v="turn" ${d >= t.turn ? '' : 'disabled'}>${d >= t.turn ? 'DÖNÜŞ' : 'Dönüşmeye ' + (t.turn - d) + ' gün'}</button><button class="ghost" data-a="close">Kapat</button></div>`);
}
function sabotage(k) {
  const t = P.traitor; if (!t) return; closePanel();
  if (k === 'turn') { if (S.day < t.turn) return; P.traitor = null; hostDo('tturn', { n: MYNAME }); becomeZombie(true); return; }
  if (t.used[k] === S.day || P.zone !== 'bunker') return; t.used[k] = S.day; hostDo('sab', { k }); toast('Yapıldı. Kimse görmedi.', 2);
}
function sabotageHost(k) {
  const i = S.inv;
  if (k === 'food') { i.food = Math.max(0, i.food - 3); btoast('Yiyeceklerin bir kısmı çürümüş! Konserveler delinmiş... Aranızda HAİN var.', 5); }
  if (k === 'water') { i.water = Math.max(0, i.water - 3); btoast('Su bidonlarına bir şey karışmış! Birini dökmek zorunda kaldınız.', 5); }
  if (k === 'radio') { S.flags.radioBroken = S.day; btoast('Radyonun kabloları kopartılmış! Bugün yayın yok.', 5); }
  if (k === 'door') { S.flags.doorOpen = S.day; }
  NET.dirty = true;
}
function votePanel() {
  const L = isMP() ? [{ pid: NET.pid, name: MYNAME + ' (sen)' }, ...[...RP.values()].filter(r => r.alive && !r.zmb).map(r => ({ pid: r.pid, name: r.name }))] : ALLY.map((a, i) => a.alive ? { pid: 'ai' + i, name: a.name } : null).filter(Boolean);
  panel(`<h2>Oylama</h2><p>${isMP() ? 'Kimin enfekte olduğunu düşünüyorsunuz? Çoğunluk oyu alan sığınaktan atılır (2 gün giremez).' : 'Birinden şüpheleniyor musun? Kovarsan ekipten ayrılır.'}</p>
  <div class="row">${L.map(p => `<button data-a="vote" data-v="${p.pid}">${escH(p.name)}</button>`).join('')}</div><div class="row"><button class="ghost" data-a="close">Vazgeç</button></div>`);
}
function voteHost(voter, target) {
  if (!S.votes || S.votes.d !== S.day) S.votes = { d: S.day, v: {} };
  S.votes.v[voter] = target; const cnt = {}; for (const k in S.votes.v) cnt[S.votes.v[k]] = (cnt[S.votes.v[k]] || 0) + 1;
  const n = 1 + [...RP.values()].filter(r => r.alive && !r.zmb).length, need = Math.floor(n / 2) + 1;
  const nm = target === NET.pid ? MYNAME : (RP.get(target) || {}).name || '?';
  btoast(`Oy verildi: ${nm} (${cnt[target]}/${need})`, 3);
  if (cnt[target] >= need) {
    S.votes.v = {}; const guilty = target === S.trP;
    btoast(`${nm} sığınaktan atıldı! ${guilty ? 'Kolunda ısırık izi vardı... DOĞRU KARAR.' : 'Masummuş... Hain hâlâ aranızda.'}`, 6);
    if (guilty) { hev('ach', { id: 'hain' }); unlock('hain'); }
    if (target === NET.pid) exileMe(); else if (NET.sock) NET.sock.emit('to', { pid: target, m: { t: 'e', k: 'exile' } });
  }
}
function exileMe() { P.exiled = S.day + 2; if (P.zone === 'bunker') { P.zone = 'out'; P.x = 0; P.z = -6; AU.ambience('out'); } toast('Ekip seni dışarı attı. 2 gün sığınağa giremezsin.', 6); }
function aiTraitorTick() {
  if (isMP() || !S.flags.traitor || S.flags.aiTr == null) return;
  const a = ALLY[S.flags.aiTr]; if (!a || !a.alive) return;
  if (a.zone === P.zone && R() < DT * .02) say(a.name, pick(['*öksürük* ...iyiyim, iyiyim.', 'Kolum mu? Bir yere sürttüm sadece.', 'Biraz ateşim var galiba...', 'Bana öyle bakma. İyiyim dedim.']), 3);
  if (S.day >= S.flags.aiTurn && a.zone === 'out' && dayK() < .45 && P.zone === 'out') {
    a.alive = false; a.hp = 0; S.flags.aiTr = null; const m = spawnMon('helper', a.x, a.z); if (m) { m.state = 'chase'; m.maxhp = m.hp = 260; }
    AU.scream(1.3, 0); shake(1); locBig(a.name.toUpperCase() + ' DÖNÜŞTÜ'); say(a.name, 'Aaaaahhh... AAAAĞĞHHH!', 2, 'creepy');
  }
}
function aiVote(i) {
  const a = ALLY[i]; if (!a) return; const guilty = S.flags.aiTr === i; ALLY.splice(i, 1);
  if (S.flags.aiTr != null && S.flags.aiTr > i) S.flags.aiTr--; if (guilty) { S.flags.aiTr = null; unlock('hain'); }
  closePanel(); toast(a.name + ' ekipten kovuldu. ' + (guilty ? 'Giderken kolundaki ısırığı gördün... Haklıydın.' : 'Arkasından bakarken içinde bir şüphe kaldı.'), 6);
}

/* ---------- death camera / slow motion ---------- */
const DCAM = { t: 0 };
function deathCam(cam) {
  if (!(S.phase === 'dead' || P.zdead)) { DCAM.t = 0; return false; }
  DCAM.t += DT; const a = DCAM.t * .35 + P.yaw, d = 2.6 + DCAM.t * .5;
  cam.x = P.x + Math.sin(a) * d; cam.z = P.z + Math.cos(a) * d; cam.y = 1.2 + DCAM.t * .45;
  cam.yaw = Math.atan2(-(P.x - cam.x), -(P.z - cam.z)); cam.p = -Math.atan2(cam.y - .3, d) * .9; return true;
}

/* ---------- photo mode ---------- */
const PHOTO = { on: false, x: 0, y: 2, z: 0, yaw: 0, p: 0, f: 0, shot: false };
const PH_F = ['none', 'grayscale(1) contrast(1.25)', 'sepia(.8) contrast(1.1)', 'grayscale(1) contrast(1.8) brightness(.9)', 'saturate(1.6) contrast(1.15)'];
const PH_N = ['Doğal', 'Siyah-beyaz', 'Sepya', 'Noir', 'Canlı'];
function photoToggle(on) {
  if (on && (S.phase === 'menu' || S.phase === 'ending')) return;
  PHOTO.on = on; document.body.classList.toggle('photo', on); $('photob').hidden = !on;
  if (on) { closePanel(); Object.assign(PHOTO, { x: P.x, y: P.eye + .2, z: P.z, yaw: P.yaw, p: P.pitch }); toast(isMP() ? 'Fotoğraf modu (oyun durmaz!)' : 'Fotoğraf modu · oyun durdu', 2); }
  $('cv').style.filter = on ? PH_F[PHOTO.f] : '';
  $('phf').textContent = PH_N[PHOTO.f];
}
function photoTick(dt) {
  if (!PHOTO.on) return; const k = INP.k, sp = (k.ShiftLeft ? 9 : 3.5) * dt;
  PHOTO.yaw -= INP.mx * .0022 * (SET.sens || 1); PHOTO.p = clamp(PHOTO.p - INP.my * .0022 * (SET.sens || 1), -1.5, 1.5);
  let mx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0) + INP.jx, mz = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0) + INP.jy;
  const f = fwd(PHOTO.yaw), cp = Math.cos(PHOTO.p);
  PHOTO.x += (f[0] * cp * mz + Math.cos(PHOTO.yaw) * mx) * sp; PHOTO.z += (f[1] * cp * mz - Math.sin(PHOTO.yaw) * mx) * sp; PHOTO.y = clamp(PHOTO.y + (Math.sin(PHOTO.p) * mz + ((k.Space ? 1 : 0) - (k.KeyC ? 1 : 0))) * sp, .2, 40);
  // stay near the player
  const dx = PHOTO.x - P.x, dz = PHOTO.z - P.z, d = Math.hypot(dx, dz); if (d > 30) { PHOTO.x = P.x + dx / d * 30; PHOTO.z = P.z + dz / d * 30; }
}
function photoCycle() { PHOTO.f = (PHOTO.f + 1) % PH_F.length; $('cv').style.filter = PH_F[PHOTO.f]; $('phf').textContent = PH_N[PHOTO.f]; }
function photoCapture() { PHOTO.shot = true; }
function photoDoCapture() {
  // runs right after a frame is rendered, while the drawing buffer is still valid
  try {
    const src = renderer.domElement, c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d');
    if ('filter' in g) g.filter = PH_F[PHOTO.f] === 'none' ? 'none' : PH_F[PHOTO.f]; g.drawImage(src, 0, 0);
    g.filter = 'none'; g.font = `600 ${Math.round(c.height / 40)}px Oswald, sans-serif`; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText('SIFIR NOKTASI · GÜN ' + S.day, c.height / 40, c.height - c.height / 40);
    const url = c.toDataURL('image/jpeg', .92), a = document.createElement('a'); a.href = url; a.download = 'sifir-noktasi-' + Date.now() + '.jpg'; document.body.appendChild(a); a.click(); a.remove();
    $('flashw').classList.remove('on'); void $('flashw').offsetWidth; $('flashw').classList.add('on'); AU.click(); toast('Fotoğraf kaydedildi', 2);
  } catch (e) { toast('Fotoğraf kaydedilemedi', 2); }
}
