/* ================= HUD ================= */
let hudT = 0;
function updateSubs(dt) {
  if (!subCur && SUBQ.length) { subCur = SUBQ.shift(); subT = subCur.d; const el = $('sub'); el.className = 'on ' + (subCur.cls || ''); el.innerHTML = (subCur.who ? `<b>${subCur.who}</b>` : '') + `<span>${subCur.txt}</span>`; }
  if (subCur) { subT -= dt; if (subT <= 0) { subCur = null; $('sub').className = ''; } }
}
function hud(dt) {
  hudT -= dt; const B = $('blood');
  B.style.opacity = !P.alive && S.phase !== 'menu' ? 1 : clamp(Math.max(P.hurtT, 0) * .8 + (P.hp < 30 ? .35 + .15 * Math.sin(T * 4) : 0), 0, 1);
  if (P.maskOn) $('vig').classList.add('mask'); else $('vig').classList.remove('mask');
  if (hudT > 0) return; hudT = .1;
  const pr = $('prompt');
  if (PROMPT && !S.ui && canAct()) {
    pr.hidden = false; const l = PROMPT.label(); $('ptxt').textContent = (IS_TOUCH ? '' : '[E] ') + l;
    const h = PROMPT.hold || 0; $('pbar').style.display = h > 0 ? '' : 'none'; if (h > 0) $('pbar').firstChild.style.width = clamp(P.holdT / h, 0, 1) * 100 + '%';
  } else pr.hidden = true;
  if (S.phase === 'menu' || S.phase === 'ending') return;
  $('dayl').textContent = S.phase === 'scramble' || S.phase === 'intro' ? 'SON DAKİKA' : `GÜN ${S.day} · ${fmtClock(S.clock)}`;
  const lm = P.zone === 'out' ? LANDMARKS.find(l => dist2(P.x, P.z, l.x, l.z) < l.r * l.r && (l.id !== 'metro' || S.flags.market)) : null;
  $('loc').textContent = P.zone === 'bunker' ? 'Sığınak' : P.zone === 'market' ? 'Laboratuvar Pazarı' : P.zone === 'house' ? 'Ev' : isDino() && P.zone === 'out' ? (Math.hypot(P.x - CAMP.x, P.z - CAMP.z) < 30 ? 'Portal kampı' : Math.hypot(P.x - OLDCAMP.x, P.z - OLDCAMP.z) < 25 ? 'Ekip 0 kampı' : Math.hypot(P.x - REXNEST.x, P.z - REXNEST.z) < 45 ? 'Büyük yuva' : inWater(P.x, P.z) ? 'Nehir' : 'Kretase ormanı') : lm ? lm.name : (S.phase === 'menu' ? '' : 'Harabe şehir');
  $('hpB').style.width = clamp(P.hp, 0, 100) + '%'; $('stB').style.width = P.st + '%';
  const st = [];
  if (S.inv.mask) st.push(`<i class="${P.maskOn ? 'on' : ''}">Maske ${P.maskOn ? (P.filterT > 0 ? Math.ceil(P.filterT) + 's' : 'filtresiz') : 'kapalı'} · ${S.inv.filters} filtre</i>`);
  if (S.inv.flash) st.push(`<i class="${P.flOn ? 'on' : ''}">Fener %${Math.ceil(P.batt)}${S.inv.batt ? ' +' + S.inv.batt : ''}</i>`);
  if (isDino() && S.flags.ark) { const A = S.flags.ark, w = wInfo(), tf = Math.round(P.feel || 25); st.push(`<i>Sv ${A.lv} · XP ${Math.round(A.xp / xpNeed(A.lv) * 100)}%${A.sp || A.ep ? ' · <b>L</b>' : ''}</i>`, `<i class="${tf < 10 || tf > 38 ? 'bad' : tf < 16 ? 'warn' : ''}">Sıcaklık ${tf}°</i>`, `<i class="${w.w > w.c ? 'bad' : ''}">Yük ${w.w}/${w.c}</i>`); }
  if (P.zone === 'out' && !isDino()) st.push(`<i class="${P.rad > 50 ? 'bad' : P.radLvl > .3 ? 'warn' : ''}">Radyasyon ${Math.round(P.rad)}${P.radLvl > .3 ? ' ▲' : ''}</i>`);
  $('stat').innerHTML = st.join('');
  const W = WEAP[P.w];
  $('wname').textContent = BUILD.on ? 'İNŞA MODU' : W.name;
  $('ammo').textContent = BUILD.on ? '' : W.melee ? '' : `${S.inv.mag[P.w]} / ${S.inv.ammo[W.ammo]}`;
  $('res').textContent = isDino() ? `Yiyecek ${S.inv.food} · Su ${S.inv.water} · İlaç ${S.inv.med} · Odun ${S.inv.wood} · Taş ${S.inv.metal} · Lif ${S.inv.cloth} · Deri ${S.inv.hide || 0} · Kemik ${S.inv.bone || 0} · Ok ${S.inv.ammo.a || 0}` : `Yiyecek ${S.inv.food} · Su ${S.inv.water} · İlaç ${S.inv.med} · Odun ${S.inv.wood} · Metal ${S.inv.metal} · ${S.inv.cash}₺`;
  $('obj').textContent = objective();
  $('team').innerHTML = [...RP.values()].map(r => `<div class="${r.alive ? '' : 'dead'}"><span style="color:var(--haz)">${escH(r.name)}${r.talk ? ' ◉' : ''}</span><i><b style="width:${clamp(r.hp, 0, 100)}%"></b></i>${r.zone !== P.zone ? `<em>${r.zone === 'bunker' ? 'sığınakta' : r.zone === 'market' ? 'pazarda' : r.zone === 'house' ? 'evde' : 'dışarıda'}</em>` : ''}</div>`).join('') + ALLY.filter(Boolean).map(a => `<div class="${a.alive ? '' : 'dead'}"><span>${a.name}</span>${S.phase === 'scramble' ? `<em>${a.inside ? 'sığınakta' : a.alive ? 'evde' : ''}</em>` : a.alive ? `<i><b style="width:${a.hp / a.maxhp * 100}%"></b></i>${a.mode === 'hold' ? '<em>bekliyor</em>' : a.mode === 'loot' ? '<em>' + (a.lt ? 'arıyor' : 'topluyor') + '</em>' : ''}` : '<em>öldü</em>'}</div>`).join('');
  const nl = clamp(Math.max(P.noise, MIC.lvl * 140) / 40, 0, 1);
  $('noiseM').firstChild.style.width = nl * 100 + '%'; $('noiseM').className = nl > .6 ? 'hi' : nl > .25 ? 'mid' : '';
  $('noiseL').textContent = nl > .6 ? 'ÇOK GÜRÜLTÜLÜ' : nl > .25 ? 'DUYULUYOR' : nl > .03 ? 'SESSİZ' : 'SESSİZ';
  $('micL').textContent = VC.enabled ? (MIC.talk ? '● KONUŞUYORSUN' : 'MİKROFON AÇIK') : '';
  $('build').hidden = !BUILD.on;
  $('gear').hidden = !!S.ui || S.phase === 'menu' || S.phase === 'ending';
  if (BUILD.on) { const b = BT[BUILD.type]; $('build').innerHTML = `<b>${b.n}</b> · ${costTxt(b.cost)} <span class="${afford(b.cost) ? '' : 'bad'}">(${RES_N.wood} ${S.inv.wood} · ${RES_N.metal} ${S.inv.metal})${btLocked(b) ? ' · 🔒 engram gerekli' : ''}</span><br><small>${IS_TOUCH ? 'ATEŞ: yerleştir · SİLAH: parça · R: döndür' : 'Tık: yerleştir · Z/X: parça · R: döndür · B: çık'}</small>`; }
  $('cross').className = PROMPT ? 'use' : '';
}

/* ================= INPUT ================= */
const locked = () => document.pointerLockElement === cvs;
function gameActive() { return S && S.phase !== 'menu' && S.phase !== 'ending' && !S.ui; }
addEventListener('keydown', e => {
  if (!S) return; AU.init();
  const c = e.code;
  if (CHAT.open) { if (c === 'Enter') { e.preventDefault(); chatSend(); } else if (c === 'Escape') chatClose(); return; }
  if ((c === 'Enter' || c === 'NumpadEnter') && NET.on && NET.code && !CS.on && S.phase !== 'intro') { e.preventDefault(); chatOpen(); return; }
  if (c === 'Escape') { if (S.ui === 'map') toggleMap(); else if (S.ui) { if (!$('panel').querySelector('.end')) closePanel(); } else pauseMenu(); return; }
  if (c === 'KeyM') { toggleMap(); return; }
  if (c === 'KeyK') { if (S.ui === 'panel' && $('panel').classList.contains('craftp')) closePanel(); else if (!S.ui) craftPanel(); return; }
  if (c === 'KeyI' || c === 'Tab') { e.preventDefault(); if (S.ui === 'panel' && $('panel').classList.contains('invp')) closePanel(); else if (!S.ui) invPanel(); return; }
  if (!gameActive()) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(c)) e.preventDefault();
  INP.k[c] = true;
  if (CS.on) { if (c === 'Space' || c === 'Enter' || c === 'Escape') cineSkip(); return; }
  if (S.phase === 'intro' && (c === 'Space' || c === 'Enter')) { skipIntro(); return; }
  if (e.repeat) return;
  switch (c) {
    case 'Space': INP.jump = true; break;
    case 'KeyE': if (P.car) { exitCar(); P.holdId = 'carint'; P.holdDone = true; } INP.use = true; break;
    case 'KeyF': toggleFlash(); break;
    case 'KeyR': if (BUILD.on) BUILD.rot ^= 1; else reload(); break;
    case 'Digit1': selectWeapon('melee'); break; case 'Digit2': selectWeapon('pistol'); break; case 'Digit3': selectWeapon('shotgun'); break; case 'Digit4': selectWeapon('rifle'); break;
    case 'KeyH': useMed(); break; case 'KeyG': toggleMask(); break; case 'KeyB': toggleBuild(); break;
    case 'KeyQ': teamCmd(); break; case 'KeyV': shout(); break;
    case 'KeyT': if (SET.micMode === 'ptt') { if (!VC.enabled) toggleMic(true); VC.ptt = true; } else toggleMic(); break;
    case 'KeyC': INP.crouch = !INP.crouch; break; case 'ControlLeft': INP.crouch = true; break;
    case 'KeyZ': if (BUILD.on) BUILD.type = btNext(-1); break; case 'KeyX': if (!BUILD.on) { aimToggle(); break; } if (BUILD.on) BUILD.type = btNext(1); else throwFlare(); break;
    case 'KeyN': toggleNV(); break; case 'KeyY': radioPTT(true); break;
    case 'KeyJ': if (P.traitor) traitorPanel(); break; case 'KeyL': if (isDino()) { if (S.ui === 'panel') closePanel(); else arkPanel(); } break; case 'KeyO': if (isDino()) tamesPanel(); break; case 'KeyP': photoToggle(!PHOTO.on); break;
  }
});
addEventListener('keyup', e => { INP.k[e.code] = false; if (e.code === 'KeyT' && SET.micMode === 'ptt') { VC.ptt = false; } if (e.code === 'KeyY') radioPTT(false); if (e.code === 'KeyE') INP.use = false; if (e.code === 'ControlLeft') INP.crouch = false; });
addEventListener('blur', () => { INP.k = {}; INP.fire = false; INP.use = false; });
document.addEventListener('pointerlockchange', () => { if (!locked() && !IS_TOUCH && gameActive()) setTimeout(() => { if (!locked() && gameActive()) pauseMenu(); }, 80); });
$('chatf').addEventListener('submit', e => { e.preventDefault(); chatSend(); });
$('chatin').addEventListener('blur', () => { if (CHAT.open && IS_TOUCH) setTimeout(() => { if (document.activeElement !== $('chatin')) chatClose(); }, 150); });
$('cskip').addEventListener('click', e => { e.stopPropagation(); cineSkip(); });
$('gear').addEventListener('click', e => { e.stopPropagation(); AU.init(); if (S && S.ui) closePanel(); else pauseMenu(); });
function wantLock() { if (IS_TOUCH || locked()) return; try { const p = cvs.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
addEventListener('mousedown', e => {
  if (e.target !== cvs || IS_TOUCH) return; AU.init();
  if (!gameActive()) return;
  if (S.phase === 'intro' || CS.on) return;
  if (e.button === 2) { INP.lookDrag = true; return; }
  if (!locked()) { wantLock(); if (!INP.lockTried) { INP.lockTried = 1; return; } }
  if (e.button === 0) { INP.fire = true; INP.firePressed = true; }
});
addEventListener('mouseup', e => { if (e.button === 0) INP.fire = false; if (e.button === 2) INP.lookDrag = false; });
addEventListener('contextmenu', e => { if (e.target === cvs) e.preventDefault(); });
addEventListener('mousemove', e => { if (IS_TOUCH) return; if (locked() || INP.lookDrag) { INP.mx += e.movementX || 0; INP.my += e.movementY || 0; } });
addEventListener('wheel', e => { if (gameActive() && !P.car) { if (BUILD.on) BUILD.type = btNext(e.deltaY > 0 ? 1 : -1); else cycleWeapon(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
// touch
const TCH = { joy: null, look: null, jx0: 0, jy0: 0, lx: 0, ly: 0 };
function touchSetup() {
  const tz = $('touch');
  tz.addEventListener('touchstart', e => {
    AU.init();
    for (const t of e.changedTouches) {
      const btn = t.target.closest('[data-k]');
      if (btn) { e.preventDefault(); tbtn(btn.dataset.k, true, btn); btn.classList.add('dn'); btn._id = t.identifier; continue; }
      if (S.phase === 'intro') { skipIntro(); continue; }
      if (t.clientX < innerWidth * .42 && TCH.joy == null) { TCH.joy = t.identifier; TCH.jx0 = t.clientX; TCH.jy0 = t.clientY; const s = $('stick'); s.style.left = t.clientX + 'px'; s.style.top = t.clientY + 'px'; s.classList.add('on'); }
      else if (TCH.look == null) { TCH.look = t.identifier; TCH.lx = t.clientX; TCH.ly = t.clientY; }
    }
  }, { passive: false });
  tz.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === TCH.joy) { const dx = t.clientX - TCH.jx0, dy = t.clientY - TCH.jy0, l = Math.hypot(dx, dy), m = 55; const k = l > m ? m / l : 1; INP.jx = dx * k / m; INP.jy = -dy * k / m; $('knob').style.transform = `translate(${dx * k}px,${dy * k}px)`; INP.sprint = l > m * 1.6 || INP.tSprint; }
      else if (t.identifier === TCH.look) { INP.mx += (t.clientX - TCH.lx) * 1.7; INP.my += (t.clientY - TCH.ly) * 1.7; TCH.lx = t.clientX; TCH.ly = t.clientY; }
    }
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === TCH.joy) { TCH.joy = null; INP.jx = INP.jy = 0; $('knob').style.transform = ''; $('stick').classList.remove('on'); INP.sprint = INP.tSprint; }
      if (t.identifier === TCH.look) TCH.look = null;
      for (const b of tz.querySelectorAll('.dn')) if (b._id === t.identifier) { b.classList.remove('dn'); tbtn(b.dataset.k, false, b); }
    }
  };
  tz.addEventListener('touchend', end); tz.addEventListener('touchcancel', end);
}
function tbtn(k, down, el) {
  if (!S) return;
  if (k === 'fire') { INP.fire = down; if (down) INP.firePressed = true; return; }
  if (k === 'use') { if (down && P.car) { exitCar(); P.holdId = 'carint'; P.holdDone = true; } INP.use = down; return; }
  if (k === 'mic' && SET.micMode === 'ptt') { if (down && !VC.enabled) toggleMic(true); VC.ptt = down; el.classList.toggle('act', down); return; }
  if (!down) return;
  if (k === 'pause') { pauseMenu(); return; } if (k === 'inv') { invPanel(); return; } if (k === 'flare') { throwFlare(); return; } if (k === 'nv') { toggleNV(); return; } if (k === 'radio') { radioPTT(!RADIO.on); return; } if (k === 'craft') { craftPanel(); return; } if (k === 'chat') { chatOpen(); return; } if (k === 'lock') { aimToggle(); return; } if (k === 'mic') { toggleMic(); return; } if (k === 'map') { toggleMap(); return; }
  if (!gameActive()) return;
  ({
    sprint: () => { INP.tSprint = !INP.tSprint; INP.sprint = INP.tSprint; el.classList.toggle('act', INP.tSprint); },
    crouch: () => { INP.crouch = !INP.crouch; el.classList.toggle('act', INP.crouch); },
    flash: toggleFlash, reload: () => BUILD.on ? BUILD.rot ^= 1 : reload(), weap: () => BUILD.on ? BUILD.type = btNext(1) : cycleWeapon(1),
    build: toggleBuild, shout, chat: chatOpen, mic: () => toggleMic(), jump: () => { INP.jump = true; }, heal: useMed, mask: toggleMask, team: teamCmd
  })[k]?.();
}

/* ================= MENU ================= */
function refreshMenu() {
  $('qv').textContent = Q().name; $('tv').textContent = SET.team + ' kişi'; $('vv').textContent = SET.voice ? 'Açık' : 'Kapalı'; $('mv').textContent = VC.enabled ? 'Açık' : 'Kapalı'; $('sv').textContent = '';
  let has = false; try { has = !!localStorage.getItem('sn_save'); } catch (e) { }
  $('mcont').hidden = !has && !CKPT;
  const n = Object.keys(FOUND).length; $('ends').textContent = n ? `Bulunan sonlar: ${n}/${Object.keys(ENDINGS).length} · ${Object.keys(FOUND).map(k => ENDINGS[k].t).join(' · ')}` : '10 farklı son seni bekliyor.';
}
function toMenu() {
  S.phase = 'menu'; S.ui = null; stopEngine(); RP.clear(); if (P.car) P.car = null; AU.ambience('menu'); AU.chase(false); AU.hush(); if (staticLoop) { staticLoop.stop(); staticLoop = null; }
  MONS = []; BUILD.on = false; P.zone = 'out'; P.car = null;
  $('hud').hidden = true; $('touch').hidden = true; $('menu').hidden = false; $('count').hidden = true; setLetterbox(false); refreshMenu();
  try { document.exitPointerLock(); } catch (e) { }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return; AU.init(); AU.ui();
  const m = b.dataset.m;
  if (m === 'new') { $('panel').dataset.lobby = '0'; newGamePanel(false); }
  if (m === 'rec') recordsPanel();
  else if (m === 'cont') ACT.load();
  else if (m === 'q') { applyPreset(PRESET_ORDER[(PRESET_ORDER.indexOf(SET.q) + 1) % PRESET_ORDER.length]); }
  else if (m === 'set') { settingsPanel('menu'); return; }
  else if (m === 't') { SET.team = SET.team >= 6 ? 2 : SET.team + 1; }
  else if (m === 'v') { SET.voice = !SET.voice; }
  else if (m === 'mic') { toggleMic(); return; }
  else if (m === 'mp') { mpPanel(); return; }
  else if (m === 's') { SET.sens = SET.sens >= 2 ? .5 : Math.round((SET.sens + .25) * 100) / 100; }
  else if (m === 'help') { $('mhelp').hidden = !$('mhelp').hidden; }
  saveSet(); refreshMenu();
});

/* ================= LOOP ================= */
let last = 0; const FPS = { n: 0, t: 0, v: 0 };
function update(dt) {
  updateSubs(dt);
  AU.music(S.phase === 'menu' ? 'menu' : S.phase === 'scramble' ? 'scramble' : S.phase === 'intro' || S.phase === 'blast' || S.phase === 'dead' ? null : S.phase === 'ending' ? 'safe' : S.phase === 'siege' ? 'boss' : P.zone !== 'out' ? (P.zone === 'house' ? null : 'safe') : BOSS && BOSS.alive && Math.hypot(BOSS.x - P.x, BOSS.z - P.z) < 90 ? 'boss' : chaseOn ? 'chase' : dayK() < .45 ? 'amb' : 'explore');
  AU.musicTick(Math.min(.1, dt));
  AU.heliTick(HELI && !(HELI.up > 200) && S.phase !== 'menu' ? Math.pow(clamp(1 - Math.hypot(P.x - 10, P.z + 165) / 260, 0, 1), 1.4) * (P.zone === 'out' ? .95 : .06) : 0);
  if (S.phase === 'menu') { T += dt; return; }
  // a menu pauses a single-player game; in multiplayer the world keeps running (the host simulates for everyone)
  if (S.ui && !isMP()) return;
  const uiOpen = !!S.ui;
  // photo mode: a single-player game freezes, multiplayer keeps running underneath
  if (PHOTO.on) { photoTick(dt); INP.mx = INP.my = 0; if (!isMP()) return; }
  // slow motion (death camera)
  if (S.slowmo > 0) { S.slowmo -= dt; dt *= .35; }
  T += dt;
  cineTick(dt);
  if (!PHOTO.on && !uiOpen && !CS.on) { look(); aimAssist(dt); }
  if (S.phase === 'intro') { if (!CS.on) updateIntro(dt); }
  else if (S.phase === 'scramble') updateScramble(dt);
  else if (S.phase === 'blast') updateBlast(dt);
  else if (S.phase === 'siege') updateSiege(dt);
  else if (S.phase === 'dead') { S.deadT2 = (S.deadT2 || 0) + dt; if (S.deadT2 > 3.2) { S.deadT2 = 0; ending('olum'); } }
  if (CS.on) { P.vx = P.vz = 0; PROMPT = null; }
  else if (P.alive && !uiOpen && (S.phase === 'scramble' || S.phase === 'day' || S.phase === 'siege' || S.phase === 'blast')) { updatePlayer(dt); updateWeapon(dt); updateInteract(dt); updateBuild(); }
  else if (uiOpen) { P.vx = P.vz = 0; PROMPT = null; }
  interpRP(dt);
  updateFeatures(dt);
  updateZombiePlayer(dt); updateHide(dt); updateSanity(dt); updateCold(dt); updateFires(dt); turretTick(dt);
  if (!isClient()) { butcherHost(dt); trackHunt(dt); updateDogHost(dt); aiTraitorTick(); if (!DOG && S.phase === 'day') dogSpawnHost(); }
  butcherSounds(dt);
  S.achT = (S.achT || 0) - dt; if (S.achT <= 0) { S.achT = 2; achTick(); }
  updateAllies(dt); updateMonsters(dt); if (!CS.on) { if (isDino()) dinoDirector(dt); else { director(dt); bossCheck(); } } meetCheck(dt); dinoTick(dt); arkTick(dt); updateSurvival(dt); updateMic(dt); updateParts(dt); updateDrops(); updateChase(dt);
  netHost(dt); netClient(dt); RTC.tick(dt);
  P.noise = Math.max(0, P.noise - dt * 14); P.shake = Math.max(0, P.shake - dt * 2.2);
  if (P.zone !== loop.zone) { loop.zone = P.zone; AU.ambience(P.zone); }
}
function loop(t) {
  requestAnimationFrame(loop);
  // frame limit: fewer frames = less heat. Menus and panels run slow; the heat guard caps play at 30.
  const idle = S && (S.phase === 'menu' || S.ui);
  let cap = SET.cap || 0; if (SET.cool) cap = cap ? Math.min(cap, 30) : 30; if (idle && (SET.cool || cap)) cap = 20;
  if (cap) { const iv = 1000 / cap; if (loop.lt && t - loop.lt < iv - 2) return; loop.lt = loop.lt && t - loop.lt < iv * 2 ? loop.lt + iv : t; }
  const now = t / 1000; DT = Math.min(.05, Math.max(.001, now - last || .016)); last = now;
  FPS.n++; if (now - FPS.t > 1) { FPS.v = Math.round(FPS.n / (now - FPS.t)); FPS.n = 0; FPS.t = now; heatGuard(FPS.v, cap, idle); const e = $('fps'); if (e) { e.hidden = !SET.fps; e.textContent = FPS.v + ' FPS'; } }
  const fail = (w, e) => { console.error(e); const k = w + e.message; if (loop.err !== k) { loop.err = k; toast('Hata (' + w + '): ' + e.message + ' · ' + String(e.stack || '').split('\n')[1]?.trim().slice(0, 60), 10); } };
  try { update(DT); } catch (e) { fail('güncelleme', e); }
  try { render(); } catch (e) { fail('çizim', e); }
  try { hud(DT); drawTags(); drawLock(); } catch (e) { fail('arayüz', e); }
}
// heat guard: if the phone can't keep the frame rate, lower the resolution step by step; raise it back slowly
function heatGuard(fps, cap, idle) {
  if (!SET.cool || idle || !S || S.phase === 'menu') { ADAPT.lo = ADAPT.hi = 0; return; }
  const target = (cap || 60) * .85;
  if (fps < target) { ADAPT.hi = 0; if (++ADAPT.lo >= 3 && ADAPT.k > .55) { ADAPT.k = Math.max(.55, ADAPT.k - .1); ADAPT.lo = 0; } }
  else { ADAPT.lo = 0; if (++ADAPT.hi >= 10 && ADAPT.k < 1) { ADAPT.k = Math.min(1, ADAPT.k + .05); ADAPT.hi = 0; } }
}
async function boot() {
  const ld = $('loading');
  try { initMaterials(); initRender(); } catch (e) { console.error(e); ld.innerHTML = '<p>Bu cihazda 3D grafik (WebGL2) başlatılamadı.</p>'; return; }
  ld.textContent = 'DÜNYA KURULUYOR'; fillIcons();
  await new Promise(r => setTimeout(r, 30));
  buildAll();
  for (const t of TREES) t.col = colAdd(t.x - .3, t.z - .3, t.x + .3, t.z + .3, 5);
  buildSceneStatics();
  try { await loadModels(p => { ld.textContent = 'KARAKTERLER YÜKLENİYOR %' + Math.round(p * 100); }); } catch (e) { console.error(e); ld.innerHTML = '<p>Karakter modelleri yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.</p>'; return; }
  buildRigs(); // again, now that the human model is loaded
  S = newState(); S.phase = 'menu'; resetPlayer(); P.zone = 'out';
  initAsh(); touchSetup(); if (IS_TOUCH) document.body.classList.add('touch'); document.body.classList.toggle('aimbtn', SET.aim === 'manual');
  setupPost(); if (AU.master) AU.master.gain.value = SET.vol;
  // warm up shaders for characters so the first mutant does not stutter
  try { const w = [new Char(RIG.stalker), new Char(RIG.crawler), new Char(RIG.friends[0])]; w.forEach((c, i) => c.update(.016, { x: 0, z: -900 - i * 3, yaw: 0, spd: 0 })); renderer.compile(scene, camera); w.forEach(c => c.dispose()); } catch (e) { }
  ld.hidden = true; $('menu').hidden = false; $('fade').style.opacity = 0; refreshMenu();
  requestAnimationFrame(loop);
}
(function grain() {
  const c = $('grain'); if (!c) return; const g = c.getContext('2d'), id = g.createImageData(c.width, c.height);
  setInterval(() => { if (!Q().grit || composer) { c.style.display = composer ? 'none' : ''; return; } for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; } g.putImageData(id, 0, 0); }, 80);
})();

